<?php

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
use App\Models\ResidenceRegistration;
use App\Models\RoomType;
use App\Models\User;
use App\Services\ResidencePolicyService;
use App\Services\RoomEligibility;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

it('lets an international or postgraduate student submit registration directly via HTTP and advance to the next step without manager-only block', function () {
    $this->seed(RolePermissionSeeder::class);
    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);

    $faculty = Faculty::create(['name' => 'Fakultas Pascasarjana']);
    $department = Departemen::create(['name' => 'Departemen S2', 'faculty_id' => $faculty->id]);
    $s2Program = Prodi::create(['name' => 'Magister Manajemen', 'jenjang' => 'S2', 'departemen_id' => $department->id]);
    $province = Province::create(['name' => 'Sumatera Barat']);
    $city = City::create(['name' => 'Padang', 'province_id' => $province->id]);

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
        'allowed_categories' => ['local_non_kipk', 'student', 'international_student'],
        'room_types' => [
            ['type' => 'standar', 'enabled' => true, 'max_capacity' => 2, 'capacity_unit' => 'orang', 'gender' => 'perempuan', 'facilities' => 'AC, Spring Bed'],
        ],
    ]);
    $floor = Lantai::create(['gedung_id' => $building->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1', 'booking_open' => true, 'booking_priority' => 1]);
    $room = Kamar::create(['lantai_id' => $floor->id, 'nomor_kamar' => '1B.01', 'tipe_kamar' => 'standar', 'kapasitas' => 2, 'tarif_per_periode' => 6000000, 'status' => 'kosong']);

    ResidenceRate::create([
        'gedung_id' => $building->id,
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'tipe_kamar' => 'standar',
        'unit' => 'year',
        'amount' => 6000000,
    ]);

    ResidencePolicy::create([
        'category' => 'international',
        'version' => 1,
        'published_at' => now(),
        'settings' => [
            'open' => true,
            'always_open' => true,
            'documents' => [],
            'agreement_clauses' => ['Saya bersedia menaati tata tertib.'],
            'building_ids' => [$building->id],
            'rates' => [
                ['gedung_id' => $building->id, 'type' => 'standar', 'unit' => 'year', 'amount' => 6000000, 'room_amount' => null],
            ],
            'month_days' => 30,
            'day_basis' => 'nights',
            'monthly_allowed' => true,
            'registration_deadline' => null,
        ],
    ]);

    $s2User = User::factory()->student()->create([
        'nim_nip' => '2620520001',
        'gender' => 'perempuan',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ]);
    $s2User->assignRole('mahasiswa');
    MahasiswaProfil::create([
        'user_id' => $s2User->id,
        'prodi_id' => $s2Program->id,
        'angkatan' => '2026',
        'nik' => 'P88990011',
        'email_pribadi' => 'uat.s2@student.unand.ac.id',
        'no_hp_orang_tua' => '081234567890',
        'city_id' => $city->id,
        'alamat' => 'Limau Manis',
        'barcode_code' => 'BC-S2-HTTP-'.uniqid(),
        'status_huni' => 'calon',
    ]);

    $this->actingAs($s2User)
        ->post(route('andalas.registrations.store'), [
            'periode_id' => $period->id,
            'rate_unit' => 'period',
            'billing_basis' => 'person',
            'funding' => 'personal',
            'agreement_accepted' => true,
            'preferences' => [['kamar_id' => $room->id]],
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $registration = ResidenceRegistration::where('student_profile_id', $s2User->mahasiswaProfil->id)->sole();
    expect($registration->reserved_room_id)->toBe($room->id)
        ->and($registration->tagihan_id)->not->toBeNull()
        ->and((float) $registration->tagihan->total)->toBe(6000000.0);

    $this->actingAs($s2User)
        ->get(route('mahasiswa.registration'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('registration.0.id', $registration->id)
            ->where('registration.0.payment_unlocked', true)
        );
});

it('lets a manager attach another building to a registration category in Step 2 and opens it for students', function () {
    $this->seed(RolePermissionSeeder::class);
    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);

    $admin = User::factory()->create(['status' => 'aktif']);
    $admin->assignRole('staff_admin');

    $buildingC = Gedung::create([
        'kode_gedung' => 'C',
        'nama_gedung' => '(C) Merah Putih',
        'gender_peruntukan' => 'perempuan',
        'allowed_categories' => ['local_non_kipk', 'student'],
        'room_types' => [
            ['type' => 'standar', 'enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'gender' => 'perempuan', 'facilities' => 'Lemari, Dipan'],
        ],
    ]);
    $floorC = Lantai::create(['gedung_id' => $buildingC->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1', 'booking_open' => true, 'booking_priority' => 1]);
    Kamar::create(['lantai_id' => $floorC->id, 'nomor_kamar' => '101', 'tipe_kamar' => 'standar', 'kapasitas' => 4, 'tarif_per_periode' => 2500000, 'status' => 'kosong']);
    ResidenceRate::create([
        'gedung_id' => $buildingC->id,
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'tipe_kamar' => 'standar',
        'unit' => 'year',
        'amount' => 2500000,
    ]);

    $policyService = app(ResidencePolicyService::class);
    expect($policyService->masterCatalog('local_kipk')->pluck('id')->all())->not->toContain($buildingC->id)
        ->and(RoomEligibility::allowsCanonicalBuilding('local_kipk', $buildingC, 'perempuan'))->toBeFalse();

    $this->actingAs($admin)
        ->post(route('residence.policies.buildings.attach'), [
            'category' => 'local_kipk',
            'gedung_id' => $buildingC->id,
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $buildingC->refresh();
    expect($buildingC->allowed_categories)->toContain('local_kipk')
        ->and(RoomEligibility::allowsCanonicalBuilding('local_kipk', $buildingC, 'perempuan'))->toBeTrue()
        ->and(RoomEligibility::allowsCanonicalBuilding('local_kipk', $buildingC, 'laki_laki'))->toBeFalse()
        ->and($policyService->masterCatalog('local_kipk')->pluck('id')->all())->toContain($buildingC->id);
});

it('supports custom document kinds added in Step 3 during policy publication and student document upload', function () {
    $this->seed(RolePermissionSeeder::class);
    Storage::fake('local');
    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);

    $admin = User::factory()->create(['status' => 'aktif']);
    $admin->assignRole('staff_admin');

    $faculty = Faculty::create(['name' => 'Fakultas Teknik']);
    $department = Departemen::create(['name' => 'Teknik Informatika', 'faculty_id' => $faculty->id]);
    $program = Prodi::create(['name' => 'Informatika', 'jenjang' => 'S1', 'departemen_id' => $department->id]);
    $province = Province::create(['name' => 'Sumatera Barat']);
    $city = City::create(['name' => 'Padang', 'province_id' => $province->id]);

    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
    ]);

    $building = Gedung::create([
        'kode_gedung' => 'A',
        'nama_gedung' => '(A) RPX',
        'gender_peruntukan' => 'perempuan',
        'allowed_categories' => ['local_non_kipk'],
        'room_types' => [
            ['type' => 'standar', 'enabled' => true, 'max_capacity' => 2, 'capacity_unit' => 'orang', 'gender' => 'perempuan', 'facilities' => 'Lemari'],
        ],
    ]);
    $floor = Lantai::create(['gedung_id' => $building->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1', 'booking_open' => true, 'booking_priority' => 1]);
    $room = Kamar::create(['lantai_id' => $floor->id, 'nomor_kamar' => '101', 'tipe_kamar' => 'standar', 'kapasitas' => 2, 'tarif_per_periode' => 2500000, 'status' => 'kosong']);
    ResidenceRate::create([
        'gedung_id' => $building->id,
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'tipe_kamar' => 'standar',
        'unit' => 'year',
        'amount' => 2500000,
    ]);

    $this->actingAs($admin)
        ->post(route('residence.policies'), [
            'category' => 'local_non_kipk',
            'settings' => [
                'open' => true,
                'always_open' => false,
                'documents' => ['ktp', 'surat_keterangan_sehat'],
                'agreement_clauses' => ['Saya menaati tata tertib.'],
                'building_ids' => [$building->id],
                'month_days' => 30,
                'day_basis' => 'nights',
                'monthly_allowed' => true,
                'registration_deadline' => null,
            ],
        ])
        ->assertSessionHasNoErrors();

    $policy = ResidencePolicy::where('category', 'local_non_kipk')->latest('version')->firstOrFail();
    expect($policy->settings['documents'])->toBe(['ktp', 'surat_keterangan_sehat']);

    $studentUser = User::factory()->student()->create([
        'nim_nip' => '2611521001',
        'gender' => 'perempuan',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ]);
    $studentUser->assignRole('mahasiswa');
    MahasiswaProfil::create([
        'user_id' => $studentUser->id,
        'prodi_id' => $program->id,
        'angkatan' => '2026',
        'nik' => '1371010101010012',
        'email_pribadi' => 'custom.doc@gmail.com',
        'no_hp_orang_tua' => '081234567890',
        'city_id' => $city->id,
        'alamat' => 'Limau Manis',
        'barcode_code' => 'BC-DOC-'.uniqid(),
        'status_huni' => 'calon',
    ]);

    $this->actingAs($studentUser)
        ->post(route('andalas.registrations.store'), [
            'periode_id' => $period->id,
            'rate_unit' => 'period',
            'billing_basis' => 'person',
            'funding' => 'personal',
            'agreement_accepted' => true,
            'preferences' => [['kamar_id' => $room->id]],
        ])
        ->assertSessionHasNoErrors();

    $registration = ResidenceRegistration::where('student_profile_id', $studentUser->mahasiswaProfil->id)->sole();

    $this->actingAs($studentUser)
        ->post(route('residence.documents.upload', $registration), [
            'kind' => 'surat_keterangan_sehat',
            'file' => UploadedFile::fake()->create('sehat.pdf', 120, 'application/pdf'),
        ])
        ->assertSessionHasNoErrors();

    expect($registration->documents()->where('kind', 'surat_keterangan_sehat')->exists())->toBeTrue();
});
