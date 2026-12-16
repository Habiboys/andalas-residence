<?php

use App\Actions\Registration\SubmitResidenceRegistration;
use App\Enums\ClientProfileCategory;
use App\Models\City;
use App\Models\Departemen;
use App\Models\Faculty;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\Province;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\RoomType;
use App\Models\User;
use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflow;
use App\Services\UserProfileSummary;
use Database\Seeders\RolePermissionSeeder;
use Inertia\Testing\AssertableInertia as Assert;

function setupAcademicFixtures(string $jenjang = 'S1'): array
{
    $faculty = Faculty::firstOrCreate(['name' => 'Fakultas Uji Revisi']);
    $department = Departemen::firstOrCreate(['name' => 'Departemen Uji Revisi', 'faculty_id' => $faculty->id]);
    $program = Prodi::firstOrCreate(['name' => "Program Uji {$jenjang}", 'jenjang' => $jenjang, 'departemen_id' => $department->id]);
    $province = Province::firstOrCreate(['name' => 'Sumatera Barat']);
    $city = City::firstOrCreate(['name' => 'Padang', 'province_id' => $province->id]);

    return [$faculty, $department, $program, $province, $city];
}

it('rejects non_student category during public account registration', function () {
    $this->seed(RolePermissionSeeder::class);

    $this->post(route('register.store'), [
        'nama' => 'Tamu Umum',
        'nim_nip' => 'UMUM-001',
        'email' => 'tamu.umum@gmail.com',
        'password' => 'password123',
        'password_confirmation' => 'password123',
        'client_profile_category' => 'non_student',
        'gender' => 'laki_laki',
    ])->assertSessionHasErrors(['client_profile_category']);

    $this->assertDatabaseMissing('users', ['email' => 'tamu.umum@gmail.com']);
});

it('allows registering without NIM across all student categories including external campus students', function (string $category, bool $external) {
    $this->seed(RolePermissionSeeder::class);
    [$faculty, $department, $program] = setupAcademicFixtures($category === 'international_student' ? 'S2' : 'S1');

    $payload = [
        'nama' => 'Mahasiswa Tanpa NIM',
        'no_nim' => true,
        'angkatan' => 2026,
        'is_external_campus' => $external,
        'email' => "nonim.{$category}.".($external ? 'ext@pnp.ac.id' : 'unand@gmail.com'),
        'password' => 'password123',
        'password_confirmation' => 'password123',
        'client_profile_category' => $category,
        'gender' => 'perempuan',
    ];

    if ($external) {
        $payload['external_campus_name'] = 'Politeknik Negeri Padang (PNP)';
        $payload['external_program_name'] = 'Teknologi Informasi';
    } else {
        $payload['faculty_id'] = $faculty->id;
        $payload['departemen_id'] = $department->id;
        $payload['prodi_id'] = $program->id;
    }

    $this->post(route('register.store'), $payload)->assertSessionHasNoErrors()->assertRedirect();

    $user = User::where('email', $payload['email'])->sole();
    expect($user->hasPendingNim())->toBeTrue()
        ->and($user->mahasiswaProfil->angkatan)->toBe('2026')
        ->and($user->mahasiswaProfil->is_external_campus)->toBe($external);
})->with([
    ['local_student', false],
    ['local_student', true],
    ['international_student', false],
    ['international_student', true],
]);

it('lets a pending-NIM student complete Data Hunian and proceed to room registration without filling NIM yet', function () {
    $this->seed(RolePermissionSeeder::class);
    [$faculty, $department, $program, , $city] = setupAcademicFixtures('S1');
    Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
    ]);

    $this->post(route('register.store'), [
        'nama' => 'Intan Junita',
        'no_nim' => true,
        'angkatan' => 2026,
        'email' => 'intan.nonim@gmail.com',
        'password' => 'password123',
        'password_confirmation' => 'password123',
        'client_profile_category' => 'local_student',
        'gender' => 'perempuan',
        'faculty_id' => $faculty->id,
        'departemen_id' => $department->id,
        'prodi_id' => $program->id,
    ])->assertSessionHasNoErrors();

    $user = User::where('email', 'intan.nonim@gmail.com')->sole();

    $this->actingAs($user)
        ->post(route('residence.housing-profile'), [
            'nama' => 'INTAN JUNITA',
            'nim_nip' => '',
            'nik' => '1371010101010009',
            'no_hp' => '081234567890',
            'no_hp_orang_tua' => '081299998888',
            'gender' => 'perempuan',
            'agama' => 'islam',
            'email_pribadi' => 'intan.nonim@gmail.com',
            'prodi_id' => $program->id,
            'city_id' => $city->id,
            'alamat' => 'Limau Manis, Padang',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('mahasiswa.registration'));

    $fresh = $user->fresh('mahasiswaProfil');
    expect($fresh->hasPendingNim())->toBeTrue()
        ->and($fresh->mahasiswaProfil->hasCompleteHousingIdentity())->toBeTrue();

    $this->actingAs($fresh)
        ->get(route('mahasiswa.registration'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('housingProfileReady', true)
            ->where('initialUser.nim_pending', true)
        );
});

