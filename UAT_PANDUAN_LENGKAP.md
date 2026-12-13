# Panduan UAT Lengkap — Andalas Residence (Semua Proses Bisnis)

**Versi Dokumen:** 2.0 (Pembaruan 13 Desember 2026)  
**Lingkungan Uji:** `https://andalasresidence.unand.ac.id` (atau server staging/lokal)  
**Password Seluruh Akun UAT (`uat.*`):** `password` (login melalui `/login` biasa)

---

## 1. Persiapan Sebelum Pengujian

Agar seluruh akun siap pakai, struktur tabel refund terbaru, dan daftar harga 10 gedung tahun 2027 sudah aktif di server, jalankan 2 langkah berikut **melalui panel Superadmin → Dev Tools** (`/admin/dev-tools`) atau lewat terminal server:

### Opsi A — Melalui Web UI (Disarankan)
1. Login sebagai **Superadmin** (`uat.superadmin@unand.ac.id` / `password`).
2. Buka menu **Dev Tools & Seeder** (`/admin/dev-tools`).
3. Klik **Jalankan Migrate (`--force`)** — otomatis menerapkan migrasi tabel refund kelebihan bayar & sinkronisasi tarif 10 gedung terbaru 2027.
4. Pada daftar Seeder, klik **Jalankan** pada **`FullBusinessUatSeeder`** (otomatis membuat seluruh akun staf, akun pendaftaran awal, dan akun operasional siap uji untuk semua proses bisnis tanpa menghapus data/transaksi penghuni asli).

### Opsi B — Melalui Terminal Server (Docker)
```bash
docker compose exec -T andalas-app php artisan migrate --force
docker compose exec -T andalas-app php artisan db:seed --class=FullBusinessUatSeeder --force --no-interaction
```

> **Catatan:** Menjalankan ulang `FullBusinessUatSeeder` bersifat **idempoten** (aman dijalankan berulang kali, tidak menduplikasi akun/tiket/pembayaran, dan hanya mereset password akun `uat.*` menjadi `password`).

---

## 2. Daftar Lengkap Akun UAT (Password: `password`)

### 2.1 Akun Staf, Pimpinan, dan Petugas Lapangan (`@unand.ac.id`)

| Email Login | Role Aplikasi | Fokus Pengujian |
|---|---|---|
| `uat.superadmin@unand.ac.id` | Superadmin | Dev Tools, Master Data, Harga Gedung 2027, Akun Internal, Verifikasi Pembayaran & Refund, Audit Log |
| `uat.pengelola@unand.ac.id` | Admin Layanan (Pengelola) | Daftar Pengajuan, Kelola Pendaftaran, Skema Cicilan/0 DP (persetujuan offline pimpinan), Verifikasi Pembayaran & Refund, Sewa Umum |
| `uat.pimpinan@unand.ac.id` | Pimpinan | Dashboard Eksekutif, Rekap Tagihan (Clearing UKT), Laporan Keuangan, Laporan Aset, Monitoring Logbook Teknisi |
| `uat.fasilitator@unand.ac.id` | Fasilitator (Gedung Utama UAT) | Kegiatan & Absensi QR (Muslim & Non-Muslim), Monitoring Perizinan, Pemetaan & Status Kamar, Finalisasi Check-out |
| `uat.fasilitator2@unand.ac.id` | Fasilitator (Gedung Pembanding) | Uji isolasi akses lintas gedung (tidak dapat melihat/memproses penghuni gedung lain) |
| `uat.inspeksi@unand.ac.id` | Petugas GO (Mobile) | Tampilan Mobile Shell GO, Inspeksi Check-out berbasis Kartu Kamar, Pemetaan Kamar, uji penolakan `/pelaporan` |
| `uat.teknisi@unand.ac.id` | Teknisi Utama (Mobile) | Tampilan Mobile Shell Teknisi, Filter Ringkas, Ambil & 1-Klik `Tandai Selesai`, Kompresi Foto Cepat, Logbook Harian |
| `uat.teknisi2@unand.ac.id` | Teknisi 2 (Mobile) | Pengujian klaim dan logbook pembanding |
| `uat.aset@unand.ac.id` | Admin Aset | Kelola Gedung, Kelola Kamar, Harga Gedung, Stok Keseluruhan, Kelola Aset |

