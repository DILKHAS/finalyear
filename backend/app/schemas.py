from typing import List, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=3)


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2)
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=4)


class ReviewInput(BaseModel):
    review_text: str = Field(..., min_length=1)
    rating: float = Field(default=5.0, ge=1.0, le=5.0)
    verified_purchase: bool = True
    helpfulness: float = Field(default=0.6, ge=0.0, le=1.0)
    reviewer_history: float = Field(default=0.6, ge=0.0, le=1.0)


class AnalyzeRequest(BaseModel):
    product_name: str = Field(..., min_length=1)
    brand: str = "Unknown Brand"
    product_url: Optional[str] = None
    ingredients_text: Optional[str] = ""
    reviews: List[ReviewInput] = Field(default_factory=list)


class IngredientCreate(BaseModel):
    name: str = Field(..., min_length=1)
    aliases: str = ""
    risk_value: float = Field(..., ge=0.0, le=1.0)
    category: str = "Cosmetic Ingredient"
    source_reference: str = "EU CosIng"
    description: str = ""


class IngredientUpdate(BaseModel):
    name: Optional[str] = None
    aliases: Optional[str] = None
    risk_value: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    category: Optional[str] = None
    source_reference: Optional[str] = None
    description: Optional[str] = None
