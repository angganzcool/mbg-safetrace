from datetime import date, datetime, timedelta, timezone
from sqlalchemy.orm import Session

from ..models import (
    Batch,
    BatchEvent,
    BatchSchool,
    MenuItem,
    Report,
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
        "Batas jam dari masak sampai disajikan (menu risiko tinggi dikurangi 1 jam)",
        {"max_hours": 4},
        "critical",
    ),
    (
        "HOT_HOLD_TEMP",
        "Suhu minimum makanan panas selama penahanan & distribusi (°C)",
        {"min_c": 60, "grace_min": 15},
        "warning",
    ),
    (
        "COLD_HOLD_TEMP",
        "Suhu maksimum makanan dingin / buah & susu (°C)",
        {"max_c": 5, "grace_min": 15},
        "warning",
    ),
    (
        "MISSING_DISPATCH",
        "Batch sudah dikemas namun belum dikirim melewati batas menit",
        {"max_minutes": 30},
        "warning",
    ),
    (
        "NO_PHOTO_EVIDENCE",
        "Tahap kritis wajib melampirkan foto termometer / wadah",
        {"events": ["COOKED", "RECEIVED"]},
        "info",
    ),
    (
        "REPORT_CLUSTER",
        "Deteksi dini lonjakan laporan keluhan per SPPG dalam jendela waktu",
        {"min_reports": 3, "window_hours": 24},
        "critical",
    ),
]


def _append_demo_events(
    db: Session,
    batch: Batch,
    sppg_id: str,
    actor_id: str | None,
    steps: list[tuple[str, int, float | None, str | None, str, str | None]],
) -> BatchEvent | None:
    now = datetime.now(timezone.utc)
    prev_hash = None
    last_ev = None
    for etype, mins_ago, temp, photo, note, school_id in steps:
        t = now - timedelta(minutes=mins_ago)
        h = compute_event_hash(
            batch_id=batch.id,
            event_type=etype,
            server_time=t,
            temperature_c=temp,
            photo_key=photo,
            note=note,
            prev_hash=prev_hash,
        )
        last_ev = BatchEvent(
            batch_id=batch.id,
            event_type=etype,
            school_id=school_id,
            actor_id=actor_id,
            server_time=t,
            temperature_c=temp,
            photo_key=photo,
            note=note,
            prev_hash=prev_hash,
            hash=h,
        )
        db.add(last_ev)
        if temp is not None:
            db.add(
                TemperatureLog(
                    batch_id=batch.id,
                    sppg_id=sppg_id,
                    recorded_at=t,
                    temperature_c=temp,
                    source="manual",
                )
            )
        prev_hash = h
    return last_ev


