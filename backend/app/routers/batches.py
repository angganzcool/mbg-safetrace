import io
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Optional

import qrcode
from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import (
    AuditLog,
    Batch,
    BatchEvent,
    BatchSchool,
    Device,
    SPPG,
    TemperatureLog,
    UserAccount,
)
from ..schemas import (
    BatchCreate,
    BatchEventCreate,
    BatchEventOut,
    BatchOut,
    DeviceReadingCreate,
    TemperatureCreate,
    TemperatureLogOut,
)
from ..services.rule_engine import evaluate_batch_rules
from ..services.security import (
    compute_event_hash,
    get_current_user_optional,
    require_roles,
    verify_event_chain,
)

router = APIRouter(prefix="/v1", tags=["Batches & Temperatures"])


def _serialize_batch(batch: Batch) -> BatchOut:
    return BatchOut(
        id=batch.id,
        sppg_id=batch.sppg_id,
        menu_item_id=batch.menu_item_id,
        menu_note=batch.menu_note,
        portions=batch.portions,
        production_date=batch.production_date,
        qr_code=batch.qr_code,
        status=batch.status,
        risk_flag=batch.risk_flag,
        created_at=batch.created_at,
        sppg_name=batch.sppg.name if batch.sppg else None,
        menu_name=batch.menu_item.name if batch.menu_item else None,
        holding_type=batch.menu_item.holding_type if batch.menu_item else None,
        risk_level=batch.menu_item.risk_level if batch.menu_item else None,
        events=[BatchEventOut.model_validate(e) for e in batch.events],
        temperature_logs=[TemperatureLogOut.model_validate(t) for t in batch.temperature_logs],
        chain_valid=verify_event_chain(batch.events),
    )


@router.get("/batches", response_model=list[BatchOut])
def list_batches(
    sppg_id: Optional[str] = None,
    risk_only: bool = False,
    db: Session = Depends(get_db),
):
    q = db.query(Batch)
    if sppg_id:
        q = q.filter(Batch.sppg_id == sppg_id)
    if risk_only:
        q = q.filter(Batch.risk_flag.is_(True))
    batches = q.order_by(Batch.created_at.desc()).limit(100).all()
    return [_serialize_batch(b) for b in batches]


@router.post("/batches", response_model=BatchOut, status_code=201)
def create_batch(
    payload: BatchCreate,
    db: Session = Depends(get_db),
    user: Optional[UserAccount] = Depends(
        require_roles("kitchen_staff", "sppg_manager", "admin")
    ),
):
    sppg = db.query(SPPG).filter(SPPG.id == payload.sppg_id).first()
    if not sppg:
        raise HTTPException(status_code=404, detail="SPPG tidak ditemukan")

    short_code = sppg.code.replace("SPPG-", "")[:6]
    qr_code = f"MBG-{short_code}-{uuid.uuid4().hex[:6].upper()}"

    batch = Batch(
        sppg_id=payload.sppg_id,
        menu_item_id=payload.menu_item_id,
        menu_note=payload.menu_note,
        portions=payload.portions,
        production_date=payload.production_date or date.today(),
        qr_code=qr_code,
        status="open",
        created_by=user.id if user else None,
    )
    db.add(batch)
    db.flush()

    for s in payload.schools:
        db.add(BatchSchool(batch_id=batch.id, school_id=s.school_id, portions=s.portions))

    db.add(
        AuditLog(
            actor_id=user.id if user else None,
            action="CREATE_BATCH",
            entity="batch",
            entity_id=batch.id,
            meta={"qr_code": qr_code, "portions": payload.portions},
        )
    )
    db.commit()
    db.refresh(batch)
    return _serialize_batch(batch)


@router.get("/batches/qr/{qr_code}", response_model=BatchOut)
def get_batch_by_qr(qr_code: str, db: Session = Depends(get_db)):
    batch = db.query(Batch).filter(Batch.qr_code == qr_code).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch QR tidak ditemukan")
    return _serialize_batch(batch)


@router.get("/batches/{batch_id}", response_model=BatchOut)
def get_batch(batch_id: str, db: Session = Depends(get_db)):
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch tidak ditemukan")
    return _serialize_batch(batch)


