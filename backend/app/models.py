import uuid
from datetime import date, datetime, timezone
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    SmallInteger,
    String,
    Text,
    JSON,
    Uuid,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import relationship

from .database import Base


UUID_TYPE = Uuid(as_uuid=False)
SYMPTOMS_TYPE = ARRAY(Text).with_variant(JSON, "sqlite")
USER_ROLE_TYPE = Enum(
    "kitchen_staff",
    "driver",
    "school_receiver",
    "sppg_manager",
    "supervisor",
    "admin",
    name="user_role",
    create_type=False,
).with_variant(String(32), "sqlite")
EVENT_TYPE_TYPE = Enum(
    "COOKED",
    "PACKED",
    "DISPATCHED",
    "RECEIVED",
    "SERVED",
    "NOTE",
    name="event_type",
    create_type=False,
).with_variant(String(16), "sqlite")


def gen_uuid() -> str:
    return str(uuid.uuid4())


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class SPPG(Base):
    __tablename__ = "sppg"

    id = Column(UUID_TYPE, primary_key=True, default=gen_uuid)
    code = Column(String(64), unique=True, nullable=False)
    name = Column(String(255), nullable=False)
    province = Column(String(120))
    regency = Column(String(120))
    district = Column(String(120))
    lat = Column(Numeric(9, 6))
    lng = Column(Numeric(9, 6))
    active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    schools = relationship("School", back_populates="sppg")
    batches = relationship("Batch", back_populates="sppg")


class School(Base):
    __tablename__ = "school"

    id = Column(UUID_TYPE, primary_key=True, default=gen_uuid)
    sppg_id = Column(UUID_TYPE, ForeignKey("sppg.id"), nullable=False)
    name = Column(String(255), nullable=False)
    regency = Column(String(120))
    lat = Column(Numeric(9, 6))
    lng = Column(Numeric(9, 6))

    sppg = relationship("SPPG", back_populates="schools")


class UserAccount(Base):
    __tablename__ = "user_account"

    id = Column(UUID_TYPE, primary_key=True, default=gen_uuid)
    sppg_id = Column(UUID_TYPE, ForeignKey("sppg.id"), nullable=True)
    name = Column(String(255), nullable=False)
    role = Column(
        USER_ROLE_TYPE,
        CheckConstraint(
            "role IN ('kitchen_staff','driver','school_receiver','sppg_manager','supervisor','admin')"
        ),
        nullable=False,
    )
    phone = Column(String(64), unique=True, nullable=True)
    password_hash = Column(String(255), nullable=False)
    region_scope = Column(String(120))
    active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class MenuItem(Base):
    __tablename__ = "menu_item"

    id = Column(UUID_TYPE, primary_key=True, default=gen_uuid)
    name = Column(String(255), nullable=False)
    risk_level = Column(
        SmallInteger,
        CheckConstraint("risk_level BETWEEN 1 AND 3"),
        nullable=False,
        default=1,
    )
    holding_type = Column(
        String(16),
        CheckConstraint("holding_type IN ('hot','cold','ambient')"),
        nullable=False,
        default="hot",
    )


