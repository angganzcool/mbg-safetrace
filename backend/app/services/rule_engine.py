from datetime import datetime, timedelta, timezone
from typing import Optional
from sqlalchemy.orm import Session

from ..models import Alert, Batch, BatchEvent, MenuItem, Report, Rule, SPPG
from .notifier import dispatch_alert_notification


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _create_alert_if_new(
    db: Session,
    *,
    kind: str,
    rule: Optional[Rule],
    sppg_id: Optional[str],
    batch_id: Optional[str],
    severity: str,
    title: str,
    detail: dict,
) -> Optional[Alert]:
    # Avoid duplicate open alerts for the same rule & batch
    existing = (
        db.query(Alert)
        .filter(
            Alert.kind == kind,
            Alert.rule_id == (rule.id if rule else None),
            Alert.batch_id == batch_id,
            Alert.sppg_id == sppg_id,
            Alert.status.in_(["open", "acknowledged", "investigating"]),
        )
        .first()
    )
    if existing:
        return None

    alert = Alert(
        kind=kind,
        rule_id=rule.id if rule else None,
        sppg_id=sppg_id,
        batch_id=batch_id,
        severity=severity,
        title=title,
        detail=detail,
        status="open",
    )
    db.add(alert)
    sppg = db.query(SPPG).filter(SPPG.id == sppg_id).first() if sppg_id else None
    dispatch_alert_notification(alert, sppg.name if sppg else None)
    return alert


def evaluate_batch_rules(db: Session, batch: Batch, latest_event: Optional[BatchEvent] = None) -> list[Alert]:
    """Evaluate configurable food-safety rules against a batch and its events."""
    rules = {
        r.code: r
        for r in db.query(Rule).filter(Rule.enabled.is_(True)).all()
    }
    events = (
        db.query(BatchEvent)
        .filter(BatchEvent.batch_id == batch.id)
        .order_by(BatchEvent.id.asc())
        .all()
    )
    menu_item: Optional[MenuItem] = batch.menu_item
    holding_type = menu_item.holding_type if menu_item else "hot"
    risk_level = menu_item.risk_level if menu_item else 1

    created_alerts: list[Alert] = []
    cooked_ev = next((e for e in events if e.event_type == "COOKED"), None)
    served_ev = next((e for e in events if e.event_type == "SERVED"), None)
    packed_ev = next((e for e in events if e.event_type == "PACKED"), None)
    dispatched_ev = next((e for e in events if e.event_type == "DISPATCHED"), None)

    # 1. MAX_COOK_TO_SERVE: elapsed time from COOKED to SERVED (or now)
    if "MAX_COOK_TO_SERVE" in rules and cooked_ev:
        rule = rules["MAX_COOK_TO_SERVE"]
        base_hours = float(rule.params.get("max_hours", 4))
        # High-risk menus (e.g., santan/telur, risk_level=3) get tighter window
        max_hours = max(1.5, base_hours - 1.0) if risk_level >= 3 else base_hours
        end_time = _as_utc(served_ev.server_time) if served_ev else datetime.now(timezone.utc)
        elapsed_hours = (end_time - _as_utc(cooked_ev.server_time)).total_seconds() / 3600.0
        if elapsed_hours > max_hours:
            batch.risk_flag = True
            batch.status = "flagged"
            alert = _create_alert_if_new(
                db,
                kind="rule_violation",
                rule=rule,
                sppg_id=batch.sppg_id,
                batch_id=batch.id,
                severity=rule.severity,
                title=f"Jeda masak-ke-saji melebihi {max_hours:.1f} jam ({elapsed_hours:.1f} jam)",
                detail={
                    "rule_code": rule.code,
                    "qr_code": batch.qr_code,
                    "elapsed_hours": round(elapsed_hours, 2),
                    "limit_hours": max_hours,
                    "risk_level": risk_level,
                },
            )
            if alert:
                created_alerts.append(alert)

    # 2. Temperature rules on latest event (or any event with temperature)
    if latest_event and latest_event.temperature_c is not None:
        temp_c = float(latest_event.temperature_c)
        if holding_type == "hot" and "HOT_HOLD_TEMP" in rules:
            rule = rules["HOT_HOLD_TEMP"]
            min_c = float(rule.params.get("min_c", 60))
            if temp_c < min_c:
                batch.risk_flag = True
                alert = _create_alert_if_new(
                    db,
                    kind="rule_violation",
                    rule=rule,
                    sppg_id=batch.sppg_id,
                    batch_id=batch.id,
                    severity=rule.severity,
                    title=f"Suhu makanan panas di bawah batas ({temp_c:.1f}°C < {min_c:.1f}°C)",
                    detail={
                        "rule_code": rule.code,
                        "qr_code": batch.qr_code,
                        "temperature_c": temp_c,
                        "min_c": min_c,
                        "event_type": latest_event.event_type,
                    },
                )
                if alert:
                    created_alerts.append(alert)

        if holding_type == "cold" and "COLD_HOLD_TEMP" in rules:
            rule = rules["COLD_HOLD_TEMP"]
            max_c = float(rule.params.get("max_c", 5))
            if temp_c > max_c:
                batch.risk_flag = True
                alert = _create_alert_if_new(
                    db,
                    kind="rule_violation",
                    rule=rule,
                    sppg_id=batch.sppg_id,
                    batch_id=batch.id,
                    severity=rule.severity,
                    title=f"Suhu makanan dingin di atas batas ({temp_c:.1f}°C > {max_c:.1f}°C)",
                    detail={
                        "rule_code": rule.code,
                        "qr_code": batch.qr_code,
                        "temperature_c": temp_c,
                        "max_c": max_c,
                        "event_type": latest_event.event_type,
                    },
                )
                if alert:
                    created_alerts.append(alert)

    # 3. MISSING_DISPATCH: PACKED without DISPATCHED within max_minutes
    if "MISSING_DISPATCH" in rules and packed_ev and not dispatched_ev:
        rule = rules["MISSING_DISPATCH"]
        max_minutes = float(rule.params.get("max_minutes", 30))
        elapsed_min = (datetime.now(timezone.utc) - _as_utc(packed_ev.server_time)).total_seconds() / 60.0
        if elapsed_min > max_minutes:
            alert = _create_alert_if_new(
                db,
                kind="rule_violation",
                rule=rule,
                sppg_id=batch.sppg_id,
                batch_id=batch.id,
                severity=rule.severity,
                title=f"Batch dikemas {elapsed_min:.0f} menit lalu namun belum dikirim",
                detail={
                    "rule_code": rule.code,
                    "qr_code": batch.qr_code,
                    "elapsed_minutes": round(elapsed_min, 1),
                    "max_minutes": max_minutes,
                },
            )
            if alert:
                created_alerts.append(alert)

    # 4. NO_PHOTO_EVIDENCE: required event missing photo_key
    if "NO_PHOTO_EVIDENCE" in rules and latest_event:
        rule = rules["NO_PHOTO_EVIDENCE"]
        required_events = rule.params.get("events", ["COOKED", "RECEIVED"])
        if latest_event.event_type in required_events and not latest_event.photo_key:
            alert = _create_alert_if_new(
                db,
                kind="rule_violation",
                rule=rule,
                sppg_id=batch.sppg_id,
                batch_id=batch.id,
                severity=rule.severity,
                title=f"Event {latest_event.event_type} tanpa foto bukti",
                detail={
                    "rule_code": rule.code,
                    "qr_code": batch.qr_code,
                    "event_type": latest_event.event_type,
                },
            )
            if alert:
                created_alerts.append(alert)

    return created_alerts


