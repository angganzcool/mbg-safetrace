from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Alert, Batch, Report, Rule, SPPG
from ..schemas import AlertOut, AlertUpdate, RuleOut, RuleUpdate
from ..services.security import require_roles

router = APIRouter(prefix="/v1", tags=["Alerts, Dashboard & Rules"])


def _serialize_alert(a: Alert, sppg_map: dict[str, str]) -> AlertOut:
    return AlertOut(
        id=a.id,
        kind=a.kind,
        rule_id=a.rule_id,
        sppg_id=a.sppg_id,
        batch_id=a.batch_id,
        severity=a.severity,
        title=a.title,
        detail=a.detail or {},
        status=a.status,
        created_at=a.created_at,
        resolved_at=a.resolved_at,
        sppg_name=sppg_map.get(a.sppg_id) if a.sppg_id else None,
    )


@router.get("/alerts", response_model=list[AlertOut])
def list_alerts(
    sppg_id: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(Alert)
    if sppg_id:
        q = q.filter(Alert.sppg_id == sppg_id)
    if status:
        q = q.filter(Alert.status == status)
    alerts = q.order_by(Alert.created_at.desc()).limit(100).all()
    sppg_map = {s.id: s.name for s in db.query(SPPG).all()}
    return [_serialize_alert(a, sppg_map) for a in alerts]


@router.patch("/alerts/{alert_id}", response_model=AlertOut)
def update_alert(
    alert_id: str,
    payload: AlertUpdate,
    db: Session = Depends(get_db),
    _user=Depends(require_roles("supervisor", "sppg_manager", "admin")),
):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert tidak ditemukan")
    alert.status = payload.status
    if payload.status in ("resolved", "false_alarm"):
        alert.resolved_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(alert)
    sppg_map = {s.id: s.name for s in db.query(SPPG).all()}
    return _serialize_alert(alert, sppg_map)


@router.get("/dashboard/overview")
def dashboard_overview(db: Session = Depends(get_db)):
    sppgs = db.query(SPPG).filter(SPPG.active.is_(True)).all()
    batches = db.query(Batch).all()
    alerts = db.query(Alert).all()
    reports = db.query(Report).all()

    open_alerts = [a for a in alerts if a.status in ("open", "acknowledged", "investigating")]
    flagged_batches = [b for b in batches if b.risk_flag]

    per_sppg = []
    for s in sppgs:
        s_batches = [b for b in batches if b.sppg_id == s.id]
        s_flagged = [b for b in s_batches if b.risk_flag]
        s_open_alerts = [a for a in open_alerts if a.sppg_id == s.id]
        s_reports = [r for r in reports if r.sppg_id == s.id]
        compliance = (
            round((len(s_batches) - len(s_flagged)) / len(s_batches) * 100, 1)
            if s_batches
            else 100.0
        )
        per_sppg.append(
            {
                "id": s.id,
                "code": s.code,
                "name": s.name,
                "regency": s.regency,
                "total_batches": len(s_batches),
                "flagged_batches": len(s_flagged),
                "open_alerts": len(s_open_alerts),
                "total_reports": len(s_reports),
                "compliance_pct": compliance,
            }
        )

    return {
        "total_sppg": len(sppgs),
        "total_batches": len(batches),
        "flagged_batches": len(flagged_batches),
        "open_alerts": len(open_alerts),
        "total_reports": len(reports),
        "sppg_summary": per_sppg,
    }


@router.get("/dashboard/sppg/{sppg_id}")
def dashboard_sppg(sppg_id: str, db: Session = Depends(get_db)):
    sppg = db.query(SPPG).filter(SPPG.id == sppg_id).first()
    if not sppg:
        raise HTTPException(status_code=404, detail="SPPG tidak ditemukan")
    batches = db.query(Batch).filter(Batch.sppg_id == sppg_id).all()
    flagged = [b for b in batches if b.risk_flag]
    open_alerts = (
        db.query(Alert)
        .filter(
            Alert.sppg_id == sppg_id,
            Alert.status.in_(["open", "acknowledged", "investigating"]),
        )
        .count()
    )
    reports = db.query(Report).filter(Report.sppg_id == sppg_id).count()
    compliance = (
        round((len(batches) - len(flagged)) / len(batches) * 100, 1)
        if batches
        else 100.0
    )
    return {
        "sppg": {"id": sppg.id, "code": sppg.code, "name": sppg.name},
        "total_batches": len(batches),
        "flagged_batches": len(flagged),
        "open_alerts": open_alerts,
        "total_reports": reports,
        "compliance_pct": compliance,
    }


@router.get("/rules", response_model=list[RuleOut])
def list_rules(db: Session = Depends(get_db)):
    return db.query(Rule).order_by(Rule.code).all()


@router.put("/rules/{code}", response_model=RuleOut)
def update_rule(
    code: str,
    payload: RuleUpdate,
    db: Session = Depends(get_db),
    _user=Depends(require_roles("admin")),
):
    rule = db.query(Rule).filter(Rule.code == code).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Aturan tidak ditemukan")
    if payload.description is not None:
        rule.description = payload.description
    if payload.params is not None:
        rule.params = payload.params
    if payload.severity is not None:
        rule.severity = payload.severity
    if payload.enabled is not None:
        rule.enabled = payload.enabled
    rule.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(rule)
    return rule
