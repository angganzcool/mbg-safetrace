# Arsitektur MBG SafeTrace

## 1. Tujuan desain

- **Sederhana dipakai petugas dapur** — pencatatan harus selesai dalam hitungan detik, bisa offline.
- **Bukti yang sulit dipalsukan** — stempel waktu server, foto wajib, log audit berantai.
- **Deteksi dini** — keluhan dari penerima memicu alert klaster sebelum jadi kasus massal.
- **Murah dioperasikan** — satu VPS cukup untuk fase pilot.
- **Bukan pengganti lab/SOP resmi** — sistem membantu kepatuhan dan peringatan.

## 2. Aktor

| Aktor | Peran |
|---|---|
| Petugas SPPG | Mencatat batch, suhu, pengemasan, pengiriman |
| Driver/kurir | Mencatat keberangkatan dan kedatangan |
| Penerima di sekolah (guru/petugas) | Konfirmasi terima, mencatat jam sajikan |
| Pelapor (guru/siswa/orang tua) | Mengirim keluhan, tanpa login |
| Pengelola SPPG / mitra | Memantau dapur sendiri |
| Pengawas (KPPG, Dinkes, pemda) | Memantau banyak dapur, menindaklanjuti alert |
| Admin sistem | Mengelola aturan, pengguna, dan wilayah |

## 3. Gambaran komponen

```mermaid
flowchart LR
  subgraph Klien
    A[PWA Petugas SPPG<br/>offline-first]
    B[PWA Pelapor<br/>form keluhan + foto]
    C[Dashboard Pengawas]
  end

  subgraph Backend
    G[API Gateway / FastAPI]
    R[Rule Engine]
    K[Cluster Detector]
    N[Notifier]
    W[Worker / Scheduler]
  end

  subgraph Data
    P[(PostgreSQL)]
    Q[(Redis)]
    M[(MinIO<br/>foto)]
  end

  I[Sensor IoT ESP32<br/>suhu / gas] -->|MQTT / HTTPS| G
  A --> G
  B --> G
  C --> G
  G --> P
  G --> M
  G --> Q
  Q --> W
  W --> R
  W --> K
  R --> N
  K --> N
  N --> WA[WhatsApp / Telegram]
  R --> P
  K --> P
```

## 4. Modul

### 4.1 Pelacak batch
- Satu **batch** = satu produksi menu untuk satu SPPG pada satu hari/sesi.
- Setiap batch menghasilkan **QR** (tempel di wadah/ompreng besar atau tanda terima).
- **Event** ditambahkan berurutan: `COOKED`, `PACKED`, `DISPATCHED`, `RECEIVED`, `SERVED`.
- Setiap event membawa: waktu (server), pengguna, lokasi opsional, suhu opsional, foto opsional.
- Event bersifat *append-only*; koreksi dilakukan dengan event baru, bukan edit.

### 4.2 Pencatatan suhu
- Manual: input angka + foto termometer.
- Otomatis: sensor mengirim pembacaan ke `/v1/devices/{id}/readings`.
- Pembacaan dikaitkan ke batch lewat perangkat yang terpasang pada wadah/ruang.

### 4.3 Rule Engine
Aturan disimpan di database dan dapat diubah admin, tanpa deploy ulang. **Nilai default di bawah hanya contoh dan harus disesuaikan dengan SOP resmi BGN/Kemenkes.**

| Kode aturan | Kondisi (contoh) | Tindakan |
|---|---|---|
| `MAX_COOK_TO_SERVE` | selisih `COOKED` → `SERVED` melebihi X jam | Alert merah, tandai batch berisiko |
| `HOT_HOLD_TEMP` | suhu makanan panas turun di bawah batas selama Y menit | Alert kuning |
| `COLD_HOLD_TEMP` | suhu makanan dingin naik di atas batas | Alert kuning |
| `MISSING_EVENT` | batch tidak punya event `DISPATCHED` dalam Z menit setelah `PACKED` | Pengingat ke petugas |
| `NO_PHOTO_EVIDENCE` | event wajib-foto tidak berisi foto | Tandai tidak lengkap |
| `RISKY_MENU` | menu bertanda berisiko (mis. santan, telur, olahan basah) dengan batas waktu lebih ketat | Gunakan batas X yang lebih kecil |

