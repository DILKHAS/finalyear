from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, UploadFile, File, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Product, Review, ProductIngredient, AnalysisResult, AnalysisDetail, User, MercuryAlertProduct
from ..schemas import AnalyzeRequest
from ..data.presets import DEMO_PRESETS
from ..services.review_service import review_engine
from ..services.ingredient_service import assess_ingredients
from ..services.fusion_service import fuse_evidence
from ..services.mercury_service import check_mercury_watchlist
from ..services.ocr_service import extract_text_from_image_bytes
from ..services.evaluation_service import run_ablation_study
from ..services.auth_service import get_current_user, require_admin
from ..services.url_fetcher import fetch_product_from_url

router = APIRouter(prefix="/api", tags=["Analysis"])


class UrlFetchRequest(BaseModel):
    url: str = Field(..., min_length=6)


@router.get("/presets")
def get_presets():
    return {"success": True, "presets": DEMO_PRESETS}


@router.get("/mercury-alerts")
def list_mercury_alerts(
    q: str = "",
    db: Session = Depends(get_db),
):
    query = db.query(MercuryAlertProduct)
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            (MercuryAlertProduct.name.ilike(like))
            | (MercuryAlertProduct.brand.ilike(like))
            | (MercuryAlertProduct.aliases.ilike(like))
        )
    items = query.order_by(MercuryAlertProduct.name.asc()).all()
    return {
        "success": True,
        "count": len(items),
        "alerts": [
            {
                "id": m.id,
                "name": m.name,
                "brand": m.brand,
                "aliases": m.aliases,
                "image_url": m.image_url,
                "source_reference": m.source_reference,
                "risk_note": m.risk_note,
            }
            for m in items
        ],
    }


@router.post("/fetch-url")
def fetch_url_data(
    payload: UrlFetchRequest,
    current_user: User = Depends(get_current_user),
):
    return fetch_product_from_url(payload.url)


