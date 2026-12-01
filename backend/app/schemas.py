from datetime import date, datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict[str, Any]


class LoginRequest(BaseModel):
    phone: str
    password: str


class SPPGOut(BaseModel):
    id: str
    code: str
    name: str
    province: Optional[str] = None
    regency: Optional[str] = None
    district: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    active: bool

    class Config:
        from_attributes = True


class SchoolOut(BaseModel):
    id: str
    sppg_id: str
    name: str
    regency: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None

    class Config:
        from_attributes = True


class MenuItemOut(BaseModel):
    id: str
    name: str
    risk_level: int
    holding_type: str

    class Config:
        from_attributes = True


class BatchSchoolInput(BaseModel):
    school_id: str
    portions: Optional[int] = None


class BatchCreate(BaseModel):
    sppg_id: str
    menu_item_id: Optional[str] = None
    menu_note: Optional[str] = None
    portions: int = Field(gt=0)
    production_date: Optional[date] = None
    schools: list[BatchSchoolInput] = Field(default_factory=list)


class BatchEventCreate(BaseModel):
    event_type: Literal["COOKED", "PACKED", "DISPATCHED", "RECEIVED", "SERVED", "NOTE"]
    school_id: Optional[str] = None
    device_time: Optional[datetime] = None
    temperature_c: Optional[float] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    photo_key: Optional[str] = None
    note: Optional[str] = None


class BatchEventOut(BaseModel):
    id: int
    batch_id: str
    event_type: str
    school_id: Optional[str] = None
    actor_id: Optional[str] = None
    server_time: datetime
    device_time: Optional[datetime] = None
    temperature_c: Optional[float] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    photo_key: Optional[str] = None
    note: Optional[str] = None
    prev_hash: Optional[str] = None
    hash: str

    class Config:
        from_attributes = True


class TemperatureCreate(BaseModel):
    temperature_c: float
    gas_ppm: Optional[float] = None
    source: Literal["manual", "sensor"] = "manual"
    recorded_at: Optional[datetime] = None


class DeviceReadingCreate(BaseModel):
    batch_id: Optional[str] = None
    temperature_c: float
    gas_ppm: Optional[float] = None
    api_key: Optional[str] = None


class TemperatureLogOut(BaseModel):
    id: int
    batch_id: Optional[str] = None
    device_id: Optional[str] = None
    sppg_id: str
    recorded_at: datetime
    temperature_c: float
    gas_ppm: Optional[float] = None
    source: str

    class Config:
        from_attributes = True


class BatchOut(BaseModel):
    id: str
    sppg_id: str
    menu_item_id: Optional[str] = None
    menu_note: Optional[str] = None
    portions: int
    production_date: date
    qr_code: str
    status: str
    risk_flag: bool
    created_at: datetime
    sppg_name: Optional[str] = None
    menu_name: Optional[str] = None
    holding_type: Optional[str] = None
    risk_level: Optional[int] = None
    events: list[BatchEventOut] = Field(default_factory=list)
    temperature_logs: list[TemperatureLogOut] = Field(default_factory=list)
    chain_valid: Optional[bool] = None

    class Config:
        from_attributes = True


class ReportCreate(BaseModel):
    sppg_id: Optional[str] = None
    school_id: Optional[str] = None
    batch_id: Optional[str] = None
    menu_note: Optional[str] = None
    eaten_at: Optional[datetime] = None
    symptoms: list[str] = Field(default_factory=list)
    affected_est: Optional[int] = Field(default=1, ge=0)
    free_text: Optional[str] = None
    contact: Optional[str] = None
    consent_given: bool = False
    device_fp: Optional[str] = None


class ReportOut(BaseModel):
    id: str
    sppg_id: Optional[str] = None
    school_id: Optional[str] = None
    batch_id: Optional[str] = None
    menu_note: Optional[str] = None
    eaten_at: Optional[datetime] = None
    symptoms: list[str]
    affected_est: Optional[int] = None
    free_text: Optional[str] = None
    status: str
    created_at: datetime
    media_keys: list[str] = Field(default_factory=list)

    class Config:
        from_attributes = True


class AlertOut(BaseModel):
    id: str
    kind: str
    rule_id: Optional[str] = None
    sppg_id: Optional[str] = None
    batch_id: Optional[str] = None
    severity: str
    title: str
    detail: dict[str, Any]
    status: str
    created_at: datetime
    resolved_at: Optional[datetime] = None
    sppg_name: Optional[str] = None

    class Config:
        from_attributes = True


class AlertUpdate(BaseModel):
    status: Literal["open", "acknowledged", "investigating", "resolved", "false_alarm"]


class RuleOut(BaseModel):
    id: str
    code: str
    description: Optional[str] = None
    params: dict[str, Any]
    severity: str
    enabled: bool
    updated_at: datetime

    class Config:
        from_attributes = True


class RuleUpdate(BaseModel):
    description: Optional[str] = None
    params: Optional[dict[str, Any]] = None
    severity: Optional[Literal["info", "warning", "critical"]] = None
    enabled: Optional[bool] = None
