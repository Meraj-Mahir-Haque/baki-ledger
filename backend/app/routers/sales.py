import secrets
import uuid
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from app.deps import CurrentUser, DbSession
from app.models import CreditLedgerEntry, Customer, Product, Sale, SaleItem
from app.routers.customers import compute_customer_due, signed_ledger_expr
from app.schemas import DashboardSummaryOut, SaleCreate, SaleOut

router = APIRouter(prefix="/api/v1", tags=["sales"])


@router.post("/sales", response_model=SaleOut, status_code=status.HTTP_201_CREATED)
def create_sale(
    payload: SaleCreate,
    current_user: CurrentUser,
    db: DbSession,
):
    seen_ids = [item.product_id for item in payload.items]
    if len(seen_ids) != len(set(seen_ids)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Combine duplicate products into a single line item.",
        )

    clean_key = payload.idempotency_key.strip() if payload.idempotency_key else None
    if clean_key:
        existing_sale = db.scalar(
            select(Sale)
            .options(selectinload(Sale.items))
            .where(
                Sale.shop_id == current_user.shop_id,
                Sale.idempotency_key == clean_key,
            )
        )
        if existing_sale:
            return existing_sale

    total_amount = Decimal("0.00")
    sale_items_data: list[tuple[uuid.UUID, int, Decimal]] = []

    for item in payload.items:
        # Real SQL optimistic lock: updates only when shop_id, version, and stock match.
        stmt = (
            update(Product)
            .where(
                Product.id == item.product_id,
                Product.shop_id == current_user.shop_id,
                Product.version == item.expected_version,
                Product.stock_qty >= item.qty,
            )
            .values(
                stock_qty=Product.stock_qty - item.qty,
                version=Product.version + 1,
            )
            .returning(Product)
        )
        updated_product = db.execute(stmt).scalar_one_or_none()
        if updated_product is None:
            db.rollback()
            existing_product = db.scalar(
                select(Product).where(
                    Product.id == item.product_id,
                    Product.shop_id == current_user.shop_id,
                )
            )
            if not existing_product:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Product {item.product_id} not found.",
                )
            if existing_product.version != item.expected_version:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"Version mismatch on {existing_product.name} "
                        f"(expected v{item.expected_version}, server is at v{existing_product.version}). "
                        "Refresh stock and retry."
                    ),
                )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Insufficient stock for {existing_product.name} "
                    f"({existing_product.stock_qty} left)."
                ),
            )

        total_amount += updated_product.unit_price * item.qty
        sale_items_data.append(
            (updated_product.id, item.qty, updated_product.unit_price)
        )

    if payload.paid_amount > total_amount:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"paid_amount ({payload.paid_amount}) exceeds total ({total_amount}).",
        )

    due_added = total_amount - payload.paid_amount
    if due_added > 0 and payload.customer_id is None:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select a customer to record baki (credit due).",
        )

    customer: Customer | None = None
    if payload.customer_id is not None:
        customer_stmt = select(Customer).where(
            Customer.id == payload.customer_id,
            Customer.shop_id == current_user.shop_id,
        )
        if due_added > 0:
            customer_stmt = customer_stmt.with_for_update()
        customer = db.scalar(customer_stmt)
        if not customer:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Customer not found.",
            )
        if due_added > 0:
            current_due = compute_customer_due(db, current_user.shop_id, customer.id)
            if current_due + due_added > customer.credit_limit:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"Credit limit exceeded for {customer.name} "
                        f"(limit {customer.credit_limit}, current due {current_due}, adding {due_added})."
                    ),
                )

    if due_added == 0:
        sale_status = "PAID"
    elif payload.paid_amount == 0:
        sale_status = "DUE"
    else:
        sale_status = "PARTIAL"

    stamp = datetime.now(timezone.utc).strftime("%y%m%d")
    invoice_no = f"INV-{stamp}-{secrets.token_hex(3).upper()}"

    sale = Sale(
        shop_id=current_user.shop_id,
        customer_id=customer.id if customer else None,
        created_by=current_user.id,
        invoice_no=invoice_no,
        total_amount=total_amount,
        paid_amount=payload.paid_amount,
        status=sale_status,
        idempotency_key=clean_key,
    )
    db.add(sale)
    db.flush()

    for prod_id, qty, unit_price in sale_items_data:
        db.add(
            SaleItem(
                sale_id=sale.id,
                product_id=prod_id,
                qty=qty,
                unit_price_snapshot=unit_price,
            )
        )

    if due_added > 0 and customer is not None:
        db.add(
            CreditLedgerEntry(
                shop_id=current_user.shop_id,
                customer_id=customer.id,
                sale_id=sale.id,
                entry_type="CREDIT_ADDED",
                amount=due_added,
                note=f"Credit sale {invoice_no}",
                created_by=current_user.id,
            )
        )

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if clean_key:
            existing_sale = db.scalar(
                select(Sale)
                .options(selectinload(Sale.items))
                .where(
                    Sale.shop_id == current_user.shop_id,
                    Sale.idempotency_key == clean_key,
                )
            )
            if existing_sale:
                return existing_sale
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Sale conflict. Please retry.",
        )

    return db.scalar(
        select(Sale).options(selectinload(Sale.items)).where(Sale.id == sale.id)
    )


@router.get("/sales/{sale_id}", response_model=SaleOut)
def get_sale(
    sale_id: uuid.UUID,
    current_user: CurrentUser,
    db: DbSession,
):
    sale = db.scalar(
        select(Sale)
        .options(selectinload(Sale.items))
        .where(
            Sale.id == sale_id,
            Sale.shop_id == current_user.shop_id,
        )
    )
    if not sale:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sale not found.",
        )
    return sale


@router.get("/dashboard/summary", response_model=DashboardSummaryOut, tags=["dashboard"])
def dashboard_summary(current_user: CurrentUser, db: DbSession):
    today_start = datetime.now(timezone.utc).replace(
        hour=0, minute=0, second=0, microsecond=0
    )

    today_sales, today_cash = db.execute(
        select(
            func.coalesce(func.sum(Sale.total_amount), Decimal("0.00")),
            func.coalesce(func.sum(Sale.paid_amount), Decimal("0.00")),
        ).where(
            Sale.shop_id == current_user.shop_id,
            Sale.created_at >= today_start,
        )
    ).one()

    total_receivable = db.scalar(
        select(func.coalesce(func.sum(signed_ledger_expr()), Decimal("0.00"))).where(
            CreditLedgerEntry.shop_id == current_user.shop_id
        )
    ) or Decimal("0.00")

    low_stock_count = db.scalar(
        select(func.count(Product.id)).where(
            Product.shop_id == current_user.shop_id,
            Product.stock_qty <= Product.low_stock_threshold,
        )
    ) or 0

    due_subq = (
        select(
            CreditLedgerEntry.customer_id,
            func.sum(signed_ledger_expr()).label("bal"),
        )
        .where(CreditLedgerEntry.shop_id == current_user.shop_id)
        .group_by(CreditLedgerEntry.customer_id)
        .having(func.sum(signed_ledger_expr()) > 0)
        .subquery()
    )
    overdue_count = db.scalar(select(func.count()).select_from(due_subq)) or 0

    return DashboardSummaryOut(
        today_sales_bdt=today_sales,
        today_cash_bdt=today_cash,
        total_receivable_bdt=total_receivable,
        low_stock_count=low_stock_count,
        overdue_customers_count=overdue_count,
    )
