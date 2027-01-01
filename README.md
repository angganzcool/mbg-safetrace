<div align="center">

<img src="docs/images/banner-mbg-safetrace.jpg" alt="MBG SafeTrace — Pelacakan Keamanan Pangan & Deteksi Dini" width="100%" />

# MBG SafeTrace

**Platform Pelacakan Keamanan Pangan (*Batch Traceability*) & Deteksi Dini Klaster Keluhan untuk Program Makan Bergizi Gratis (MBG)**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-mbg.humblee.shop-10b981?style=for-the-badge&logo=googlechrome&logoColor=white)](https://mbg.humblee.shop)
[![HTTPS Secured](https://img.shields.io/badge/HTTPS-Let's%20Encrypt%20TLS-059669?style=for-the-badge&logo=letsencrypt&logoColor=white)](Caddyfile)
[![Release](https://img.shields.io/github/v/release/angganzcool/mbg-safetrace?include_prereleases&style=for-the-badge&color=0f766e)](https://github.com/angganzcool/mbg-safetrace/releases)
[![Proposal Pilot](https://img.shields.io/badge/Proposal%20Pilot-30%20Hari%20(3--5%20SPPG)-0f172a?style=for-the-badge)](docs/PILOT_PROPOSAL.md)

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-emerald.svg)](LICENSE)
[![CI](https://github.com/angganzcool/mbg-safetrace/actions/workflows/ci.yml/badge.svg)](https://github.com/angganzcool/mbg-safetrace/actions/workflows/ci.yml)
[![Backend: FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688.svg)](backend/app/main.py)
[![Frontend: React + Vite](https://img.shields.io/badge/Frontend-React%20%2B%20Vite-61DAFB.svg)](frontend/src/App.tsx)

</div>

> **Status:** MVP Pra-Pilot Live (`https://mbg.humblee.shop` menggunakan **data dummy simulasi**). Proyek ini merupakan **inisiatif independen** dan **bukan** produk resmi Badan Gizi Nasional (BGN).  
> **Catatan Penting:** Sistem ini adalah *alat bantu pencegahan operasional dan deteksi dini*. Sistem ini **tidak menggantikan** uji laboratorium, inspeksi sanitasi, maupun SOP resmi BGN/Kemenkes/BPOM.

---

## Ringkasan Eksekutif (Untuk Pengawas Pemerintah, Mitra SPPG & Investor)

Kasus keracunan pangan pada program MBG berulang kali terjadi akibat tiga celah operasional yang bisa dicegah secara digital:
1. **Jeda masak-ke-saji terlalu lama** hingga masuk *danger zone* pertumbuhan bakteri.
2. **Suhu penyimpanan & distribusi tidak terpantau real-time**, karena pencatatan masih berbasis kertas.
3. **Keluhan penerima terlambat terdeteksi**, baru disadari setelah klaster korban membesar.

| Sebelum (Administratif/Kertas) | Sesudah (**MBG SafeTrace**) |
|---|---|
| Catatan waktu & suhu mudah diisi belakangan | Stempel waktu server + foto termometer + **rantai hash SHA-256** (*append-only*) |
| Pelanggaran suhu baru ketahuan saat investigasi | **Rule Engine otomatis** langsung memberi peringatan sebelum makanan disantap |
| Laporan sekolah/orang tua tersebar di grup chat | **Form publik tanpa login** + deteksi klaster otomatis dalam jendela 24 jam |
| Butuh biaya hardware mahal untuk mulai | **Software-first**: cukup smartphone petugas + termometer dapur standar |

---

## Tampilan Aplikasi Live (`https://mbg.humblee.shop`)

<div align="center">
  <img src="docs/images/ui-dashboard-hero.png" alt="Dashboard Eksekutif MBG SafeTrace" width="100%" />
  <p><em>Dashboard Eksekutif &amp; Mode Presentasi 4 Langkah: ringkasan KPI multi-wilayah, metrik kecepatan input, dan navigasi terpandu.</em></p>
</div>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/ui-dashboard-charts.png" alt="Indeks Kepatuhan SPPG & Telemetry Suhu" width="100%" />
      <br />
      <sub><strong>Indeks Kepatuhan 3 Unit SPPG &amp; Telemetry Suhu (°C)</strong> — memantau rantai panas (≥ 60°C) dan rantai dingin (≤ 5°C).</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/ui-batch-qr.png" alt="Pelacak Batch & Stiker Label QR Ompreng" width="100%" />
      <br />
      <sub><strong>Stiker Label QR Ompreng Siap Cetak &amp; Scanner Kamera</strong> — verifikasi SHA-256 dan pratinjau foto bukti QC.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/images/ui-report-form.png" alt="Form Laporan Sekolah UU PDP" width="85%" />
      <br />
      <sub><strong>Form Pelaporan Keamanan Pangan Sekolah (Tanpa Login)</strong> — arsitektur privasi UU PDP No. 27/2022 &amp; deteksi klaster 24 jam.</sub>
    </td>
  </tr>
</table>

---

## Alur Kerja Sistem

<div align="center">
  <img src="docs/images/alur-safetrace.jpg" alt="Alur Kerja MBG SafeTrace: Dapur SPPG -> Distribusi -> Sekolah -> Dashboard Pengawas" width="100%" />
</div>

1. **Pelacak Batch & QR di Dapur SPPG:** Setiap batch masakan menghasilkan kode **QR unik** (`/v1/batches/{id}/qr.png`). Petugas mencatat tahap `COOKED` → `PACKED` → `DISPATCHED` → `RECEIVED` → `SERVED` beserta suhu dan foto bukti (*append-only* + **SHA-256 hash chain**).
2. **Rule Engine Otomatis:** Aturan `MAX_COOK_TO_SERVE`, `HOT_HOLD_TEMP`, `COLD_HOLD_TEMP`, `MISSING_DISPATCH`, dan `NO_PHOTO_EVIDENCE` mengevaluasi setiap batch secara otomatis tanpa perlu deploy ulang.
3. **Pelaporan Penerima & Deteksi Klaster:** Guru, siswa, atau orang tua mengirim keluhan tanpa login (foto opsional, kontak dienkripsi Fernet & dipisah sesuai **UU PDP No. 27/2022**). Lonjakan laporan per SPPG dalam 24 jam (`REPORT_CLUSTER`) otomatis memicu alert ke pengawas & menautkan batch hari itu.
4. **Notifikasi & Dashboard Pengawas:** Pengelola SPPG, KPPG, dan Dinkes memantau tingkat kepatuhan per wilayah dan menindaklanjuti alert (`acknowledged` → `investigating` → `resolved`), dengan dukungan notifikasi **Telegram Bot / Webhook**.

---

## Fitur Utama & Kesiapan Produksi

| Modul | Kemampuan yang Sudah Berjalan |
|---|---|
| **Pelacak Batch & Label QR** | Registrasi batch, stiker **Label Ompreng QR siap cetak**, scanner QR kamera (`html5-qrcode`), kompresi foto otomatis di browser |
| **Integritas Data & Bukti QC** | Rantai hash **SHA-256** (`prev_hash` + `hash`) *append-only* + modal pratinjau foto bukti termometer/segel |
| **Telemetry & Rule Engine** | Pemantauan rantai panas (`≥ 60°C`) & rantai dingin (`≤ 5°C`), batas waktu masak-ke-saji, dan saklar aturan SOP dinamis |
| **Pelaporan Sekolah (UU PDP)** | Form tanpa login, *rate-limiting* anti-spam, kontak terenkripsi Fernet + log audit dekripsi khusus pengawas |
| **Deteksi Klaster 24 Jam** | Pengelompokan lonjakan laporan otomatis per SPPG + penautan langsung ke batch produksi terkait |
| **Mode Presentasi Eksekutif** | Dock panduan presentasi interaktif 4 langkah & tombol pengisian skenario cepat untuk demo ke SPPG/pemda |
| **RBAC, Backup & Deploy VPS** | Mode ketat JWT (`REQUIRE_AUTH`), webhook Telegram/WA, `Docker Compose` + PostgreSQL 16 + HTTPS otomatis + backup harian `.sql.gz` |

---

## Arsitektur, Skema & Dokumentasi

- [Proposal Pilot 30 Hari (3–5 SPPG) — Untuk Pemerintah & Mitra](docs/PILOT_PROPOSAL.md)
- [Dokumen Arsitektur Lengkap & Diagram Mermaid](docs/ARCHITECTURE.md)
- [Skema Database PostgreSQL (Append-Only Trigger & Enkripsi Kontak)](db/schema.sql)
- [Panduan Deploy VPS + HTTPS (`mbg.humblee.shop`)](docs/DEPLOY_VPS.md)

| Lapisan | Teknologi |
|---|---|
| **Backend API** | Python 3.12, FastAPI, SQLAlchemy 2.0, Pydantic |
| **Database** | PostgreSQL 16 (produksi) / SQLite (dev lokal instan) |
| **Frontend & Dashboard** | React, TypeScript, Vite, Tailwind CSS |
| **Keamanan & Integritas** | JWT Auth, SHA-256 Hash Chain, Fernet Encryption, Let's Encrypt TLS |

---

## Akun Demo RBAC (di Live Demo `https://mbg.humblee.shop`)

Klik tombol **Login Petugas** di kanan atas aplikasi untuk mencoba peran berbeda:

| Peran | No. HP | Kata Sandi |
|---|---|---|
| **Admin Sistem** | `081200000000` | `admin123` |
| **Pengawas KPPG / Dinkes** | `081200000002` | `demo123` |
| **Petugas Dapur SPPG** | `081200000001` | `demo123` |

---

## Cara Menjalankan di Lokal

### Opsi 1: Jalankan Langsung Tanpa Docker (Tercepat)
```bash
# 1. Backend (port 8000)
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 2. Frontend (port 5173)
cd frontend
npm install
npm run dev
```

### Opsi 2: Infrastruktur Lengkap (Docker Compose)
```bash
cp .env.example .env
docker compose up -d --build
```

---

## Rencana Pilot & Peta Jalan

- **Fase 0–1 (Selesai — MVP Saat Ini):** Skema DB tahan-ubah, API FastAPI, QR per batch, Rule Engine, Form Publik UU PDP, Deteksi Klaster, Dashboard Visual, dan Deployment HTTPS.
- **Fase 2 (Target Berikutnya — Pilot 3–5 SPPG selama 1–2 Bulan):** Uji coba lapangan mengukur kelengkapan pencatatan batch, pelanggaran suhu yang dicegah sebelum distribusi, kecepatan deteksi klaster, serta integrasi antrean offline (PWA).
- **Fase 3–4 (Skala Wilayah):** Sensor IoT ESP32 suhu/gas, deteksi lonjakan statistik (CUSUM), dan dukungan klasifikasi visual awal berbasis dataset masakan Indonesia.

---

## Kontak & Kolaborasi

Tertarik melakukan **pilot di SPPG/pemda**, kolaborasi riset, atau kemitraan investasi?
- **Pengembang / Inisiator:** Anggan Wicaksono — [LinkedIn](https://www.linkedin.com/in/anggan/) · [GitHub (@angganzcool)](https://github.com/angganzcool)
- **Live Demo:** [https://mbg.humblee.shop](https://mbg.humblee.shop)
- **Forum Diskusi & Tanya Jawab:** [GitHub Discussions](https://github.com/angganzcool/mbg-safetrace/discussions)
- **Laporan Bug & Masukan Teknis:** [GitHub Issues](https://github.com/angganzcool/mbg-safetrace/issues)

> ⭐ Jika proyek ini bermanfaat untuk ekosistem keamanan pangan MBG di Indonesia, silakan berikan **Star** di kanan atas repositori ini atau ajukan pertanyaan di **Discussions**.

---

## Lisensi

Proyek ini dilisensikan di bawah [Apache License 2.0](LICENSE) agar dapat diaudit, diadopsi, dan dikembangkan secara terbuka oleh instansi pemerintah, akademisi, maupun mitra pengelola SPPG.
