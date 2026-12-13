<?php

use App\Enums\ClientProfileCategory;
use App\Enums\KondisiAset;
use App\Enums\LaporanKerusakanStatus;
use App\Enums\TagihanStatus;
use App\Models\Aset;
use App\Models\CheckoutRequest;
use App\Models\City;
use App\Models\Departemen;
use App\Models\Faculty;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\LaporanKerusakan;
use App\Models\MahasiswaProfil;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\Province;
use App\Models\ResidenceCashRefund;
use App\Models\ResidenceRate;
use App\Models\Tagihan;
use App\Models\TransaksiKeuangan;
use App\Models\User;
use App\Services\AttendanceEligibility;
use App\Services\DamageReportRevision;
use App\Services\DamageReportWorkflow;
use App\Services\UserProfileSummary;
use Database\Seeders\FullBusinessUatSeeder;
use Database\Seeders\Residence2027PricingSeeder;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

it('completes a repair report immediately when the technician marks the last item done and hides technician filter for teknisi while forbidding go', function () {
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);

    $building = Gedung::create(['kode_gedung' => 'F', 'nama_gedung' => 'Oren (F)', 'gender_peruntukan' => 'perempuan', 'alamat' => 'Limau Manis']);
    $floor = Lantai::create(['gedung_id' => $building->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1']);
    $room = Kamar::create(['lantai_id' => $floor->id, 'nomor_kamar' => '1A.01', 'tipe_kamar' => 'standar', 'kapasitas' => 4, 'tarif_per_periode' => 2500000, 'status' => 'terisi_sebagian']);
    $asset = Aset::create(['kamar_id' => $room->id, 'kode_inventaris' => 'AST-REV3-01', 'nama_aset' => 'Keran Kamar Mandi', 'kategori' => 'Sanitasi', 'jumlah' => 1, 'kondisi' => KondisiAset::RusakRingan, 'nilai_aset' => 150000]);

    $resident = User::factory()->create(['status' => 'aktif'])->assignRole('mahasiswa');
    $profile = MahasiswaProfil::create(['user_id' => $resident->id, 'barcode_code' => 'BC-REV3-01', 'status_huni' => 'aktif', 'angkatan' => '2026']);
    $period = Periode::create(['nama_periode' => '2026/2027', 'angkatan_maba' => 2026, 'tanggal_mulai' => today()->subMonth(), 'tanggal_selesai' => today()->addMonths(10), 'status' => 'aktif']);
    PenempatanKamar::create(['mahasiswa_id' => $profile->id, 'kamar_id' => $room->id, 'periode_id' => $period->id, 'tanggal_mulai' => today()->subWeek(), 'status' => 'aktif']);

    $technician = User::factory()->create(['status' => 'aktif'])->assignRole('teknisi');
    $goUser = User::factory()->create(['status' => 'aktif'])->assignRole('go');

    // Role GO must NOT access /pelaporan (resident damage reports)
    $this->actingAs($goUser)->get('/pelaporan')->assertForbidden();

    // Technician sees empty technicians filter array (no "Semua teknisi" dropdown on own account)
    $this->actingAs($technician)
        ->get('/pelaporan')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->where('technicians', []));

    $report = app(DamageReportRevision::class)->submit($resident, [
        ['description' => 'Keran bocor', 'aset_id' => $asset->id, 'location_label' => 'Kamar mandi'],
    ]);
    app(DamageReportWorkflow::class)->claim($report, $technician);
    $item = $report->items()->sole();

    $this->actingAs($technician)
        ->post(route('damage-reports.items.complete', $item), [
            'note' => 'Seal keran sudah diganti dan tidak bocor.',
            'photos' => [UploadedFile::fake()->image('bukti-selesai.jpg')],
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $report->refresh();
    expect($report->status)->toBe(LaporanKerusakanStatus::Selesai)
        ->and($report->tanggal_selesai)->not->toBeNull()
        ->and($report->catatan_penyelesaian)->toBe('Seal keran sudah diganti dan tidak bocor.')
        ->and($report->assignments()->whereNull('ended_at')->count())->toBe(0)
        ->and($asset->fresh()->kondisi)->toBe(KondisiAset::Baik)
        ->and($report->photos()->where('type', 'after')->count())->toBe(1);

    $this->assertDatabaseCount('damage_report_notifications', 1);
});

it('approves overpayments cleanly, auto-queues cash refund, and updates net revenue in realtime when refund is returned', function () {
    $this->seed(RolePermissionSeeder::class);

    $admin = User::factory()->create(['status' => 'aktif'])->assignRole('superadmin');
    $admin->givePermissionTo(Permission::findOrCreate('pembayaran.verify'));

    $resident = User::factory()->create(['status' => 'aktif', 'nama' => 'Penghuni Lebih Bayar'])->assignRole('mahasiswa');
    $profile = MahasiswaProfil::create(['user_id' => $resident->id, 'barcode_code' => 'BC-OVERPAY-01', 'status_huni' => 'calon', 'angkatan' => '2026']);

    $invoice = Tagihan::create([
        'nomor' => 'INV-OVERPAY-001',
        'mahasiswa_id' => $profile->id,
        'status' => TagihanStatus::Terbit,
        'mata_uang' => 'IDR',
        'tanggal_terbit' => today(),
        'jatuh_tempo' => today()->addDays(7),
        'subtotal' => 500000,
        'total_penyesuaian' => 0,
        'total' => 500000,
        'total_dibayar' => 0,
    ]);

    $payment = Pembayaran::create([
        'kode_transaksi' => 'PAY-OVERPAY-001',
        'tagihan_id' => $invoice->id,
        'mahasiswa_id' => $profile->id,
        'jenis_pembayaran' => 'sewa_asrama',
        'nominal' => 600000,
        'termin_ke' => 1,
        'metode_pembayaran' => 'transfer_bank',
        'status' => 'menunggu_verifikasi',
        'tanggal_bayar' => now(),
    ]);

    // 1. Approving Rp 600.000 against Rp 500.000 invoice must NOT fail!
    $this->actingAs($admin)
        ->post(route('andalas.pembayaran.verify', $payment), [
            'status' => 'lunas',
            'catatan_verifikasi' => 'Dana masuk lebih Rp 100.000',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $invoice->refresh();
    $payment->refresh();
    $refund = ResidenceCashRefund::where('pembayaran_id', $payment->id)->sole();

    expect($payment->status)->toBe('lunas')
        ->and($invoice->status)->toBe(TagihanStatus::Lunas)
        ->and((float) $invoice->total_dibayar)->toBe(500000.0)
        ->and((float) $refund->amount)->toBe(100000.0)
        ->and($refund->status)->toBe('due')
        ->and(TransaksiKeuangan::where('pembayaran_mahasiswa_id', $payment->id)->where('tipe', 'pemasukan')->sum('nominal'))->toEqual(600000.0);

    // Before refund returned: pendapatan_bersih = 600.000, refund_due = 100.000
    $this->actingAs($admin)
        ->get('/admin/verifikasi-pembayaran')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('summary.total_nominal_lunas', 600000)
            ->where('summary.total_refund_due', 100000)
            ->where('summary.total_refund_returned', 0)
            ->where('summary.pendapatan_bersih', 600000)
            ->has('cash_refunds', 1));

    // 2. Mark refund as returned -> ledger pengeluaran recorded & pendapatan_bersih updates immediately!
    $this->actingAs($admin)
        ->post(route('residence.refunds.complete', $refund), [
            'recipient_name' => 'Penghuni Lebih Bayar',
            'returned_at' => today()->toDateString(),
            'notes' => 'Dikembalikan tunai di loket asrama',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    expect($refund->fresh()->status)->toBe('returned')
        ->and(TransaksiKeuangan::where('tipe', 'pengeluaran')->sum('nominal'))->toEqual(100000.0);

    $this->actingAs($admin)
        ->get('/admin/verifikasi-pembayaran')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('summary.total_nominal_lunas', 600000)
            ->where('summary.total_refund_due', 0)
            ->where('summary.total_refund_returned', 100000)
            ->where('summary.pendapatan_bersih', 500000));

    // 3. Cancelled invoice MUST still be blocked from verification
    $cancelledInvoice = Tagihan::create([
        'nomor' => 'INV-BATAL-001',
        'mahasiswa_id' => $profile->id,
        'status' => TagihanStatus::Batal,
        'mata_uang' => 'IDR',
        'tanggal_terbit' => today(),
        'jatuh_tempo' => today()->addDays(7),
        'subtotal' => 500000,
        'total_penyesuaian' => 0,
        'total' => 500000,
        'total_dibayar' => 0,
    ]);
    $cancelledPayment = Pembayaran::create([
        'kode_transaksi' => 'PAY-BATAL-001',
        'tagihan_id' => $cancelledInvoice->id,
        'mahasiswa_id' => $profile->id,
        'jenis_pembayaran' => 'sewa_asrama',
        'nominal' => 500000,
        'termin_ke' => 1,
        'metode_pembayaran' => 'transfer_bank',
        'status' => 'menunggu_verifikasi',
    ]);

    $this->actingAs($admin)
        ->post(route('andalas.pembayaran.verify', $cancelledPayment), ['status' => 'lunas'])
        ->assertSessionHasErrors('status');
});

it('syncs all 10 buildings to Pak Zul 2027 official pricing catalog accurately', function () {
    $codes = [
        'A' => ['RPX (A)', 'perempuan'],
        'B' => ['Rusunawa (B)', 'perempuan'],
        'C' => ['Pupera Puteri (C)', 'perempuan'],
        'D' => ['Menpera (D)', 'perempuan'],
        'E' => ['RMS (E)', 'laki_laki'],
        'F' => ['Oren (F)', 'laki_laki'],
        'G' => ['Hijau (G)', 'laki_laki'],
        'H' => ['Pupera Putera (H)', 'laki_laki'],
        'NAKES' => ['Nakes', 'campur'],
        'ASN' => ['ASN', 'campur'],
    ];

    $buildings = [];
    foreach ($codes as $code => [$name, $gender]) {
        $buildings[$code] = Gedung::create([
            'kode_gedung' => $code,
            'nama_gedung' => $name,
            'gender_peruntukan' => $gender,
            'alamat' => 'Limau Manis',
        ]);
    }

    $floorF = Lantai::create(['gedung_id' => $buildings['F']->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1']);
    $roomF = Kamar::create(['lantai_id' => $floorF->id, 'nomor_kamar' => '1A.01', 'tipe_kamar' => 'medium', 'kapasitas' => 4, 'tarif_per_periode' => 2500000, 'status' => 'kosong']);

    app(Residence2027PricingSeeder::class)->run();

    $rate = fn (string $code, string $type, string $unit): ResidenceRate => ResidenceRate::where('gedung_id', $buildings[$code]->id)
        ->where('category', ResidenceRate::DEFAULT_CATEGORY)
        ->where('tipe_kamar', $type)
        ->where('unit', $unit)
        ->sole();

    // Spot-check key updated numbers from Pak Zul's PDF across buildings
    expect((int) $rate('A', 'standar', 'semester')->amount)->toBe(1500000)
        ->and((int) $rate('A', 'standar', 'semester')->room_amount)->toBe(2750000)
        ->and((int) $rate('A', 'standar', 'month')->amount)->toBe(300000)
        ->and((int) $rate('B', 'premium', 'semester')->amount)->toBe(4000000)
        ->and((int) $rate('B', 'medium', 'semester')->room_amount)->toBe(10250000)
        ->and((int) $rate('B', 'standar', 'month')->amount)->toBe(550000)
        ->and((int) $rate('C', 'medium', 'month')->room_amount)->toBe(1500000)
        ->and((int) $rate('F', 'medium', 'year')->amount)->toBe(3250000)
        ->and((int) $rate('F', 'medium', 'semester')->amount)->toBe(1750000)
        ->and((int) $rate('F', 'standar', 'semester')->amount)->toBe(1500000) // normalized PDF typo 15.000.000 -> 1.500.000
        ->and((int) $rate('G', 'standar', 'month')->amount)->toBe(275000)
        ->and((int) $rate('H', 'premium', 'month')->amount)->toBe(700000)
        ->and((int) $rate('H', 'medium', 'month')->amount)->toBe(650000)
        ->and((int) $rate('NAKES', 'premium', 'semester')->amount)->toBe(2000000)
        ->and((int) $rate('NAKES', 'premium', 'month')->room_amount)->toBe(1500000)
        ->and((int) $rate('NAKES', 'umum', 'day')->amount)->toBe(250000)
        ->and((int) $rate('NAKES', 'umum_vip', 'day')->amount)->toBe(300000)
        ->and((int) $rate('ASN', 'premium', 'year')->amount)->toBe(10800000)
        ->and((int) $rate('ASN', 'medium', 'semester')->amount)->toBe(5000000)
        ->and((int) $rate('ASN', 'standar', 'month')->amount)->toBe(800000)
        ->and((int) $roomF->fresh()->tarif_per_periode)->toBe(3250000);

    // Ensure Nakes gender & family capacity rules remain preserved
    $nakesTypes = collect($buildings['NAKES']->fresh()->room_types)->keyBy('type');
    expect($nakesTypes['premium']['gender'])->toBe('perempuan')
        ->and($nakesTypes['umum']['gender'])->toBe('campur')
        ->and($nakesTypes['umum']['capacity_unit'])->toBe('keluarga')
        ->and($nakesTypes['umum_vip']['max_capacity'])->toBe(1);
});

it('seeds idempotent operational UAT accounts covering every business workflow', function () {
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);

    Periode::create([
        'nama_periode' => '2026/2027',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => today()->subMonth(),
        'tanggal_selesai' => today()->addMonths(10),
        'status' => 'aktif',
    ]);
    $building = Gedung::create(['kode_gedung' => 'A', 'nama_gedung' => 'RPX (A)', 'gender_peruntukan' => 'perempuan', 'alamat' => 'Limau Manis']);
    Lantai::create(['gedung_id' => $building->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1']);

    // Run twice to guarantee full idempotency
    app(FullBusinessUatSeeder::class)->run();
    app(FullBusinessUatSeeder::class)->run();

    $muslim = User::where('email', 'uat.binaan.muslim@student.unand.ac.id')->sole();
    $nonMuslim = User::where('email', 'uat.binaan.nonmuslim@student.unand.ac.id')->sole();
    $lapor = User::where('email', 'uat.lapor.rusak@student.unand.ac.id')->sole();
    $coBinaan = User::where('email', 'uat.co.binaan@student.unand.ac.id')->sole();
    $coHunian = User::where('email', 'uat.co.hunian@student.unand.ac.id')->sole();
    $coInspeksi = User::where('email', 'uat.co.inspeksi@student.unand.ac.id')->sole();
    $bebas = User::where('email', 'uat.bebas.asrama@student.unand.ac.id')->sole();

    $eligibility = app(AttendanceEligibility::class);
    expect($eligibility->isEligible($muslim->mahasiswaProfil, now()))->toBeTrue()
        ->and($muslim->mahasiswaProfil->isNonMuslim())->toBeFalse()
        ->and($eligibility->isEligible($nonMuslim->mahasiswaProfil, now()))->toBeTrue()
        ->and($nonMuslim->mahasiswaProfil->isNonMuslim())->toBeTrue()
        ->and(LaporanKerusakan::where('dilaporkan_oleh', $lapor->id)->count())->toBe(2)
        ->and($coBinaan->mahasiswaProfil->status_huni)->toBe('aktif')
        ->and($coHunian->mahasiswaProfil->status_huni)->toBe('aktif')
        ->and(CheckoutRequest::where('mahasiswa_id', $coInspeksi->mahasiswaProfil->id)->count())->toBe(1)
        ->and(Pembayaran::where('kode_transaksi', 'UAT-PAY-NORMAL-001')->where('status', 'menunggu_verifikasi')->count())->toBe(1)
        ->and(Pembayaran::where('kode_transaksi', 'UAT-PAY-LEBIH-001')->where('nominal', 600000)->count())->toBe(1)
        ->and($bebas->mahasiswaProfil->status_huni)->toBe('keluar');
});

it('saves student parent whatsapp number while displaying ASN role cleanly without Mahasiswa labels', function () {
    $this->seed(RolePermissionSeeder::class);

    $faculty = Faculty::create(['name' => 'Fakultas Teknik']);
    $dept = Departemen::create(['name' => 'Teknik Informatika', 'faculty_id' => $faculty->id]);
    $prodi = Prodi::create(['name' => 'Informatika', 'departemen_id' => $dept->id, 'jenjang' => 'S1']);
    $province = Province::create(['name' => 'Sumatera Barat']);
    $city = City::create(['name' => 'Padang', 'province_id' => $province->id]);

    $student = User::factory()->create([
        'nim_nip' => '2611520099',
        'email' => '2611520099_budi@student.unand.ac.id',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ])->assignRole('mahasiswa');
    $studentProfile = MahasiswaProfil::create([
        'user_id' => $student->id,
        'barcode_code' => 'BC-ORTU-01',
        'angkatan' => '2026',
        'status_huni' => 'calon',
    ]);

    $this->actingAs($student)
        ->post(route('residence.housing-profile'), [
            'nama' => 'BUDI SANTOSO',
            'nik' => '1371010101040001',
            'no_hp' => '081234567890',
            'no_hp_orang_tua' => '081398765432',
            'email_pribadi' => 'budi.pribadi@gmail.com',
            'gender' => 'laki_laki',
            'agama' => 'islam',
            'prodi_id' => $prodi->id,
            'city_id' => $city->id,
            'alamat' => 'Jl. Limau Manis No. 10',
        ])
        ->assertRedirect(route('mahasiswa.registration'))
        ->assertSessionHasNoErrors();

    expect($studentProfile->fresh()->no_hp_orang_tua)->toBe('081398765432');

    $studentSummary = app(UserProfileSummary::class)->forUser($student->fresh());
    expect($studentSummary['sections'][0]['fields']['No. HP / WA Orang Tua / Wali'])->toBe('081398765432');

    $asn = User::factory()->create([
        'nim_nip' => '198001012008121099',
        'email' => 'zul@unand.ac.id',
        'client_profile_category' => ClientProfileCategory::Asn,
    ])->assignRole('mahasiswa');
    MahasiswaProfil::create([
        'user_id' => $asn->id,
        'barcode_code' => 'BC-ASN-LABEL',
        'status_huni' => 'calon',
    ]);

    $asnSummary = app(UserProfileSummary::class)->forUser($asn->fresh());
    expect($asnSummary['sections'][0]['fields']['Peran akses'])->toBe('ASN / Dosen')
        ->and($asnSummary['sections'][0]['fields'])->not->toHaveKey('No. HP / WA Orang Tua / Wali');
});
