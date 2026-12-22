<?php

use App\Enums\ClientProfileCategory;
use App\Enums\TagihanStatus;
use App\Models\AttendanceMonthlyStatusOverride;
use App\Models\AttendanceSession;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Kegiatan;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\ResidenceCashRefund;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\RoomType;
use App\Models\Tagihan;
use App\Models\User;
use App\Services\ResidencePolicyService;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia as Assert;

function rev22Setup(): array
{
    test()->seed(RolePermissionSeeder::class);

    foreach ([
        'standar' => 'Standar',
        'medium' => 'Medium',
        'premium' => 'Premium',
        'umum' => 'Umum',
        'umum_vip' => 'Umum VIP',
    ] as $code => $name) {
        RoomType::firstOrCreate(['code' => $code], ['name' => $name, 'active' => true]);
    }

    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
    ]);

    $buildingA = Gedung::create([
        'kode_gedung' => 'A',
        'nama_gedung' => '(A) RPX',
        'gender_peruntukan' => 'perempuan',
        'allowed_categories' => ['local_non_kipk', 'local_kipk', 'student'],
        'room_types' => [
            ['type' => 'standar', 'enabled' => true, 'max_capacity' => 2, 'facilities' => 'Dipan, Lemari'],
            ['type' => 'medium', 'enabled' => true, 'max_capacity' => 2, 'facilities' => 'AC, KM Dalam'],
        ],
    ]);
    $floorA = Lantai::create([
        'gedung_id' => $buildingA->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
        'booking_priority' => 1,
    ]);
    $roomAStandar = Kamar::create([
        'lantai_id' => $floorA->id,
        'nomor_kamar' => '1A.01',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tarif_per_periode' => 2500000,
    ]);

    $buildingB = Gedung::create([
        'kode_gedung' => 'B',
        'nama_gedung' => '(B) Garuda',
        'gender_peruntukan' => 'perempuan',
        'allowed_categories' => ['local_non_kipk', 'local_kipk', 'student'],
        'room_types' => [
            ['type' => 'standar', 'enabled' => true, 'max_capacity' => 2, 'facilities' => 'Dipan, Lemari'],
            ['type' => 'medium', 'enabled' => true, 'max_capacity' => 2, 'facilities' => 'AC, KM Dalam'],
        ],
    ]);
    $floorB = Lantai::create([
        'gedung_id' => $buildingB->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
        'booking_priority' => 1,
    ]);
    $roomBMedium = Kamar::create([
        'lantai_id' => $floorB->id,
        'nomor_kamar' => '1B.01',
        'tipe_kamar' => 'medium',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tarif_per_periode' => 4000000,
    ]);

    $buildingNakes = Gedung::create([
        'kode_gedung' => 'NAKES',
        'nama_gedung' => 'Rusun Nakes',
        'gender_peruntukan' => 'campur',
        'allowed_categories' => ['local_non_kipk', 'student', 'non_student'],
        'room_types' => [
            ['type' => 'medium', 'enabled' => true, 'max_capacity' => 2, 'gender' => 'perempuan', 'facilities' => 'AC, KM Dalam'],
            ['type' => 'umum', 'enabled' => true, 'max_capacity' => 1, 'gender' => 'campur', 'facilities' => 'AC, TV'],
            ['type' => 'umum_vip', 'enabled' => true, 'max_capacity' => 1, 'gender' => 'campur', 'facilities' => 'AC, TV, Kulkas'],
        ],
    ]);
    $floorNakes = Lantai::create([
        'gedung_id' => $buildingNakes->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
        'booking_priority' => 1,
    ]);
    $roomNakesMedium = Kamar::create([
        'lantai_id' => $floorNakes->id,
        'nomor_kamar' => 'NK.201',
        'tipe_kamar' => 'medium',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tarif_per_periode' => 4500000,
    ]);
    $roomNakesUmum = Kamar::create([
        'lantai_id' => $floorNakes->id,
        'nomor_kamar' => 'NK.102',
        'tipe_kamar' => 'umum',
        'kapasitas' => 1,
        'status' => 'kosong',
        'tarif_per_periode' => 250000,
    ]);

    ResidenceRate::create([
        'gedung_id' => $buildingA->id,
        'tipe_kamar' => 'standar',
        'unit' => 'year',
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'amount' => 2500000,
        'room_amount' => 5000000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $buildingB->id,
        'tipe_kamar' => 'medium',
        'unit' => 'year',
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'amount' => 4000000,
        'room_amount' => 8000000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $buildingNakes->id,
        'tipe_kamar' => 'medium',
        'unit' => 'year',
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'amount' => 4500000,
        'room_amount' => 9000000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $buildingNakes->id,
        'tipe_kamar' => 'umum',
        'unit' => 'day',
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'amount' => 250000,
        'room_amount' => 250000,
    ]);

    $fasilitatorA = User::factory()->create(['nama' => 'Fasilitator A', 'gender' => 'perempuan', 'status' => 'aktif']);
    $fasilitatorA->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasilitatorA->id, 'gedung_id' => $buildingA->id, 'aktif' => true]);

    $fasilitatorB = User::factory()->create(['nama' => 'Fasilitator B', 'gender' => 'perempuan', 'status' => 'aktif']);
    $fasilitatorB->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasilitatorB->id, 'gedung_id' => $buildingB->id, 'aktif' => true]);

    return compact(
        'period',
        'buildingA',
        'floorA',
        'roomAStandar',
        'buildingB',
        'floorB',
        'roomBMedium',
        'buildingNakes',
        'floorNakes',
        'roomNakesMedium',
        'roomNakesUmum',
        'fasilitatorA',
        'fasilitatorB',
    );
}