### 2.2 Akun Operasional Siap Pakai (Langsung Uji Tanpa Perlu Daftar Dulu)

Seluruh akun aktif di bawah ditempatkan di gedung kewenangan `uat.fasilitator@unand.ac.id` sehingga alur lintas peran langsung tersambung.

| Email Login | NIM | Kategori & Status | Kondisi Awal & Skenario yang Langsung Bisa Diuji |
|---|---|---|---|
| `uat.binaan.muslim@student.unand.ac.id` | `2699770001` | Mahasiswa Binaan · Islam · `aktif` | Siap langsung **Scan QR Absensi (Geolocation)**, ajukan **Izin Pulang Kampung / Izin Kegiatan**, dan cek **Rekap Absensi Bulanan (Iqob / Reward)**. |
| `uat.binaan.nonmuslim@student.unand.ac.id` | `2699770002` | Mahasiswa Binaan · Kristen · `aktif` | Siap langsung **Absensi Ibadah Akhir Pekan (Sabtu–Minggu)** dengan foto selfie + ringkasan kegiatan ibadah dan cek rekap non-muslim. |
| `uat.lapor.rusak@student.unand.ac.id` | `2699770003` | Penghuni Aktif · `aktif` | Kamar sudah dilengkapi aset. Memiliki **1 tiket aktif (`menunggu_triage`)** siap diambil & diselesaikan `uat.teknisi`, serta **1 tiket `selesai`** siap diuji **Rating & Komplain**. Juga siap membuat laporan baru. |
| `uat.co.binaan@student.unand.ac.id` | `2699770004` | Mahasiswa Binaan · `aktif` | Penghuni aktif (0 tunggakan) siap klik **Ajukan Check-out** untuk skenario Mahasiswa Binaan. |
| `uat.co.hunian@student.unand.ac.id` | `2599770005` | Mahasiswa Hunian · `aktif` | Penghuni angkatan senior (0 tunggakan) siap klik **Ajukan Check-out** untuk skenario Mahasiswa Hunian. |
| `uat.co.inspeksi@student.unand.ac.id` | `2699770006` | Mahasiswa Aktif · **Sudah Ajukan CO** | Pengajuan check-out berstatus `diajukan` + inspeksi `menunggu` pada kamar ber-aset. Langsung muncul di kartu kamar **Inspeksi Check-out (`uat.inspeksi`)** lalu **Finalisasi Check-out (`uat.fasilitator`)**. |
| `uat.bayar.normal@student.unand.ac.id` | `2699770007` | Calon Penghuni · Bukti Terunggah | Tagihan `Rp 2.500.000` + bukti bayar `UAT-PAY-NORMAL-001` (`Rp 2.500.000`, `menunggu_verifikasi`) siap disahkan/ditolak di **Verifikasi Pembayaran**. |
| `uat.bayar.lebih@student.unand.ac.id` | `2699770008` | Calon Penghuni · **Lebih Bayar** | Tagihan `Rp 500.000` + bukti bayar `UAT-PAY-LEBIH-001` (**`Rp 600.000`**, lebih `Rp 100.000`) siap uji **Sahkan Lebih Bayar → Auto-Refund Rp 100.000 → Pendapatan Bersih Realtime**. |
| `uat.bebas.asrama@student.unand.ac.id` | `2599770009` | Eks-Penghuni · `keluar` | Riwayat kamar selesai + tagihan `lunas` (0 tunggakan), siap dicek pada **Rekap Tagihan Keuangan (Clearing UKT)** (`/keuangan/rekap-tagihan`). |

### 2.3 Akun Pendaftaran Awal (`calon` — Uji Registrasi dari Nol)