### 4.4 Pelaporan penerima
- Form publik tanpa login: SPPG/sekolah, menu, jam makan, gejala (pilihan), jumlah terdampak (perkiraan), foto opsional.
- Kontak pelapor opsional dan terpisah dari konten laporan (lihat bagian privasi).
- Anti-spam: rate limit per IP/perangkat, deteksi duplikat sederhana.

### 4.5 Deteksi klaster
Dijalankan terjadwal (mis. tiap 5 menit) dan saat laporan baru masuk.

- **Aturan sederhana (fase 1):** jika ≥ N laporan untuk SPPG yang sama dalam jendela T jam (default contoh: N=3, T=24), buat alert klaster.
- **Penguatan:** pertimbangkan laporan dari beberapa sekolah yang dilayani SPPG yang sama; hubungkan ke batch yang disajikan pada hari itu.
- **Fase 2:** deteksi lonjakan statistik (mis. CUSUM) terhadap baseline laporan per SPPG/wilayah.
- Alert klaster otomatis menampilkan **batch terkait** dan **riwayat event/suhu** untuk mempercepat investigasi.

### 4.6 Notifier
- Kanal: WhatsApp gateway dan/atau Telegram Bot.
- Penerima ditentukan per SPPG dan wilayah (pengelola, KPPG, Dinkes).
- Pesan memuat ringkasan + tautan ke dashboard, tanpa data pribadi pelapor.

### 4.7 Modul opsional: klasifikasi foto
- Model ringan (mis. MobileNetV2 atau YOLO) sebagai **indikator visual awal**, bukan penentu layak/tidak layak.
- Membutuhkan dataset masakan Indonesia berlabel sendiri; dataset publik umumnya buah, sayur, dan daging mentah.
- Laporan foto dari modul 4.4 dapat menjadi sumber data berlabel (dengan persetujuan).

## 5. Alur utama

### 5.1 Siklus batch

```mermaid
sequenceDiagram
  participant S as Petugas SPPG
  participant API as API
  participant RE as Rule Engine
  participant D as Driver
  participant Sch as Sekolah
  participant N as Notifier

  S->>API: Buat batch (menu, porsi) → QR
  S->>API: Event COOKED (suhu, foto)
  S->>API: Event PACKED
  D->>API: Scan QR → DISPATCHED
  Sch->>API: Scan QR → RECEIVED
  Sch->>API: Event SERVED
  API->>RE: Evaluasi aturan tiap event
  RE-->>N: Alert jika melanggar
  N-->>S: Notifikasi WA/Telegram
```

### 5.2 Laporan dan klaster

```mermaid
sequenceDiagram
  participant P as Pelapor
  participant API as API
  participant CD as Cluster Detector
  participant N as Notifier
  participant V as Pengawas

  P->>API: Kirim laporan keluhan (+foto)
  API->>CD: Antrekan evaluasi (Redis)
  CD->>CD: Hitung laporan per SPPG dalam jendela waktu
  CD-->>API: Buat alert klaster + batch terkait
  API->>N: Kirim notifikasi
  N-->>V: WA/Telegram + tautan dashboard
```

## 6. Model data

Skema lengkap: [`db/schema.sql`](../db/schema.sql).

```mermaid
erDiagram
  SPPG ||--o{ BATCH : memproduksi
  SPPG ||--o{ SCHOOL : melayani
  SPPG ||--o{ USER_ACCOUNT : memiliki
  BATCH ||--o{ BATCH_EVENT : memiliki
  BATCH ||--o{ TEMPERATURE_LOG : memiliki
  BATCH ||--o{ BATCH_SCHOOL : didistribusikan_ke
  SCHOOL ||--o{ BATCH_SCHOOL : menerima
  SCHOOL ||--o{ REPORT : asal
  SPPG ||--o{ REPORT : terkait
  REPORT ||--o{ REPORT_MEDIA : memiliki
  SPPG ||--o{ ALERT : memicu
  BATCH ||--o{ ALERT : terkait
  RULE ||--o{ ALERT : sumber
  DEVICE ||--o{ TEMPERATURE_LOG : mengirim
```

