# Proposal Pilot — MBG SafeTrace (30 Hari · 3–5 Dapur SPPG)

> **Catatan Posisi:** MBG SafeTrace adalah inisiatif teknologi independen (*bukan* sistem resmi Badan Gizi Nasional). Sistem ini berperan sebagai **alat bantu pencegahan operasional dan deteksi dini**, bukan pengganti uji laboratorium maupun SOP resmi BGN/Kemenkes/BPOM.

---

## 1. Ringkasan Eksekutif

Program Makan Bergizi Gratis (MBG) melibatkan ribuan dapur penyedia (**SPPG**) dan jutaan porsi harian. Di lapangan, insiden keamanan pangan umumnya berakar pada tiga celah operasional:
1. **Jeda masak-ke-konsumsi melewati batas aman** (*danger zone* suhu 5°C–60°C).
2. **Pencatatan suhu dan waktu masih berbasis kertas**, sehingga sulit diaudit secara *real-time* sebelum makanan disantap siswa.
3. **Keluhan penerima terlambat terkumpul**, sehingga klaster gejala baru terlihat setelah jumlah terdampak meluas.

**MBG SafeTrace** menutup celah tersebut tanpa mewajibkan pengadaan perangkat IoT mahal di hari pertama—cukup menggunakan **smartphone petugas + termometer dapur standar** (dan tetap siap menerima sensor ESP32 di fase lanjut).

---

## 2. Mengapa Pendekatan Ini Realistis untuk Pilot?

| Aspek | Pencatatan Kertas Tradisional | Sensor IoT Khusus Saja | **MBG SafeTrace (Software-First)** |
|---|---|---|---|
| **Biaya Awal per Dapur** | Rendah, tapi sulit diaudit | Tinggi (hardware + kalibrasi) | **Sangat rendah** (cukup HP + QR cetak) |
| **Bukti Tahan-Ubah** | Mudah diisi belakangan | Hanya membaca wadah tertentu | **Stempel waktu server + SHA-256 hash chain + foto** |
| **Deteksi Dini Sekolah** | Laporan manual terpisah | Tidak menangkap gejala siswa | **Form publik tanpa login + deteksi klaster 24 jam** |
| **Kesiapan Integrasi IoT** | Tidak ada | Terkunci vendor | **Tersedia endpoint `/v1/devices/{id}/readings`** |

---

## 3. Desain Uji Coba (Pilot 30 Hari)

- **Skala:** 3–5 SPPG mitra/yayasan dan sekolah-sekolah binaannya.
- **Perangkat yang Dibutuhkan:**
  - 1 smartphone/tablet per dapur SPPG & kurir (akses web/HTTPS).
  - 1 termometer pangan digital standar di dapur.
  - Printer label atau cetak kertas QR harian per batch.
- **Alur Harian Petugas (Target < 3 menit per batch):**
  1. Dapur membuat batch → cetak/tempel **QR unik**.
  2. Petugas mencatat `COOKED` & `PACKED` (+ suhu & foto termometer).
  3. Kurir scan QR saat `DISPATCHED`; pihak sekolah scan saat `RECEIVED` & `SERVED`.
  4. Guru/orang tua dapat mengirim laporan keluhan tanpa login bila ditemukan kejanggalan makanan.

---

## 4. Metrik Keberhasilan yang Diukur

Selama 30 hari pilot, evaluasi dilakukan secara objektif melalui empat metrik berikut:
1. **Kelengkapan Pencatatan Batch (%):** Persentase batch yang memiliki jejak lengkap dari `COOKED` hingga `SERVED`.
2. **Pencegahan Dini Sebelum Distribusi:** Jumlah pelanggaran waktu/suhu (`MAX_COOK_TO_SERVE`, `HOT_HOLD_TEMP`) yang tertangkap Rule Engine sebelum makanan dikonsumsi.
3. **Kecepatan Deteksi Klaster:** Waktu dari laporan keluhan pertama hingga pengawas (Dinkes/KPPG/Pengelola) menerima notifikasi alert klaster.
4. **Beban Kerja Petugas:** Rata-rata tambahan waktu input petugas per hari (menit/hari).

---

## 5. Kepatuhan Privasi & Keamanan Data

- **UU PDP No. 27 Tahun 2022:** Sistem **tidak menyimpan nama anak**.
- **Pemisahan & Enkripsi Kontak:** Kontak pelapor bersifat opsional, dienkripsi (Fernet), dan disimpan di tabel terpisah (`report_contact`) yang hanya dapat diakses pengawas berwenang.
- **Audit Log Tahan-Ubah:** Setiap event batch disimpan secara *append-only* dan dirangkai dengan hash SHA-256 (`prev_hash` → `hash`).

---

## 6. Model Adopsi & Keberlanjutan

- **Untuk Mitra / Yayasan Pengelola SPPG:** Langganan SaaS ringan per dapur per bulan sebagai bukti kepatuhan SOP harian untuk mitigasi risiko penutupan/sanksi.
- **Untuk Pemerintah Daerah / Dinkes / KPPG:** Dashboard pemantauan lintas dapur per wilayah (`region_scope`) atau *self-hosted deployment* berbasis Docker di infrastruktur pemda (lisensi **Apache-2.0** untuk modul inti).

---

*Tertarik menjalankan pilot di wilayah atau SPPG Anda? Hubungi inisiator proyek, **Anggan Wicaksono**, melalui [LinkedIn](https://www.linkedin.com/in/anggan/) atau halaman [GitHub Repository](https://github.com/angganzcool/mbg-safetrace).*
