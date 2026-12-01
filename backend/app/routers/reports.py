import time
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import AuditLog, Batch, Report, ReportContact, ReportMedia, School, UserAccount
from ..schemas import ReportCreate, ReportOut
from ..services.rule_engine import evaluate_report_cluster
from ..services.security import decrypt_contact, encrypt_contact, require_roles

router = APIRouter(prefix="/v1", tags=["Public Reports"])

# Simple in-memory rate limiter per IP (e.g. max 15 reports per 10 minutes)
_rate_buckets: dict[str, list[float]] = defaultdict(list)


def _check_rate_limit(client_ip: str, limit: int = 15, window_sec: int = 600) -> None:
    now = time.time()
    recent = [t for t in _rate_buckets[client_ip] if now - t < window_sec]
    if len(recent) >= limit:
        raise HTTPException(
            status_code=429,
            detail="Terlalu banyak laporan dari perangkat ini. Coba lagi nanti.",
        )
    recent.append(now)
    _rate_buckets[client_ip] = recent


def _serialize_report(r: Report) -> ReportOut:
    return ReportOut(
        id=r.id,
        sppg_id=r.sppg_id,
        school_id=r.school_id,
        batch_id=r.batch_id,
        menu_note=r.menu_note,
        eaten_at=r.eaten_at,
        symptoms=r.symptoms or [],
        affected_est=r.affected_est,
        free_text=r.free_text,
        status=r.status,
        created_at=r.created_at,
        media_keys=[m.object_key for m in r.media],
    )


@router.get("/reports", response_model=list[ReportOut])
def list_reports(sppg_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(Report)
    if sppg_id:
        q = q.filter(Report.sppg_id == sppg_id)
    rows = q.order_by(Report.created_at.desc()).limit(100).all()
    return [_serialize_report(r) for r in rows]


@router.post("/reports", response_model=ReportOut, status_code=201)
def submit_report(
    payload: ReportCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else "unknown"
    _check_rate_limit(client_ip)

    sppg_id = payload.sppg_id
    if not sppg_id and payload.school_id:
        school = db.query(School).filter(School.id == payload.school_id).first()
        if school:
            sppg_id = school.sppg_id

    # Auto-match latest batch from that SPPG in the last 24h if not explicitly provided
    batch_id = payload.batch_id
    if not batch_id and sppg_id:
        cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
        latest_batch = (
            db.query(Batch)
            .filter(Batch.sppg_id == sppg_id, Batch.created_at >= cutoff)
            .order_by(Batch.created_at.desc())
            .first()
        )
        if latest_batch:
            batch_id = latest_batch.id

    report = Report(
        sppg_id=sppg_id,
        school_id=payload.school_id,
        batch_id=batch_id,
        menu_note=payload.menu_note,
        eaten_at=payload.eaten_at,
        symptoms=payload.symptoms,
        affected_est=payload.affected_est,
        free_text=payload.free_text,
        device_fp=payload.device_fp,
        status="new",
    )
    db.add(report)
    db.flush()

    if payload.contact and payload.consent_given:
        db.add(
            ReportContact(
                report_id=report.id,
                contact_enc=encrypt_contact(payload.contact),
                consent_at=datetime.now(timezone.utc),
            )
        )

    db.flush()
    evaluate_report_cluster(db, sppg_id)
    db.commit()
    db.refresh(report)
    return _serialize_report(report)


@router.post("/reports/{report_id}/media", status_code=201)
async def upload_report_media(
    report_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Laporan tidak ditemukan")

    upload_root = Path(settings.UPLOAD_DIR)
    upload_root.mkdir(parents=True, exist_ok=True)
    ext = Path(file.filename or "photo.jpg").suffix or ".jpg"
    object_key = f"reports/{report_id}_{uuid.uuid4().hex[:8]}{ext}"
    dest = upload_root / Path(object_key).name
    content = await file.read()
    dest.write_bytes(content)

    media = ReportMedia(
        report_id=report_id,
        object_key=f"/uploads/{dest.name}",
        kind="photo",
    )
    db.add(media)
    db.commit()
    return {"id": media.id, "object_key": media.object_key}


@router.get("/reports/{report_id}/contact")
def get_report_contact(
    report_id: str,
    db: Session = Depends(get_db),
    user: UserAccount = Depends(require_roles("supervisor", "admin", always_enforce=True)),
):
    contact = db.query(ReportContact).filter(ReportContact.report_id == report_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Kontak pelapor tidak tersedia")

    db.add(
        AuditLog(
            actor_id=user.id,
            action="VIEW_REPORT_CONTACT",
            entity="report_contact",
            entity_id=report_id,
            meta={"role": user.role},
        )
    )
    db.commit()

    return {
        "report_id": report_id,
        "contact": decrypt_contact(contact.contact_enc),
        "consent_at": contact.consent_at,
    }