@router.post("/ocr")
async def ocr_extract(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Empty file uploaded.")
    res = extract_text_from_image_bytes(image_bytes)
    if not res.get("success"):
        return {"success": False, "text": "", "error": res.get("error")}
    return {
        "success": True,
        "text": res.get("text", ""),
        "ingredient_count": res.get("ingredient_count", 0),
        "engine": res.get("engine", "EasyOCR"),
    }


@router.post("/analyze")
def analyze_product(
    payload: AnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # 1. Store Product record (Table 4.1)
    product = Product(
        name=payload.product_name.strip(),
        brand=payload.brand.strip() or "Unknown",
        product_url=payload.product_url,
    )
    db.add(product)
    db.commit()
    db.refresh(product)

    # 2. Review Branch (Process 2: BERT + Behavioural Classifier + SHAP)
    review_dicts = [r.model_dump() for r in payload.reviews]
    review_result = review_engine.analyze_reviews(review_dicts)

    for rev in review_result["reviews"]:
        db.add(Review(
            product_id=product.product_id,
            review_text=rev["review_text"],
            rating=rev["rating"],
            verified_purchase=rev["verified_purchase"],
            specificity=rev["specificity"],
            helpfulness=rev["helpfulness"],
            reviewer_history=rev["reviewer_history"],
            originality=rev["originality"],
            authenticity_prob=rev["authenticity_prob"],
            credibility_score=rev["credibility_score"],
            suspicious_flag=rev["suspicious_flag"],
        ))

    # 3. Ingredient Branch (Process 3: Normalisation + Knowledge-Base Matching)
    ingredient_result = assess_ingredients(payload.ingredients_text or "", db)

    for item in ingredient_result["matched_ingredients"] + ingredient_result["unknown_ingredients"]:
        db.add(ProductIngredient(
            product_id=product.product_id,
            ingredient_id=item["ingredient_id"],
            raw_token=item["raw_token"],
            matched=item["matched"],
        ))

    # 4. Evidence Fusion + Decision Rule + Mercury Watchlist Check
    mercury_match = check_mercury_watchlist(payload.product_name, payload.brand or "", db)
    fusion = fuse_evidence(
        review_result,
        ingredient_result,
        max_review_weight=0.30,
        mercury_match=mercury_match,
    )

    # 5. Persist AnalysisResult (Table 4.4)
    analysis_row = AnalysisResult(
        product_id=product.product_id,
        user_id=current_user.user_id,
        review_score=fusion["rts"],
        auth_score=review_result["avg_authenticity"],
        ingredient_score=fusion["iss"],
        product_trust_score=fusion["pts"],
        review_weight=fusion["review_weight"],
        ingredient_weight=fusion["ingredient_weight"],
        coverage=ingredient_result["coverage"],
        status=fusion["status"],
        recommendation=fusion["recommendation"],
        critical_flagged=fusion["critical_flagged"],
    )
    db.add(analysis_row)
    db.commit()
    db.refresh(analysis_row)

    # 6. Persist AnalysisDetail XAI explanations (Fig. 4.10)
    for shap_item in review_result.get("shap_summary", []):
        db.add(AnalysisDetail(
            analysis_id=analysis_row.analysis_id,
            branch="review_xai",
            factor_name=shap_item["feature"],
            contribution=shap_item["mean_shap"],
            explanation=f"SHAP impact on review authenticity: {shap_item['mean_shap']:+.4f} ({shap_item['direction']}).",
        ))

    for reason in fusion.get("override_reasons", []):
        db.add(AnalysisDetail(
            analysis_id=analysis_row.analysis_id,
            branch="fusion",
            factor_name="Decision / Override Rule",
            contribution=0.0,
            explanation=reason,
        ))

    for cause in (fusion.get("score_xai") or {}).get("ingredient_causes", [])[:10]:
        db.add(AnalysisDetail(
            analysis_id=analysis_row.analysis_id,
            branch="ingredient_xai",
            factor_name=cause["name"],
            contribution=cause["pts_impact"],
            explanation=f"ISS {cause['iss_impact']:+.2f} pts ({cause['detail']}) • {cause['source_reference']}",
        ))

    db.commit()

    return {
        "success": True,
        "analysis_id": analysis_row.analysis_id,
        "product": {
            "product_id": product.product_id,
            "name": product.name,
            "brand": product.brand,
            "product_url": product.product_url,
            "created_at": product.created_at.isoformat(),
        },
        "review_analysis": review_result,
        "ingredient_analysis": ingredient_result,
        "fusion": fusion,
    }


@router.get("/history")
def get_history(
    limit: int = 30,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(AnalysisResult, Product, User)
        .join(Product, AnalysisResult.product_id == Product.product_id)
        .outerjoin(User, AnalysisResult.user_id == User.user_id)
    )
    if current_user.role != "admin":
        query = query.filter(AnalysisResult.user_id == current_user.user_id)

    rows = query.order_by(AnalysisResult.created_at.desc()).limit(limit).all()
    history = []
    for res, prod, owner in rows:
        history.append({
            "analysis_id": res.analysis_id,
            "product_id": prod.product_id,
            "product_name": prod.name,
            "brand": prod.brand,
            "user_name": owner.full_name if owner else "Guest",
            "user_email": owner.email if owner else "",
            "review_score": res.review_score,
            "auth_score": res.auth_score,
            "ingredient_score": res.ingredient_score,
            "product_trust_score": res.product_trust_score,
            "review_weight": res.review_weight,
            "ingredient_weight": res.ingredient_weight,
            "coverage": res.coverage,
            "status": res.status,
            "recommendation": res.recommendation,
            "critical_flagged": res.critical_flagged,
            "created_at": res.created_at.isoformat(),
        })
    return {"success": True, "history": history}


@router.get("/evaluation")
def get_evaluation(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return {"success": True, **run_ablation_study(db)}
