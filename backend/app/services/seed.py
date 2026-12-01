from datetime import date, datetime, timedelta, timezone
from sqlalchemy.orm import Session

from ..models import (
    Batch,
    BatchEvent,
    BatchSchool,
    MenuItem,
    Rule,
    SPPG,
    School,
    TemperatureLog,
    UserAccount,
)
from .rule_engine import evaluate_batch_rules
from .security import compute_event_hash, hash_password


DEFAULT_RULES = [
    (
        "MAX_COOK_TO_SERVE",
        "Batas jam dari masak sampai disajikan (contoh, sesuaikan SOP BGN/Kemenkes)",
        {"max_hours": 4},
        "critical",
    ),
    (
        "HOT_HOLD_TEMP",
        "Suhu minimum makanan panas selama penahanan (°C)",
        {"min_c": 60, "grace_min": 15},
        "warning",
    ),
    (
        "COLD_HOLD_TEMP",
        "Suhu maksimum makanan dingin (°C)",
        {"max_c": 5, "grace_min": 15},
        "warning",
    ),
    (
        "MISSING_DISPATCH",
        "Batch dikemas tapi belum dikirim (menit)",
        {"max_minutes": 30},
        "warning",
    ),
    (
        "NO_PHOTO_EVIDENCE",
        "Event wajib foto tanpa foto",
        {"events": ["COOKED", "RECEIVED"]},
        "info",
    ),
    (
        "REPORT_CLUSTER",
        "Lonjakan laporan keluhan per SPPG dalam jendela jam",
        {"min_reports": 3, "window_hours": 24},
        "critical",
    ),
]


