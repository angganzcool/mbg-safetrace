-- MBG SafeTrace — skema awal (PostgreSQL 14+)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE sppg (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code          TEXT UNIQUE NOT NULL,
  name          TEXT NOT NULL,
  province      TEXT,
  regency       TEXT,
  district      TEXT,
  lat           NUMERIC(9,6),
  lng           NUMERIC(9,6),
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE school (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sppg_id       UUID NOT NULL REFERENCES sppg(id),
  name          TEXT NOT NULL,
  regency       TEXT,
  lat           NUMERIC(9,6),
  lng           NUMERIC(9,6)
);

CREATE TYPE user_role AS ENUM
  ('kitchen_staff','driver','school_receiver','sppg_manager','supervisor','admin');

CREATE TABLE user_account (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sppg_id       UUID REFERENCES sppg(id),
  name          TEXT NOT NULL,
  role          user_role NOT NULL,
  phone         TEXT,
  password_hash TEXT NOT NULL,
  region_scope  TEXT,           -- mis. kode kabupaten untuk pengawas
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE menu_item (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  risk_level    SMALLINT NOT NULL DEFAULT 1 CHECK (risk_level BETWEEN 1 AND 3),
  holding_type  TEXT NOT NULL DEFAULT 'hot' CHECK (holding_type IN ('hot','cold','ambient'))
);

CREATE TABLE batch (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sppg_id       UUID NOT NULL REFERENCES sppg(id),
  menu_item_id  UUID REFERENCES menu_item(id),
  menu_note     TEXT,
  portions      INTEGER NOT NULL CHECK (portions > 0),
  production_date DATE NOT NULL DEFAULT CURRENT_DATE,
  qr_code       TEXT UNIQUE NOT NULL,
  status        TEXT NOT NULL DEFAULT 'open'
                CHECK (status IN ('open','in_transit','served','closed','flagged')),
  risk_flag     BOOLEAN NOT NULL DEFAULT FALSE,
  created_by    UUID REFERENCES user_account(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_batch_sppg_date ON batch (sppg_id, production_date);

CREATE TABLE batch_school (
  batch_id      UUID NOT NULL REFERENCES batch(id),
  school_id     UUID NOT NULL REFERENCES school(id),
  portions      INTEGER,
  PRIMARY KEY (batch_id, school_id)
);

CREATE TYPE event_type AS ENUM
  ('COOKED','PACKED','DISPATCHED','RECEIVED','SERVED','NOTE');

-- Append-only; koreksi = event baru. Rantai hash untuk integritas.
CREATE TABLE batch_event (
  id            BIGSERIAL PRIMARY KEY,
  batch_id      UUID NOT NULL REFERENCES batch(id),
  event_type    event_type NOT NULL,
  school_id     UUID REFERENCES school(id),
  actor_id      UUID REFERENCES user_account(id),
  server_time   TIMESTAMPTZ NOT NULL DEFAULT now(),
  device_time   TIMESTAMPTZ,
  temperature_c NUMERIC(5,2),
  lat           NUMERIC(9,6),
  lng           NUMERIC(9,6),
  photo_key     TEXT,                -- kunci objek di MinIO
  note          TEXT,
  prev_hash     TEXT,
  hash          TEXT NOT NULL
);
CREATE INDEX idx_event_batch ON batch_event (batch_id, server_time);

-- Cegah ubah/hapus event
CREATE OR REPLACE FUNCTION forbid_event_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'batch_event bersifat append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_event_no_update
  BEFORE UPDATE OR DELETE ON batch_event
  FOR EACH ROW EXECUTE FUNCTION forbid_event_mutation();

CREATE TABLE device (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sppg_id       UUID NOT NULL REFERENCES sppg(id),
  kind          TEXT NOT NULL CHECK (kind IN ('temp','gas','temp_gas')),
  label         TEXT,
  api_key_hash  TEXT NOT NULL,
  active        BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE temperature_log (
  id            BIGSERIAL PRIMARY KEY,
  batch_id      UUID REFERENCES batch(id),
  device_id     UUID REFERENCES device(id),
  sppg_id       UUID NOT NULL REFERENCES sppg(id),
  recorded_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  temperature_c NUMERIC(5,2) NOT NULL,
  gas_ppm       NUMERIC(8,2),
  source        TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','sensor'))
);
CREATE INDEX idx_temp_batch_time ON temperature_log (batch_id, recorded_at);

CREATE TABLE report (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sppg_id       UUID REFERENCES sppg(id),
  school_id     UUID REFERENCES school(id),
  batch_id      UUID REFERENCES batch(id),      -- diisi otomatis bila bisa dicocokkan
  menu_note     TEXT,
  eaten_at      TIMESTAMPTZ,
  symptoms      TEXT[] NOT NULL DEFAULT '{}',
  affected_est  INTEGER CHECK (affected_est >= 0),
  free_text     TEXT,
  status        TEXT NOT NULL DEFAULT 'new'
                CHECK (status IN ('new','reviewed','duplicate','invalid','linked_to_alert')),
  device_fp     TEXT,                            -- sidik perangkat untuk anti-spam
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_report_sppg_time ON report (sppg_id, created_at);

-- Kontak pelapor dipisah; akses dibatasi, dienkripsi di level aplikasi
CREATE TABLE report_contact (
  report_id     UUID PRIMARY KEY REFERENCES report(id) ON DELETE CASCADE,
  contact_enc   BYTEA NOT NULL,
  consent_at    TIMESTAMPTZ NOT NULL
);

CREATE TABLE report_media (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id     UUID NOT NULL REFERENCES report(id) ON DELETE CASCADE,
  object_key    TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'photo' CHECK (kind IN ('photo','video')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE rule (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code          TEXT UNIQUE NOT NULL,           -- mis. MAX_COOK_TO_SERVE
  description   TEXT,
  params        JSONB NOT NULL DEFAULT '{}',    -- mis. {"max_hours":4}
  severity      TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info','warning','critical')),
  enabled       BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE alert (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          TEXT NOT NULL CHECK (kind IN ('rule_violation','report_cluster','sensor')),
  rule_id       UUID REFERENCES rule(id),
  sppg_id       UUID REFERENCES sppg(id),
  batch_id      UUID REFERENCES batch(id),
  severity      TEXT NOT NULL,
  title         TEXT NOT NULL,
  detail        JSONB NOT NULL DEFAULT '{}',
  status        TEXT NOT NULL DEFAULT 'open'
                CHECK (status IN ('open','acknowledged','investigating','resolved','false_alarm')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at   TIMESTAMPTZ
);
CREATE INDEX idx_alert_open ON alert (status, severity, created_at);

CREATE TABLE audit_log (
  id            BIGSERIAL PRIMARY KEY,
  actor_id      UUID REFERENCES user_account(id),
  action        TEXT NOT NULL,
  entity        TEXT NOT NULL,
  entity_id     TEXT,
  meta          JSONB NOT NULL DEFAULT '{}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Nilai awal aturan: CONTOH SAJA, sesuaikan dengan SOP resmi BGN/Kemenkes.
INSERT INTO rule (code, description, params, severity) VALUES
 ('MAX_COOK_TO_SERVE', 'Batas jam dari masak sampai disajikan', '{"max_hours": 4}', 'critical'),
 ('HOT_HOLD_TEMP',     'Suhu minimum makanan panas selama penahanan', '{"min_c": 60, "grace_min": 15}', 'warning'),
 ('COLD_HOLD_TEMP',    'Suhu maksimum makanan dingin', '{"max_c": 5, "grace_min": 15}', 'warning'),
 ('MISSING_DISPATCH',  'Batch dikemas tapi belum dikirim', '{"max_minutes": 30}', 'warning'),
 ('NO_PHOTO_EVIDENCE', 'Event wajib foto tanpa foto', '{"events": ["COOKED","RECEIVED"]}', 'info'),
 ('REPORT_CLUSTER',    'Lonjakan laporan per SPPG', '{"min_reports": 3, "window_hours": 24}', 'critical');