function rev22Student(string $name, string $nim, string $gender, int $angkatan = 2026, string $agama = 'islam'): array
{
    $user = User::factory()->create([
        'nama' => $name,
        'nim_nip' => $nim,
        'email' => $nim.'@student.unand.ac.id',
        'gender' => $gender,
        'status' => 'aktif',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ]);
    $user->assignRole('mahasiswa');
    $profile = MahasiswaProfil::create([
        'user_id' => $user->id,
        'barcode_code' => 'BC-'.Str::uuid(),
        'angkatan' => $angkatan,
        'agama' => $agama,
        'status_huni' => 'calon',
    ]);

    return [$user, $profile];
}

test('fasilitator can move resident across buildings with upgrade and downgrade billing adjustment (Gambar 1)', function () {
    $fx = rev22Setup();
    [, $profile] = rev22Student('Dina Lintas Gedung', '2611521001', 'perempuan', 2026);

    $policy = ResidencePolicy::create([
        'category' => 'local_non_kipk',
        'version' => 1,
        'published_at' => now(),
        'settings' => [
            'open' => true,
            'building_ids' => [$fx['buildingA']->id, $fx['buildingB']->id],
            'rates' => [
                ['gedung_id' => $fx['buildingA']->id, 'type' => 'standar', 'unit' => 'year', 'amount' => 2500000, 'room_amount' => 5000000],
                ['gedung_id' => $fx['buildingB']->id, 'type' => 'medium', 'unit' => 'year', 'amount' => 4000000, 'room_amount' => 8000000],
            ],
            'month_days' => 30,
            'day_basis' => 'nights',
        ],
    ]);

    $invoice = Tagihan::create([
        'nomor' => 'INV-CROSS-01',
        'mahasiswa_id' => $profile->id,
        'status' => TagihanStatus::Lunas,
        'subtotal' => 2500000,
        'total' => 2500000,
        'total_dibayar' => 2500000,
        'amount_due_now' => 0,
        'tanggal_terbit' => today(),
    ]);
    $invoice->items()->create(['deskripsi' => 'Hunian Standar', 'kuantitas' => 1, 'harga_satuan' => 2500000, 'jumlah' => 2500000]);

    $placement = PenempatanKamar::create([
        'mahasiswa_id' => $profile->id,
        'kamar_id' => $fx['roomAStandar']->id,
        'periode_id' => $fx['period']->id,
        'tanggal_mulai' => today()->toDateString(),
        'status' => 'aktif',
    ]);
    $profile->update(['status_huni' => 'aktif']);

    ResidenceRegistration::create([
        'student_profile_id' => $profile->id,
        'periode_id' => $fx['period']->id,
        'policy_id' => $policy->id,
        'tagihan_id' => $invoice->id,
        'penempatan_kamar_id' => $placement->id,
        'reserved_room_id' => $fx['roomAStandar']->id,
        'rate_unit' => 'year',
        'billing_basis' => 'person',
        'status' => 'accepted',
        'workflow_version' => 2,
    ]);

    // 1. Maba cannot be moved to Rusun Nakes
    $this->actingAs($fx['fasilitatorA'])
        ->post(route('andalas.pending-placements.move-occupant'), [
            'placement_id' => $placement->id,
            'target_kamar_id' => $fx['roomNakesMedium']->id,
            'old_room_condition' => 'ready',
        ])
        ->assertSessionHasErrors('target_kamar_id');

    // 2. Cross-building UPGRADE: Gedung A Standar (2.5M paid) -> Gedung B Medium (4.0M)
    $this->actingAs($fx['fasilitatorA'])
        ->post(route('andalas.pending-placements.move-occupant'), [
            'placement_id' => $placement->id,
            'target_kamar_id' => $fx['roomBMedium']->id,
            'old_room_condition' => 'ready',
            'reason' => 'Upgrade ke kamar medium lintas gedung',
        ])
        ->assertSessionHasNoErrors();

    $invoice->refresh();
    $newPlacement = PenempatanKamar::where('mahasiswa_id', $profile->id)->where('status', 'aktif')->firstOrFail();
    expect($newPlacement->kamar_id)->toBe($fx['roomBMedium']->id)
        ->and((float) $invoice->total)->toBe(4000000.0)
        ->and((float) $invoice->amount_due_now)->toBe(1500000.0)
        ->and($invoice->status)->toBe(TagihanStatus::Sebagian);

    // 3. Simulate resident pays the upgrade difference (total_dibayar = 4.0M), then DOWNGRADE back to Gedung A Standar (2.5M)
    $invoice->update(['total_dibayar' => 4000000, 'amount_due_now' => 0, 'status' => TagihanStatus::Lunas]);

    $this->actingAs($fx['fasilitatorB'])
        ->post(route('andalas.pending-placements.move-occupant'), [
            'placement_id' => $newPlacement->id,
            'target_kamar_id' => $fx['roomAStandar']->id,
            'old_room_condition' => 'ready',
            'reason' => 'Downgrade kembali ke kamar standar',
        ])
        ->assertSessionHasNoErrors();

    $invoice->refresh();
    $refund = ResidenceCashRefund::where('tagihan_id', $invoice->id)->where('status', 'due')->first();
    expect((float) $invoice->total)->toBe(2500000.0)
        ->and($invoice->status)->toBe(TagihanStatus::Lunas)
        ->and($refund)->not->toBeNull()
        ->and((float) $refund->amount)->toBe(1500000.0);
});