def seed_initial_data(db: Session) -> None:
    # 1. Seed default rules if missing
    for code, desc, params, severity in DEFAULT_RULES:
        if not db.query(Rule).filter(Rule.code == code).first():
            db.add(Rule(code=code, description=desc, params=params, severity=severity))
    db.commit()

    # 2. Skip demo operational data if SPPG already exists
    if db.query(SPPG).first():
        return

    sppg1 = SPPG(
        code="SPPG-BDG-001",
        name="SPPG Coblong Bandung",
        province="Jawa Barat",
        regency="Kota Bandung",
        district="Coblong",
        lat=-6.889100,
        lng=107.610500,
    )
    sppg2 = SPPG(
        code="SPPG-JKT-002",
        name="SPPG Tebet Jakarta Selatan",
        province="DKI Jakarta",
        regency="Jakarta Selatan",
        district="Tebet",
        lat=-6.229700,
        lng=106.854200,
    )
    db.add_all([sppg1, sppg2])
    db.flush()

    schools = [
        School(sppg_id=sppg1.id, name="SDN 01 Coblong", regency="Kota Bandung", lat=-6.8872, lng=107.6121),
        School(sppg_id=sppg1.id, name="SMPN 19 Bandung", regency="Kota Bandung", lat=-6.8915, lng=107.6088),
        School(sppg_id=sppg2.id, name="SDN Tebet Timur 03", regency="Jakarta Selatan", lat=-6.2311, lng=106.8574),
        School(sppg_id=sppg2.id, name="SMPN 115 Jakarta", regency="Jakarta Selatan", lat=-6.2268, lng=106.8512),
    ]
    db.add_all(schools)
    db.flush()

    menus = [
        MenuItem(name="Nasi Ayam Teriyaki + Tumis Buncis", risk_level=2, holding_type="hot"),
        MenuItem(name="Nasi Rendang Telur + Sayur Lodeh Santan", risk_level=3, holding_type="hot"),
        MenuItem(name="Buah Potong Melon & Pisang", risk_level=1, holding_type="cold"),
    ]
    db.add_all(menus)
    db.flush()

    users = [
        UserAccount(
            sppg_id=sppg1.id,
            name="Budi (Petugas Dapur Coblong)",
            role="kitchen_staff",
            phone="081200000001",
            password_hash=hash_password("demo123"),
        ),
        UserAccount(
            sppg_id=None,
            name="Sari (Pengawas KPPG/Dinkes)",
            role="supervisor",
            phone="081200000002",
            password_hash=hash_password("demo123"),
            region_scope="Jawa Barat",
        ),
        UserAccount(
            sppg_id=None,
            name="Admin SafeTrace",
            role="admin",
            phone="081200000000",
            password_hash=hash_password("admin123"),
        ),
    ]
    db.add_all(users)
    db.flush()

    # Demo batch 1: Normal compliant batch
    now = datetime.now(timezone.utc)
    b1 = Batch(
        sppg_id=sppg1.id,
        menu_item_id=menus[0].id,
        menu_note="Batch pagi kloter 1",
        portions=350,
        production_date=date.today(),
        qr_code="MBG-BDG01-001",
        status="in_transit",
        created_by=users[0].id,
    )
    db.add(b1)
    db.flush()
    db.add(BatchSchool(batch_id=b1.id, school_id=schools[0].id, portions=200))
    db.add(BatchSchool(batch_id=b1.id, school_id=schools[1].id, portions=150))

    prev = None
    for idx, (etype, mins_ago, temp, photo, note) in enumerate(
        [
            ("COOKED", 90, 78.5, "demo/cooked-1.jpg", "Suhu inti ayam teriyaki aman"),
            ("PACKED", 60, 71.0, "demo/packed-1.jpg", "Dikemas dalam ompreng stainless"),
            ("DISPATCHED", 35, 66.2, None, "Berangkat dengan mobil boks"),
        ]
    ):
        t = now - timedelta(minutes=mins_ago)
        h = compute_event_hash(
            batch_id=b1.id,
            event_type=etype,
            server_time=t,
            temperature_c=temp,
            photo_key=photo,
            note=note,
            prev_hash=prev,
        )
        ev = BatchEvent(
            batch_id=b1.id,
            event_type=etype,
            actor_id=users[0].id,
            server_time=t,
            temperature_c=temp,
            photo_key=photo,
            note=note,
            prev_hash=prev,
            hash=h,
        )
        db.add(ev)
        db.add(
            TemperatureLog(
                batch_id=b1.id,
                sppg_id=sppg1.id,
                recorded_at=t,
                temperature_c=temp,
                source="manual",
            )
        )
        prev = h

    # Demo batch 2: Risky menu with temperature drop & >3h cook-to-serve violation
    b2 = Batch(
        sppg_id=sppg2.id,
        menu_item_id=menus[1].id,
        menu_note="Menu bersantan - perlu pemantauan ketat",
        portions=420,
        production_date=date.today(),
        qr_code="MBG-JKT02-001",
        status="served",
        created_by=users[0].id,
    )
    db.add(b2)
    db.flush()
    db.add(BatchSchool(batch_id=b2.id, school_id=schools[2].id, portions=420))

    prev2 = None
    last_ev = None
    for etype, mins_ago, temp, photo, note in [
        ("COOKED", 260, 76.0, "demo/cooked-2.jpg", "Masak selesai pukul 05:30"),
        ("PACKED", 200, 62.5, None, "Suhu mulai turun saat pengemasan"),
        ("DISPATCHED", 140, 54.0, None, "Macet di jalan"),
        ("SERVED", 10, 48.5, "demo/served-2.jpg", "Disajikan di sekolah"),
    ]:
        t = now - timedelta(minutes=mins_ago)
        h = compute_event_hash(
            batch_id=b2.id,
            event_type=etype,
            server_time=t,
            temperature_c=temp,
            photo_key=photo,
            note=note,
            prev_hash=prev2,
        )
        last_ev = BatchEvent(
            batch_id=b2.id,
            event_type=etype,
            school_id=schools[2].id if etype == "SERVED" else None,
            actor_id=users[0].id,
            server_time=t,
            temperature_c=temp,
            photo_key=photo,
            note=note,
            prev_hash=prev2,
            hash=h,
        )
        db.add(last_ev)
        db.add(
            TemperatureLog(
                batch_id=b2.id,
                sppg_id=sppg2.id,
                recorded_at=t,
                temperature_c=temp,
                source="manual",
            )
        )
        prev2 = h

    db.flush()
    evaluate_batch_rules(db, b2, last_ev)
    db.commit()
