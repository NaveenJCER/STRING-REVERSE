from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr
from sqlmodel import Session, select

from app.core.database import get_session
from app.core.security import create_access_token, get_password_hash, verify_password
from app.models import RoleEnum, User


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")
router = APIRouter(prefix="/auth", tags=["auth"])


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class UserCreate(BaseModel):
    email: EmailStr
    password: str
    full_name: str
    role: Optional[RoleEnum] = None


class UserRead(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    role: RoleEnum

    class Config:
        from_attributes = True


def get_current_user(session: Session = Depends(get_session), token: str = Depends(oauth2_scheme)) -> User:
    from app.core.security import decode_token

    try:
        payload = decode_token(token)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Could not validate credentials")

    email = payload.get("sub")
    if not email:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload")

    user: Optional[User] = session.exec(select(User).where(User.email == email)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return user


def require_role(required_role: RoleEnum):
    def role_dependency(user: User = Depends(get_current_user)) -> User:
        if user.role != required_role:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return user

    return role_dependency


@router.post("/register", response_model=UserRead)
def register(user_in: UserCreate, session: Session = Depends(get_session), current_user: Optional[User] = Depends(lambda: None)):
    existing = session.exec(select(User).where(User.email == user_in.email)).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    total_users = session.exec(select(User)).all()
    role_to_set = user_in.role if user_in.role else RoleEnum.staff
    # Allow first ever user to set admin role
    if not total_users and user_in.role == RoleEnum.admin:
        role_to_set = RoleEnum.admin
    # If not first user, only admins can assign roles (enforced by dependency)
    if total_users and user_in.role is not None:
        if current_user is None or current_user.role != RoleEnum.admin:
            raise HTTPException(status_code=403, detail="Only admins can assign roles")

    user = User(
        email=user_in.email,
        hashed_password=get_password_hash(user_in.password),
        full_name=user_in.full_name,
        role=role_to_set,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


@router.post("/login", response_model=Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), session: Session = Depends(get_session)):
    user = session.exec(select(User).where(User.email == form_data.username)).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password")

    expires_minutes = 60 * 24
    access_token = create_access_token(
        subject=user.email,
        claims={"role": user.role, "user_id": user.id},
        expires_minutes=expires_minutes,
    )
    return Token(access_token=access_token, token_type="bearer", expires_in=expires_minutes * 60)


@router.get("/me", response_model=UserRead)
def me(current_user: User = Depends(get_current_user)):
    return current_user
