import pytest
from fastapi import HTTPException

from app.main import health_check, ensure_schema, seed_database
from app.database import SessionLocal
from app.models import User, Ingredient
from app.routers.auth import login, register
from app.routers.analyze import get_presets, analyze_product, get_evaluation, get_history, list_mercury_alerts
from app.routers.admin import create_ingredient, list_ingredients, delete_ingredient
from app.schemas import AnalyzeRequest, ReviewInput, IngredientCreate, LoginRequest
from app.services.auth_service import require_admin
from app.services.url_fetcher import _extract_from_json_ld, _extract_incidecoder
from app.services.ocr_service import extract_ingredients_from_ocr_text

ensure_schema()
seed_database()


def _get_user(email: str) -> User:
    db = SessionLocal()
    try:
        return db.query(User).filter(User.email == email).first()
    finally:
        db.close()


def test_auth_login_and_rbac():
    db = SessionLocal()
    try:
        user_login = login(LoginRequest(email="user@trustlens.ai", password="user123"), db=db)
        assert user_login["success"] is True
        assert user_login["user"]["role"] == "user"

        admin_login = login(LoginRequest(email="admin@trustlens.ai", password="admin123"), db=db)
        assert admin_login["success"] is True
        assert admin_login["user"]["role"] == "admin"

        dilkhas_login = login(LoginRequest(email="dilkhas", password="dilkhas123"), db=db)
        assert dilkhas_login["success"] is True
        assert dilkhas_login["user"]["role"] == "admin"
        assert dilkhas_login["user"]["username"] == "dilkhas"

        consumer = db.query(User).filter(User.email == "user@trustlens.ai").first()
        with pytest.raises(HTTPException) as exc:
            require_admin(current_user=consumer)
        assert exc.value.status_code == 403
    finally:
        db.close()


def test_health_and_presets():
    h = health_check()
    assert h["status"] == "online"
    assert "transformers" in h["bert_backend"]
    p = get_presets()
    assert p["success"] is True
    assert len(p["presets"]) >= 4


def test_incomplete_when_ingredients_missing():
    db = SessionLocal()
    try:
        consumer = db.query(User).filter(User.email == "user@trustlens.ai").first()
        data = analyze_product(
            AnalyzeRequest(
                product_name="Unknown Serum",
                brand="TestBrand",
                ingredients_text="",
                reviews=[
                    ReviewInput(
                        review_text="Nice bottle and smooth cream.",
                        rating=5.0,
                        verified_purchase=True,
                    )
                ],
            ),
            current_user=consumer,
            db=db,
        )
        assert data["fusion"]["status"] == "Incomplete"
        assert data["fusion"]["recommendation"] == "INCOMPLETE"
        assert data["fusion"]["pts"] is None
    finally:
        db.close()


def test_critical_ingredient_safety_override():
    db = SessionLocal()
    try:
        consumer = db.query(User).filter(User.email == "user@trustlens.ai").first()
        data = analyze_product(
            AnalyzeRequest(
                product_name="Diluted Hydroquinone Cream",
                brand="TestBrand",
                ingredients_text=(
                    "Aqua, Glycerin, Squalane, Allantoin, Panthenol, Shea Butter, "
                    "Dimethicone, Cholesterol, Ceramide NP, Xanthan Gum, Tocopherol, "
                    "Niacinamide, Hydroquinone"
                ),
                reviews=[
                    ReviewInput(
                        review_text="Smooth cream worked fast on dark spots.",
                        rating=5.0,
                        verified_purchase=True,
                        helpfulness=0.9,
                        reviewer_history=0.9,
                    )
                ],
            ),
            current_user=consumer,
            db=db,
        )
        assert data["fusion"]["critical_flagged"] is True
        assert data["fusion"]["recommendation"] != "Safe to Buy"
        assert data["ingredient_analysis"]["iss"] < 55.0
    finally:
        db.close()


def test_genuine_one_star_reviews_pull_rts_down():
    db = SessionLocal()
    try:
        consumer = db.query(User).filter(User.email == "user@trustlens.ai").first()
        data = analyze_product(
            AnalyzeRequest(
                product_name="Harsh Toner",
                brand="TestBrand",
                ingredients_text="Aqua, Glycerin, Pentylene Glycol, Salicylic Acid, Glycolic Acid, Alcohol Denat.",
                reviews=[
                    ReviewInput(
                        review_text="Burned my skin and caused terrible redness and peeling!",
                        rating=1.0,
                        verified_purchase=True,
                        helpfulness=0.9,
                        reviewer_history=0.9,
                    ),
                    ReviewInput(
                        review_text="Harsh and stinging, damaged my moisture barrier.",
                        rating=1.0,
                        verified_purchase=True,
                        helpfulness=0.85,
                        reviewer_history=0.85,
                    ),
                ],
            ),
            current_user=consumer,
            db=db,
        )
        assert data["review_analysis"]["rts"] < 40.0
        assert data["fusion"]["recommendation"] != "Safe to Buy"
        assert len(data["review_analysis"]["shap_summary"]) == 7
    finally:
        db.close()


