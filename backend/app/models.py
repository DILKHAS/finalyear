from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    Float,
    Boolean,
    DateTime,
    ForeignKey,
)
from sqlalchemy.orm import relationship
from .database import Base


class User(Base):
    """Authentication table supporting Consumer ('user') and Reference Manager ('admin') roles."""
    __tablename__ = "users"

    user_id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(150), nullable=False)
    username = Column(String(100), nullable=True, unique=True, index=True)
    email = Column(String(255), nullable=False, unique=True, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), nullable=False, default="user")  # 'user' | 'admin'
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    analyses = relationship("AnalysisResult", back_populates="user")


class Product(Base):
    """Table 4.1: Product table storing basic product metadata."""
    __tablename__ = "products"

    product_id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    brand = Column(String(255), nullable=False, default="Unknown")
    product_url = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    reviews = relationship("Review", back_populates="product", cascade="all, delete-orphan")
    product_ingredients = relationship("ProductIngredient", back_populates="product", cascade="all, delete-orphan")
    analyses = relationship("AnalysisResult", back_populates="product", cascade="all, delete-orphan")


class Review(Base):
    """Table 4.2: Review table storing consumer reviews and classifier outputs."""
    __tablename__ = "reviews"

    review_id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.product_id"), nullable=False)
    review_text = Column(Text, nullable=False)
    rating = Column(Float, nullable=True, default=5.0)
    verified_purchase = Column(Boolean, default=True)
    specificity = Column(Float, default=0.5)
    helpfulness = Column(Float, default=0.5)
    reviewer_history = Column(Float, default=0.5)
    originality = Column(Float, default=1.0)
    authenticity_prob = Column(Float, default=0.5)
    credibility_score = Column(Float, default=50.0)
    suspicious_flag = Column(Boolean, default=False)

    product = relationship("Product", back_populates="reviews")


class Ingredient(Base):
    """Table 4.3: Ingredient knowledge base table with normalized names & risk tiers."""
    __tablename__ = "ingredients"

    ingredient_id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False, unique=True, index=True)
    aliases = Column(Text, nullable=True, default="")
    risk_value = Column(Float, nullable=False, default=0.0)  # 0.0, 0.3, 0.7, 1.0
    category = Column(String(150), nullable=True, default="Cosmetic Ingredient")
    source_reference = Column(Text, nullable=False, default="EU CosIng")
    description = Column(Text, nullable=True, default="")

    product_links = relationship("ProductIngredient", back_populates="ingredient")


class ProductIngredient(Base):
    """Associative table linking a Product to its extracted/matched Ingredients."""
    __tablename__ = "product_ingredients"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.product_id"), nullable=False)
    ingredient_id = Column(Integer, ForeignKey("ingredients.ingredient_id"), nullable=True)
    raw_token = Column(String(255), nullable=False)
    matched = Column(Boolean, default=False)

    product = relationship("Product", back_populates="product_ingredients")
    ingredient = relationship("Ingredient", back_populates="product_links")


class AnalysisResult(Base):
    """Table 4.4: Analysis Result table storing RTS, ISS, PTS, status & recommendation."""
    __tablename__ = "analysis_results"

    analysis_id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.product_id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.user_id"), nullable=True)
    review_score = Column(Float, nullable=True)
    auth_score = Column(Float, nullable=True)
    ingredient_score = Column(Float, nullable=True)
    product_trust_score = Column(Float, nullable=True)
    review_weight = Column(Float, nullable=False, default=0.30)
    ingredient_weight = Column(Float, nullable=False, default=0.70)
    coverage = Column(Float, nullable=False, default=0.0)
    status = Column(String(50), nullable=False, default="Complete")
    recommendation = Column(String(80), nullable=False)
    critical_flagged = Column(Boolean, default=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    product = relationship("Product", back_populates="analyses")
    user = relationship("User", back_populates="analyses")
    details = relationship("AnalysisDetail", back_populates="analysis", cascade="all, delete-orphan")


class AnalysisDetail(Base):
    """Fig. 4.10: Analysis Detail table storing XAI SHAP & evidence explanations."""
    __tablename__ = "analysis_details"

    detail_id = Column(Integer, primary_key=True, index=True)
    analysis_id = Column(Integer, ForeignKey("analysis_results.analysis_id"), nullable=False)
    branch = Column(String(50), nullable=False)
    factor_name = Column(String(255), nullable=False)
    contribution = Column(Float, nullable=False, default=0.0)
    explanation = Column(Text, nullable=False)

    analysis = relationship("AnalysisResult", back_populates="details")


class MercuryAlertProduct(Base):
    """Regulatory Watchlist of laboratory-confirmed mercury-contaminated cosmetic products."""
    __tablename__ = "mercury_alerts"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False, unique=True, index=True)
    brand = Column(String(150), nullable=False, default="Unknown")
    aliases = Column(Text, nullable=True, default="")
    exact_only = Column(Boolean, default=False)
    image_url = Column(String(500), nullable=True)
    source_reference = Column(String(255), nullable=False, default="Health Authorities & Accredited Laboratories")
    risk_note = Column(Text, nullable=False, default="Flagged for undeclared mercury contamination in tested samples.")