it('supports custom religion, passport number, and international country/city inputs for inter/postgrad students', function () {
    $this->seed(RolePermissionSeeder::class);
    [, , $s1Program, , $city] = setupAcademicFixtures('S1');
    [, , $s2Program] = setupAcademicFixtures('S2');

    $s1User = User::factory()->student()->create([
        'nim_nip' => '2511529001',
        'gender' => 'laki_laki',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ]);
    $s1User->assignRole('mahasiswa');
    MahasiswaProfil::create([
        'user_id' => $s1User->id,
        'prodi_id' => $s1Program->id,
        'angkatan' => '2025',
        'barcode_code' => 'BC-S1-'.uniqid(),
        'status_huni' => 'calon',
    ]);

    // Local S1 still requires 16-digit NIK
    $this->actingAs($s1User)
        ->post(route('residence.housing-profile'), [
            'nama' => 'Mahasiswa S1',
            'nik' => 'A1234567',
            'no_hp' => '081234567890',
            'no_hp_orang_tua' => '081211112222',
            'gender' => 'laki_laki',
            'agama' => 'islam',
            'email_pribadi' => 's1@gmail.com',
            'prodi_id' => $s1Program->id,
            'city_id' => $city->id,
            'alamat' => 'Padang',
        ])
        ->assertSessionHasErrors(['nik']);

    $s2User = User::factory()->student()->create([
        'nim_nip' => '2611529002',
        'gender' => 'perempuan',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ]);
    $s2User->assignRole('mahasiswa');
    MahasiswaProfil::create([
        'user_id' => $s2User->id,
        'prodi_id' => $s2Program->id,
        'angkatan' => '2026',
        'barcode_code' => 'BC-S2-'.uniqid(),
        'status_huni' => 'calon',
    ]);

    // S2 / International student accepts passport number, custom religion, and manual country + city
    $this->actingAs($s2User)
        ->post(route('residence.housing-profile'), [
            'nama' => 'Aisha Rahman',
            'nik' => 'A98765432',
            'no_hp' => '+60123456789',
            'no_hp_orang_tua' => '+60198765432',
            'gender' => 'perempuan',
            'agama' => 'lainnya',
            'agama_lainnya' => 'Sikh',
            'email_pribadi' => 'aisha.intl@gmail.com',
            'prodi_id' => $s2Program->id,
            'is_international' => true,
            'origin_country' => 'Malaysia',
            'origin_city' => 'Kuala Lumpur',
            'alamat' => '12 Jalan Bukit Bintang, 55100',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('mahasiswa.registration'));

    $s2Profile = $s2User->fresh('mahasiswaProfil')->mahasiswaProfil;
    expect($s2Profile->nik)->toBe('A98765432')
        ->and($s2Profile->agama)->toBe('Sikh')
        ->and($s2Profile->isNonMuslim())->toBeTrue()
        ->and($s2Profile->agamaLabel())->toBe('Sikh')
        ->and($s2Profile->is_international)->toBeTrue()
        ->and($s2Profile->city_id)->toBeNull()
        ->and($s2Profile->origin_country)->toBe('Malaysia')
        ->and($s2Profile->origin_city)->toBe('Kuala Lumpur')
        ->and($s2Profile->hasCompleteHousingIdentity())->toBeTrue();

    $summary = app(UserProfileSummary::class)->forUser($s2User->fresh());
    $academicFields = collect($summary['sections'])->firstWhere('title', 'Data akademik dan asal')['fields'];
    expect($academicFields['NIK / Nomor Passport'])->toBe('A98765432')
        ->and($academicFields['Negara asal'])->toBe('Malaysia')
        ->and($academicFields['Kota asal'])->toBe('Kuala Lumpur');
});

it('enables monthly and 6-month self-registration for international/S2/S3 students and populates master room facilities in catalog', function () {
    $this->seed(RolePermissionSeeder::class);
    [, , $s2Program, , $city] = setupAcademicFixtures('S2');

    RoomType::firstOrCreate(['code' => 'medium'], ['name' => 'Medium', 'active' => true]);
    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);

    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
    ]);

    $building = Gedung::create([
        'kode_gedung' => 'B',
        'nama_gedung' => '(B) Rusunawa',
        'gender_peruntukan' => 'perempuan',
        'allowed_categories' => ['local_non_kipk', 'student', 'international_student', 'international_free_facility'],
        'room_types' => [
            [
                'type' => 'medium',
                'enabled' => true,
                'max_capacity' => 4,
                'capacity_unit' => 'orang',
                'gender' => 'perempuan',
                'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture',
            ],
            [
                'type' => 'standar',
                'enabled' => true,
                'max_capacity' => 2,
                'capacity_unit' => 'orang',
                'gender' => 'perempuan',
                'facilities' => '',
            ],
        ],
    ]);

    $floor = Lantai::create([
        'gedung_id' => $building->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
        'booking_priority' => 1,
    ]);

    $roomMedium = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.01',
        'tipe_kamar' => 'medium',
        'kapasitas' => 4,
        'tarif_per_periode' => 5000000,
        'status' => 'kosong',
    ]);

    $roomStandar = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.02',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'tarif_per_periode' => 6000000,
        'status' => 'kosong',
    ]);

    ResidenceRate::create([
        'gedung_id' => $building->id,
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'tipe_kamar' => 'medium',
        'unit' => 'year',
        'amount' => 5000000,
        'room_amount' => 10000000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $building->id,
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'tipe_kamar' => 'medium',
        'unit' => 'semester',
        'amount' => 2500000,
        'room_amount' => 5000000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $building->id,
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'tipe_kamar' => 'medium',
        'unit' => 'month',
        'amount' => 500000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $building->id,
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'tipe_kamar' => 'standar',
        'unit' => 'year',
        'amount' => 6000000,
        'facilities' => 'Kamar Mandi Dalam, Spring Bed',
    ]);

    $policy = ResidencePolicy::create([
        'category' => 'international',
        'version' => 1,
        'published_at' => now(),
        'settings' => [
            'open' => true,
            'reservation_hours' => 168,
            'documents' => [],
            'agreement_clauses' => [],
            'building_ids' => [$building->id],
            'rates' => [
                ['gedung_id' => $building->id, 'type' => 'medium', 'unit' => 'year', 'amount' => 5000000, 'room_amount' => 10000000],
                ['gedung_id' => $building->id, 'type' => 'medium', 'unit' => 'semester', 'amount' => 2500000, 'room_amount' => 5000000],
                ['gedung_id' => $building->id, 'type' => 'medium', 'unit' => 'month', 'amount' => 500000, 'room_amount' => null],
                ['gedung_id' => $building->id, 'type' => 'standar', 'unit' => 'year', 'amount' => 6000000, 'room_amount' => null],
            ],
            'month_days' => 30,
            'day_basis' => 'nights',
            'monthly_allowed' => true,
        ],
    ]);

    $s2User = User::factory()->student()->create([
        'nim_nip' => '2611529003',
        'gender' => 'perempuan',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ]);
    $s2User->assignRole('mahasiswa');
    $s2Profile = MahasiswaProfil::create([
        'user_id' => $s2User->id,
        'prodi_id' => $s2Program->id,
        'angkatan' => '2026', // Same year as angkatan_maba!
        'nik' => 'P12345678',
        'email_pribadi' => 'uat.s2.test@gmail.com',
        'no_hp_orang_tua' => '081200001111',
        'city_id' => $city->id,
        'alamat' => 'Limau Manis, Padang',
        'barcode_code' => 'BC-S2-REG-'.uniqid(),
        'status_huni' => 'calon',
    ]);

    // Gambar 8 & 9: catalog includes master facilities from Gedung::$room_types AND fallback from ResidenceRate
    $catalog = app(ResidencePolicyService::class)->catalog($policy, $s2Profile);
    $catalogMedium = $catalog->firstWhere('id', $roomMedium->id);
    $catalogStandar = $catalog->firstWhere('id', $roomStandar->id);
    expect($catalogMedium?->facilities)->toBe('Kamar Mandi Dalam, AC, Full Furniture')
        ->and($catalogStandar?->facilities)->toBe('Kamar Mandi Dalam, Spring Bed');

    // Gambar 7: S2 angkatan 2026 can submit monthly registration directly (no Maba block, auto monthly eligible)
    $monthlyReg = app(SubmitResidenceRegistration::class)->handle($s2Profile, [
        'periode_id' => $period->id,
        'rate_unit' => 'month',
        'billing_basis' => 'person',
        'funding' => 'personal',
        'preferences' => [['kamar_id' => $roomMedium->id]],
    ]);
    expect($monthlyReg->rate_unit)->toBe('month')
        ->and($monthlyReg->reserved_room_id)->toBe($roomMedium->id)
        ->and((float) $monthlyReg->tagihan->total)->toBe(500000.0)
        ->and(app(ResidenceWorkflow::class)->blockers($monthlyReg->fresh()))->not->toContain('Skema bulanan belum disetujui pengelola.');

    // Cancel and test 6-month (semester) registration too
    $monthlyReg->update(['status' => 'cancelled', 'allocation_status' => 'released']);

    $semesterReg = app(SubmitResidenceRegistration::class)->handle($s2Profile->fresh(), [
        'periode_id' => $period->id,
        'rate_unit' => 'semester',
        'billing_basis' => 'person',
        'funding' => 'personal',
        'preferences' => [['kamar_id' => $roomMedium->id]],
    ]);
    expect($semesterReg->rate_unit)->toBe('semester')
        ->and((float) $semesterReg->tagihan->total)->toBe(2500000.0);
});