class Batch(Base):
    __tablename__ = "batch"

    id = Column(UUID_TYPE, primary_key=True, default=gen_uuid)
    sppg_id = Column(UUID_TYPE, ForeignKey("sppg.id"), nullable=False)
    menu_item_id = Column(UUID_TYPE, ForeignKey("menu_item.id"), nullable=True)
    menu_note = Column(Text)
    portions = Column(Integer, CheckConstraint("portions > 0"), nullable=False)
    production_date = Column(Date, nullable=False, default=date.today)
    qr_code = Column(String(64), unique=True, nullable=False)
    status = Column(
        String(20),
        CheckConstraint("status IN ('open','in_transit','served','closed','flagged')"),
        nullable=False,
        default="open",
    )
    risk_flag = Column(Boolean, nullable=False, default=False)
    created_by = Column(UUID_TYPE, ForeignKey("user_account.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    sppg = relationship("SPPG", back_populates="batches")
    menu_item = relationship("MenuItem")
    events = relationship(
        "BatchEvent", back_populates="batch", order_by="BatchEvent.id"
    )
    schools = relationship("BatchSchool", back_populates="batch")
    temperature_logs = relationship(
        "TemperatureLog", back_populates="batch", order_by="TemperatureLog.recorded_at"
    )

    __table_args__ = (Index("idx_batch_sppg_date", "sppg_id", "production_date"),)


class BatchSchool(Base):
    __tablename__ = "batch_school"

    batch_id = Column(UUID_TYPE, ForeignKey("batch.id"), primary_key=True)
    school_id = Column(UUID_TYPE, ForeignKey("school.id"), primary_key=True)
    portions = Column(Integer)

    batch = relationship("Batch", back_populates="schools")
    school = relationship("School")


class BatchEvent(Base):
    __tablename__ = "batch_event"

    id = Column(Integer, primary_key=True, autoincrement=True)
    batch_id = Column(UUID_TYPE, ForeignKey("batch.id"), nullable=False)
    event_type = Column(
        EVENT_TYPE_TYPE,
        CheckConstraint(
            "event_type IN ('COOKED','PACKED','DISPATCHED','RECEIVED','SERVED','NOTE')"
        ),
        nullable=False,
    )
    school_id = Column(UUID_TYPE, ForeignKey("school.id"), nullable=True)
    actor_id = Column(UUID_TYPE, ForeignKey("user_account.id"), nullable=True)
    server_time = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    device_time = Column(DateTime(timezone=True), nullable=True)
    temperature_c = Column(Numeric(5, 2), nullable=True)
    lat = Column(Numeric(9, 6), nullable=True)
    lng = Column(Numeric(9, 6), nullable=True)
    photo_key = Column(Text, nullable=True)
    note = Column(Text, nullable=True)
    prev_hash = Column(Text, nullable=True)
    hash = Column(Text, nullable=False)

    batch = relationship("Batch", back_populates="events")

    __table_args__ = (Index("idx_event_batch", "batch_id", "server_time"),)


class Device(Base):
    __tablename__ = "device"

    id = Column(UUID_TYPE, primary_key=True, default=gen_uuid)
    sppg_id = Column(UUID_TYPE, ForeignKey("sppg.id"), nullable=False)
    kind = Column(
        String(16),
        CheckConstraint("kind IN ('temp','gas','temp_gas')"),
        nullable=False,
    )
    label = Column(String(255))
    api_key_hash = Column(String(255), nullable=False)
    active = Column(Boolean, nullable=False, default=True)


class TemperatureLog(Base):
    __tablename__ = "temperature_log"

    id = Column(Integer, primary_key=True, autoincrement=True)
    batch_id = Column(UUID_TYPE, ForeignKey("batch.id"), nullable=True)
    device_id = Column(UUID_TYPE, ForeignKey("device.id"), nullable=True)
    sppg_id = Column(UUID_TYPE, ForeignKey("sppg.id"), nullable=False)
    recorded_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    temperature_c = Column(Numeric(5, 2), nullable=False)
    gas_ppm = Column(Numeric(8, 2), nullable=True)
    source = Column(
        String(16),
        CheckConstraint("source IN ('manual','sensor')"),
        nullable=False,
        default="manual",
    )

    batch = relationship("Batch", back_populates="temperature_logs")

    __table_args__ = (Index("idx_temp_batch_time", "batch_id", "recorded_at"),)


class Report(Base):
    __tablename__ = "report"

    id = Column(UUID_TYPE, primary_key=True, default=gen_uuid)
    sppg_id = Column(UUID_TYPE, ForeignKey("sppg.id"), nullable=True)
    school_id = Column(UUID_TYPE, ForeignKey("school.id"), nullable=True)
    batch_id = Column(UUID_TYPE, ForeignKey("batch.id"), nullable=True)
    menu_note = Column(Text)
    eaten_at = Column(DateTime(timezone=True), nullable=True)
    symptoms = Column(SYMPTOMS_TYPE, nullable=False, default=list)
    affected_est = Column(Integer, CheckConstraint("affected_est >= 0"), nullable=True)
    free_text = Column(Text)
    status = Column(
        String(20),
        CheckConstraint(
            "status IN ('new','reviewed','duplicate','invalid','linked_to_alert')"
        ),
        nullable=False,
        default="new",
    )
    device_fp = Column(String(128))
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    media = relationship("ReportMedia", back_populates="report", cascade="all, delete-orphan")
    contact = relationship(
        "ReportContact",
        back_populates="report",
        uselist=False,
        cascade="all, delete-orphan",
    )

    __table_args__ = (Index("idx_report_sppg_time", "sppg_id", "created_at"),)


class ReportContact(Base):
    __tablename__ = "report_contact"

    report_id = Column(
        UUID_TYPE, ForeignKey("report.id", ondelete="CASCADE"), primary_key=True
    )
    contact_enc = Column(LargeBinary, nullable=False)
    consent_at = Column(DateTime(timezone=True), nullable=False)

    report = relationship("Report", back_populates="contact")


class ReportMedia(Base):
    __tablename__ = "report_media"

    id = Column(UUID_TYPE, primary_key=True, default=gen_uuid)
    report_id = Column(
        UUID_TYPE, ForeignKey("report.id", ondelete="CASCADE"), nullable=False
    )
    object_key = Column(Text, nullable=False)
    kind = Column(
        String(16),
        CheckConstraint("kind IN ('photo','video')"),
        nullable=False,
        default="photo",
    )
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    report = relationship("Report", back_populates="media")


class Rule(Base):
    __tablename__ = "rule"

    id = Column(UUID_TYPE, primary_key=True, default=gen_uuid)
    code = Column(String(64), unique=True, nullable=False)
    description = Column(Text)
    params = Column(JSON, nullable=False, default=dict)
    severity = Column(
        String(16),
        CheckConstraint("severity IN ('info','warning','critical')"),
        nullable=False,
        default="warning",
    )
    enabled = Column(Boolean, nullable=False, default=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class Alert(Base):
    __tablename__ = "alert"

    id = Column(UUID_TYPE, primary_key=True, default=gen_uuid)
    kind = Column(
        String(24),
        CheckConstraint("kind IN ('rule_violation','report_cluster','sensor')"),
        nullable=False,
    )
    rule_id = Column(UUID_TYPE, ForeignKey("rule.id"), nullable=True)
    sppg_id = Column(UUID_TYPE, ForeignKey("sppg.id"), nullable=True)
    batch_id = Column(UUID_TYPE, ForeignKey("batch.id"), nullable=True)
    severity = Column(String(16), nullable=False)
    title = Column(String(255), nullable=False)
    detail = Column(JSON, nullable=False, default=dict)
    status = Column(
        String(20),
        CheckConstraint(
            "status IN ('open','acknowledged','investigating','resolved','false_alarm')"
        ),
        nullable=False,
        default="open",
    )
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    resolved_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (Index("idx_alert_open", "status", "severity", "created_at"),)


class AuditLog(Base):
    __tablename__ = "audit_log"

    id = Column(Integer, primary_key=True, autoincrement=True)
    actor_id = Column(UUID_TYPE, ForeignKey("user_account.id"), nullable=True)
    action = Column(String(64), nullable=False)
    entity = Column(String(64), nullable=False)
    entity_id = Column(String(64))
    meta = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