test('student room catalog excludes Umum rooms for all students and blocks Maba from Rusun Nakes (Gambar 2)', function () {
    $fx = rev22Setup();
    [, $mabaProfile] = rev22Student('Maba Putri', '2611521010', 'perempuan', 2026);
    [, $seniorProfile] = rev22Student('Senior Putri', '2411521010', 'perempuan', 2024);

    $policy = ResidencePolicy::create([
        'category' => 'local_non_kipk',
        'version' => 1,
        'published_at' => now(),
        'settings' => [
            'open' => true,
            'building_ids' => [$fx['buildingA']->id, $fx['buildingNakes']->id],
            'rates' => [
                ['gedung_id' => $fx['buildingA']->id, 'type' => 'standar', 'unit' => 'year', 'amount' => 2500000],
                ['gedung_id' => $fx['buildingNakes']->id, 'type' => 'medium', 'unit' => 'year', 'amount' => 4500000],
                ['gedung_id' => $fx['buildingNakes']->id, 'type' => 'umum', 'unit' => 'day', 'amount' => 250000],
            ],
            'month_days' => 30,
            'day_basis' => 'nights',
        ],
    ]);

    $service = app(ResidencePolicyService::class);

    // Maba catalog: sees Gedung A Standar, NEVER Umum, NEVER Rusun Nakes
    $mabaCatalogIds = $service->catalog($policy, $mabaProfile)->pluck('id')->all();
    expect($mabaCatalogIds)->toContain($fx['roomAStandar']->id)
        ->not->toContain($fx['roomNakesMedium']->id)
        ->not->toContain($fx['roomNakesUmum']->id);

    // Maba direct validation against Rusun Nakes medium & umum both throw ValidationException
    expect(fn () => $service->validateRoom($policy, $fx['roomNakesMedium']->load('lantai.gedung'), $mabaProfile))
        ->toThrow(ValidationException::class);
    expect(fn () => $service->validateRoom($policy, $fx['roomNakesUmum']->load('lantai.gedung'), $mabaProfile))
        ->toThrow(ValidationException::class);

    // Senior S1 female catalog: sees Gedung A Standar AND Rusun Nakes Medium, NEVER Umum
    $seniorCatalogIds = $service->catalog($policy, $seniorProfile)->pluck('id')->all();
    expect($seniorCatalogIds)->toContain($fx['roomAStandar']->id)
        ->toContain($fx['roomNakesMedium']->id)
        ->not->toContain($fx['roomNakesUmum']->id);
});

