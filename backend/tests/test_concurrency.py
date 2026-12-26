import threading
import uuid
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from sqlalchemy import delete

from app.db import SessionLocal
from app.main import app
from app.models import Sale, Shop


def _register_shop(client: TestClient, label: str) -> tuple[dict[str, str], str]:
    email = f"{label}-{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={
            "shop_name": f"Shop {label}",
            "full_name": f"Owner {label}",
            "email": email,
            "password": "StrongPassword123!",
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    return {"Authorization": f"Bearer {data['access_token']}"}, data["user"]["shop_id"]


def _cleanup_shops(shop_ids: list[str]) -> None:
    db = SessionLocal()
    try:
        uuids = [uuid.UUID(s) for s in shop_ids]
        # Delete sales first so sale_items ON DELETE RESTRICT does not block product cascade.
        db.execute(delete(Sale).where(Sale.shop_id.in_(uuids)))
        db.execute(delete(Shop).where(Shop.id.in_(uuids)))
        db.commit()
    finally:
        db.close()


def test_concurrent_checkout_prevents_double_sell():
    created_shops: list[str] = []
    client = TestClient(app)
    try:
        headers, shop_id = _register_shop(client, "lock")
        created_shops.append(shop_id)

        prod_res = client.post(
            "/api/v1/products",
            headers=headers,
            json={
                "name": "Last Bottle Soybean Oil",
                "sku": f"OIL-{uuid.uuid4().hex[:6]}",
                "unit_price": 350,
                "stock_qty": 1,
                "low_stock_threshold": 2,
            },
        )
        assert prod_res.status_code == 201, prod_res.text
        product = prod_res.json()

        barrier = threading.Barrier(2)

        def attempt_sale():
            with TestClient(app) as worker_client:
                barrier.wait()
                return worker_client.post(
                    "/api/v1/sales",
                    headers=headers,
                    json={
                        "items": [
                            {
                                "product_id": product["id"],
                                "qty": 1,
                                "expected_version": product["version"],
                            }
                        ],
                        "paid_amount": 350,
                    },
                )

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(attempt_sale)
            f2 = pool.submit(attempt_sale)
            statuses = sorted([f1.result().status_code, f2.result().status_code])

        assert statuses == [201, 409]

        products_after = client.get("/api/v1/products", headers=headers).json()
        assert len(products_after) == 1
        assert products_after[0]["stock_qty"] == 0
        assert products_after[0]["version"] == 2
    finally:
        _cleanup_shops(created_shops)


def test_multi_tenant_isolation_and_append_only_ledger():
    created_shops: list[str] = []
    client = TestClient(app)
    try:
        headers_a, shop_a = _register_shop(client, "a")
        headers_b, shop_b = _register_shop(client, "b")
        created_shops.extend([shop_a, shop_b])

        prod_a = client.post(
            "/api/v1/products",
            headers=headers_a,
            json={
                "name": "Miniket Rice 5kg",
                "sku": f"RICE-{uuid.uuid4().hex[:6]}",
                "unit_price": 400,
                "stock_qty": 5,
            },
        ).json()

        cust_a = client.post(
            "/api/v1/customers",
            headers=headers_a,
            json={"name": "Rahim Uddin", "phone": "01711-000000", "credit_limit": 2000},
        ).json()

        # Shop B cannot read or mutate Shop A's data.
        assert client.get("/api/v1/products", headers=headers_b).json() == []
        assert client.get(f"/api/v1/customers/{cust_a['id']}/ledger", headers=headers_b).status_code == 404

        # Partial credit sale: total 800, paid 300 -> 500 due.
        sale_res = client.post(
            "/api/v1/sales",
            headers=headers_a,
            json={
                "items": [{"product_id": prod_a["id"], "qty": 2, "expected_version": 1}],
                "customer_id": cust_a["id"],
                "paid_amount": 300,
            },
        )
        assert sale_res.status_code == 201, sale_res.text
        assert sale_res.json()["status"] == "PARTIAL"

        # Partial repayment of 200 -> 300 remaining due.
        rep_res = client.post(
            f"/api/v1/customers/{cust_a['id']}/repayments",
            headers=headers_a,
            json={"amount": 200, "note": "Cash partial"},
        )
        assert rep_res.status_code == 201, rep_res.text

        # Over-repayment rejected.
        over_res = client.post(
            f"/api/v1/customers/{cust_a['id']}/repayments",
            headers=headers_a,
            json={"amount": 350},
        )
        assert over_res.status_code == 400

        ledger = client.get(f"/api/v1/customers/{cust_a['id']}/ledger", headers=headers_a).json()
        assert ledger["customer"]["current_due"] == 300.0
        assert len(ledger["entries"]) == 2
    finally:
        _cleanup_shops(created_shops)
