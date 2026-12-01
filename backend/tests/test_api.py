import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Use an isolated temporary SQLite database for tests
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_db.name}"

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c
    try:
        Path(_tmp_db.name).unlink(missing_ok=True)
    except OSError:
        pass


def test_health_and_seeded_data(client: TestClient):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    sppgs = client.get("/v1/sppg").json()
    assert len(sppgs) >= 2

    rules = client.get("/v1/rules").json()
    codes = {rule["code"] for rule in rules}
    assert {"MAX_COOK_TO_SERVE", "HOT_HOLD_TEMP", "REPORT_CLUSTER"}.issubset(codes)


def test_batch_lifecycle_hash_chain_and_temp_rule(client: TestClient):
    sppg_id = client.get("/v1/sppg").json()[0]["id"]
    menus = client.get("/v1/menu-items").json()
    hot_menu = next(m for m in menus if m["holding_type"] == "hot")

    # Create batch
    res = client.post(
        "/v1/batches",
        json={
            "sppg_id": sppg_id,
            "menu_item_id": hot_menu["id"],
            "menu_note": "Uji coba batch",
            "portions": 150,
        },
    )
    assert res.status_code == 201
    batch = res.json()
    batch_id = batch["id"]
    assert batch["qr_code"].startswith("MBG-")

    # Add COOKED event
    r1 = client.post(
        f"/v1/batches/{batch_id}/events",
        json={
            "event_type": "COOKED",
            "temperature_c": 75.0,
            "photo_key": "test/cooked.jpg",
            "note": "Matang sempurna",
        },
    )
    assert r1.status_code == 201
    b1 = r1.json()
    assert b1["chain_valid"] is True
    assert len(b1["events"]) == 1

    # Add PACKED event with temperature below HOT_HOLD_TEMP (60°C) -> triggers alert
    r2 = client.post(
        f"/v1/batches/{batch_id}/events",
        json={
            "event_type": "PACKED",
            "temperature_c": 52.0,
            "note": "Suhu turun",
        },
    )
    assert r2.status_code == 201
    b2 = r2.json()
    assert b2["chain_valid"] is True
    assert b2["risk_flag"] is True
    assert b2["events"][1]["prev_hash"] == b2["events"][0]["hash"]

    # QR PNG endpoint works
    qr_img = client.get(f"/v1/batches/{batch_id}/qr.png")
    assert qr_img.status_code == 200
    assert qr_img.headers["content-type"] == "image/png"


def test_public_reports_trigger_cluster_alert(client: TestClient):
    sppg_id = client.get("/v1/sppg").json()[0]["id"]

    # Submit 3 reports for the same SPPG -> should trigger REPORT_CLUSTER alert
    for i in range(3):
        res = client.post(
            "/v1/reports",
            json={
                "sppg_id": sppg_id,
                "menu_note": "Ayam teriyaki",
                "symptoms": ["mual", "sakit perut"],
                "affected_est": 2,
                "free_text": f"Keluhan siswa #{i+1}",
                "contact": "08123456789",
                "consent_given": True,
            },
        )
        assert res.status_code == 201

    alerts = client.get(f"/v1/alerts?sppg_id={sppg_id}").json()
    cluster_alerts = [a for a in alerts if a["kind"] == "report_cluster"]
    assert len(cluster_alerts) >= 1

    # Update alert status
    alert_id = cluster_alerts[0]["id"]
    patch_res = client.patch(
        f"/v1/alerts/{alert_id}",
        json={"status": "investigating"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "investigating"


def test_auth_login_and_batch_photo_upload(client: TestClient):
    login_res = client.post(
        "/v1/auth/login",
        json={"phone": "081200000000", "password": "admin123"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    assert login_res.json()["user"]["role"] == "admin"

    me_res = client.get("/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["role"] == "admin"

    batch_id = client.get("/v1/batches").json()[0]["id"]
    upload_res = client.post(
        f"/v1/batches/{batch_id}/events/media",
        files={"file": ("termometer.jpg", b"fake-jpeg-bytes", "image/jpeg")},
    )
    assert upload_res.status_code == 201
    assert upload_res.json()["photo_key"].startswith("/uploads/batch_")


def test_contact_decryption_audit_and_strict_rbac(client: TestClient, monkeypatch):
    from app.config import settings

    sppg_id = client.get("/v1/sppg").json()[0]["id"]
    rep = client.post(
        "/v1/reports",
        json={
            "sppg_id": sppg_id,
            "symptoms": ["mual"],
            "affected_est": 1,
            "contact": "081999888777",
            "consent_given": True,
        },
    ).json()
    report_id = rep["id"]

    # Unauthenticated access to reporter contact is always denied
    assert client.get(f"/v1/reports/{report_id}/contact").status_code == 401

    # Kitchen staff is forbidden (403)
    staff_token = client.post(
        "/v1/auth/login",
        json={"phone": "081200000001", "password": "demo123"},
    ).json()["access_token"]
    assert (
        client.get(
            f"/v1/reports/{report_id}/contact",
            headers={"Authorization": f"Bearer {staff_token}"},
        ).status_code
        == 403
    )

    # Supervisor can decrypt contact (and access is audited)
    sup_token = client.post(
        "/v1/auth/login",
        json={"phone": "081200000002", "password": "demo123"},
    ).json()["access_token"]
    ok = client.get(
        f"/v1/reports/{report_id}/contact",
        headers={"Authorization": f"Bearer {sup_token}"},
    )
    assert ok.status_code == 200
    assert ok.json()["contact"] == "081999888777"

    # When REQUIRE_AUTH=True, rule updates require admin role
    monkeypatch.setattr(settings, "REQUIRE_AUTH", True)
    assert client.put("/v1/rules/HOT_HOLD_TEMP", json={"enabled": True}).status_code == 401
    assert (
        client.put(
            "/v1/rules/HOT_HOLD_TEMP",
            json={"enabled": True},
            headers={"Authorization": f"Bearer {sup_token}"},
        ).status_code
        == 403
    )
    admin_token = client.post(
        "/v1/auth/login",
        json={"phone": "081200000000", "password": "admin123"},
    ).json()["access_token"]
    assert (
        client.put(
            "/v1/rules/HOT_HOLD_TEMP",
            json={"enabled": True},
            headers={"Authorization": f"Bearer {admin_token}"},
        ).status_code
        == 200
    )