def test_admin_crud_history_and_evaluation():
    db = SessionLocal()
    try:
        admin_user = db.query(User).filter(User.email == "admin@trustlens.ai").first()
        ev = get_evaluation(admin_user=admin_user, db=db)
        assert ev["success"] is True
        assert len(ev["weight_comparison"]) == 4

        leftover = db.query(Ingredient).filter(Ingredient.name.ilike("Test Peptide X99")).first()
        if leftover:
            db.delete(leftover)
            db.commit()

        ing = create_ingredient(
            IngredientCreate(
                name="Test Peptide X99",
                aliases="peptide x99",
                risk_value=0.3,
                category="Peptide",
                source_reference="EU CosIng Test",
                description="Test entry",
            ),
            admin_user=admin_user,
            db=db,
        )
        assert ing["success"] is True
        ing_id = ing["ingredient_id"]

        listed = list_ingredients(q="Peptide X99", current_user=admin_user, db=db)
        assert listed["count"] >= 1

        del_res = delete_ingredient(ing_id, admin_user=admin_user, db=db)
        assert del_res["success"] is True

        hist = get_history(limit=10, current_user=admin_user, db=db)
        assert hist["success"] is True
        assert len(hist["history"]) >= 1
    finally:
        db.close()


def test_url_json_ld_extraction():
    sample_html = '''
    <html><head>
    <script type="application/ld+json">
    {
      "@type": "Product",
      "name": "Hydra Cream",
      "brand": {"name": "SkinCareLab"},
      "description": "Ingredients: Aqua, Glycerin, Niacinamide, Ceramide NP.",
      "review": [{"reviewBody": "Very gentle on dry skin!", "reviewRating": {"ratingValue": "5"}}]
    }
    </script></head><body></body></html>
    '''
    parsed = _extract_from_json_ld(sample_html)
    assert parsed["name"] == "Hydra Cream"
    assert parsed["brand"] == "SkinCareLab"
    assert "Niacinamide" in parsed["ingredients"]
    assert len(parsed["reviews"]) == 1


def test_incidecoder_html_extraction():
    sample_inci = '''
    <div id="product-brand-title"><a href="/brands/skinceuticals">SkinCeuticals</a></div>
    <span id="product-title">Serum 20 AOX+</span>
    <div id="showmore-section-ingredlist-short">
      <a class="ingred-link black">Aqua /\u200b Water /\u200b Eau</a>,
      <a class="ingred-link black">Ascorbic Acid 20.0%</a>,
      <a class="ingred-link black">Glycerin</a>,
      <a class="ingred-link black">Phenoxyethanol</a>
    </div></div>
    '''
    res = _extract_incidecoder(sample_inci)
    assert res["brand"] == "SkinCeuticals"
    assert "Serum 20 AOX+" in res["name"]
    assert res["ingredient_count"] == 4
    assert "Ascorbic Acid" in res["ingredients_text"]


def test_ingredient_only_when_no_reviews():
    db = SessionLocal()
    try:
        consumer = db.query(User).filter(User.email == "user@trustlens.ai").first()
        data = analyze_product(
            AnalyzeRequest(
                product_name="Pure Hydrator",
                brand="TestBrand",
                ingredients_text="Aqua, Glycerin, Niacinamide, Panthenol, Hyaluronic Acid",
                reviews=[],
            ),
            current_user=consumer,
            db=db,
        )
        assert data["fusion"]["review_weight"] == 0.0
        assert data["fusion"]["ingredient_weight"] == 1.0
        assert data["fusion"]["fusion_mode"] == "ingredient_only"
        assert data["fusion"]["pts"] == data["ingredient_analysis"]["iss"]
        assert data["fusion"]["recommendation"] == "Safe to Buy"
    finally:
        db.close()


def test_blend_and_modern_inci_matching():
    db = SessionLocal()
    try:
        consumer = db.query(User).filter(User.email == "user@trustlens.ai").first()
        data = analyze_product(
            AnalyzeRequest(
                product_name="Barrier Cream",
                brand="TestBrand",
                ingredients_text=(
                    "Disodium EDTA, Alcohol Denat., Glycerin, Cetearyl Olivate (and) Sorbitan Olivate, "
                    "Polyglutamic Acid, Lactobacillus (and) Maltodextrin, "
                    "Sodium Polyacrylate (and) Dicaprylyl Carbonate (and) Polyglyceryl-3 Caprate, 1,2-Hexanediol"
                ),
                reviews=[],
            ),
            current_user=consumer,
            db=db,
        )
        ing = data["ingredient_analysis"]
        assert ing["unknown_count"] == 0, f"Unexpected unknown: {ing['unknown_ingredients']}"
        assert ing["matched_count"] == ing["total_tokens"]
        assert ing["coverage"] == 1.0
        # Verify exact additive XAI attribution: 100 + sum(penalties) == ISS
        total_pen = sum(a["total_penalty"] for a in ing["xai_attributions"])
        assert abs((100.0 + total_pen) - ing["iss"]) < 0.05
        assert len(data["fusion"]["score_xai"]["ingredient_causes"]) == 2
        assert "Disodium EDTA" in data["fusion"]["score_xai"]["summary"] or "Alcohol Denat." in data["fusion"]["score_xai"]["summary"]
    finally:
        db.close()