## 7. API (ringkasan)

| Metode | Path | Keterangan |
|---|---|---|
| POST | `/v1/batches` | Buat batch, mengembalikan kode QR |
| POST | `/v1/batches/{id}/events` | Tambah event (append-only) |
| GET | `/v1/batches/{id}` | Detail batch + timeline + status risiko |
| POST | `/v1/batches/{id}/temperatures` | Catat suhu manual |
| POST | `/v1/devices/{id}/readings` | Pembacaan sensor |
| POST | `/v1/reports` | Kirim laporan keluhan (publik) |
| POST | `/v1/reports/{id}/media` | Unggah foto laporan |
| GET | `/v1/alerts` | Daftar alert (filter wilayah/SPPG/status) |
| PATCH | `/v1/alerts/{id}` | Ubah status (acknowledged, investigating, resolved) |
| GET | `/v1/dashboard/sppg/{id}` | Ringkasan kepatuhan dapur |
| GET/PUT | `/v1/rules` | Lihat/ubah aturan (admin) |

Autentikasi: JWT untuk pengguna terdaftar; endpoint laporan publik dilindungi rate limit dan token anti-bot.

## 8. Keamanan, integritas, dan privasi

- **RBAC:** peran per SPPG dan per wilayah; pengawas hanya melihat wilayahnya.
- **Stempel waktu server** menjadi acuan; waktu perangkat hanya disimpan sebagai metadata.
- **Offline-first:** event dibuat di perangkat, disinkronkan kemudian; selisih waktu perangkat vs server ditandai.
- **Log audit tahan-ubah:** setiap event menyimpan `prev_hash` dan `hash` (SHA-256 dari isi + hash sebelumnya). Perubahan diam-diam akan memutus rantai. Tidak perlu blockchain.
- **Foto:** disimpan di MinIO dengan URL bertanda tangan berumur pendek; EXIF lokasi dibersihkan kecuali untuk event yang memang membutuhkan.
- **Privasi:** jangan menyimpan nama anak. Kontak pelapor disimpan terpisah, terenkripsi, dan hanya diakses pengawas berwenang. Patuhi UU Pelindungan Data Pribadi (UU No. 27 Tahun 2022) dan sediakan persetujuan eksplisit serta kebijakan retensi.
- **Anti-penyalahgunaan:** rate limit, deteksi duplikat, dan verifikasi silang laporan terhadap batch yang benar-benar didistribusikan.

## 9. Deployment

Fase pilot: satu VPS dengan Docker Compose (API, worker, PostgreSQL, Redis, MinIO, reverse proxy). Cadangan harian PostgreSQL dan MinIO ke penyimpanan terpisah.

Fase lanjut: pisahkan database terkelola, antrean, dan penyimpanan objek; tambahkan observabilitas (log terpusat, metrik, alert uptime).

## 10. Keterbatasan yang jujur

- Data hanya sebaik input petugas. Foto wajib, sensor otomatis, dan audit acak mengurangi risiko, tapi tidak menghilangkannya.
- Kecukupan batas waktu/suhu harus mengikuti SOP resmi, bukan angka contoh di dokumen ini.
- Deteksi klaster memberi peringatan dini, bukan diagnosis penyebab. Konfirmasi tetap lewat investigasi dan uji lab.
- Model foto tidak dapat mendeteksi kontaminasi bakteri yang tidak terlihat.

## 11. Roadmap

| Fase | Isi |
|---|---|
| 0 | Skema, API dasar, QR, event batch, aturan waktu |
| 1 | PWA petugas offline-first, form laporan publik, alert klaster sederhana, notifikasi |
| 2 | Pilot 3–5 SPPG, dashboard pengawas, pengukuran metrik |
| 3 | Sensor IoT suhu/gas, deteksi lonjakan statistik |
| 4 | Klasifikasi foto (indikator awal), integrasi sistem BGN/pemda jika ada API |
