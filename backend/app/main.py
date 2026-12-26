from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, hash_password, verify_password
from app.deps import CurrentUser, DbSession
from app.models import Shop, User
from app.routers import customers, products, sales
from app.schemas import LoginRequest, RegisterShopRequest, TokenResponse, UserOut

app = FastAPI(
    title="Baki Ledger API",
    version="0.2.0",
    description="Multi-tenant inventory and append-only credit-ledger (Baki Khata) API.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _to_user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        shop_id=user.shop_id,
        shop_name=user.shop.name,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
    )


def _authenticate(db: Session, email: str, password: str) -> User:
    normalized = email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized))
    if not user or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


@app.get("/health", tags=["system"])
def health_check(db: DbSession):
    db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}


@app.post(
    "/api/v1/auth/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["auth"],
)
def register_shop(payload: RegisterShopRequest, db: DbSession):
    normalized_email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    shop = Shop(name=payload.shop_name.strip())
    db.add(shop)
    db.flush()

    user = User(
        shop_id=shop.id,
        full_name=payload.full_name.strip(),
        email=normalized_email,
        password_hash=hash_password(payload.password),
        role="OWNER",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(str(user.id), str(user.shop_id), user.role)
    return TokenResponse(access_token=token, user=_to_user_out(user))


@app.post("/api/v1/auth/login", response_model=TokenResponse, tags=["auth"])
def login_json(payload: LoginRequest, db: DbSession):
    user = _authenticate(db, payload.email, payload.password)
    token = create_access_token(str(user.id), str(user.shop_id), user.role)
    return TokenResponse(access_token=token, user=_to_user_out(user))


@app.post("/api/v1/auth/token", tags=["auth"])
def login_swagger_form(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: DbSession,
):
    """OAuth2 form endpoint so Swagger UI's Authorize button works natively."""
    user = _authenticate(db, form_data.username, form_data.password)
    token = create_access_token(str(user.id), str(user.shop_id), user.role)
    return {"access_token": token, "token_type": "bearer"}


@app.get("/api/v1/auth/me", response_model=UserOut, tags=["auth"])
def read_me(current_user: CurrentUser):
    return _to_user_out(current_user)


app.include_router(products.router)
app.include_router(customers.router)
app.include_router(sales.router)