| Email Login | Kategori Profil | Skenario Pendaftaran |
|---|---|---|
| `uat.lokal@student.unand.ac.id` | Maba Lokal Non-KIP-K (`S1`) | Daftar kamar reguler (Sharing) atau undang teman (Eksklusif), unggah berkas & bukti bayar |
| `uat.kipk@student.unand.ac.id` | Maba Lokal KIP-K (`S1`) | Terdaftar otomatis di roster KIP-K: alokasi kamar tanpa bayar di muka, langsung `Terisi Administratif` |
| `uat.teman@student.unand.ac.id` | Maba Lokal Non-KIP-K (`S1`) | Terima undangan kamar bersama / eksklusif dari `uat.lokal` |
| `uat.bulanan@student.unand.ac.id` | Mahasiswa Non-Maba (`S1`) | Pendaftaran skema bulanan / per 6 bulan |
| `uat.s2@student.unand.ac.id` / `uat.s3@student.unand.ac.id` | Pascasarjana (`S2` / `S3`) | Pendaftaran mandiri pascasarjana |
| `uat.internasional@student.unand.ac.id` | Mahasiswa Internasional | Jalur mahasiswa internasional / sponsor |
| `uat.asn@unand.ac.id` | ASN / Dosen UNAND | Pendaftaran Rusun ASN per unit/keluarga (Tahunan / 6 Bulan / Bulanan) |

---

## 3. Skenario Pengujian (Test Cases)

### Modul A — Harga Gedung Terbaru 2027 (10 Gedung) & Pengaturan Tarif

**Aktor:** `uat.superadmin@unand.ac.id` atau `uat.aset@unand.ac.id`  
**Menu / URL:** Gedung & Kamar → **Harga Gedung** (`/admin/pengaturan-harga`) dan Landing Page publik (`/`, `/unit`)

| Kode | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|
| **UAT-PRC-01** | Buka `/admin/pengaturan-harga` lalu periksa tabel harga ke-10 gedung (`RPX A`, `Rusunawa B`, `Pupera Puteri C`, `Menpera D`, `RMS E`, `Oren F`, `Hijau G`, `Pupera Putera H`, `Rusun Nakes`, `Rusun ASN`). | Seluruh tarif Tahunan, Per 6 Bulan, Bulanan, Harian Mahasiswa, dan Harian Umum sesuai PDF daftar harga 2027 Pak Zul (mis. RPX Standar 6 bln Rp 1.500.000/org, Rusunawa Premium 6 bln Rp 4.000.000/org, Nakes Premium 6 bln Rp 2.000.000/org, ASN Premium Rp 10.800.000/thn). | `[ ]` |
| **UAT-PRC-02** | Periksa kategori gedung **Rusun Nakes** pada halaman Pengaturan Harga / Kelola Gedung. | Tipe `Premium` & `Medium` khusus **Perempuan** (4 orang), sedangkan `Umum` & `Umum VIP` berstatus **Campur** dengan kapasitas maksimal **1 keluarga**. | `[ ]` |
| **UAT-PRC-03** | Pastikan form Editor Tarif tidak langsung terbuka memenuhi layar; klik tombol **Tambah / Edit Tarif** pada salah satu gedung. | Editor tarif tampil di dalam modal/sheet hanya saat tombol diklik, bukan permanen di atas tabel. | `[ ]` |

> **Catatan Konfirmasi Tarif:** Pada PDF Pak Zul halaman 2 untuk **Asrama Oren (F) — Standar (Per 6 Bulan Perorang)** tertulis `15.000.000` (indikasi salah ketik 1 angka nol karena tahunannya `2.500.000`). Di sistem telah dinormalisasi menjadi **`Rp 1.500.000`**.

---

### Modul B — Pendaftaran Asrama & Pengelolaan Pengajuan

**Aktor:** `uat.lokal@student.unand.ac.id`, `uat.kipk@student.unand.ac.id`, `uat.asn@unand.ac.id`, `uat.pengelola@unand.ac.id`  
**Menu / URL:** Mahasiswa `/mahasiswa/registration` · Pengelola `/admin/residence-workflow`

