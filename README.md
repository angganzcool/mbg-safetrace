# MBG SafeTrace

Sistem pelacakan keamanan pangan dan deteksi dini keluhan untuk program Makan Bergizi Gratis (MBG).

> **Status:** MVP pra-pilot (FastAPI + React/Vite). Proyek independen dan **bukan** produk resmi BGN.
> **Catatan penting:** sistem ini adalah *alat bantu pencegahan dan deteksi dini*. Sistem ini **tidak menggantikan** uji laboratorium, inspeksi sanitasi, maupun SOP resmi BGN/Kemenkes/BPOM.

## Masalah

Kasus keracunan MBG terus berulang. Penyebab umum yang sering muncul adalah ketidakpatuhan SOP: jeda masak-ke-konsumsi terlalu lama, suhu penyimpanan tidak terkontrol, dan keluhan yang baru terdeteksi setelah korban banyak. Pengawasan masih banyak bersifat administratif.

## Solusi

Dua modul inti:

1. **Pelacak batch** — setiap batch masakan punya QR. Petugas mencatat jam masak, jam kemas, suhu, jam berangkat, dan jam tiba. Aturan otomatis memberi peringatan jika batas waktu atau suhu dilanggar.
2. **Pelaporan penerima + deteksi klaster** — guru, siswa, atau orang tua mengirim keluhan (opsional dengan foto). Sistem mengelompokkan laporan per dapur dan memicu alert jika terjadi lonjakan.

Modul opsional (fase lanjut): klasifikasi foto makanan sebagai indikator visual awal, sensor IoT suhu/gas (ESP32).

## Fitur

- QR per batch dan jejak event (masak, kemas, kirim, terima, sajikan)
- Pencatatan suhu manual atau otomatis dari sensor
- Mesin aturan yang dapat dikonfigurasi (batas waktu, suhu, lonjakan laporan)
- Form laporan keluhan tanpa login, dengan foto
- Deteksi klaster per dapur (SPPG) dan wilayah
- Dashboard pengawas (KPPG, Dinkes, pemda) dan pengelola SPPG
- Notifikasi WhatsApp/Telegram
- Log audit tahan-ubah (hash chain), tanpa blockchain

## Dokumentasi

- [Arsitektur](docs/ARCHITECTURE.md)
- [Skema database](db/schema.sql)

## Stack yang direncanakan

| Lapisan | Pilihan |
|---|---|
| Backend API | Python, FastAPI |
| Database | PostgreSQL |
| Antrean / cache | Redis |
| Penyimpanan foto | MinIO (S3-compatible) |
| Aplikasi petugas & pelapor | PWA (React), berfungsi offline-first |
| Dashboard | React |
| Notifikasi | WhatsApp gateway / Telegram Bot |
| Deploy | Docker Compose di VPS |

## Menjalankan aplikasi (lokal tanpa Docker)

### 1. Backend (FastAPI — port 8000)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React + Vite — port 5173)
```bash
cd frontend
npm install
npm run dev
```

## Menjalankan infrastruktur lokal (Docker)

```bash
cp .env.example .env
docker compose up -d
# PostgreSQL otomatis memuat db/schema.sql saat pertama kali dibuat
```

## Rencana pilot

Pilot 3–5 SPPG selama 1–2 bulan. Metrik keberhasilan:

- Persentase batch yang tercatat lengkap
- Jumlah pelanggaran waktu/suhu yang tertangkap sebelum distribusi
- Waktu dari keluhan pertama sampai alert klaster
- Beban kerja tambahan per petugas (menit per hari)

## Lisensi

[Apache-2.0](LICENSE)