def ensure_demo_showcase_data(db: Session) -> None:
    """Idempotently top up presentation showcase data without mutating existing rows."""
    staff = db.query(UserAccount).filter(UserAccount.role == "kitchen_staff").first()
    actor_id = staff.id if staff else None

    sppg_bdg = db.query(SPPG).filter(SPPG.code == "SPPG-BDG-001").first()
    sppg_jkt = db.query(SPPG).filter(SPPG.code == "SPPG-JKT-002").first()

    # Ensure Tebet Jakarta Selatan has schools
    if sppg_jkt and not db.query(School).filter(School.sppg_id == sppg_jkt.id).first():
        db.add_all(
            [
                School(
                    sppg_id=sppg_jkt.id,
                    name="SDN Tebet Timur 03",
                    regency="Jakarta Selatan",
                    lat=-6.2311,
                    lng=106.8574,
                ),
                School(
                    sppg_id=sppg_jkt.id,
                    name="SMPN 115 Jakarta",
                    regency="Jakarta Selatan",
                    lat=-6.2268,
                    lng=106.8512,
                ),
            ]
        )
        db.flush()

    # Add a compliant morning batch to Tebet so its compliance is 50% (1 safe, 1 risky)
    if sppg_jkt and not db.query(Batch).filter(Batch.qr_code == "MBG-JKT02-002").first():
        hot_menu = db.query(MenuItem).filter(MenuItem.holding_type == "hot", MenuItem.risk_level <= 2).first()
        jkt_school = db.query(School).filter(School.sppg_id == sppg_jkt.id).first()
        b_jkt_safe = Batch(
            sppg_id=sppg_jkt.id,
            menu_item_id=hot_menu.id if hot_menu else None,
            menu_note="Kloter pagi - distribusi tepat waktu",
            portions=380,
            production_date=date.today(),
            qr_code="MBG-JKT02-002",
            status="served",
            created_by=actor_id,
        )
        db.add(b_jkt_safe)
        db.flush()
        if jkt_school:
            db.add(BatchSchool(batch_id=b_jkt_safe.id, school_id=jkt_school.id, portions=380))
        _append_demo_events(
            db,
            b_jkt_safe,
            sppg_jkt.id,
            actor_id,
            [
                ("COOKED", 150, 79.2, "demo/cooked-1.jpg", "Suhu inti ayam matang sempurna", None),
                ("PACKED", 115, 72.4, "demo/packed-1.jpg", "Ompreng stainless tertutup rapat", None),
                ("DISPATCHED", 85, 68.5, None, "Armada boks berinsulasi berangkat", None),
                ("RECEIVED", 45, 65.8, "demo/packed-1.jpg", "Diterima tim UKS sekolah", jkt_school.id if jkt_school else None),
                ("SERVED", 25, 64.2, "demo/cooked-1.jpg", "Disajikan hangat sesuai SOP", jkt_school.id if jkt_school else None),
            ],
        )

    # Add 3rd SPPG (Surabaya) with both hot-chain and cold-chain compliant batches
    sppg_sby = db.query(SPPG).filter(SPPG.code == "SPPG-SBY-003").first()
    if not sppg_sby:
        sppg_sby = SPPG(
            code="SPPG-SBY-003",
            name="SPPG Gubeng Surabaya",
            province="Jawa Timur",
            regency="Kota Surabaya",
            district="Gubeng",
            lat=-7.265400,
            lng=112.752100,
        )
        db.add(sppg_sby)
        db.flush()

        sby_schools = [
            School(sppg_id=sppg_sby.id, name="SDN Gubeng I Surabaya", regency="Kota Surabaya", lat=-7.2641, lng=112.7510),
            School(sppg_id=sppg_sby.id, name="SMPN 6 Surabaya", regency="Kota Surabaya", lat=-7.2675, lng=112.7492),
        ]
        db.add_all(sby_schools)

        fish_menu = MenuItem(name="Nasi Ikan Bumbu Kuning + Sayur Sop", risk_level=2, holding_type="hot")
        db.add(fish_menu)
        db.flush()

        cold_menu = db.query(MenuItem).filter(MenuItem.holding_type == "cold").first()

        b_sby_hot = Batch(
            sppg_id=sppg_sby.id,
            menu_item_id=fish_menu.id,
            menu_note="Distribusi kloter utama Surabaya Timur",
            portions=480,
            production_date=date.today(),
            qr_code="MBG-SBY03-001",
            status="served",
            created_by=actor_id,
        )
        db.add(b_sby_hot)
        db.flush()
        db.add(BatchSchool(batch_id=b_sby_hot.id, school_id=sby_schools[0].id, portions=260))
        db.add(BatchSchool(batch_id=b_sby_hot.id, school_id=sby_schools[1].id, portions=220))
        _append_demo_events(
            db,
            b_sby_hot,
            sppg_sby.id,
            actor_id,
            [
                ("COOKED", 140, 80.4, "demo/cooked-1.jpg", "Suhu masak standar higienis", None),
                ("PACKED", 105, 73.6, "demo/packed-1.jpg", "Segel ompreng terpasang", None),
                ("DISPATCHED", 75, 69.1, None, "Pengiriman tepat jadwal", None),
                ("RECEIVED", 40, 66.3, "demo/packed-1.jpg", "Verifikasi QR di sekolah tujuan", sby_schools[0].id),
                ("SERVED", 20, 64.8, "demo/cooked-1.jpg", "Suhu saji tetap di atas 60°C", sby_schools[0].id),
            ],
        )

        if cold_menu:
            b_sby_cold = Batch(
                sppg_id=sppg_sby.id,
                menu_item_id=cold_menu.id,
                menu_note="Rantai dingin (cold box cooler)",
                portions=320,
                production_date=date.today(),
                qr_code="MBG-SBY03-002",
                status="in_transit",
                created_by=actor_id,
            )
            db.add(b_sby_cold)
            db.flush()
            db.add(BatchSchool(batch_id=b_sby_cold.id, school_id=sby_schools[1].id, portions=320))
            _append_demo_events(
                db,
                b_sby_cold,
                sppg_sby.id,
                actor_id,
                [
                    ("COOKED", 80, 3.6, "demo/cooked-1.jpg", "Persiapan di ruang dingin ≤ 5°C", None),
                    ("PACKED", 50, 3.9, "demo/packed-1.jpg", "Masuk coolbox ice-gel", None),
                    ("DISPATCHED", 22, 4.3, None, "Dalam perjalanan ke SMPN 6", None),
                ],
            )

    # Seed 2 sample reports if none exist so KPIs look realistic out of the box
    if db.query(Report).count() == 0:
        if sppg_jkt:
            jkt_school = db.query(School).filter(School.sppg_id == sppg_jkt.id).first()
            jkt_risky_batch = db.query(Batch).filter(Batch.qr_code == "MBG-JKT02-001").first()
            db.add(
                Report(
                    sppg_id=sppg_jkt.id,
                    school_id=jkt_school.id if jkt_school else None,
                    batch_id=jkt_risky_batch.id if jkt_risky_batch else None,
                    menu_note="Nasi Rendang Telur + Sayur Lodeh Santan",
                    eaten_at=datetime.now(timezone.utc) - timedelta(minutes=25),
                    symptoms=["Makanan berbau asam / basi", "Sakit perut / kram"],
                    affected_est=2,
                    free_text="Kuah sayur lodeh tercium agak asam saat kotak dibuka sebelum makan siang.",
                    status="new",
                )
            )
        if sppg_bdg:
            bdg_school = db.query(School).filter(School.sppg_id == sppg_bdg.id).first()
            db.add(
                Report(
                    sppg_id=sppg_bdg.id,
                    school_id=bdg_school.id if bdg_school else None,
                    menu_note="Nasi Ayam Teriyaki + Tumis Buncis",
                    eaten_at=datetime.now(timezone.utc) - timedelta(hours=3),
                    symptoms=["Perubahan warna / tekstur"],
                    affected_est=1,
                    free_text="Tutup wadah sedikit berembun karena uap panas, rasa makanan tetap normal.",
                    status="reviewed",
                )
            )

    db.commit()