| Kode | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|
| **UAT-REG-01** | Login `uat.pengelola`, buka **Kelola Pendaftaran**, pastikan kategori Lokal Non-KIP-K & KIP-K aktif beserta batas waktu pendaftaran masing-masing kategori. | Pengaturan batas waktu pendaftaran tersedia per kategori, dan daftar gedung/harga tampil sesuai tarif 2027. | `[ ]` |
| **UAT-REG-02** | Login `uat.lokal`, lengkapi Data Hunian, pilih gedung & kamar (Sharing), unggah berkas wajib dan bukti transfer. | Status berubah menjadi **Terisi Administratif** (`admin_occupied`) tanpa memerlukan proses check-in digital; berkas lengkap otomatis menjadikan status penghuni **Aktif** (sementara status verifikasi DPUB tetap terpisah `menunggu_verifikasi`). | `[ ]` |
| **UAT-REG-03** | Login `uat.kipk`, lakukan pendaftaran jalur KIP-K hingga selesai berkas. | Tidak ditagih pembayaran di muka; kamar langsung berstatus **Terisi Administratif** dan penghuni menjadi **Aktif**. | `[ ]` |
| **UAT-REG-04** | Login `uat.pengelola`, buka **Daftar Pengajuan**, klik **Atur Skema / Cicilan** untuk salah satu pendaftar lalu catat skema cicilan/penundaan (`0 DP`) beserta dasar persetujuan offline Pimpinan. | Skema pembiayaan tersimpan langsung oleh Pengelola (tanpa menunggu tombol ACC Pimpinan di sistem), dan jadwal termin muncul di tagihan penghuni. | `[ ]` |
| **UAT-REG-05** | Login `uat.pengelola`, buka **Sewa Umum & Summer Course**. | Daftar penyewa umum dan tombol **Tambah Pengajuan** terpisah rapi (tidak bertumpuk dalam satu form panjang). | `[ ]` |
| **UAT-REG-06** | Login SSO menggunakan email UNAND **non-student** (mis. `@unand.ac.id` / `@eng.unand.ac.id`, bukan `@student.unand.ac.id`) lalu lengkapi dan konfirmasi simpan **Data Hunian**. | Akun otomatis dikenali sebagai **ASN / Dosen (Rusun ASN)** (bukan Mahasiswa); pada halaman Data Hunian, modal konfirmasi simpan, dan profil tidak muncul label `Mahasiswa` maupun `Program studi`. | `[ ]` |
| **UAT-REG-07** | Login akun mahasiswa (`uat.lokal`), buka **Data Hunian** (`/mahasiswa/data-hunian`), isi **Nomor HP / WA Orang Tua atau Wali** lalu simpan; cek kembali di **Profil Saya** dan **Data Penghuni** Admin (termasuk Export Excel). | Input `Nomor HP / WA Orang Tua atau Wali` tersedia khusus penghuni mahasiswa (tidak muncul untuk ASN), tersimpan rapi, tampil pada detail penghuni & Profil Saya, serta masuk kolom Export Excel Data Penghuni. | `[ ]` |

---

### Modul C — Verifikasi Pembayaran Normal, Lebih Bayar (Overpayment) & Refund Realtime

**Aktor:** `uat.pengelola@unand.ac.id` atau `uat.superadmin@unand.ac.id`  
**Menu / URL:** Operasional → **Verifikasi Pembayaran** (`/admin/verifikasi-pembayaran` atau `/admin_layanan/verifikasi-pembayaran`)

