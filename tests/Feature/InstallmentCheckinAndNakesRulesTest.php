<?php

use App\Enums\ClientProfileCategory;
use App\Http\Controllers\PublicStayApplicationController;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\PaymentBankAccount;
use App\Models\Periode;
use App\Models\ResidenceDecision;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\User;
use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflow;
use App\Services\RoomEligibility;
use Database\Seeders\ResidenceMasterSeeder;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

beforeEach(function () {
    $this->withoutVite();
    Queue::fake();
    Notification::fake();
    Storage::fake('local');
});

it('keeps offline installment atomic, clears stuck pending decisions after room move partial payment, and unlocks check-in', function () {
    $f = toBeFixture('local_non_kipk', 4);
    $buildingH = Gedung::create([
        'kode_gedung' => 'H',
        'nama_gedung' => 'Pupera Putera (H)',
        'gender_peruntukan' => 'laki_laki',
        'allowed_categories' => ['local_non_kipk', 'student'],
    ]);
    $floorH = Lantai::create([
        'gedung_id' => $buildingH->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
    ]);
    $roomOld = Kamar::create([
        'lantai_id' => $floorH->id,
        'nomor_kamar' => '101',
        'tipe_kamar' => 'standar',
        'kapasitas' => 4,
        'tarif_per_periode' => 2500000,
        'status' => 'kosong',
    ]);
    $roomNew = Kamar::create([
        'lantai_id' => $floorH->id,
        'nomor_kamar' => '112',
        'tipe_kamar' => 'medium',
        'kapasitas' => 2,
        'tarif_per_periode' => 6000000,
        'status' => 'kosong',
    ]);
    ResidenceRate::create(['gedung_id' => $buildingH->id, 'tipe_kamar' => 'standar', 'unit' => 'year', 'amount' => 2500000, 'room_amount' => 10000000]);
    ResidenceRate::create(['gedung_id' => $buildingH->id, 'tipe_kamar' => 'medium', 'unit' => 'year', 'amount' => 6000000, 'room_amount' => 12000000]);

    $f['user']->update(['gender' => 'laki_laki']);
    $f['policy']->update([
        'settings' => [
            ...$f['policy']->settings,
            'building_ids' => [$buildingH->id],
            'rates' => [
                ['gedung_id' => $buildingH->id, 'type' => 'standar', 'unit' => 'year', 'amount' => '2500000', 'room_amount' => '10000000'],
                ['gedung_id' => $buildingH->id, 'type' => 'medium', 'unit' => 'year', 'amount' => '6000000', 'room_amount' => '12000000'],
            ],
        ],
    ]);

    $registration = toBeSubmit([...$f, 'room' => $roomOld], ['billing_basis' => 'person']);
    $facilitator = toBeFacilitator($buildingH);
    toBeDocument($registration, $facilitator);
    toBePay($registration, $f['manager'], 2500000);

    // Move room from Rp 2.500.000 -> Rp 6.000.000 (remaining balance = Rp 3.500.000)
    $this->actingAs($facilitator)
        ->post(route('residence.move', $registration), [
            'reference' => (string) Str::uuid(),
            'room_id' => $roomNew->id,
            'reason' => 'Pindah ke kamar medium 112',
            'keys_exchanged' => true,
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $registration->refresh();
    expect((float) $registration->tagihan->total)->toBe(6000000.0)
        ->and((float) $registration->tagihan->total_dibayar)->toBe(2500000.0);

    // Validation failure on offline installment MUST NOT leave any orphan pending decision
    $this->actingAs($f['manager'])
        ->post(route('residence.decisions.request', $registration), [
            'kind' => 'installment',
            'offline_approval' => true,
            'approval_basis' => 'Persetujuan WR III',
            'initial_amount' => 500000,
            'schedule' => [
                ['jatuh_tempo' => today()->addMonth()->toDateString(), 'jumlah' => 1000000], // wrong sum (1M != 3.5M)
            ],
        ])
        ->assertSessionHasErrors('schedule');

    expect($registration->decisions()->where('status', 'pending')->count())->toBe(0);

    // Simulate a legacy stuck pending decision (like Syauqi's production record)
    ResidenceDecision::create([
        'residence_registration_id' => $registration->id,
        'kind' => 'installment',
        'status' => 'pending',
        'reason' => 'Stuck pending decision',
        'requested_by' => $f['manager']->id,
    ]);
    expect(app(ResidenceWorkflow::class)->checkInBlockers($registration->fresh()))
        ->toContain('Pengajuan skema pembiayaan masih menunggu persetujuan pengelola.');

    // Pengelola configures offline installment with 0 additional DP (already-paid Rp 2.500.000 counts as DP; remaining Rp 3.500.000 is receivable)
    $this->actingAs($f['manager'])
        ->post(route('residence.decisions.request', $registration), [
            'kind' => 'installment',
            'offline_approval' => true,
            'status' => 'approved',
            'approval_basis' => 'Persetujuan Pimpinan offline cicilan sisa Rp 3.500.000',
            'initial_amount' => 0,
            'remaining_due_date' => today()->addMonths(2)->toDateString(),
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $fresh = $registration->fresh(['decisions', 'tagihan.jadwalCicilan']);
    expect($fresh->decisions->where('status', 'pending')->count())->toBe(0)
        ->and($fresh->decisions->where('status', 'approved')->count())->toBe(1)
        ->and((float) $fresh->decisions->firstWhere('status', 'approved')->terms['initial_amount'])->toBe(2500000.0)
        ->and((float) $fresh->tagihan->amount_due_now)->toBe(0.0)
        ->and(app(ResidenceWorkflow::class)->financiallyReady($fresh))->toBeTrue()
        ->and(app(ResidenceWorkflow::class)->checkInBlockers($fresh))->toBe([]);

    // Facilitator can now physically check the resident in without any payment/decision blocker
    $this->actingAs($facilitator)
        ->post(route('residence.checkin', $fresh), [
            'identity_checked' => 1,
            'original_documents_checked' => 1,
            'keys_handed' => 1,
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    expect($fresh->fresh()->completed_at)->not->toBeNull()
        ->and($f['profile']->fresh()->status_huni)->toBe('aktif');
});

it('supports additional down payment on partial-paid installment and unlocks check-in once transfer proof is uploaded', function () {
    $f = toBeFixture('local_non_kipk', 4);
    $buildingH = Gedung::create(['kode_gedung' => 'H', 'nama_gedung' => 'Pupera Putera (H)', 'gender_peruntukan' => 'laki_laki']);
    $floorH = Lantai::create(['gedung_id' => $buildingH->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1', 'booking_open' => true]);
    $roomOld = Kamar::create(['lantai_id' => $floorH->id, 'nomor_kamar' => '101', 'tipe_kamar' => 'standar', 'kapasitas' => 4, 'tarif_per_periode' => 2500000, 'status' => 'kosong']);
    $roomNew = Kamar::create(['lantai_id' => $floorH->id, 'nomor_kamar' => '112', 'tipe_kamar' => 'medium', 'kapasitas' => 2, 'tarif_per_periode' => 6000000, 'status' => 'kosong']);

    $f['user']->update(['gender' => 'laki_laki']);
    $f['policy']->update([
        'settings' => [
            ...$f['policy']->settings,
            'building_ids' => [$buildingH->id],
            'rates' => [
                ['gedung_id' => $buildingH->id, 'type' => 'standar', 'unit' => 'year', 'amount' => '2500000'],
                ['gedung_id' => $buildingH->id, 'type' => 'medium', 'unit' => 'year', 'amount' => '6000000'],
            ],
        ],
    ]);

    $registration = toBeSubmit([...$f, 'room' => $roomOld], ['billing_basis' => 'person']);
    $facilitator = toBeFacilitator($buildingH);
    toBeDocument($registration, $facilitator);
    toBePay($registration, $f['manager'], 2500000);

    $this->actingAs($facilitator)->post(route('residence.move', $registration), [
        'reference' => (string) Str::uuid(),
        'room_id' => $roomNew->id,
        'reason' => 'Upgrade kamar',
        'keys_exchanged' => true,
    ])->assertSessionHasNoErrors();

    // Pengelola requires Rp 1.000.000 additional DP now + Rp 2.500.000 due later
    $this->actingAs($f['manager'])->post(route('residence.decisions.request', $registration), [
        'kind' => 'installment',
        'offline_approval' => true,
        'status' => 'approved',
        'approval_basis' => 'Tambahan DP Rp 1.000.000',
        'initial_amount' => 1000000,
        'remaining_due_date' => today()->addMonths(2)->toDateString(),
    ])->assertSessionHasNoErrors();

    expect(app(ResidenceWorkflow::class)->financiallyReady($registration->fresh()))->toBeFalse();

    $bankAccount = PaymentBankAccount::create([
        'bank_name' => 'Bank Nagari',
        'account_number' => '1100220033',
        'account_name' => 'Rektor Universitas Andalas',
        'is_active' => true,
    ]);

    // Student uploads transfer proof for the Rp 1.000.000 additional DP
    $this->actingAs($f['user'])->post(route('andalas.pembayaran.store'), [
        'tagihan_id' => $registration->tagihan_id,
        'jenis_pembayaran' => 'cicilan',
        'nominal' => 1000000,
        'metode_pembayaran' => 'transfer_bank',
        'payment_bank_account_id' => $bankAccount->id,
        'bukti_transfer' => UploadedFile::fake()->create('dp-tambahan.pdf', 100, 'application/pdf'),
    ])->assertRedirect()->assertSessionHasNoErrors();

    expect(app(ResidenceWorkflow::class)->financiallyReady($registration->fresh()))->toBeTrue()
        ->and(app(ResidenceWorkflow::class)->checkInBlockers($registration->fresh()))->toBe([]);
});

it('enforces Asrama Nakes per-room-type gender eligibility, 1 keluarga max capacity on Umum/Umum VIP, and accurate tariffs', function () {
    $this->seed(RolePermissionSeeder::class);
    $this->seed(ResidenceMasterSeeder::class);

    $nakes = Gedung::where('kode_gedung', 'Nakes')->sole();
    $umumRooms = Kamar::whereHas('lantai', fn ($q) => $q->where('gedung_id', $nakes->id))
        ->whereIn('tipe_kamar', ['umum', 'umum_vip'])
        ->get();

    expect($umumRooms)->not->toBeEmpty();
    foreach ($umumRooms as $room) {
        expect($room->kapasitas)->toBe(1);
    }

    expect(RoomEligibility::roomGender($nakes, 'premium'))->toBe('perempuan')
        ->and(RoomEligibility::roomGender($nakes, 'medium'))->toBe('perempuan')
        ->and(RoomEligibility::roomGender($nakes, 'umum'))->toBe('campur')
        ->and(RoomEligibility::roomGender($nakes, 'umum_vip'))->toBe('campur')
        ->and(RoomEligibility::roomCapacityUnit($nakes, 'umum'))->toBe('keluarga')
        ->and(RoomEligibility::roomCapacityUnit($nakes, 'umum_vip'))->toBe('keluarga')
        ->and(RoomEligibility::roomCapacityUnit($nakes, 'premium'))->toBe('orang');

    // Verify Nakes pricing in master catalog for local_non_kipk (Mahasiswa S1 Non Maba)
    $policyService = app(ResidencePolicyService::class);
    $localEntry = $policyService->masterCatalog('local_non_kipk')->firstWhere('id', $nakes->id);
    expect($localEntry)->not->toBeNull()
        ->and($localEntry['issue'])->toBeNull();

    $rateMap = collect($localEntry['rates'])->keyBy(fn (array $r): string => $r['type'].'|'.$r['unit']);
    expect((float) $rateMap['premium|year']['amount'])->toBe(3750000.0)
        ->and((float) $rateMap['premium|year']['room_amount'])->toBe(15000000.0)
        ->and((float) $rateMap['premium|semester']['amount'])->toBe(1875000.0)
        ->and((float) $rateMap['premium|month']['amount'])->toBe(350000.0)
        ->and((float) $rateMap['premium|day']['amount'])->toBe(200000.0)
        ->and((float) $rateMap['medium|year']['amount'])->toBe(3000000.0)
        ->and((float) $rateMap['medium|semester']['amount'])->toBe(1500000.0)
        ->and((float) $rateMap['medium|month']['amount'])->toBe(250000.0)
        ->and((float) $rateMap['medium|day']['amount'])->toBe(150000.0)
        ->and((float) $rateMap['umum|day']['amount'])->toBe(250000.0)
        ->and((float) $rateMap['umum_vip|day']['amount'])->toBe(300000.0);

    // Open local_non_kipk policy with Nakes
    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => today()->toDateString(),
        'tanggal_selesai' => today()->addYear()->toDateString(),
        'status' => 'aktif',
    ]);
    $policy = ResidencePolicy::create([
        'category' => 'local_non_kipk',
        'version' => 1,
        'published_at' => now(),
        'settings' => [
            'open' => true,
            'documents' => [],
            'building_ids' => [$nakes->id],
            'rates' => $policyService->snapshotRates('local_non_kipk', [$nakes->id]),
            'month_days' => 30,
            'day_basis' => 'nights',
            'monthly_allowed' => true,
            'registration_deadline' => null,
        ],
    ]);

    $prodiId = workflowTestProgram();
    $maleUser = User::factory()->student()->create([
        'gender' => 'laki_laki',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ])->assignRole('mahasiswa');
    $maleProfile = MahasiswaProfil::create([
        'user_id' => $maleUser->id,
        'prodi_id' => $prodiId,
        'angkatan' => '2024',
        'status_huni' => 'calon',
        'barcode_code' => fake()->uuid(),
    ]);
    withHousingIdentity($maleProfile);

    $femaleUser = User::factory()->student()->create([
        'gender' => 'perempuan',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ])->assignRole('mahasiswa');
    $femaleProfile = MahasiswaProfil::create([
        'user_id' => $femaleUser->id,
        'prodi_id' => $prodiId,
        'angkatan' => '2024',
        'status_huni' => 'calon',
        'barcode_code' => fake()->uuid(),
    ]);
    withHousingIdentity($femaleProfile);

    // Male student catalog MUST NOT include Nakes premium or medium, ONLY umum & umum_vip
    $maleTypes = $policyService->catalog($policy, $maleProfile)->pluck('tipe_kamar')->unique()->sort()->values()->all();
    expect($maleTypes)->toBe(['umum', 'umum_vip']);

    // Female student catalog includes premium, medium, umum, and umum_vip
    $femaleTypes = $policyService->catalog($policy, $femaleProfile)->pluck('tipe_kamar')->unique()->sort()->values()->all();
    expect($femaleTypes)->toBe(['medium', 'premium', 'umum', 'umum_vip']);

    $nakesPremium = Kamar::whereHas('lantai', fn ($q) => $q->where('gedung_id', $nakes->id))->where('tipe_kamar', 'premium')->firstOrFail();
    $nakesMedium = Kamar::whereHas('lantai', fn ($q) => $q->where('gedung_id', $nakes->id))->where('tipe_kamar', 'medium')->firstOrFail();
    $nakesUmumVip = Kamar::whereHas('lantai', fn ($q) => $q->where('gedung_id', $nakes->id))->where('tipe_kamar', 'umum_vip')->firstOrFail();

    // Direct submission by male student to Nakes Premium or Medium is rejected
    $this->actingAs($maleUser)->post(route('andalas.registrations.store'), [
        'periode_id' => $period->id,
        'rate_unit' => 'year',
        'billing_basis' => 'person',
        'preferences' => [['kamar_id' => $nakesPremium->id]],
    ])->assertSessionHasErrors('preferences');

    $this->actingAs($maleUser)->post(route('andalas.registrations.store'), [
        'periode_id' => $period->id,
        'rate_unit' => 'year',
        'billing_basis' => 'person',
        'preferences' => [['kamar_id' => $nakesMedium->id]],
    ])->assertSessionHasErrors('preferences');

    // Public booking catalog reports perempuan for Nakes premium/medium and campur + keluarga for umum/umum_vip
    $publicCatalog = PublicStayApplicationController::availableCatalog();
    $nakesPublicRooms = collect($publicCatalog['non_student']['rooms'])->where('building_id', $nakes->id);
    expect($nakesPublicRooms->firstWhere('tipe_kamar', 'premium')['gender'])->toBe('perempuan')
        ->and($nakesPublicRooms->firstWhere('tipe_kamar', 'medium')['gender'])->toBe('perempuan')
        ->and($nakesPublicRooms->firstWhere('tipe_kamar', 'umum')['gender'])->toBe('campur')
        ->and($nakesPublicRooms->firstWhere('tipe_kamar', 'umum')['capacity_unit'])->toBe('keluarga')
        ->and($nakesPublicRooms->firstWhere('tipe_kamar', 'umum_vip')['gender'])->toBe('campur')
        ->and($nakesPublicRooms->firstWhere('tipe_kamar', 'umum_vip')['capacity_unit'])->toBe('keluarga');

    // Male public booking on Nakes Premium is rejected
    $this->post(route('public-booking.store'), [
        'kind' => 'non_student',
        'nama' => 'Tamu Putra',
        'identity_number' => '3201010101010001',
        'email' => 'tamu.putra@example.test',
        'no_hp' => '081234567890',
        'gender' => 'laki_laki',
        'kamar_id' => $nakesPremium->id,
        'rate_unit' => 'day',
        'starts_at' => today()->addDay()->toDateString(),
        'ends_at' => today()->addDays(2)->toDateString(),
    ])->assertSessionHasErrors('kamar_id');

    // Male public booking on Nakes Umum VIP succeeds (Rp 300.000/day, max 1 keluarga) and blocks a second family on that room
    $this->post(route('public-booking.store'), [
        'kind' => 'non_student',
        'nama' => 'Keluarga Pertama',
        'identity_number' => '3201010101010002',
        'email' => 'keluarga1@example.test',
        'no_hp' => '081234567891',
        'gender' => 'laki_laki',
        'kamar_id' => $nakesUmumVip->id,
        'rate_unit' => 'day',
        'starts_at' => today()->addDay()->toDateString(),
        'ends_at' => today()->addDays(3)->toDateString(),
    ])->assertRedirect()->assertSessionHasNoErrors();

    $booking1 = ResidenceRegistration::where('reserved_room_id', $nakesUmumVip->id)->sole();
    expect((float) $booking1->tagihan->total)->toBe(600000.0); // 2 nights x Rp 300.000

    $this->post(route('public-booking.store'), [
        'kind' => 'non_student',
        'nama' => 'Keluarga Kedua',
        'identity_number' => '3201010101010003',
        'email' => 'keluarga2@example.test',
        'no_hp' => '081234567892',
        'gender' => 'perempuan',
        'kamar_id' => $nakesUmumVip->id,
        'rate_unit' => 'day',
        'starts_at' => today()->addDay()->toDateString(),
        'ends_at' => today()->addDays(3)->toDateString(),
    ])->assertSessionHasErrors('preferences');
});

it('renders Andalas Residence instead of Laravel as the default document title', function () {
    config()->set('app.name', 'Andalas-Residence');
    $response = $this->get('/');
    $response->assertOk();
    expect($response->getContent())->toContain('<title>Andalas Residence</title>')
        ->not->toContain('<title>Laravel</title>');
});