@router.get("/batches/{batch_id}/qr.png")
def get_batch_qr_image(batch_id: str, db: Session = Depends(get_db)):
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch tidak ditemukan")
    img = qrcode.make(batch.qr_code)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png")


@router.post("/batches/{batch_id}/events/media", status_code=201)
async def upload_batch_event_photo(
    batch_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _user: Optional[UserAccount] = Depends(
        require_roles("kitchen_staff", "driver", "school_receiver", "sppg_manager", "admin")
    ),
):
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch tidak ditemukan")

    upload_root = Path(settings.UPLOAD_DIR)
    upload_root.mkdir(parents=True, exist_ok=True)
    ext = Path(file.filename or "evidence.jpg").suffix or ".jpg"
    filename = f"batch_{batch_id[:8]}_{uuid.uuid4().hex[:8]}{ext}"
    dest = upload_root / filename
    dest.write_bytes(await file.read())
    return {"photo_key": f"/uploads/{filename}"}


@router.post("/batches/{batch_id}/events", response_model=BatchOut, status_code=201)
def add_batch_event(
    batch_id: str,
    payload: BatchEventCreate,
    db: Session = Depends(get_db),
    user: Optional[UserAccount] = Depends(
        require_roles("kitchen_staff", "driver", "school_receiver", "sppg_manager", "admin")
    ),
):
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch tidak ditemukan")

    last_ev = (
        db.query(BatchEvent)
        .filter(BatchEvent.batch_id == batch_id)
        .order_by(BatchEvent.id.desc())
        .first()
    )
    prev_hash = last_ev.hash if last_ev else None
    now = datetime.now(timezone.utc)

    ev_hash = compute_event_hash(
        batch_id=batch.id,
        event_type=payload.event_type,
        server_time=now,
        temperature_c=payload.temperature_c,
        photo_key=payload.photo_key,
        note=payload.note,
        prev_hash=prev_hash,
    )

    ev = BatchEvent(
        batch_id=batch.id,
        event_type=payload.event_type,
        school_id=payload.school_id,
        actor_id=user.id if user else None,
        server_time=now,
        device_time=payload.device_time,
        temperature_c=payload.temperature_c,
        lat=payload.lat,
        lng=payload.lng,
        photo_key=payload.photo_key,
        note=payload.note,
        prev_hash=prev_hash,
        hash=ev_hash,
    )
    db.add(ev)

    if payload.temperature_c is not None:
        db.add(
            TemperatureLog(
                batch_id=batch.id,
                sppg_id=batch.sppg_id,
                recorded_at=now,
                temperature_c=payload.temperature_c,
                source="manual",
            )
        )

    # Update batch lifecycle status unless already flagged
    if not batch.risk_flag:
        if payload.event_type == "DISPATCHED":
            batch.status = "in_transit"
        elif payload.event_type == "SERVED":
            batch.status = "served"

    db.flush()
    evaluate_batch_rules(db, batch, ev)
    db.commit()
    db.refresh(batch)
    return _serialize_batch(batch)


@router.post("/batches/{batch_id}/temperatures", response_model=TemperatureLogOut, status_code=201)
def add_temperature_log(
    batch_id: str,
    payload: TemperatureCreate,
    db: Session = Depends(get_db),
):
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch tidak ditemukan")

    log = TemperatureLog(
        batch_id=batch.id,
        sppg_id=batch.sppg_id,
        recorded_at=payload.recorded_at or datetime.now(timezone.utc),
        temperature_c=payload.temperature_c,
        gas_ppm=payload.gas_ppm,
        source=payload.source,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


@router.post("/devices/{device_id}/readings", response_model=TemperatureLogOut, status_code=201)
def add_device_reading(
    device_id: str,
    payload: DeviceReadingCreate,
    db: Session = Depends(get_db),
):
    device = db.query(Device).filter(Device.id == device_id, Device.active.is_(True)).first()
    if not device:
        raise HTTPException(status_code=404, detail="Perangkat IoT tidak ditemukan")

    log = TemperatureLog(
        batch_id=payload.batch_id,
        device_id=device.id,
        sppg_id=device.sppg_id,
        recorded_at=datetime.now(timezone.utc),
        temperature_c=payload.temperature_c,
        gas_ppm=payload.gas_ppm,
        source="sensor",
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log