| Kode | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|
| **UAT-PAY-01** | Cari transaksi **`UAT-PAY-NORMAL-001`** (`uat.bayar.normal`, nominal `Rp 2.500.000`), klik **Verifikasi**. | Modal verifikasi menampilkan **preview gambar bukti transfer langsung di sisi kiri** dan detail + keputusan di sisi kanan tanpa perlu klik buka halaman baru. | `[ ]` |
| **UAT-PAY-02** | Pilih **Pembayaran Valid (Sahkan lunas)** lalu konfirmasi. | Transaksi berubah menjadi `Lunas`, KPI **Terverifikasi Lunas** dan **Total Dana Lunas** langsung bertambah `Rp 2.500.000`. | `[ ]` |
| **UAT-PAY-03** | Cari transaksi **`UAT-PAY-LEBIH-001`** (`uat.bayar.lebih`, tagihan `Rp 500.000`, transfer **`Rp 600.000`**), klik **Verifikasi**. | Modal menampilkan **Sisa Tagihan Rp 500.000** dan banner kuning peringatan **Kelebihan bayar Rp 100.000 terdeteksi**. | `[ ]` |
| **UAT-PAY-04** | Klik **Sahkan Pembayaran** pada `UAT-PAY-LEBIH-001`. | Sistem **TIDAK error/stuck**. Pembayaran disahkan `Lunas`, tagihan menjadi `Lunas` (`total_dibayar = Rp 500.000`), dan badge pada tab **Pengembalian Dana (Refund)** langsung bertambah `1` dengan nilai **Pengembalian Dana Rp 100.000**. | `[ ]` |
| **UAT-PAY-05** | Buka tab **Pengembalian Dana (Refund)**, klik **Tandai Sudah Dikembalikan** pada baris `UAT Bayar Lebih`, isi nama penerima & catatan, lalu klik **Simpan Pengembalian**. | Status berubah menjadi **Sudah Dikembalikan**, pengeluaran `Rp 100.000` otomatis tercatat di Buku Besar Keuangan, dan KPI **Pendapatan Bersih** langsung turun `Rp 100.000` secara realtime (dari `Rp 600.000` menjadi `Rp 500.000` untuk transaksi tersebut). | `[ ]` |
| **UAT-PAY-06** | Klik tombol **Export Excel** pada halaman Verifikasi Pembayaran. | File `.xlsx` terunduh berisi data pembayaran sesuai filter aktif (tanpa section Rekening Koran DPUB manual). | `[ ]` |

---

### Modul D — Absensi & Perizinan (Mahasiswa Binaan Muslim & Non-Muslim)

**Aktor:** `uat.fasilitator@unand.ac.id`, `uat.binaan.muslim@student.unand.ac.id`, `uat.binaan.nonmuslim@student.unand.ac.id`  
**Menu / URL:** Fasilitator: **Kegiatan & Absensi** (`/fasilitator/jadwal-kegiatan`), **Monitoring Perizinan** (`/fasilitator/perizinan`) · Mahasiswa: **Absensi** (`/mahasiswa/absensi`), **Perizinan** (`/mahasiswa/perizinan`)

| Kode | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|
| **UAT-ABS-01** | Login `uat.fasilitator`, buka **Kegiatan & Absensi**, buat kegiatan baru (pilih `Shalat Subuh` atau `Kegiatan Lainnya`), atur durasi QR (mis. 15 menit), lalu klik **Generate QR Code**. | QR Code aktif tampil beserta hitung mundur durasi & koordinat lokasi gedung. | `[ ]` |
| **UAT-ABS-02** | Login `uat.binaan.muslim` (di HP/browser dengan izin lokasi aktif), buka menu **Absensi**, pindai QR Code yang dibuat fasilitator. | Presensi tercatat `Hadir` dengan validasi geolokasi; penghuni binaan yang tidak scan hingga waktu habis otomatis berstatus `Alfa`. | `[ ]` |
| **UAT-ABS-03** | Login `uat.binaan.muslim`, buka menu **Perizinan**, isi rentang tanggal izin (H+1 meninggalkan asrama s.d. hari H kembali), pilih jenis (`Pulang Kampung` / `Izin Kegiatan`), isi alasan, lalu **Submit**. | Izin tercatat; selama rentang izin tersebut penghuni **tidak dihitung Alfa** pada presensi harian, dan muncul di **Monitoring Perizinan** fasilitator. | `[ ]` |
| **UAT-ABS-04** | Login `uat.binaan.nonmuslim`, buka menu **Absensi** (khususnya pada hari Sabtu/Minggu saat sesi ibadah akhir pekan terbuka). | Form ibadah akhir pekan tersedia: unggah/ambil foto selfie di tempat ibadah + isi ringkasan kegiatan ibadah → submit tersimpan; jika tidak submit otomatis `Alfa`. | `[ ]` |
| **UAT-ABS-05** | Cek **Rekap Absensi Akhir Bulan** baik di akun `uat.fasilitator` maupun masing-masing akun mahasiswa binaan. | **Muslim:** Alfa > 6 hari → badge **Iqob (Merah)**; hadir penuh → **Reward (Hijau)**. **Non-Muslim:** Alfa > 1 kali → badge **Iqob (Merah)**. | `[ ]` |

