<?php

use App\Http\Controllers\PublicStayApplicationController;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\KipkRecipient;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\PaymentBankAccount;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\ResidenceApplication;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\RoomType;
use App\Models\User;
use App\Services\PublicStaySchedule;
use App\Services\ResidencePolicyService;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

function revisionBuildingFixture(): array
{
    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);
    RoomType::firstOrCreate(['code' => 'reguler'], ['name' => 'Reguler', 'active' => true]);

    $building = Gedung::create([
        'kode_gedung' => 'UMM',
        'nama_gedung' => 'Gedung Umum Uji',
        'gender_peruntukan' => 'campur',
        'allowed_categories' => ['non_student', 'summer_course', 'local_non_kipk', 'local_kipk'],
        'room_types' => [
            ['type' => 'standar', 'enabled' => true, 'max_capacity' => 2, 'facilities' => 'AC, Kamar Mandi Dalam, Meja Belajar'],
        ],
    ]);
    $floor = Lantai::create([
        'gedung_id' => $building->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
    ]);
    $roomA = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '101',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'status' => 'kosong',
    ]);
    $roomB = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '102',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'status' => 'kosong',
    ]);
    $roomOccupied = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '103',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'status' => 'terisi_sebagian',
    ]);

    ResidenceRate::create([
        'gedung_id' => $building->id,
        'category' => 'default',
        'tipe_kamar' => 'standar',
        'unit' => 'day',
        'amount' => 100000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $building->id,
        'category' => 'default',
        'tipe_kamar' => 'standar',
        'unit' => 'month',
        'amount' => 1500000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $building->id,
        'category' => 'default',
        'tipe_kamar' => 'standar',
        'unit' => 'year',
        'amount' => 2500000,
    ]);

    return compact('building', 'floor', 'roomA', 'roomB', 'roomOccupied');
}

