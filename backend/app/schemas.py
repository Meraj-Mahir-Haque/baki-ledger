import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, Field, PlainSerializer, field_validator

# Keep exact Decimal math inside Python/PostgreSQL while serializing JSON numbers for the frontend.
MoneyOut = Annotated[
    Decimal,
    PlainSerializer(lambda v: float(v), return_type=float, when_used="json"),
]


class RegisterShopRequest(BaseModel):
    shop_name: str = Field(min_length=2, max_length=120)
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: uuid.UUID
    shop_id: uuid.UUID
    shop_name: str
    full_name: str
    email: EmailStr
    role: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    sku: str = Field(min_length=1, max_length=64)
    barcode: str | None = Field(default=None, max_length=64)
    unit_price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    stock_qty: int = Field(default=0, ge=0)
    low_stock_threshold: int = Field(default=5, ge=0)

    @field_validator("name", "sku")
    @classmethod
    def strip_required(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Field cannot be blank.")
        return clean

    @field_validator("barcode")
    @classmethod
    def normalize_barcode(cls, v: str | None) -> str | None:
        if v is None:
            return None
        clean = v.strip()
        return clean or None


class ProductUpdate(BaseModel):
    expected_version: int = Field(ge=1)
    name: str | None = Field(default=None, min_length=1, max_length=160)
    sku: str | None = Field(default=None, min_length=1, max_length=64)
    barcode: str | None = Field(default=None, max_length=64)
    unit_price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    stock_delta: int | None = None
    low_stock_threshold: int | None = Field(default=None, ge=0)

    @field_validator("barcode")
    @classmethod
    def normalize_barcode(cls, v: str | None) -> str | None:
        if v is None:
            return None
        clean = v.strip()
        return clean or None


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    sku: str
    barcode: str | None
    unit_price: MoneyOut
    stock_qty: int
    low_stock_threshold: int
    version: int
    created_at: datetime


class CustomerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=3, max_length=32)
    credit_limit: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)

    @field_validator("name", "phone")
    @classmethod
    def strip_required(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Field cannot be blank.")
        return clean


class CustomerOut(BaseModel):
    id: uuid.UUID
    name: str
    phone: str
    credit_limit: MoneyOut
    current_due: MoneyOut
    last_payment_at: datetime | None = None
    created_at: datetime


class LedgerEntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    customer_id: uuid.UUID
    sale_id: uuid.UUID | None
    entry_type: str
    amount: MoneyOut
    note: str | None
    created_at: datetime


class CustomerLedgerOut(BaseModel):
    customer: CustomerOut
    entries: list[LedgerEntryOut]


class RepaymentCreate(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    note: str | None = Field(default=None, max_length=300)
    idempotency_key: str | None = Field(default=None, max_length=128)


class SaleItemInput(BaseModel):
    product_id: uuid.UUID
    qty: int = Field(gt=0)
    expected_version: int = Field(ge=1)


class SaleCreate(BaseModel):
    items: list[SaleItemInput] = Field(min_length=1)
    customer_id: uuid.UUID | None = None
    paid_amount: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)
    idempotency_key: str | None = Field(default=None, max_length=128)


class SaleItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    qty: int
    unit_price_snapshot: MoneyOut


class SaleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    invoice_no: str
    customer_id: uuid.UUID | None
    total_amount: MoneyOut
    paid_amount: MoneyOut
    status: str
    created_at: datetime
    items: list[SaleItemOut]


class DashboardSummaryOut(BaseModel):
    today_sales_bdt: MoneyOut
    today_cash_bdt: MoneyOut
    total_receivable_bdt: MoneyOut
    low_stock_count: int
    overdue_customers_count: int