def evaluate_report_cluster(db: Session, sppg_id: Optional[str]) -> Optional[Alert]:
    """Check if reports for a given SPPG exceed threshold in the configured time window."""
    if not sppg_id:
        return None

    rule = (
        db.query(Rule)
        .filter(Rule.code == "REPORT_CLUSTER", Rule.enabled.is_(True))
        .first()
    )
    if not rule:
        return None

    min_reports = int(rule.params.get("min_reports", 3))
    window_hours = float(rule.params.get("window_hours", 24))
    cutoff = datetime.now(timezone.utc) - timedelta(hours=window_hours)

    recent_reports = (
        db.query(Report)
        .filter(
            Report.sppg_id == sppg_id,
            Report.created_at >= cutoff,
            Report.status.notin_(["duplicate", "invalid"]),
        )
        .order_by(Report.created_at.desc())
        .all()
    )

    if len(recent_reports) < min_reports:
        return None

    # Link recent batches produced today/yesterday for faster investigation
    recent_batches = (
        db.query(Batch)
        .filter(Batch.sppg_id == sppg_id, Batch.created_at >= cutoff)
        .order_by(Batch.created_at.desc())
        .limit(5)
        .all()
    )
    school_ids = list({r.school_id for r in recent_reports if r.school_id})
    total_affected = sum(r.affected_est or 0 for r in recent_reports)

    alert = _create_alert_if_new(
        db,
        kind="report_cluster",
        rule=rule,
        sppg_id=sppg_id,
        batch_id=recent_batches[0].id if recent_batches else None,
        severity=rule.severity,
        title=f"Klaster {len(recent_reports)} laporan keluhan dalam {int(window_hours)} jam",
        detail={
            "rule_code": rule.code,
            "report_count": len(recent_reports),
            "window_hours": window_hours,
            "distinct_schools": len(school_ids),
            "estimated_affected": total_affected,
            "recent_batch_qrs": [b.qr_code for b in recent_batches],
            "report_ids": [r.id for r in recent_reports[:10]],
        },
    )
    if alert:
        for r in recent_reports:
            if r.status == "new":
                r.status = "linked_to_alert"
    return alert