def test_ocr_ingredient_only_and_comma_separation():
    noisy_label = [
        "HydraShield Barrier Cream - Dermatologist Tested",
        "Directions: Apply gently twice daily to clean skin.",
        "INGREDIENTS: Aqua, Glycerin Niacinamide, Disodium EDTA,",
        "Alcohol Denat., Cetearyl Olivate (and) Sorbitan Olivate,",
        "Polyglutamic Acid, 1,2-Hexanediol.",
        "Caution: For external use only. Keep out of reach of children.",
        "Manufactured by GlowLab Pvt Ltd. Net Wt. 50g M.R.P 499",
    ]
    extracted = extract_ingredients_from_ocr_text(noisy_label)
    parts = [p.strip() for p in extracted.split(", ") if p.strip()]
    assert "Apply gently" not in extracted
    assert "Caution" not in extracted
    assert "Manufactured" not in extracted
    assert "Net Wt" not in extracted
    assert "Glycerin" in parts and "Niacinamide" in parts
    assert "Alcohol Denat." in parts
    assert "Cetearyl Olivate" in parts and "Sorbitan Olivate" in parts
    assert "Polyglutamic Acid" in parts
    assert "1,2-Hexanediol" in parts

    no_header_label = [
        "Paraben-free formula Vegan",
        "Aqua, Glycerin, Panthenol, Phenoxyethanol",
        "Store in cool and dry place",
    ]
    clean_no_hdr = extract_ingredients_from_ocr_text(no_header_label)
    assert clean_no_hdr == "Aqua, Glycerin, Panthenol, Phenoxyethanol"


def test_fuzzy_ocr_and_food_matching_and_address_filter():
    # Reproduces the exact Bath & Body Works bottle OCR clutter + typos from user testing
    bbw_lines = [
        "INGREDIENTS: Water (Aqua Eau), Dimethicone, Glcerin Cetyl Acohel Cocos Hucifeta,",
        "Hydroxycironella, Citronellol",
        "Bath Body Works Dist, London ECzR GPJ, UK Dublin 2, Reynoldsbura, Ohio 43068 USA",
        "12M 32023327 pat ww bbwinc cem/patents",
    ]
    cleaned = extract_ingredients_from_ocr_text(bbw_lines)
    assert "London" not in cleaned
    assert "Ohio" not in cleaned
    assert "bbwinc" not in cleaned
    assert "32023327" not in cleaned

    db = SessionLocal()
    try:
        consumer = db.query(User).filter(User.email == "user@trustlens.ai").first()
        res = analyze_product(
            AnalyzeRequest(
                product_name="BBW Lotion Recovery Test",
                brand="BBW",
                ingredients_text=cleaned,
                reviews=[],
            ),
            current_user=consumer,
            db=db,
        )
        assert res["ingredient_analysis"]["coverage"] >= 0.80
        assert res["fusion"]["recommendation"] != "INCOMPLETE"

        # Food product test (wheat flour, sugar, palm oil, cocoa butter, milk powder, E322)
        food_res = analyze_product(
            AnalyzeRequest(
                product_name="Chocolate Biscuit",
                brand="FoodTest",
                ingredients_text="Wheat Flour, Sugar, Palm Oil, Cocoa Butter, Skimmed Milk Powder, E322, Citric Acid",
                reviews=[],
            ),
            current_user=consumer,
            db=db,
        )
        assert food_res["ingredient_analysis"]["coverage"] >= 0.85
        assert food_res["fusion"]["recommendation"] != "INCOMPLETE"

        # Mercury Watchlist check (85 regulatory products)
        alerts = list_mercury_alerts(q="", db=db)
        assert alerts["count"] >= 85
        merc_res = analyze_product(
            AnalyzeRequest(
                product_name="Goree Beauty Cream",
                brand="Goree",
                ingredients_text="Aqua, Glycerin, Petrolatum, Stearic Acid",
                reviews=[],
            ),
            current_user=consumer,
            db=db,
        )
        assert merc_res["fusion"]["critical_flagged"] is True
        assert merc_res["fusion"]["recommendation"] == "Not Recommended"
        assert merc_res["fusion"]["mercury_alert"]["matched_name"] == "Goree Beauty Cream"
    finally:
        db.close()
