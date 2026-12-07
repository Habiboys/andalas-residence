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
use App\Services\ResidenceWorkflow;
use Database\Seeders\RolePermissionSeeder;

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function agreementUxFixture(): array
{
    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);

    $province = Province::create(['name' => 'Sumatera Barat']);
    $city = City::create(['province_id' => $province->id, 'name' => 'Kota Padang']);
    $faculty = Faculty::create(['name' => 'Fakultas Teknik']);
    $dept = Departemen::create(['name' => 'Informatika', 'faculty_id' => $faculty->id]);
    $prodi = Prodi::create(['name' => 'Informatika', 'departemen_id' => $dept->id, 'jenjang' => 'S1']);

    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => today()->subDays(10)->toDateString(),
        'tanggal_selesai' => today()->addMonths(10)->toDateString(),
    ]);

    $building = Gedung::create([
        'kode_gedung' => 'F',
        'nama_gedung' => '(F) Oren',
        'gender_peruntukan' => 'laki_laki',
        'allowed_categories' => ['local_non_kipk', 'local_kipk'],
        'room_types' => [['type' => 'standar', 'enabled' => true, 'max_capacity' => 4, 'facilities' => 'Dipan']],
    ]);
    $floor = Lantai::create([
        'gedung_id' => $building->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
        'booking_priority' => 1,
    ]);
    $room = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1F.01',
        'kapasitas' => 4,
        'status' => 'kosong',
        'tipe_kamar' => 'standar',
        'tarif_per_periode' => 2500000,
    ]);

    ResidenceRate::create([
        'gedung_id' => $building->id,
        'tipe_kamar' => 'standar',
        'category' => 'default',
        'unit' => 'year',
        'amount' => 2500000,
        'room_amount' => 10000000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $building->id,
        'tipe_kamar' => 'standar',
        'category' => 'default',
        'unit' => 'month',
        'amount' => 300000,
    ]);

    $manager = User::factory()->create()->assignRole('superadmin');

    $seniorUser = User::factory()->create([
        'nim_nip' => '2211521099',
        'gender' => 'laki_laki',
        'no_hp' => '081234567890',
        'status' => 'aktif',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ])->assignRole('mahasiswa');

    $seniorProfile = MahasiswaProfil::create([
        'user_id' => $seniorUser->id,
        'prodi_id' => $prodi->id,
        'angkatan' => 2022,
        'nik' => '1371010101020001',
        'city_id' => $city->id,
        'alamat' => 'Jl. Limau Manis No. 10',
        'barcode_code' => 'BC-2211521099',
        'status_huni' => 'calon',
    ]);

    return compact('period', 'building', 'floor', 'room', 'manager', 'seniorUser', 'seniorProfile');
}

it('manages per-category agreement clauses separately from uploaded documents in policy opening', function (): void {
    $fx = agreementUxFixture();

    $customClauses = [
        'Menaati seluruh tata tertib asrama jalur lokal non-KIP-K.',
        'Membayar biaya hunian tepat waktu sesuai tagihan.',
    ];

    $this->actingAs($fx['manager'])
        ->post(route('residence.policies'), [
            'category' => 'local_non_kipk',
            'settings' => [
                'open' => true,
                'documents' => ['perjanjian'],
                'agreement_clauses' => $customClauses,
                'building_ids' => [$fx['building']->id],
                'month_days' => 30,
                'day_basis' => 'nights',
                'monthly_allowed' => true,
                'registration_deadline' => null,
            ],
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $policy = ResidencePolicy::where('category', 'local_non_kipk')->latest('version')->firstOrFail();
    expect($policy->settings['documents'])->toBe([])
        ->and($policy->settings['agreement_clauses'])->toBe($customClauses);

    // KIP-K requires at least 1 agreement clause when explicitly submitted
    $this->actingAs($fx['manager'])
        ->post(route('residence.policies'), [
            'category' => 'local_kipk',
            'settings' => [
                'open' => true,
                'documents' => [],
                'agreement_clauses' => [],
                'building_ids' => [$fx['building']->id],
                'month_days' => 30,
                'day_basis' => 'nights',
                'monthly_allowed' => false,
                'registration_deadline' => null,
            ],
        ])
        ->assertSessionHasErrors('settings.agreement_clauses');
});

it('records digital agreement consent and allows monthly registration without date pickers', function (): void {
    $fx = agreementUxFixture();

    $clauses = [
        'Saya menyetujui aturan hunian bulanan semester akhir.',
        'Saya bertanggung jawab atas keutuhan fasilitas kamar.',
    ];

    $this->actingAs($fx['manager'])
        ->post(route('residence.policies'), [
            'category' => 'local_non_kipk',
            'settings' => [
                'open' => true,
                'documents' => [],
                'agreement_clauses' => $clauses,
                'building_ids' => [$fx['building']->id],
                'month_days' => 30,
                'day_basis' => 'nights',
                'monthly_allowed' => true,
                'registration_deadline' => null,
            ],
        ])
        ->assertSessionHasNoErrors();

    // Rejects explicit non-consent
    $this->actingAs($fx['seniorUser'])
        ->post(route('andalas.registrations.store'), [
            'periode_id' => $fx['period']->id,
            'rate_unit' => 'month',
            'billing_basis' => 'person',
            'preferences' => [['kamar_id' => $fx['room']->id]],
            'agreement_accepted' => false,
            'decision_kind' => 'full',
        ])
        ->assertSessionHasErrors('agreement_accepted');

    // Accepts monthly registration without starts_at / ends_at and unlocks payment immediately without PDF perjanjian
    $this->actingAs($fx['seniorUser'])
        ->post(route('andalas.registrations.store'), [
            'periode_id' => $fx['period']->id,
            'rate_unit' => 'month',
            'billing_basis' => 'person',
            'preferences' => [['kamar_id' => $fx['room']->id]],
            'agreement_accepted' => true,
            'decision_kind' => 'full',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $registration = ResidenceRegistration::where('student_profile_id', $fx['seniorProfile']->id)->firstOrFail();
    expect($registration->rate_unit)->toBe('month')
        ->and($registration->agreement_accepted_at)->not->toBeNull()
        ->and($registration->agreement_clauses)->toBe($clauses)
        ->and((float) $registration->tagihan->total)->toBe(300000.0)
        ->and(app(ResidenceWorkflow::class)->paymentUnlocked($registration))->toBeTrue();
});
