import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from sqlalchemy import inspect, text

from .database import Base, engine, SessionLocal
from .models import Ingredient, User, MercuryAlertProduct
from .data.seed_ingredients import load_expanded_seed_ingredients
from .data.mercury_products import get_mercury_watchlist_with_images
from .routers import analyze, admin, auth
from .services.review_service import review_engine
from .services.auth_service import hash_password
from .services.ingredient_service import invalidate_kb_cache


def ensure_schema():
    """Create all tables cleanly; recreate if old prototype DB lacks auth/username columns."""
    insp = inspect(engine)
    if insp.has_table("analysis_results"):
        cols = {c["name"] for c in insp.get_columns("analysis_results")}
        if "user_id" not in cols or not insp.has_table("users"):
            Base.metadata.drop_all(bind=engine)
    if insp.has_table("users"):
        ucols = {c["name"] for c in insp.get_columns("users")}
        if "username" not in ucols:
            Base.metadata.drop_all(bind=engine)
    if insp.has_table("mercury_alerts"):
        mcols = {c["name"] for c in insp.get_columns("mercury_alerts")}
        if "image_url" not in mcols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE mercury_alerts ADD COLUMN image_url VARCHAR(500)"))
    Base.metadata.create_all(bind=engine)


def seed_database():
    db = SessionLocal()
    try:
        expanded = load_expanded_seed_ingredients()
        existing_count = db.query(Ingredient).count()
        if existing_count < len(expanded):
            existing_names = {n.lower() for (n,) in db.query(Ingredient.name).all()}
            to_insert = []
            for row in expanded:
                nm = (row.get("name") or "").strip()
                if nm and nm.lower() not in existing_names:
                    existing_names.add(nm.lower())
                    to_insert.append(row)
            if to_insert:
                # Chunk inserts cleanly for both SQLite and PostgreSQL
                chunk_size = 2000
                for i in range(0, len(to_insert), chunk_size):
                    db.bulk_insert_mappings(Ingredient, to_insert[i : i + chunk_size])
                db.commit()
                invalidate_kb_cache()

        # Seed & sync Mercury Watchlist Products (85 regulatory-flagged cosmetics + photos)
        watchlist_rows = get_mercury_watchlist_with_images()
        existing_merc = {m.name.lower(): m for m in db.query(MercuryAlertProduct).all()}
        changed_merc = False
        for mrow in watchlist_rows:
            ex = existing_merc.get(mrow["name"].lower())
            if ex is None:
                db.add(MercuryAlertProduct(**mrow))
                changed_merc = True
            elif mrow.get("image_url") and ex.image_url != mrow["image_url"]:
                ex.image_url = mrow["image_url"]
                changed_merc = True
        if changed_merc:
            db.commit()

        # Seed default User & Admin accounts (matching Use Case Diagram Fig. 4.7)
        if db.query(User).filter(User.email == "user@trustlens.ai").first() is None:
            db.add(User(
                full_name="Consumer Demo User",
                username="user",
                email="user@trustlens.ai",
                password_hash=hash_password("user123"),
                role="user",
            ))
        if db.query(User).filter(User.email == "admin@trustlens.ai").first() is None:
            db.add(User(
                full_name="System Reference Admin",
                username="admin",
                email="admin@trustlens.ai",
                password_hash=hash_password("admin123"),
                role="admin",
            ))
        if db.query(User).filter(User.username == "dilkhas").first() is None:
            db.add(User(
                full_name="Dilkhas Basheer",
                username="dilkhas",
                email="dilkhas@trustlens.ai",
                password_hash=hash_password("dilkhas123"),
                role="admin",
            ))
        db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_schema()
    seed_database()
    yield


app = FastAPI(
    title="TrustLens AI API",
    description="Explainable AI-Based Consumer Trust and Product Safety Analysis Platform (Phase II)",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(analyze.router)
app.include_router(admin.router)


@app.get("/api/health")
def health_check():
    return {
        "status": "online",
        "service": "TrustLens AI FastAPI Backend",
        "bert_backend": review_engine.bert_backend,
        "classifier_f1": review_engine.eval_metrics.get("f1_score"),
    }


# Serve built React Mobile App PWA when available
FRONTEND_DIST = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist")
)
if os.path.isdir(FRONTEND_DIST):
    assets_dir = os.path.join(FRONTEND_DIST, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_react_spa(full_path: str):
        candidate = os.path.join(FRONTEND_DIST, full_path)
        if full_path and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(FRONTEND_DIST, "index.html"))
