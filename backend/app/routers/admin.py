from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Ingredient, User
from ..schemas import IngredientCreate, IngredientUpdate
from ..services.auth_service import require_admin, get_current_user
from ..services.ingredient_service import invalidate_kb_cache

router = APIRouter(prefix="/api/admin", tags=["Admin Knowledge Base"])


@router.get("/ingredients")
def list_ingredients(
    q: str = "",
    limit: int = 100,
    offset: int = 0,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    safe_limit = min(max(int(limit), 1), 500)
    safe_offset = max(int(offset), 0)
    query = db.query(Ingredient)
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            (Ingredient.name.ilike(like))
            | (Ingredient.aliases.ilike(like))
            | (Ingredient.category.ilike(like))
        )
    total_count = query.count()
    items = (
        query.order_by(Ingredient.risk_value.desc(), Ingredient.name.asc())
        .offset(safe_offset)
        .limit(safe_limit)
        .all()
    )
    return {
        "success": True,
        "count": len(items),
        "total_count": total_count,
        "ingredients": [
            {
                "ingredient_id": i.ingredient_id,
                "name": i.name,
                "aliases": i.aliases,
                "risk_value": i.risk_value,
                "category": i.category,
                "source_reference": i.source_reference,
                "description": i.description,
            }
            for i in items
        ],
    }


@router.post("/ingredients")
def create_ingredient(
    payload: IngredientCreate,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    existing = db.query(Ingredient).filter(Ingredient.name.ilike(payload.name.strip())).first()
    if existing:
        raise HTTPException(status_code=409, detail="Ingredient with this name already exists.")
    item = Ingredient(
        name=payload.name.strip(),
        aliases=payload.aliases.strip(),
        risk_value=payload.risk_value,
        category=payload.category.strip(),
        source_reference=payload.source_reference.strip(),
        description=payload.description.strip(),
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    invalidate_kb_cache()
    return {"success": True, "ingredient_id": item.ingredient_id, "name": item.name}


@router.put("/ingredients/{ingredient_id}")
def update_ingredient(
    ingredient_id: int,
    payload: IngredientUpdate,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    item = db.query(Ingredient).filter(Ingredient.ingredient_id == ingredient_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Ingredient not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(item, field, val)
    db.commit()
    db.refresh(item)
    invalidate_kb_cache()
    return {"success": True, "ingredient_id": item.ingredient_id}


@router.delete("/ingredients/{ingredient_id}")
def delete_ingredient(
    ingredient_id: int,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    item = db.query(Ingredient).filter(Ingredient.ingredient_id == ingredient_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Ingredient not found.")
    db.delete(item)
    db.commit()
    invalidate_kb_cache()
    return {"success": True}
