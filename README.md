<div align="center">

<img src="docs/images/banner-mbg-safetrace.jpg" alt="MBG SafeTrace — Pelacakan Keamanan Pangan & Deteksi Dini" width="100%" />

# MBG SafeTrace

**Platform Pelacakan Keamanan Pangan (*Batch Traceability*) & Deteksi Dini Klaster Keluhan untuk Program Makan Bergizi Gratis (MBG)**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-mbg.humblee.shop-10b981?style=for-the-badge&logo=googlechrome&logoColor=white)](https://mbg.humblee.shop)
[![HTTPS Secured](https://img.shields.io/badge/HTTPS-Let's%20Encrypt%20TLS-059669?style=for-the-badge&logo=letsencrypt&logoColor=white)](Caddyfile)

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-emerald.svg)](LICENSE)
[![CI](https://github.com/angganzcool/mbg-safetrace/actions/workflows/ci.yml/badge.svg)](https://github.com/angganzcool/mbg-safetrace/actions/workflows/ci.yml)
[![Backend: FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688.svg)](backend/app/main.py)
[![Frontend: React + Vite](https://img.shields.io/badge/Frontend-React%20%2B%20Vite-61DAFB.svg)](frontend/src/App.tsx)

</div>

> **Status:** MVP Pra-Pilot (FastAPI + React/Vite). Proyek ini merupakan **inisiatif independen** dan **bukan** produk resmi Badan Gizi Nasional (BGN).  
> **Catatan Penting:** Sistem ini adalah *alat bantu pencegahan dan deteksi dini*. Sistem ini **tidak menggantikan** uji laboratorium, inspeksi sanitasi, maupun SOP resmi BGN/Kemenkes/BPOM.

---

## Mengapa MBG SafeTrace?

Kasus keracunan pangan pada program MBG berulang kali terjadi akibat celah pengawasan operasional di lapangan:
- **Jeda masak-ke-konsumsi terlalu lama** sehingga makanan berada di *danger zone* suhu bakteri.
- **Suhu penyimpanan & distribusi tidak terkontrol** dan pencatatan masih bersifat administratif/kertas.
- **Keluhan penerima terlambat terdeteksi**—baru disadari setelah jumlah korban meluas.

**MBG SafeTrace** menjawab masalah tersebut dengan dua modul inti yang praktis, murah diterapkan di dapur SPPG, dan transparan bagi pengawas (KPPG, Dinkes, pemda) maupun mitra pengelola.

---

## Alur Kerja Sistem

<div align="center">
  <img src="docs/images/alur-safetrace.jpg" alt="Alur Kerja MBG SafeTrace: Dapur SPPG -> Distribusi -> Sekolah -> Dashboard Pengawas" width="100%" />
</div>

1. **Pelacak Batch & QR di Dapur SPPG**  
   Setiap batch masakan menghasilkan kode **QR unik**. Petugas mencatat tahap `COOKED` → `PACKED` → `DISPATCHED` → `RECEIVED` → `SERVED` beserta suhu dan foto bukti. Setiap event bersifat *append-only* dan dirangkai dengan **hash SHA-256** agar sulit dipalsukan.
2. **Rule Engine Otomatis**  
   Aturan waktu & suhu (`MAX_COOK_TO_SERVE`, `HOT_HOLD_TEMP`, `COLD_HOLD_TEMP`, `MISSING_DISPATCH`, `NO_PHOTO_EVIDENCE`) mengevaluasi setiap batch secara otomatis dan langsung menandai batch berisiko.
3. **Pelaporan Penerima (Tanpa Login) & Deteksi Klaster**  
   Guru, siswa, atau orang tua dapat mengirim keluhan cepat (opsional dengan foto dan kontak terenkripsi sesuai **UU PDP No. 27/2022**). Jika laporan untuk satu dapur SPPG melonjak dalam jendela waktu tertentu (`REPORT_CLUSTER`), sistem memicu **alert klaster** dan langsung menautkan batch yang diproduksi pada hari tersebut.
4. **Dashboard Pengawas & Mitra SPPG**  
   Memantau tingkat kepatuhan per dapur, daftar alert terbuka, dan tindak lanjut investigasi secara *real-time*.

---

## Fitur Utama MVP

| Modul | Kemampuan yang Sudah Tersedia |
|---|---|
| **Pelacak Batch & QR** | Pembuatan batch, generator QR PNG (`/v1/batches/{id}/qr.png`), riwayat event *append-only* |
| **Integritas Data** | Rantai hash **SHA-256** (`prev_hash` + `hash`) + verifikasi integritas otomatis |
| **Rule Engine Dinamis** | Konfigurasi batas waktu, suhu panas/dingin, kewajiban foto, dan ambang klaster via API/UI |
| **Pelaporan Publik** | Form tanpa login, rate-limiting anti-spam, unggah foto, enkripsi Fernet untuk kontak pelapor |
| **Deteksi Klaster** | Deteksi lonjakan laporan per SPPG dalam 24 jam + penautan otomatis ke batch terkait |
| **Dashboard Pengawas** | Ringkasan KPI, tingkat kepatuhan per SPPG, dan manajemen status alert (`acknowledged` → `resolved`) |

---

## Arsitektur & Dokumentasi Teknis

- [Dokumen Arsitektur Lengkap & Diagram Mermaid](docs/ARCHITECTURE.md)
- [Skema Database PostgreSQL (Append-Only Trigger & Enkripsi Kontak)](db/schema.sql)
- [Panduan Deploy VPS + HTTPS (`mbg.humblee.shop`)](docs/DEPLOY_VPS.md)

| Lapisan | Teknologi |
|---|---|
| **Backend API** | Python, FastAPI, SQLAlchemy 2.0, Pydantic |
| **Database** | SQLite (dev lokal instan) / PostgreSQL 14+ (produksi) |
| **Frontend & Dashboard** | React, TypeScript, Vite, Tailwind CSS |
| **Keamanan & Integritas** | JWT Auth, SHA-256 Hash Chain, Fernet Contact Encryption |
| **Infrastruktur** | Docker Compose (PostgreSQL, Redis, MinIO) |

---

## Cara Menjalankan di Lokal

### Opsi 1: Jalankan Langsung Tanpa Docker (Tercepat)

**1. Jalankan Backend (FastAPI — port `8000`)**
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
*Database demo dan data contoh (SPPG, sekolah, menu, batch, dan aturan) otomatis dibuat saat pertama kali berjalan. Dokumentasi interaktif API tersedia di `http://localhost:8000/docs`.*

**2. Jalankan Frontend (React + Vite — port `5173`)**
```bash
cd frontend
npm install
npm run dev
```
Buka `http://localhost:5173` di browser.

### Opsi 2: Infrastruktur Database & Storage (Docker)
```bash
cp .env.example .env
docker compose up -d
# PostgreSQL otomatis memuat db/schema.sql saat inisialisasi pertama
```

---

## Keamanan, Privasi & Integritas Data

- **HTTPS / TLS Otomatis:** Reverse proxy Caddy menerbitkan sertifikat Let's Encrypt + header keamanan (`HSTS`, `X-Frame-Options`, `nosniff`).
- **Log Audit Tahan-Ubah:** Setiap event batch dirangkai dengan hash **SHA-256** (`prev_hash` → `hash`) secara *append-only* tanpa perlu blockchain.
- **Kepatuhan Privasi (UU PDP No. 27/2022):** Tidak menyimpan nama anak; kontak pelapor dienkripsi menggunakan **Fernet** dan dipisah pada tabel `report_contact`.
- **Akun Demo RBAC (di tombol *Login Petugas*):**

| Peran | No. HP | Kata Sandi |
|---|---|---|
| **Admin** | `081200000000` | `admin123` |
| **Pengawas KPPG / Dinkes** | `081200000002` | `demo123` |
| **Petugas Dapur SPPG** | `081200000001` | `demo123` |

---

## Rencana Pilot (Pemerintah & Mitra SPPG)

Kami membuka peluang kolaborasi **uji coba (pilot) 1–2 bulan di 3–5 SPPG** untuk mengukur efektivitas sistem di lapangan dengan metrik objektif:

1. **Persentase batch tercatat lengkap** dari proses masak hingga sajikan.
2. **Jumlah pelanggaran waktu/suhu** yang berhasil tertangkap sebelum makanan didistribusikan.
3. **Kecepatan deteksi dini** (waktu dari keluhan pertama hingga alert klaster diterima pengawas).
4. **Efisiensi operasional** (tambahan waktu kerja petugas dapur dalam menit per hari).

---

## Lisensi

Proyek ini dilisensikan di bawah [Apache License 2.0](LICENSE) agar dapat diadopsi, diaudit, dan dikembangkan secara terbuka oleh instansi pemerintah, akademisi, maupun mitra pengelola SPPG.
