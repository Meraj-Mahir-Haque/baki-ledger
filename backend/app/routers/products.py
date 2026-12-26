import uuid

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError

from app.deps import CurrentUser, DbSession
from app.models import Product
from app.schemas import ProductCreate, ProductOut, ProductUpdate

router = APIRouter(prefix="/api/v1/products", tags=["products"])


@router.get("", response_model=list[ProductOut])
def list_products(
    current_user: CurrentUser,
    db: DbSession,
    search: str | None = Query(default=None),
    low_stock: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
):
    stmt = select(Product).where(Product.shop_id == current_user.shop_id)
    if search and search.strip():
        term = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Product.name.ilike(term),
                Product.sku.ilike(term),
                Product.barcode.ilike(term),
            )
        )
    if low_stock:
        stmt = stmt.where(Product.stock_qty <= Product.low_stock_threshold)

    stmt = stmt.order_by(Product.created_at.desc()).limit(limit)
    return list(db.scalars(stmt).all())


@router.post("", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    current_user: CurrentUser,
    db: DbSession,
):
    product = Product(
        shop_id=current_user.shop_id,
        name=payload.name,
        sku=payload.sku,
        barcode=payload.barcode,
        unit_price=payload.unit_price,
        stock_qty=payload.stock_qty,
        low_stock_threshold=payload.low_stock_threshold,
        version=1,
    )
    db.add(product)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A product with this SKU or barcode already exists in your shop.",
        )
    db.refresh(product)
    return product


@router.get("/by-barcode/{barcode}", response_model=ProductOut)
def get_product_by_barcode(
    barcode: str,
    current_user: CurrentUser,
    db: DbSession,
):
    product = db.scalar(
        select(Product).where(
            Product.shop_id == current_user.shop_id,
            Product.barcode == barcode.strip(),
        )
    )
    if not product:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found for this barcode.",
        )
    return product


@router.patch("/{product_id}", response_model=ProductOut)
def update_product(
    product_id: uuid.UUID,
    payload: ProductUpdate,
    current_user: CurrentUser,
    db: DbSession,
):
    values: dict = {"version": Product.version + 1}
    if payload.name is not None:
        values["name"] = payload.name.strip()
    if payload.sku is not None:
        values["sku"] = payload.sku.strip()
    if "barcode" in payload.model_fields_set:
        values["barcode"] = payload.barcode
    if payload.unit_price is not None:
        values["unit_price"] = payload.unit_price
    if payload.low_stock_threshold is not None:
        values["low_stock_threshold"] = payload.low_stock_threshold

    conditions = [
        Product.id == product_id,
        Product.shop_id == current_user.shop_id,
        Product.version == payload.expected_version,
    ]
    if payload.stock_delta is not None:
        values["stock_qty"] = Product.stock_qty + payload.stock_delta
        conditions.append(Product.stock_qty + payload.stock_delta >= 0)

    stmt = update(Product).where(*conditions).values(**values).returning(Product)
    try:
        updated = db.execute(stmt).scalar_one_or_none()
        if updated is None:
            db.rollback()
            existing = db.scalar(
                select(Product).where(
                    Product.id == product_id,
                    Product.shop_id == current_user.shop_id,
                )
            )
            if not existing:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Product not found.",
                )
            if existing.version != payload.expected_version:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"Version mismatch (expected v{payload.expected_version}, "
                        f"server is at v{existing.version}). Refresh and retry."
                    ),
                )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Stock cannot drop below 0.",
            )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="SKU or barcode already in use by another product in your shop.",
        )

    db.refresh(updated)
    return updated