---

### Modul E — Pelaporan Kerusakan & Perbaikan Teknisi (Mobile)

**Aktor:** `uat.lapor.rusak@student.unand.ac.id`, `uat.teknisi@unand.ac.id`  
**Menu / URL:** `/pelaporan` (akses mobile-first pada HP untuk role `teknisi`)

| Kode | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|
| **UAT-TEK-01** | Login `uat.teknisi` menggunakan HP (atau mode responsive mobile), buka tab **Perbaikan** (`/pelaporan`). | Header menampilkan `Teknisi Asrama / Andalas Residence Mobile` dengan navigasi bawah 4 tab. Filter ringkas berupa chip status cepat + tombol `Filter`; **tidak ada dropdown `Semua teknisi`**; kartu tiket **`UAT-0001/...`** langsung tampil menonjol di bagian atas layar. | `[ ]` |
| **UAT-TEK-02** | Klik **Ambil & Kerjakan** lalu buka **Detail Perbaikan** pada tiket `UAT-0001/...`. | Tombol foto berlabel **`Lihat Foto Kerusakan`** (bukan `Lihat Foto Awal`). Bagian duplikat `Foto awal`, `Catat Progres Harian`, `Selesaikan Permohonan Perbaikan`, dan `Riwayat Progres & Status` **sudah tidak muncul**. | `[ ]` |
| **UAT-TEK-03** | Isi catatan perbaikan item, ketuk **Ambil Foto Langsung** dari kamera HP, lalu ketuk **`Tandai Selesai`**. | Foto dikompres otomatis di browser (`Mengoptimalkan ukuran foto...`), proses simpan selesai cepat (**< 5 detik**, bukan > 1 menit), dan **status tiket langsung berubah menjadi `Selesai`** dalam 1 langkah! | `[ ]` |
| **UAT-TEK-04** | Pindah ke tab **Logbook Harian**, ketuk **Catat Logbook Pekerjaan**, isi uraian, ambil foto langsung dari kamera HP, lalu klik **Simpan logbook**. | Foto dikompres otomatis dan tersimpan cepat tanpa membuat tiket kerusakan baru. | `[ ]` |
| **UAT-TEK-05** | Login `uat.lapor.rusak`, buka `/pelaporan`: (a) buat laporan baru dengan foto kamera; (b) buka tiket selesai **`UAT-0002/...`** dan kirim **Rating / Komplain**. | Laporan baru tersimpan cepat dengan nomor tiket otomatis; komplain/rating pada tiket selesai tercatat tanpa menimpa histori lama. | `[ ]` |

---

### Modul F — Check-out Penghuni, Mobile GO & Finalisasi Fasilitator

**Aktor:** `uat.co.binaan@student.unand.ac.id`, `uat.co.hunian@student.unand.ac.id`, `uat.inspeksi@unand.ac.id` (GO), `uat.fasilitator@unand.ac.id`  
**Menu / URL:** Mahasiswa `/mahasiswa/checkout` · GO `/go/checkout-inspection` · Fasilitator `/fasilitator/checkout-approval`

