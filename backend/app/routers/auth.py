from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..schemas import LoginRequest, RegisterRequest
from ..services.auth_service import (
    hash_password,
    verify_password,
    create_access_token,
    get_current_user,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    identifier = payload.email.strip().lower()
    user = (
        db.query(User)
        .filter((User.email == identifier) | (User.username == identifier))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid username/email or password.")
    token = create_access_token(user)
    return {
        "success": True,
        "access_token": token,
        "user": {
            "user_id": user.user_id,
            "full_name": user.full_name,
            "username": user.username,
            "email": user.email,
            "role": user.role,
        },
    }


@router.post("/register")
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    base_username = email.split("@", 1)[0]
    candidate = base_username
    suffix = 1
    while db.query(User).filter(User.username == candidate).first() is not None:
        candidate = f"{base_username}{suffix}"
        suffix += 1
    user = User(
        full_name=payload.full_name.strip(),
        username=candidate,
        email=email,
        password_hash=hash_password(payload.password),
        role="user",  # Self-registration always creates consumer 'user' role
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user)
    return {
        "success": True,
        "access_token": token,
        "user": {
            "user_id": user.user_id,
            "full_name": user.full_name,
            "username": user.username,
            "email": user.email,
            "role": user.role,
        },
    }


@router.get("/me")
def me(current_user: User = Depends(get_current_user)):
    return {
        "success": True,
        "user": {
            "user_id": current_user.user_id,
            "full_name": current_user.full_name,
            "username": current_user.username,
            "email": current_user.email,
            "role": current_user.role,
        },
    }
