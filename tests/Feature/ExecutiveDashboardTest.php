<?php

use App\Enums\CheckoutRequestStatus;
use App\Enums\ClientProfileCategory;
use App\Enums\RoomInspectionStatus;
use App\Enums\StatusIzinPulang;
use App\Enums\TagihanStatus;
use App\Models\ActivityAttendance;
use App\Models\AttendanceParticipant;
use App\Models\AttendanceSession;
use App\Models\CheckoutRequest;
use App\Models\Departemen;
use App\Models\Faculty;
use App\Models\Gedung;
use App\Models\JenisKegiatan;
use App\Models\Kamar;
use App\Models\KategoriTransaksi;
use App\Models\Kegiatan;
use App\Models\Lantai;
use App\Models\LaporanKerusakan;
use App\Models\MahasiswaProfil;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\PengajuanIzinPulang;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\ResidenceRegistration;
use App\Models\RoomInspection;
use App\Models\Tagihan;
use App\Models\TransaksiKeuangan;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->withoutVite();
    $this->seed(RolePermissionSeeder::class);
    $this->travelTo(now()->setDate(2027, 1, 15)->setTime(10, 0, 0));
});

it('builds accurate executive dashboard metrics and charts for both superadmin and pimpinan', function () {
    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'angkatan_maba' => 2026,
    ]);

    $fti = Faculty::create(['name' => 'Fakultas Teknologi Informasi']);
    $ft = Faculty::create(['name' => 'Fakultas Teknik']);
    $deptTi = Departemen::create(['faculty_id' => $fti->id, 'name' => 'Sistem Informasi']);
    $deptSipil = Departemen::create(['faculty_id' => $ft->id, 'name' => 'Teknik Sipil']);
    $prodiSi = Prodi::create(['departemen_id' => $deptTi->id, 'name' => 'Sistem Informasi', 'jenjang' => 'S1']);
    $prodiSipil = Prodi::create(['departemen_id' => $deptSipil->id, 'name' => 'Teknik Sipil', 'jenjang' => 'S1']);

    $gedungA = Gedung::create(['kode_gedung' => 'A', 'nama_gedung' => '(A) RPX', 'gender_peruntukan' => 'perempuan']);
    $gedungNakes = Gedung::create(['kode_gedung' => 'NAKES', 'nama_gedung' => 'Rusun Nakes', 'gender_peruntukan' => 'campur']);
    $gedungAsn = Gedung::create(['kode_gedung' => 'ASN', 'nama_gedung' => 'Rusun ASN', 'gender_peruntukan' => 'campur']);

    $floorA = Lantai::create(['gedung_id' => $gedungA->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1']);
    $floorAsn = Lantai::create(['gedung_id' => $gedungAsn->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1']);
    $floorNakes = Lantai::create(['gedung_id' => $gedungNakes->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1']);

    // 5 rooms: 1 occupied (full), 1 ready (kosong), 1 dirty (kosong + GO tidak_bersih), 1 maintenance, 1 occupied ASN
    $roomOccupied = Kamar::create(['lantai_id' => $floorA->id, 'nomor_kamar' => '1A.01', 'kapasitas' => 2, 'status' => 'penuh', 'tipe_kamar' => 'standar']);
    $roomReady = Kamar::create(['lantai_id' => $floorA->id, 'nomor_kamar' => '1A.02', 'kapasitas' => 2, 'status' => 'kosong', 'tipe_kamar' => 'standar']);
    $roomDirty = Kamar::create(['lantai_id' => $floorA->id, 'nomor_kamar' => '1A.03', 'kapasitas' => 2, 'status' => 'kosong', 'tipe_kamar' => 'standar']);
    $roomMaintenance = Kamar::create(['lantai_id' => $floorA->id, 'nomor_kamar' => '1A.04', 'kapasitas' => 2, 'status' => 'maintenance', 'tipe_kamar' => 'standar']);
    $roomAsn = Kamar::create(['lantai_id' => $floorAsn->id, 'nomor_kamar' => 'ASN-01', 'kapasitas' => 1, 'status' => 'penuh', 'tipe_kamar' => 'standar']);
    $roomNakes = Kamar::create(['lantai_id' => $floorNakes->id, 'nomor_kamar' => 'NK-01', 'kapasitas' => 2, 'status' => 'terisi_sebagian', 'tipe_kamar' => 'medium']);

    // 1. Mahasiswa Binaan (perempuan, 2026, FTI)
    $binaanUser = User::factory()->create(['nama' => 'Binaan Satu', 'nim_nip' => '2611521001', 'gender' => 'perempuan', 'status' => 'aktif', 'client_profile_category' => ClientProfileCategory::LocalNonKipk]);
    $binaanUser->assignRole('mahasiswa');
    $binaanProfile = MahasiswaProfil::create(['user_id' => $binaanUser->id, 'prodi_id' => $prodiSi->id, 'angkatan' => 2026, 'agama' => 'islam', 'status_huni' => 'aktif', 'barcode_code' => 'BC-'.Str::uuid()]);
    PenempatanKamar::create(['mahasiswa_id' => $binaanProfile->id, 'kamar_id' => $roomOccupied->id, 'periode_id' => $period->id, 'tanggal_mulai' => '2026-08-15', 'status' => 'aktif']);

    // 2. Mahasiswa Hunian (laki_laki, 2024 senior, FT)
    $hunianUser = User::factory()->create(['nama' => 'Hunian Senior', 'nim_nip' => '2410921002', 'gender' => 'laki_laki', 'status' => 'aktif', 'client_profile_category' => ClientProfileCategory::Student]);
    $hunianUser->assignRole('mahasiswa');
    $hunianProfile = MahasiswaProfil::create(['user_id' => $hunianUser->id, 'prodi_id' => $prodiSipil->id, 'angkatan' => 2024, 'agama' => 'islam', 'status_huni' => 'aktif', 'barcode_code' => 'BC-'.Str::uuid()]);
    PenempatanKamar::create(['mahasiswa_id' => $hunianProfile->id, 'kamar_id' => $roomNakes->id, 'periode_id' => $period->id, 'tanggal_mulai' => '2026-08-15', 'status' => 'aktif']);

    // 3. Penghuni ASN (laki_laki)
    $asnUser = User::factory()->create(['nama' => 'Dosen ASN', 'nim_nip' => '198501012015041001', 'gender' => 'laki_laki', 'status' => 'aktif', 'client_profile_category' => ClientProfileCategory::Asn]);
    $asnUser->assignRole('mahasiswa');
    $asnProfile = MahasiswaProfil::create(['user_id' => $asnUser->id, 'unit_kerja' => 'FTI', 'status_huni' => 'aktif', 'barcode_code' => 'BC-'.Str::uuid()]);
    PenempatanKamar::create(['mahasiswa_id' => $asnProfile->id, 'kamar_id' => $roomAsn->id, 'periode_id' => $period->id, 'tanggal_mulai' => '2026-08-15', 'status' => 'aktif']);

    // 4. Mahasiswa Internasional (perempuan, 2025, FTI)
    $intlUser = User::factory()->create(['nama' => 'Aisha International', 'nim_nip' => 'INT-2025-01', 'gender' => 'perempuan', 'status' => 'aktif', 'client_profile_category' => ClientProfileCategory::InternationalStudent]);
    $intlUser->assignRole('mahasiswa');
    $intlProfile = MahasiswaProfil::create(['user_id' => $intlUser->id, 'prodi_id' => $prodiSi->id, 'angkatan' => 2025, 'is_international' => true, 'status_huni' => 'aktif', 'barcode_code' => 'BC-'.Str::uuid()]);
    PenempatanKamar::create(['mahasiswa_id' => $intlProfile->id, 'kamar_id' => $roomOccupied->id, 'periode_id' => $period->id, 'tanggal_mulai' => '2026-08-15', 'status' => 'aktif']);

    // Mark roomDirty as dirty via completed GO inspection checklist + count checkout this month
    $alumniUser = User::factory()->create(['nama' => 'Alumni CO', 'nim_nip' => '2511521099', 'gender' => 'perempuan', 'status' => 'aktif']);
    $alumniUser->assignRole('mahasiswa');
    $alumniProfile = MahasiswaProfil::create(['user_id' => $alumniUser->id, 'angkatan' => 2025, 'status_huni' => 'alumni', 'barcode_code' => 'BC-'.Str::uuid()]);
    $endedPlacement = PenempatanKamar::create(['mahasiswa_id' => $alumniProfile->id, 'kamar_id' => $roomDirty->id, 'periode_id' => $period->id, 'tanggal_mulai' => '2026-08-15', 'tanggal_selesai' => '2027-01-10', 'status' => 'berakhir']);
    $coReq = CheckoutRequest::create([
        'penempatan_kamar_id' => $endedPlacement->id,
        'mahasiswa_id' => $alumniProfile->id,
        'requested_by' => $alumniUser->id,
        'status' => CheckoutRequestStatus::Selesai,
        'diajukan_at' => now()->subDays(5),
        'selesai_at' => now()->subDays(2),
    ]);
    RoomInspection::create([
        'checkout_request_id' => $coReq->id,
        'status' => RoomInspectionStatus::Selesai,
        'ready_for_checkin' => false,
        'checklist_data' => [
            'building_code' => 'A',
            'cleanliness' => [
                ['key' => 'clean_lantai', 'label' => 'Lantai', 'status' => 'tidak_bersih', 'note' => 'Berdebu'],
            ],
        ],
        'inspected_at' => now()->subDays(2),
    ]);

    // Active damage report on roomOccupied
    LaporanKerusakan::create([
        'nomor_tiket' => 'TKT-DASH-01',
        'kamar_id' => $roomOccupied->id,
        'dilaporkan_oleh' => $binaanUser->id,
        'deskripsi' => 'Lampu berkedip',
        'status' => 'menunggu_triage',
        'tanggal_lapor' => now()->subDay(),
    ]);

    // Registration this month
    ResidenceRegistration::create([
        'student_profile_id' => $binaanProfile->id,
        'periode_id' => $period->id,
        'status' => 'submitted',
        'stay_kind' => 'regular',
    ]);

    // Active leave today
    PengajuanIzinPulang::create([
        'mahasiswa_id' => $binaanProfile->id,
        'gedung_id' => $gedungA->id,
        'jenis' => 'pulkam',
        'tanggal_mulai' => '2027-01-14',
        'tanggal_kembali' => '2027-01-17',
        'alasan' => 'Acara keluarga',
        'status' => StatusIzinPulang::SedangIzin,
    ]);

    // Finance: 1 linked Pembayaran+TransaksiKeuangan (Rp 2.500.000 — must NOT double count) + 1 manual income (Rp 500.000) = Rp 3.000.000 this month
    $kategori = KategoriTransaksi::create(['nama_kategori' => 'Penerimaan Sewa Asrama', 'tipe' => 'pemasukan']);
    $invoice = Tagihan::create([
        'nomor' => 'INV-DASH-01',
        'mahasiswa_id' => $binaanProfile->id,
        'status' => TagihanStatus::Lunas,
        'subtotal' => 2500000,
        'total' => 2500000,
        'total_dibayar' => 2500000,
        'tanggal_terbit' => '2027-01-05',
    ]);
    $payment = Pembayaran::create([
        'kode_transaksi' => 'PAY-DASH-01',
        'mahasiswa_id' => $binaanProfile->id,
        'tagihan_id' => $invoice->id,
        'jenis_pembayaran' => 'sewa_asrama',
        'nominal' => 2500000,
        'metode_pembayaran' => 'transfer_bank',
        'tanggal_bayar' => '2027-01-05',
        'status' => 'lunas',
    ]);
    TransaksiKeuangan::create([
        'nomor_bukti' => 'TRX-PAY-DASH-01',
        'kategori_id' => $kategori->id,
        'pembayaran_mahasiswa_id' => $payment->id,
        'tipe' => 'pemasukan',
        'nominal' => 2500000,
        'deskripsi' => 'Pembayaran sewa',
        'tanggal_transaksi' => '2027-01-05',
        'dicatat_oleh' => $binaanUser->id,
    ]);
    TransaksiKeuangan::create([
        'nomor_bukti' => 'TRX-MANUAL-01',
        'kategori_id' => $kategori->id,
        'tipe' => 'pemasukan',
        'nominal' => 500000,
        'deskripsi' => 'Pemasukan lain',
        'tanggal_transaksi' => '2027-01-12',
        'dicatat_oleh' => $binaanUser->id,
    ]);

    // Sholat Subuh daily attendance in Gedung A (included in A-H)
    $subuhType = JenisKegiatan::firstOrCreate(['nama' => 'Sholat Subuh'], ['wajib' => true, 'is_other' => false]);
    $activityA = Kegiatan::create([
        'judul' => 'Sholat Subuh',
        'jenis_kegiatan_id' => $subuhType->id,
        'gedung_id' => $gedungA->id,
        'dibuat_oleh' => $binaanUser->id,
        'tanggal_mulai' => now()->subDays(2)->startOfDay()->addHours(5),
        'tanggal_selesai' => now()->subDays(2)->startOfDay()->addHours(6),
    ]);
    $sessionA = AttendanceSession::create([
        'kegiatan_id' => $activityA->id,
        'facilitator_id' => $binaanUser->id,
        'qr_token_hash' => hash('sha256', 'tok-dash'),
        'qr_token' => 'tok-dash',
        'opens_at' => now()->subDays(2)->setTime(5, 0, 0),
        'expires_at' => now()->subDays(2)->setTime(6, 0, 0),
        'closed_at' => now()->subDays(2)->setTime(6, 0, 0),
        'facilitator_latitude' => -0.9145,
        'facilitator_longitude' => 100.46,
        'facilitator_accuracy_meters' => 0,
        'facilitator_located_at' => now()->subDays(2),
        'anchor_latitude' => -0.9145,
        'anchor_longitude' => 100.46,
        'radius_meters' => 50,
        'maximum_accuracy_meters' => 100,
        'manual_location' => true,
    ]);
    AttendanceParticipant::create([
        'attendance_session_id' => $sessionA->id,
        'mahasiswa_id' => $binaanProfile->id,
        'floor' => 'Lantai 1',
        'room' => '1A.01',
    ]);
    ActivityAttendance::create([
        'attendance_session_id' => $sessionA->id,
        'mahasiswa_id' => $binaanProfile->id,
        'is_present' => true,
        'attendance_status' => 'hadir',
        'attended_at' => now()->subDays(2)->setTime(5, 10, 0),
    ]);

    $superadmin = User::factory()->create(['status' => 'aktif'])->assignRole('superadmin');
    $pimpinan = User::factory()->create(['status' => 'aktif'])->assignRole('pimpinan');

    $assertDashboard = function (Assert $page): void {
        $page
            ->where('executive_dashboard.residents.total_aktif', 4)
            ->where('executive_dashboard.residents.mahasiswa_binaan', 1)
            ->where('executive_dashboard.residents.mahasiswa_hunian', 1)
            ->where('executive_dashboard.residents.penghuni_asn', 1)
            ->where('executive_dashboard.residents.mahasiswa_internasional', 1)
            ->where('executive_dashboard.rooms.total_kamar', 6)
            ->where('executive_dashboard.rooms.kamar_siap_huni', 1)
            ->where('executive_dashboard.rooms.kamar_sudah_diisi', 3)
            ->where('executive_dashboard.rooms.kamar_kotor', 1)
            ->where('executive_dashboard.rooms.kamar_rusak', 2)
            ->where('executive_dashboard.damage_reports.aktif', 1)
            ->where('executive_dashboard.finance.pemasukan_bulan_ini', 3000000)
            ->where('executive_dashboard.monthly_activity.pendaftar_bulan_ini', 1)
            ->where('executive_dashboard.monthly_activity.checkout_bulan_ini', 1)
            ->where('executive_dashboard.leaves.sedang_izin', 1)
            ->where('executive_dashboard.charts.by_gender.laki_laki', 2)
            ->where('executive_dashboard.charts.by_gender.perempuan', 2)
            ->has('executive_dashboard.charts.by_faculty', 2)
            ->has('executive_dashboard.charts.by_cohort', 3)
            ->has('executive_dashboard.charts.weekly_revenue', 8)
            ->has('executive_dashboard.charts.subuh_daily_ah', 1)
            ->where('executive_dashboard.charts.subuh_daily_ah.0.hadir', 1)
            ->has('gedung', 3);
    };

    $this->actingAs($superadmin)
        ->get('/admin/dashboard')
        ->assertOk()
        ->assertInertia($assertDashboard);

    $this->actingAs($pimpinan)
        ->get('/pimpinan/dashboard')
        ->assertOk()
        ->assertInertia($assertDashboard);

    // Every clickable destination works cleanly for both Superadmin and Pimpinan
    foreach (['/admin/mahasiswa', '/admin/pemetaan-kamar', '/admin/perizinan', '/admin/keuangan', '/admin/riwayat-penghuni', '/pelaporan', '/residence-process'] as $url) {
        $this->actingAs($superadmin)->get($url)->assertOk();
    }
    foreach (['/pimpinan/mahasiswa', '/pimpinan/pemetaan-kamar', '/pimpinan/perizinan', '/pimpinan/laporan-keuangan', '/pimpinan/riwayat-penghuni', '/pelaporan', '/residence-process'] as $url) {
        $this->actingAs($pimpinan)->get($url)->assertOk();
    }
});