def seed_initial_data(db: Session) -> None:
    # 1. Seed default rules if missing
    for code, desc, params, severity in DEFAULT_RULES:
        if not db.query(Rule).filter(Rule.code == code).first():
            db.add(Rule(code=code, description=desc, params=params, severity=severity))
    db.commit()

    # 2. If initial SPPGs already exist, top up presentation showcase items idempotently
    if db.query(SPPG).first():
        ensure_demo_showcase_data(db)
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

    _append_demo_events(
        db,
        b1,
        sppg1.id,
        users[0].id,
        [
            ("COOKED", 90, 78.5, "demo/cooked-1.jpg", "Suhu inti ayam teriyaki aman", None),
            ("PACKED", 60, 71.0, "demo/packed-1.jpg", "Dikemas dalam ompreng stainless", None),
            ("DISPATCHED", 35, 66.2, None, "Berangkat dengan mobil boks", None),
        ],
    )

    # Demo batch 2: Risky menu with temperature drop & >3h cook-to-serve violation
    b2 = Batch(
        sppg_id=sppg2.id,
        menu_item_id=menus[1].id,
        menu_note="Menu bersantan - batas ketat 3.0 jam (Risiko 3)",
        portions=420,
        production_date=date.today(),
        qr_code="MBG-JKT02-001",
        status="served",
        created_by=users[0].id,
    )
    db.add(b2)
    db.flush()
    db.add(BatchSchool(batch_id=b2.id, school_id=schools[2].id, portions=420))

    last_ev = _append_demo_events(
        db,
        b2,
        sppg2.id,
        users[0].id,
        [
            ("COOKED", 260, 76.0, "demo/cooked-2.jpg", "Masak selesai pukul 05:30", None),
            ("PACKED", 200, 62.5, None, "Suhu mulai turun saat pengemasan", None),
            ("DISPATCHED", 140, 54.0, None, "Terhambat kemacetan distribusi", None),
            ("SERVED", 10, 48.5, "demo/served-2.jpg", "Tiba di sekolah di bawah 60°C", schools[2].id),
        ],
    )

    db.flush()
    evaluate_batch_rules(db, b2, last_ev)
    db.commit()

    ensure_demo_showcase_data(db)
