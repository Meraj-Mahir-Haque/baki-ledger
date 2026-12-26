import uuid
from decimal import Decimal

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.deps import CurrentUser, DbSession
from app.models import CreditLedgerEntry, Customer
from app.schemas import (
    CustomerCreate,
    CustomerLedgerOut,
    CustomerOut,
    LedgerEntryOut,
    RepaymentCreate,
)

router = APIRouter(prefix="/api/v1/customers", tags=["customers"])


def signed_ledger_expr():
    return case(
        (CreditLedgerEntry.entry_type == "REPAYMENT", -CreditLedgerEntry.amount),
        else_=CreditLedgerEntry.amount,
    )


def compute_customer_due(
    db: Session, shop_id: uuid.UUID, customer_id: uuid.UUID
) -> Decimal:
    total = db.scalar(
        select(func.coalesce(func.sum(signed_ledger_expr()), Decimal("0.00"))).where(
            CreditLedgerEntry.shop_id == shop_id,
            CreditLedgerEntry.customer_id == customer_id,
        )
    )
    return total if total is not None else Decimal("0.00")


def _customer_out(
    db: Session, shop_id: uuid.UUID, customer: Customer
) -> CustomerOut:
    due = compute_customer_due(db, shop_id, customer.id)
    last_payment = db.scalar(
        select(func.max(CreditLedgerEntry.created_at)).where(
            CreditLedgerEntry.shop_id == shop_id,
            CreditLedgerEntry.customer_id == customer.id,
            CreditLedgerEntry.entry_type == "REPAYMENT",
        )
    )
    return CustomerOut(
        id=customer.id,
        name=customer.name,
        phone=customer.phone,
        credit_limit=customer.credit_limit,
        current_due=due,
        last_payment_at=last_payment,
        created_at=customer.created_at,
    )


@router.get("", response_model=list[CustomerOut])
def list_customers(current_user: CurrentUser, db: DbSession):
    due_col = func.coalesce(func.sum(signed_ledger_expr()), Decimal("0.00")).label(
        "current_due"
    )
    last_pay_col = func.max(
        case(
            (CreditLedgerEntry.entry_type == "REPAYMENT", CreditLedgerEntry.created_at),
            else_=None,
        )
    ).label("last_payment_at")

    rows = db.execute(
        select(Customer, due_col, last_pay_col)
        .outerjoin(
            CreditLedgerEntry,
            (CreditLedgerEntry.customer_id == Customer.id)
            & (CreditLedgerEntry.shop_id == current_user.shop_id),
        )
        .where(Customer.shop_id == current_user.shop_id)
        .group_by(Customer.id)
        .order_by(Customer.created_at.desc())
    ).all()

    return [
        CustomerOut(
            id=cust.id,
            name=cust.name,
            phone=cust.phone,
            credit_limit=cust.credit_limit,
            current_due=current_due,
            last_payment_at=last_payment_at,
            created_at=cust.created_at,
        )
        for cust, current_due, last_payment_at in rows
    ]


@router.post("", response_model=CustomerOut, status_code=status.HTTP_201_CREATED)
def create_customer(
    payload: CustomerCreate,
    current_user: CurrentUser,
    db: DbSession,
):
    customer = Customer(
        shop_id=current_user.shop_id,
        name=payload.name,
        phone=payload.phone,
        credit_limit=payload.credit_limit,
    )
    db.add(customer)
    db.commit()
    db.refresh(customer)
    return CustomerOut(
        id=customer.id,
        name=customer.name,
        phone=customer.phone,
        credit_limit=customer.credit_limit,
        current_due=Decimal("0.00"),
        last_payment_at=None,
        created_at=customer.created_at,
    )


@router.get("/{customer_id}/ledger", response_model=CustomerLedgerOut)
def get_customer_ledger(
    customer_id: uuid.UUID,
    current_user: CurrentUser,
    db: DbSession,
):
    customer = db.scalar(
        select(Customer).where(
            Customer.id == customer_id,
            Customer.shop_id == current_user.shop_id,
        )
    )
    if not customer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer not found.",
        )

    entries = list(
        db.scalars(
            select(CreditLedgerEntry)
            .where(
                CreditLedgerEntry.shop_id == current_user.shop_id,
                CreditLedgerEntry.customer_id == customer.id,
            )
            .order_by(CreditLedgerEntry.created_at.desc())
        ).all()
    )
    return CustomerLedgerOut(
        customer=_customer_out(db, current_user.shop_id, customer),
        entries=[LedgerEntryOut.model_validate(e) for e in entries],
    )


@router.post(
    "/{customer_id}/repayments",
    response_model=LedgerEntryOut,
    status_code=status.HTTP_201_CREATED,
)
def record_repayment(
    customer_id: uuid.UUID,
    payload: RepaymentCreate,
    current_user: CurrentUser,
    db: DbSession,
):
    clean_key = payload.idempotency_key.strip() if payload.idempotency_key else None
    if clean_key:
        existing_entry = db.scalar(
            select(CreditLedgerEntry).where(
                CreditLedgerEntry.shop_id == current_user.shop_id,
                CreditLedgerEntry.idempotency_key == clean_key,
            )
        )
        if existing_entry:
            return existing_entry

    # Lock customer row to serialize concurrent repayments against due calculation.
    customer = db.scalar(
        select(Customer)
        .where(
            Customer.id == customer_id,
            Customer.shop_id == current_user.shop_id,
        )
        .with_for_update()
    )
    if not customer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer not found.",
        )

    current_due = compute_customer_due(db, current_user.shop_id, customer.id)
    if payload.amount > current_due:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Repayment amount ({payload.amount}) exceeds current due ({current_due}).",
        )

    entry = CreditLedgerEntry(
        shop_id=current_user.shop_id,
        customer_id=customer.id,
        entry_type="REPAYMENT",
        amount=payload.amount,
        note=payload.note.strip() if payload.note else "Cash repayment",
        idempotency_key=clean_key,
        created_by=current_user.id,
    )
    db.add(entry)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if clean_key:
            existing_entry = db.scalar(
                select(CreditLedgerEntry).where(
                    CreditLedgerEntry.shop_id == current_user.shop_id,
                    CreditLedgerEntry.idempotency_key == clean_key,
                )
            )
            if existing_entry:
                return existing_entry
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate repayment conflict.",
        )

    db.refresh(entry)
    return entry