it('serves Rekening Pembayaran in Data Master, Kelola Kamar page, and KIP-K recipients in Kelola Pendaftaran', function () {
    $this->seed(RolePermissionSeeder::class);
    $admin = User::factory()->create()->assignRole('staff_admin');
    $assetAdmin = User::factory()->create()->assignRole('admin_aset');

    revisionBuildingFixture();
    PaymentBankAccount::create([
        'bank_name' => 'Bank Nagari',
        'account_number' => '1234567890',
        'account_name' => 'Rektor Universitas Andalas',
        'is_active' => true,
    ]);
    KipkRecipient::create([
        'nim' => '2610110001',
        'nama' => 'Budi KIP-K',
        'angkatan' => 2026,
    ]);

    $this->actingAs($admin)
        ->get(route('admin.master-data-section', ['section' => 'rekening-pembayaran']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/master-data')
            ->where('section', 'rekening-pembayaran')
            ->has('payment_accounts', 1));

    $this->actingAs($admin)
        ->get(route('admin.kelola-kamar'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/kelola-kamar')
            ->has('gedung', 1));

    $this->actingAs($assetAdmin)
        ->get(route('admin_aset.kelola-kamar'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/kelola-kamar')
            ->has('gedung', 1));

    $this->actingAs($admin)
        ->get(route('residence.workflow', ['section' => 'opening']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/residence-workflow')
            ->has('kipkRecipients', 1));
});

it('supports custom tariff units in Harga Gedung and syncs them into policy catalog', function () {
    $this->seed(RolePermissionSeeder::class);
    $admin = User::factory()->create()->assignRole('staff_admin');
    $fx = revisionBuildingFixture();

    $this->actingAs($admin)
        ->post(route('admin.pengaturan-harga.store'), [
            'gedung_id' => $fx['building']->id,
            'category' => 'default',
            'tipe_kamar' => 'standar',
            'unit' => 'week',
            'unit_label' => 'Per Minggu',
            'duration_days' => 7,
            'amount' => 550000,
            'room_amount' => 1200000,
            'sync_policies' => true,
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $rate = ResidenceRate::where('gedung_id', $fx['building']->id)
        ->where('unit', 'week')
        ->firstOrFail();

    expect($rate->unit_label)->toBe('Per Minggu')
        ->and((int) $rate->duration_days)->toBe(7)
        ->and((int) $rate->amount)->toBe(550000);

    $this->actingAs($admin)
        ->get(route('admin.pengaturan-harga'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/pricing-settings')
            ->where('rates', fn ($rates) => collect($rates)->contains(
                fn ($item) => $item['unit'] === 'week' && $item['unit_label'] === 'Per Minggu',
            )));
});

it('enforces expired period guard for period-bound categories while keeping ASN and always_open categories open', function () {
    $this->seed(RolePermissionSeeder::class);
    $admin = User::factory()->create()->assignRole('staff_admin');
    $fx = revisionBuildingFixture();

    $asnBuilding = Gedung::create([
        'kode_gedung' => 'ASN',
        'nama_gedung' => 'Rusun ASN',
        'gender_peruntukan' => 'campur',
        'allowed_categories' => ['asn'],
        'room_types' => [
            ['type' => 'reguler', 'enabled' => true, 'max_capacity' => 1, 'facilities' => 'AC'],
        ],
    ]);
    $asnFloor = Lantai::create(['gedung_id' => $asnBuilding->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1', 'booking_open' => true]);
    Kamar::create(['lantai_id' => $asnFloor->id, 'nomor_kamar' => 'A1', 'tipe_kamar' => 'reguler', 'kapasitas' => 1, 'status' => 'kosong']);
    ResidenceRate::create(['gedung_id' => $asnBuilding->id, 'category' => 'asn', 'tipe_kamar' => 'reguler', 'unit' => 'month', 'amount' => 750000]);

    Periode::create([
        'nama_periode' => '2024/2025',
        'angkatan_maba' => 2024,
        'tanggal_mulai' => now()->subYear()->toDateString(),
        'tanggal_selesai' => now()->subDay()->toDateString(),
        'status' => 'aktif',
    ]);

    // Period-bound category blocked when active period already expired
    $this->actingAs($admin)
        ->post(route('residence.policies'), [
            'category' => 'local_non_kipk',
            'settings' => [
                'open' => true,
                'always_open' => false,
                'documents' => [],
                'building_ids' => [$fx['building']->id],
                'month_days' => 30,
                'day_basis' => 'nights',
                'monthly_allowed' => false,
                'registration_deadline' => null,
            ],
        ])
        ->assertSessionHasErrors('settings.open');

    // ASN is always-open by default and works even when academic period is expired
    expect(ResidencePolicyService::isAlwaysOpenCategory('asn'))->toBeTrue();
    $asnPolicy = app(ResidencePolicyService::class)->current('asn');
    expect($asnPolicy->settings['open'])->toBeTrue();

    // Toggling always_open=true on local_non_kipk also bypasses academic period & deadline
    $this->actingAs($admin)
        ->post(route('residence.policies'), [
            'category' => 'local_non_kipk',
            'settings' => [
                'open' => true,
                'always_open' => true,
                'documents' => [],
                'building_ids' => [$fx['building']->id],
                'month_days' => 30,
                'day_basis' => 'nights',
                'monthly_allowed' => false,
                'registration_deadline' => null,
            ],
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $latest = ResidencePolicy::where('category', 'local_non_kipk')->latest('version')->firstOrFail();
    expect($latest->settings['always_open'])->toBeTrue()
        ->and($latest->settings['registration_deadline'])->toBeNull();
});

it('shows only truly empty rooms and supports multi-room booking & proof upload on Landing Page and Admin', function () {
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);
    $admin = User::factory()->create()->assignRole('staff_admin');
    $fx = revisionBuildingFixture();

    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => today()->toDateString(),
        'tanggal_selesai' => today()->addYear()->toDateString(),
        'status' => 'aktif',
    ]);

    // Put 1 active student inside roomOccupied (capacity 2 -> 1 slot left, NOT truly empty)
    $existingStudentUser = User::factory()->create(['gender' => 'laki_laki'])->assignRole('mahasiswa');
    $existingStudent = MahasiswaProfil::create([
        'user_id' => $existingStudentUser->id,
        'barcode_code' => 'BC-TEST-001',
        'status_huni' => 'aktif',
    ]);
    PenempatanKamar::create([
        'mahasiswa_id' => $existingStudent->id,
        'kamar_id' => $fx['roomOccupied']->id,
        'periode_id' => $period->id,
        'tanggal_mulai' => today()->toDateString(),
        'status' => 'aktif',
    ]);

    // Verify catalog excludes partially occupied room (roomOccupied) and includes roomA & roomB with facilities
    $catalog = PublicStayApplicationController::availableCatalog();
    $nonStudentIds = collect($catalog['non_student']['rooms'])->pluck('id')->all();
    expect($nonStudentIds)->toContain($fx['roomA']->id, $fx['roomB']->id)
        ->and($nonStudentIds)->not->toContain($fx['roomOccupied']->id);

    $earliestStart = PublicStaySchedule::earliestCheckInDate();

    // Reject partially occupied room on Landing Page submission
    $this->post(route('public-booking.store'), [
        'kind' => 'non_student',
        'nama' => 'Tamu Ditolak',
        'identity_number' => '1371000000000001',
        'email' => 'ditolak@example.test',
        'no_hp' => '081234567890',
        'gender' => 'laki_laki',
        'kamar_ids' => [$fx['roomOccupied']->id],
        'rate_unit' => 'day',
        'starts_at' => $earliestStart->toDateString(),
        'ends_at' => $earliestStart->copy()->addDays(2)->toDateString(),
    ])->assertSessionHasErrors('kamar_ids');

    // Multi-room booking on Landing Page (2 empty rooms for Summer Course)
    $response = $this->post(route('public-booking.store'), [
        'kind' => 'summer_course',
        'nama' => 'Koordinator Summer Course',
        'identity_number' => 'PASPOR-MULTI-01',
        'email' => 'multi.sc@example.test',
        'no_hp' => '081234567891',
        'gender' => 'perempuan',
        'institution' => 'Osaka University',
        'kamar_ids' => [$fx['roomA']->id, $fx['roomB']->id],
        'rate_unit' => 'day',
        'starts_at' => $earliestStart->toDateString(),
        'ends_at' => $earliestStart->copy()->addDays(3)->toDateString(),
    ]);

    $application = ResidenceApplication::where('recipient_email', 'multi.sc@example.test')->sole();
    $response->assertRedirect(route('public-booking.show', ['token' => $application->booking_token]));
    expect($application->registrations()->count())->toBe(2);

    // Status page shows both rooms and combined invoice total (2 rooms * 3 days * 100.000 = 600.000)
    $this->get(route('public-booking.show', ['token' => $application->booking_token]))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('landing/pengajuan-hunian-status')
            ->has('booking.rooms', 2)
            ->where('booking.invoice.total', 600000));

    // Uploading ONE payment proof secures BOTH rooms administratively
    $bank = PaymentBankAccount::create([
        'bank_name' => 'BNI',
        'account_number' => '9876543210',
        'account_name' => 'Andalas Residence',
        'is_active' => true,
    ]);
    $this->post(route('public-booking.proof', ['token' => $application->booking_token]), [
        'payment_bank_account_id' => $bank->id,
        'nama_bank' => 'Mandiri',
        'nomor_rekening_pengirim' => '111222333',
        'atas_nama_pengirim' => 'Koordinator Summer Course',
        'tanggal_bayar' => now()->toDateTimeString(),
        'bukti_transfer' => UploadedFile::fake()->image('bukti.jpg'),
    ])->assertRedirect()->assertSessionHasNoErrors();

    expect($application->registrations()->where('allocation_status', 'admin_occupied')->count())->toBe(2);

    // Admin unified Sewa Umum & Summer Course booking with 2 fresh empty rooms
    $roomC = Kamar::create(['lantai_id' => $fx['floor']->id, 'nomor_kamar' => '104', 'tipe_kamar' => 'standar', 'kapasitas' => 2, 'status' => 'kosong']);
    $roomD = Kamar::create(['lantai_id' => $fx['floor']->id, 'nomor_kamar' => '105', 'tipe_kamar' => 'standar', 'kapasitas' => 2, 'status' => 'kosong']);

    $this->actingAs($admin)
        ->post(route('andalas.temporary-stays.store'), [
            'stay_kind' => 'summer_course',
            'nama' => 'Delegasi Kampus',
            'nim_nip' => 'PASPOR-ADM-02',
            'email' => 'delegasi@example.test',
            'no_hp' => '081200001111',
            'gender' => 'laki_laki',
            'institution' => 'Universiti Malaya',
            'kamar_ids' => [$roomC->id, $roomD->id],
            'rate_unit' => 'day',
            'starts_at' => today()->toDateString(),
            'ends_at' => today()->addDays(2)->toDateString(),
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    expect(ResidenceRegistration::whereIn('reserved_room_id', [$roomC->id, $roomD->id])->count())->toBe(2);

    // Unified admin public tab shows both Sewa Umum and Summer Course stays plus catalog
    $this->actingAs($admin)
        ->get(route('residence.workflow', ['section' => 'public']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/residence-workflow')
            ->has('publicStays', 4)
            ->has('publicBookingCatalog.non_student')
            ->has('publicBookingCatalog.summer_course'));
});