| Kode | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|
| **UAT-CO-01** | Login `uat.inspeksi` (Role **GO**) di HP. Periksa tampilan header, navigasi bawah, dan pencarian menu. | Role GO memakai **tampilan mobile app shell** (`GO Asrama / Andalas Residence Mobile` + 4 tab bawah: `Beranda`, `Inspeksi`, `Kamar`, `Profil`). Menu **`Pelaporan Kerusakan` sudah dihapus** dari navigasi GO, dan membuka `/pelaporan` secara langsung ditolak (`403 Forbidden`). | `[ ]` |
| **UAT-CO-02** | Buka tab **Inspeksi** (`/go/checkout-inspection`) sebagai `uat.inspeksi`. | Tampilan menggunakan **kartu kamar per gedung (bukan tabel)** lengkap dengan pencarian cepat, filter status (`Semua`, `Menunggu`, `Berlangsung`, `Selesai`), badge nomor kamar, nama penghuni (`UAT Siap Inspeksi GO`), jumlah aset, dan tombol **`Periksa Kamar`**. | `[ ]` |
| **UAT-CO-03** | Ketuk **`Periksa Kamar`** pada kamar `UAT Siap Inspeksi GO`, cek jumlah & kondisi aset (coba tandai 1 aset rusak ringan atau tambah temuan kerusakan), lalu selesaikan inspeksi. | Status inspeksi menjadi `Selesai`. Temuan kerusakan/selisih aset **otomatis menerbitkan tiket perbaikan baru** untuk Teknisi. | `[ ]` |
| **UAT-CO-04** | Login `uat.fasilitator`, buka **Finalisasi Check-out** (`/fasilitator/checkout-approval`), setujui & finalisasi check-out untuk `UAT Siap Inspeksi GO`. | Status penghuni berubah menjadi `keluar`, penempatan kamar berakhir, dan slot kamar kembali terbuka di Pemetaan Kamar. | `[ ]` |
| **UAT-CO-05** | Login `uat.co.binaan` (Mahasiswa Binaan) dan `uat.co.hunian` (Mahasiswa Hunian), buka menu Check-out dan ajukan check-out. | Keduanya dapat mengajukan check-out dengan lancar dan langsung muncul sebagai kartu kamar baru pada menu Inspeksi Check-out GO. | `[ ]` |

---

### Modul G — Operasional Gedung, Data Penghuni & Clearing UKT

**Aktor:** `uat.superadmin@unand.ac.id`, `uat.fasilitator@unand.ac.id`, `uat.pimpinan@unand.ac.id`

| Kode | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|
| **UAT-OPS-01** | Buka **Pemetaan Kamar** (sebagai Admin maupun `uat.fasilitator`), pilih salah satu kamar, dan ubah status kamar (mis. menjadi `Maintenance / Perbaikan`). | Tampilan pemetaan kamar bersih tanpa gradasi berlebihan, detail kamar tidak lagi menampilkan inventaris/riwayat penempatan, dan ubah status kamar berjalan baik di role Admin maupun Fasilitator. | `[ ]` |
| **UAT-OPS-02** | Buka menu **Data Penghuni** (`/admin/data-mahasiswa`) sebagai Superadmin/Pengelola. | Judul menu sudah menjadi **Data Penghuni** (bukan Data Mahasiswa), tersedia **filter per asrama**, dan tombol **Export** berfungsi. | `[ ]` |
| **UAT-OPS-03** | Buka menu **Akun Internal** (`/admin/akun-internal`) sebagai Superadmin, coba tambah akun Fasilitator atau GO baru. | Pemilihan **gedung penugasan** langsung terintegrasi wajib di dalam form Akun Internal (menu Penugasan terpisah sudah dihapus). | `[ ]` |
| **UAT-OPS-04** | Buka **Rekap Tagihan (Clearing UKT)** (`/keuangan/rekap-tagihan`) sebagai Admin/Pimpinan lalu cari **`uat.bebas.asrama`** (`2599770009`). | Eks-penghuni tampil dengan status tagihan **Lunas / 0 Tunggakan** dan dapat diekspor ke Excel untuk keperluan Clearing UKT. | `[ ]` |

---

## 4. Lembar Berita Acara Pengujian (Sign-Off)

| Informasi | Keterangan |
|---|---|
| **Tanggal Pengujian** | `____ / ____ / 2026` |
| **Nama Penguji (Tim UAT / Klien)** | `________________________________________` |
| **Lingkungan & Versi Kode** | `https://andalasresidence.unand.ac.id` |
| **Status Akhir UAT** | `[ ] Diterima Penuh` · `[ ] Diterima dengan Catatan` · `[ ] Perlu Revisi` |

**Catatan Temuan Tambahan (jika ada):**
1. ________________________________________________________________________
2. ________________________________________________________________________
3. ________________________________________________________________________

| Penguji / Perwakilan Klien | Tim Pengembang |
| :---: | :---: |
| <br><br><br>___________________________<br>Nama & Tanda Tangan | <br><br><br>___________________________<br>Nama & Tanda Tangan |