test('fasilitator can access building-scoped Kelola Kamar and manage rooms only in assigned building (Gambar 3)', function () {
    $fx = rev22Setup();

    // 1. Kelola Kamar page returns ONLY Building A for Fasilitator A
    $this->actingAs($fx['fasilitatorA'])
        ->get(route('fasilitator.kelola-kamar'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/kelola-kamar')
            ->where('scoped_building_only', true)
            ->has('gedung', 1)
            ->where('gedung.0.id', $fx['buildingA']->id));

    // 2. Can create room in own building A
    $this->actingAs($fx['fasilitatorA'])
        ->post(route('andalas.kamar.store'), [
            'lantai_id' => $fx['floorA']->id,
            'nomor_kamar' => '1A.99',
            'kapasitas' => 2,
            'tipe_kamar' => 'standar',
            'status' => 'kosong',
        ])
        ->assertSessionHasNoErrors();

    $createdRoom = Kamar::where('nomor_kamar', '1A.99')->firstOrFail();

    // 3. Can update room in own building A
    $this->actingAs($fx['fasilitatorA'])
        ->put(route('andalas.kamar.update', $createdRoom), [
            'nomor_kamar' => '1A.98',
            'kapasitas' => 2,
            'tipe_kamar' => 'standar',
            'status' => 'maintenance',
        ])
        ->assertSessionHasNoErrors();

    expect($createdRoom->fresh()->nomor_kamar)->toBe('1A.98')
        ->and($createdRoom->fresh()->status)->toBe('maintenance');

    // 4. Can delete empty room in own building A (redirects cleanly to fasilitator.kelola-kamar)
    $this->actingAs($fx['fasilitatorA'])
        ->delete(route('andalas.kamar.destroy', $createdRoom))
        ->assertRedirect(route('fasilitator.kelola-kamar'));

    expect(Kamar::find($createdRoom->id))->toBeNull();

    // 5. Blocked (403) from creating, updating, or deleting rooms in Building B
    $this->actingAs($fx['fasilitatorA'])
        ->post(route('andalas.kamar.store'), [
            'lantai_id' => $fx['floorB']->id,
            'nomor_kamar' => '1B.99',
            'kapasitas' => 2,
            'tipe_kamar' => 'standar',
        ])
        ->assertForbidden();

    $this->actingAs($fx['fasilitatorA'])
        ->put(route('andalas.kamar.update', $fx['roomBMedium']), [
            'nomor_kamar' => 'HACKED',
        ])
        ->assertForbidden();

    $this->actingAs($fx['fasilitatorA'])
        ->delete(route('andalas.kamar.destroy', $fx['roomBMedium']))
        ->assertForbidden();
});

test('kelola rekap locks empty days, saves manual status overrides, and syncs directly to student account (Gambar 4)', function () {
    $fx = rev22Setup();
    [$studentUser, $muslimProfile] = rev22Student('Aisyah Binaan', '2611521020', 'perempuan', 2026, 'islam');

    PenempatanKamar::create([
        'mahasiswa_id' => $muslimProfile->id,
        'kamar_id' => $fx['roomAStandar']->id,
        'periode_id' => $fx['period']->id,
        'tanggal_mulai' => '2026-12-01',
        'status' => 'aktif',
    ]);
    $muslimProfile->update(['status_huni' => 'aktif']);

    // Create a real session ONLY on 2026-12-14 (2026-12-08 has NO session)
    $opensLocal = Carbon::parse('2026-12-14 05:00:00', config('residence.timezone'));
    $kegiatan = Kegiatan::create([
        'judul' => 'Shalat Subuh',
        'lokasi' => $fx['buildingA']->nama_gedung,
        'tanggal_mulai' => $opensLocal,
        'tanggal_selesai' => $opensLocal->copy()->addMinutes(30),
        'dibuat_oleh' => $fx['fasilitatorA']->id,
        'gedung_id' => $fx['buildingA']->id,
    ]);
    $token = Str::random(32);
    AttendanceSession::create([
        'kegiatan_id' => $kegiatan->id,
        'facilitator_id' => $fx['fasilitatorA']->id,
        'qr_token' => $token,
        'qr_token_hash' => hash('sha256', $token),
        'opens_at' => $opensLocal->copy()->utc(),
        'expires_at' => $opensLocal->copy()->addMinutes(30)->utc(),
        'closed_at' => $opensLocal->copy()->addMinutes(30)->utc(),
        'anchor_latitude' => -0.9145,
        'anchor_longitude' => 100.4662,
        'radius_meters' => 100,
        'maximum_accuracy_meters' => 100,
    ]);

    // 1. Editing an empty day (no session on 2026-12-08) is cleanly rejected with 422
    $this->actingAs($fx['fasilitatorA'])
        ->postJson(route('andalas.absensi.rekap.spreadsheet'), [
            'gedung_id' => $fx['buildingA']->id,
            'month' => '2026-12',
            'mode' => 'muslim',
            'changes' => [
                ['mahasiswa_id' => $muslimProfile->id, 'date' => '2026-12-08', 'code' => 'H'],
            ],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('changes');

    // 2. Editing an active session day (2026-12-14 -> H) + manual status override (dapat_iqob) succeeds
    $this->actingAs($fx['fasilitatorA'])
        ->postJson(route('andalas.absensi.rekap.spreadsheet'), [
            'gedung_id' => $fx['buildingA']->id,
            'month' => '2026-12',
            'mode' => 'muslim',
            'changes' => [
                ['mahasiswa_id' => $muslimProfile->id, 'date' => '2026-12-14', 'code' => 'H'],
            ],
            'status_overrides' => [
                ['mahasiswa_id' => $muslimProfile->id, 'status_key' => 'dapat_iqob'],
            ],
        ])
        ->assertOk()
        ->assertJsonPath('recap.muslim.rows.0.hadir', 1)
        ->assertJsonPath('recap.muslim.rows.0.status_key', 'dapat_iqob')
        ->assertJsonPath('recap.muslim.rows.0.status_label', 'Menerima Iqob')
        ->assertJsonPath('recap.muslim.rows.0.manual_status_key', 'dapat_iqob')
        ->assertJsonPath('recap.muslim.summary.dapat_iqob_count', 1);

    // 3. Verify real-time sync in the edited student's own account (API + absensi page)
    $this->actingAs($studentUser)
        ->getJson(route('andalas.absensi.rekap.show', ['month' => '2026-12']))
        ->assertOk()
        ->assertJsonPath('summary.hadir', 1)
        ->assertJsonPath('summary.days.14', 'H')
        ->assertJsonPath('summary.status_key', 'dapat_iqob')
        ->assertJsonPath('summary.status_label', 'Menerima Iqob')
        ->assertJsonPath('summary.manual_status_key', 'dapat_iqob');

    // 4. Reverting manual override back to automatic restores auto status ('reward' since 100% hadir)
    $this->actingAs($fx['fasilitatorA'])
        ->postJson(route('andalas.absensi.rekap.spreadsheet'), [
            'gedung_id' => $fx['buildingA']->id,
            'month' => '2026-12',
            'mode' => 'muslim',
            'changes' => [],
            'status_overrides' => [
                ['mahasiswa_id' => $muslimProfile->id, 'status_key' => null],
            ],
        ])
        ->assertOk()
        ->assertJsonPath('recap.muslim.rows.0.status_key', 'reward')
        ->assertJsonPath('recap.muslim.rows.0.manual_status_key', null);

    expect(AttendanceMonthlyStatusOverride::count())->toBe(0);

    $this->actingAs($studentUser)
        ->getJson(route('andalas.absensi.rekap.show', ['month' => '2026-12']))
        ->assertOk()
        ->assertJsonPath('summary.status_key', 'reward')
        ->assertJsonPath('summary.status_label', 'Reward');
});
