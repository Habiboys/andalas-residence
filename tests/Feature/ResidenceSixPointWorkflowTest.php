<?php

use App\Enums\TagihanStatus;
use App\Models\City;
use App\Models\Departemen;
use App\Models\Faculty;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\PaymentBankAccount;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\Province;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\RoomType;
use App\Models\Tagihan;
use App\Models\User;
use App\Services\MasterDataService;
use App\Services\ResidenceLifecycle;
use App\Services\ResidencePolicyService;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->seed(RolePermissionSeeder::class);
    $this->withoutVite();
    Queue::fake();
    Notification::fake();
    Storage::fake('local');

    foreach (['standar' => 'Standar', 'medium' => 'Medium', 'premium' => 'Premium', 'umum' => 'Umum'] as $code => $name) {
        RoomType::firstOrCreate(['code' => $code], ['name' => $name, 'active' => true]);
    }
});

it('fixes ASN and Summer Course master catalog bugs, keeps international/summer_course/non_student always open without deadline, and exempts summer_course/non_student from agreement uploads', function () {
    // 1. Reproduce exact Data Asrama.xlsx bug for Rusun ASN: allowed_categories misses 'asn' and only has monthly rate
    $asnBuilding = Gedung::create([
        'kode_gedung' => 'ASN',
        'nama_gedung' => 'Rusun ASN',
        'gender_peruntukan' => 'campur',
        'allowed_categories' => ['non_student', 'summer_course'],
    ]);
    $asnFloor = Lantai::create(['gedung_id' => $asnBuilding->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1', 'booking_open' => true]);
    Kamar::create(['lantai_id' => $asnFloor->id, 'nomor_kamar' => 'Unit 1.1', 'tipe_kamar' => 'premium', 'kapasitas' => 2, 'status' => 'kosong']);
    ResidenceRate::create([
        'gedung_id' => $asnBuilding->id,
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'tipe_kamar' => 'premium',
        'unit' => 'month',
        'amount' => 900000,
    ]);

    // 2. Reproduce exact Data Asrama.xlsx bug for Gedung A (RPX): physical room is 'standar' (only yearly rate), while daily rate is under tipe_kamar = 'umum'
    $rpx = Gedung::create([
        'kode_gedung' => 'A',
        'nama_gedung' => '(A) RPX',
        'gender_peruntukan' => 'perempuan',
        'allowed_categories' => ['local_kipk', 'local_non_kipk', 'student', 'non_student', 'summer_course'],
    ]);
    $rpxFloor = Lantai::create(['gedung_id' => $rpx->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1', 'booking_open' => true]);
    $rpxRoom = Kamar::create(['lantai_id' => $rpxFloor->id, 'nomor_kamar' => '1A.01', 'tipe_kamar' => 'standar', 'kapasitas' => 2, 'status' => 'kosong']);
    ResidenceRate::create([
        'gedung_id' => $rpx->id,
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'tipe_kamar' => 'standar',
        'unit' => 'year',
        'amount' => 2500000,
        'room_amount' => 5000000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $rpx->id,
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'tipe_kamar' => 'umum',
        'unit' => 'day',
        'amount' => 100000,
        'student_amount' => 75000,
    ]);

    $service = app(ResidencePolicyService::class);

    // ASN catalog must include Rusun ASN with zero issues and derived semester/year rates
    $asnCatalog = $service->masterCatalog('asn');
    expect($asnCatalog)->toHaveCount(1)
        ->and($asnCatalog->first()['id'])->toBe($asnBuilding->id)
        ->and($asnCatalog->first()['issue'])->toBeNull();
    $asnUnits = collect($asnCatalog->first()['rates'])->pluck('unit')->all();
    expect($asnUnits)->toContain('month', 'semester', 'year');

    // Summer Course catalog must mark RPX (A) ready by inheriting building 'umum' daily rate onto 'standar'
    $scCatalog = $service->masterCatalog('summer_course');
    expect($scCatalog)->toHaveCount(1)
        ->and($scCatalog->first()['id'])->toBe($rpx->id)
        ->and($scCatalog->first()['issue'])->toBeNull();
    $scDayRate = collect($scCatalog->first()['rates'])->firstWhere('unit', 'day');
    expect((float) $scDayRate['amount'])->toBe(100000.0);

    // Always-open categories automatically open without deadline, and summer_course/non_student require zero documents
    $manager = User::factory()->create()->assignRole('staff_admin');
    $this->actingAs($manager)
        ->post(route('residence.policies'), [
            'category' => 'summer_course',
            'settings' => [
                'open' => false, // always-open stays true
                'documents' => ['perjanjian'], // stripped to []
                'month_days' => 30,
                'day_basis' => 'nights',
                'monthly_allowed' => false,
                'registration_deadline' => now()->subDay()->toIso8601String(), // stripped to null
            ],
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $scPolicy = ResidencePolicy::where('category', 'summer_course')->latest('version')->firstOrFail();
    expect($scPolicy->settings['open'])->toBeTrue()
        ->and($scPolicy->settings['documents'])->toBe([])
        ->and($scPolicy->settings['registration_deadline'])->toBeNull()
        ->and($service->registrationDeadline($scPolicy))->toBeNull();

    // Public booking from Home page for Summer Course works out-of-the-box without pre-existing period or account
    $this->post(route('public-booking.store'), [
        'kind' => 'summer_course',
        'nama' => 'Tamu Summer Course',
        'identity_number' => 'PASPOR-SC-99',
        'email' => 'sc.guest@example.test',
        'no_hp' => '081234567890',
        'gender' => 'perempuan',
        'institution' => 'Kyoto University',
        'kamar_id' => $rpxRoom->id,
        'rate_unit' => 'day',
        'starts_at' => today()->addDay()->toDateString(),
        'ends_at' => today()->addDays(4)->toDateString(),
    ])->assertRedirect()->assertSessionHasNoErrors();

    $scReg = ResidenceRegistration::where('stay_kind', 'summer_course')->sole();
    expect((float) $scReg->tagihan->total)->toBe(300000.0); // 3 nights x Rp100.000
});

it('transitions year-1 Binaan residents into Mahasiswa Hunian on new academic year with seamless same-room continuation and cross-building room switch', function () {
    $faculty = Faculty::create(['name' => 'Fakultas Teknik']);
    $dept = Departemen::create(['faculty_id' => $faculty->id, 'name' => 'Teknik Informatika']);
    $prodi = Prodi::create(['departemen_id' => $dept->id, 'name' => 'Informatika', 'jenjang' => 'S1']);
    $province = Province::create(['code' => '13', 'name' => 'Sumatera Barat']);
    $city = City::create(['province_id' => $province->id, 'code' => '1371', 'name' => 'Kota Padang']);

    $period2026 = Periode::create([
        'nama_periode' => '2026/2027',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'status' => 'aktif',
    ]);

    $buildingA = Gedung::create(['kode_gedung' => 'A', 'nama_gedung' => '(A) RPX', 'gender_peruntukan' => 'perempuan']);
    $floorA = Lantai::create(['gedung_id' => $buildingA->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1', 'booking_open' => true]);
    $roomA = Kamar::create(['lantai_id' => $floorA->id, 'nomor_kamar' => '101', 'tipe_kamar' => 'standar', 'kapasitas' => 2, 'tarif_per_periode' => 2500000, 'status' => 'penuh']);

    $buildingB = Gedung::create(['kode_gedung' => 'B', 'nama_gedung' => '(B) Rusunawa', 'gender_peruntukan' => 'perempuan']);
    $floorB = Lantai::create(['gedung_id' => $buildingB->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1', 'booking_open' => true]);
    $roomB = Kamar::create(['lantai_id' => $floorB->id, 'nomor_kamar' => '201', 'tipe_kamar' => 'premium', 'kapasitas' => 2, 'tarif_per_periode' => 7500000, 'status' => 'kosong']);

    ResidenceRate::create(['gedung_id' => $buildingA->id, 'category' => ResidenceRate::DEFAULT_CATEGORY, 'tipe_kamar' => 'standar', 'unit' => 'year', 'amount' => 2500000, 'room_amount' => 5000000]);
    ResidenceRate::create(['gedung_id' => $buildingB->id, 'category' => ResidenceRate::DEFAULT_CATEGORY, 'tipe_kamar' => 'premium', 'unit' => 'year', 'amount' => 7500000, 'room_amount' => 15000000]);

    // Student 1 (Binaan KIP-K angkatan 2026) + Student 2 (roommate in full Room A101)
    $student1User = User::factory()->student()->create([
        'nim_nip' => '2611520001',
        'gender' => 'perempuan',
        'no_hp' => '081200000001',
        'client_profile_category' => 'local_kipk',
    ])->assignRole('mahasiswa');
    $student1 = MahasiswaProfil::create([
        'user_id' => $student1User->id,
        'prodi_id' => $prodi->id,
        'periode_id' => $period2026->id,
        'angkatan' => '2026',
        'nik' => '1371010101010001',
        'city_id' => $city->id,
        'alamat' => 'Padang',
        'status_huni' => 'aktif',
        'barcode_code' => 'BC-S1',
    ]);
    $placement1 = PenempatanKamar::create([
        'mahasiswa_id' => $student1->id,
        'kamar_id' => $roomA->id,
        'periode_id' => $period2026->id,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'status' => 'aktif',
    ]);

    $student2User = User::factory()->student()->create([
        'nim_nip' => '2611520002',
        'gender' => 'perempuan',
        'no_hp' => '081200000002',
        'client_profile_category' => 'local_non_kipk',
    ])->assignRole('mahasiswa');
    $student2 = MahasiswaProfil::create([
        'user_id' => $student2User->id,
        'prodi_id' => $prodi->id,
        'periode_id' => $period2026->id,
        'angkatan' => '2026',
        'nik' => '1371010101010002',
        'city_id' => $city->id,
        'alamat' => 'Padang',
        'status_huni' => 'aktif',
        'barcode_code' => 'BC-S2',
    ]);
    $placement2 = PenempatanKamar::create([
        'mahasiswa_id' => $student2->id,
        'kamar_id' => $roomA->id,
        'periode_id' => $period2026->id,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'status' => 'aktif',
    ]);

    // Admin activates new academic year 2027/2028 (angkatan_maba = 2027)
    $period2027 = MasterDataService::createPeriode([
        'nama_periode' => '2027/2028',
        'angkatan_maba' => 2027,
        'tanggal_mulai' => today()->toDateString(),
        'tanggal_selesai' => today()->addYear()->toDateString(),
        'status' => 'aktif',
    ]);

    // Former KIP-K Binaan automatically transitioned to local_non_kipk & can continue without checkout
    $student1User->refresh();
    expect($student1User->client_profile_category->value)->toBe('local_non_kipk')
        ->and(app(ResidenceLifecycle::class)->isBinaan($student1->fresh()))->toBeFalse()
        ->and(app(ResidenceLifecycle::class)->canContinueToNewPeriod($student1->fresh(), $period2027))->toBeTrue();

    // Open local_non_kipk policy covering both buildings
    $policyService = app(ResidencePolicyService::class);
    ResidencePolicy::create([
        'category' => 'local_non_kipk',
        'version' => 1,
        'published_at' => now(),
        'settings' => [
            'open' => true,
            'documents' => ['perjanjian'],
            'building_ids' => [$buildingA->id, $buildingB->id],
            'rates' => $policyService->snapshotRates('local_non_kipk', [$buildingA->id, $buildingB->id]),
            'month_days' => 30,
            'day_basis' => 'nights',
            'monthly_allowed' => false,
            'registration_deadline' => null,
        ],
    ]);

    // Verify registration page exposes continuation with can_keep = true even though Room A101 is 'penuh' (2/2)
    $this->actingAs($student1User)
        ->get(route('mahasiswa.registration'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('continuation.eligible', true)
            ->where('continuation.current_room.id', $roomA->id)
            ->where('continuation.current_room.can_keep', true)
        );

    // Scenario A: Student 1 continues in the SAME full room with new 6-month (semester) payment scheme
    $this->actingAs($student1User)
        ->post(route('andalas.registrations.store'), [
            'periode_id' => $period2027->id,
            'rate_unit' => 'semester',
            'billing_basis' => 'person',
            'preferences' => [['kamar_id' => $roomA->id]],
            'files' => ['perjanjian' => UploadedFile::fake()->create('perjanjian-lanjut.pdf', 100, 'application/pdf')],
            'decision_kind' => 'full',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $contReg1 = ResidenceRegistration::where('student_profile_id', $student1->id)->where('periode_id', $period2027->id)->sole();
    expect((float) $contReg1->tagihan->total)->toBe(1250000.0); // 6-month = 2.500.000 / 2

    // Upload payment proof -> same-room continuation completes automatically without physical re-check-in
    $bankAccount = PaymentBankAccount::create([
        'bank_name' => 'Bank Nagari',
        'account_number' => '1100220033',
        'account_name' => 'Rektor Universitas Andalas',
        'is_active' => true,
    ]);
    $this->actingAs($student1User)
        ->post(route('andalas.pembayaran.store'), [
            'tagihan_id' => $contReg1->tagihan_id,
            'jenis_pembayaran' => 'sewa_asrama',
            'nominal' => 1250000,
            'metode_pembayaran' => 'transfer_bank',
            'payment_bank_account_id' => $bankAccount->id,
            'bukti_transfer' => UploadedFile::fake()->create('bukti-lanjut.pdf', 100, 'application/pdf'),
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $contReg1->refresh();
    $placement1->refresh();
    expect($contReg1->completed_at)->not->toBeNull()
        ->and($contReg1->checkin_classification)->toBe('hunian')
        ->and($contReg1->penempatan_kamar_id)->toBe($placement1->id)
        ->and($placement1->periode_id)->toBe($period2027->id);

    // Scenario B: Student 2 continues by MOVING to Building B (Premium Room B201)
    $this->actingAs($student2User)
        ->post(route('andalas.registrations.store'), [
            'periode_id' => $period2027->id,
            'rate_unit' => 'year',
            'billing_basis' => 'person',
            'preferences' => [['kamar_id' => $roomB->id]],
            'files' => ['perjanjian' => UploadedFile::fake()->create('perjanjian-pindah.pdf', 100, 'application/pdf')],
            'decision_kind' => 'full',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $contReg2 = ResidenceRegistration::where('student_profile_id', $student2->id)->where('periode_id', $period2027->id)->sole();
    $this->actingAs($student2User)
        ->post(route('andalas.pembayaran.store'), [
            'tagihan_id' => $contReg2->tagihan_id,
            'jenis_pembayaran' => 'sewa_asrama',
            'nominal' => 7500000,
            'metode_pembayaran' => 'transfer_bank',
            'payment_bank_account_id' => $bankAccount->id,
            'bukti_transfer' => UploadedFile::fake()->create('bukti-pindah.pdf', 100, 'application/pdf'),
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $facilitatorB = User::factory()->create()->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $facilitatorB->id, 'gedung_id' => $buildingB->id]);
    $this->actingAs($facilitatorB)
        ->post(route('residence.checkin', $contReg2), [
            'identity_checked' => 1,
            'original_documents_checked' => 1,
            'keys_handed' => 1,
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    // Old placement closed, old Room A101 auto-updated from 'penuh' -> 'terisi_sebagian', new placement active in Room B201
    expect($placement2->fresh()->status)->toBe('berakhir')
        ->and($roomA->fresh()->status)->toBe('terisi_sebagian')
        ->and($contReg2->fresh()->completed_at)->not->toBeNull()
        ->and($contReg2->fresh()->checkin_classification)->toBe('hunian')
        ->and($roomB->fresh()->status)->toBe('terisi_sebagian');
});

it('redirects removed Bebas Asrama routes and provides Rekap Tagihan Clearing UKT with Excel export for Keuangan', function () {
    $studentUser = User::factory()->student()->create([
        'nama' => 'Budi Tunggakan',
        'nim_nip' => '2511529999',
        'no_hp' => '081299998888',
    ])->assignRole('mahasiswa');
    $student = MahasiswaProfil::create([
        'user_id' => $studentUser->id,
        'angkatan' => '2025',
        'status_huni' => 'aktif',
        'barcode_code' => 'BC-UKT-1',
    ]);
    Tagihan::create([
        'mahasiswa_id' => $student->id,
        'nomor' => 'INV-UKT-UNPAID',
        'subtotal' => 2500000,
        'total_penyesuaian' => 0,
        'total' => 2500000,
        'total_dibayar' => 500000,
        'status' => TagihanStatus::Sebagian,
        'tanggal_terbit' => today(),
    ]);

    $paidUser = User::factory()->student()->create([
        'nama' => 'Siti Lunas',
        'nim_nip' => '2511528888',
    ])->assignRole('mahasiswa');
    $paidStudent = MahasiswaProfil::create([
        'user_id' => $paidUser->id,
        'angkatan' => '2025',
        'status_huni' => 'keluar',
        'barcode_code' => 'BC-UKT-2',
    ]);
    Tagihan::create([
        'mahasiswa_id' => $paidStudent->id,
        'nomor' => 'INV-UKT-PAID',
        'subtotal' => 2500000,
        'total_penyesuaian' => 0,
        'total' => 2500000,
        'total_dibayar' => 2500000,
        'status' => TagihanStatus::Lunas,
        'tanggal_terbit' => today(),
    ]);

    $financeOfficer = User::factory()->create()->assignRole('admin_layanan');
    $leader = User::factory()->create()->assignRole('pimpinan');

    // Legacy Bebas Asrama URLs gracefully redirect
    $this->actingAs($studentUser)->get('/mahasiswa/bebas-asrama')->assertRedirect(route('mahasiswa.tagihan'));
    $this->actingAs($financeOfficer)->get('/admin_layanan/approval-bebas-asrama')->assertRedirect(route('keuangan.rekap-tagihan'));

    // Student cannot access finance recap
    $this->actingAs($studentUser)->get(route('keuangan.rekap-tagihan'))->assertForbidden();
    $this->actingAs($studentUser)->get(route('keuangan.rekap-tagihan.export'))->assertForbidden();

    // Finance officer & Pimpinan see accurate Clearing UKT counts & arrears
    $this->actingAs($financeOfficer)
        ->get(route('keuangan.rekap-tagihan'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/rekap-tagihan')
            ->where('stats.total_belum_lunas', 1)
            ->where('stats.total_clear_ukt', 1)
            ->where('stats.nominal_tunggakan', 2000000)
            ->has('rows', 2)
        );

    $this->actingAs($leader)
        ->get(route('keuangan.rekap-tagihan', ['clearing_status' => 'belum_lunas', 'search' => '2511529999']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->has('rows', 1)
            ->where('rows.0.nim_nip', '2511529999')
            ->where('rows.0.sisa_tunggakan', 2000000)
            ->where('rows.0.clearing_status', 'belum_lunas')
        );

    // Excel export downloads cleanly
    $export = $this->actingAs($financeOfficer)
        ->get(route('keuangan.rekap-tagihan.export', ['clearing_status' => 'belum_lunas']))
        ->assertOk();
    expect($export->headers->get('content-type'))->toContain('spreadsheetml.sheet');
});
