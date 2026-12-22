<?php

use App\Enums\ClientProfileCategory;
use App\Enums\LaporanKerusakanStatus;
use App\Enums\TagihanStatus;
use App\Models\Aset;
use App\Models\AttendanceSession;
use App\Models\DamageReportItem;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Kegiatan;
use App\Models\Lantai;
use App\Models\LaporanKerusakan;
use App\Models\MahasiswaProfil;
use App\Models\NonMuslimWorshipAttendance;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\ResidenceCashRefund;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\RoomType;
use App\Models\Tagihan;
use App\Models\User;
use App\Services\PublicStaySchedule;
use App\Services\ResidencePolicyService;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

function rev21Fixture(): array
{
    test()->seed(RolePermissionSeeder::class);

    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);
    RoomType::firstOrCreate(['code' => 'medium'], ['name' => 'Medium', 'active' => true]);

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
        'allowed_categories' => ['local_non_kipk', 'local_kipk', 'non_student', 'summer_course'],
        'room_types' => [
            ['type' => 'standar', 'enabled' => true, 'max_capacity' => 2, 'facilities' => 'Kasur, Lemari'],
            ['type' => 'medium', 'enabled' => true, 'max_capacity' => 2, 'facilities' => 'AC, Kamar Mandi Dalam'],
        ],
    ]);

    $floor = Lantai::create([
        'gedung_id' => $building->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
        'booking_priority' => 1,
    ]);

    $room1 = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.01',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tarif_per_periode' => 2500000,
    ]);

    $room2 = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.02',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tarif_per_periode' => 2500000,
    ]);

    $roomMedium = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.03',
        'tipe_kamar' => 'medium',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tarif_per_periode' => 4000000,
    ]);

    ResidenceRate::create([
        'gedung_id' => $building->id,
        'tipe_kamar' => 'standar',
        'unit' => 'year',
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'amount' => 2500000,
        'room_amount' => 5000000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $building->id,
        'tipe_kamar' => 'standar',
        'unit' => 'semester',
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'amount' => 1250000,
        'room_amount' => 2500000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $building->id,
        'tipe_kamar' => 'standar',
        'unit' => 'day',
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'amount' => 100000,
        'student_amount' => 50000,
    ]);
    ResidenceRate::create([
        'gedung_id' => $building->id,
        'tipe_kamar' => 'medium',
        'unit' => 'year',
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'amount' => 4000000,
        'room_amount' => 8000000,
    ]);

    $fasilitator = User::factory()->create(['nama' => 'Fasilitator A', 'gender' => 'perempuan', 'status' => 'aktif']);
    $fasilitator->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasilitator->id, 'gedung_id' => $building->id, 'aktif' => true]);

    $admin = User::factory()->create(['nama' => 'Admin Pengelola', 'status' => 'aktif']);
    $admin->assignRole('staff_admin');

    return compact('period', 'building', 'floor', 'room1', 'room2', 'roomMedium', 'fasilitator', 'admin');
}

function rev21Student(string $name, string $nim, string $gender, int $angkatan = 2026, string $agama = 'islam'): array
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

test('pre-placement and occupant correction validate gender mismatch and existing room occupancy (Gambar 1)', function () {
    $fx = rev21Fixture();
    [$maleUser] = rev21Student('Budi Putra', '2611520001', 'laki_laki');
    [$femaleA, $profileA] = rev21Student('Siti Putri', '2611520002', 'perempuan');
    [$femaleB, $profileB] = rev21Student('Ayu Putri', '2611520003', 'perempuan');

    // Gender mismatch rejected on store
    $this->actingAs($fx['fasilitator'])
        ->post(route('andalas.pending-placements.store'), [
            'identifier' => $maleUser->email,
            'kamar_id' => $fx['room1']->id,
        ])
        ->assertSessionHasErrors('identifier');

    // Place femaleA in room1
    PenempatanKamar::create([
        'mahasiswa_id' => $profileA->id,
        'kamar_id' => $fx['room1']->id,
        'periode_id' => $fx['period']->id,
        'tanggal_mulai' => today()->toDateString(),
        'status' => 'aktif',
    ]);
    $profileA->update(['status_huni' => 'aktif']);

    // Already placed in room1 -> rejected for room2
    $this->actingAs($fx['fasilitator'])
        ->post(route('andalas.pending-placements.store'), [
            'identifier' => $femaleA->nim_nip,
            'kamar_id' => $fx['room2']->id,
        ])
        ->assertSessionHasErrors('identifier');

    // Fill room2 and verify replaceOccupant also rejects gender mismatch & already-placed resident
    $placeB = PenempatanKamar::create([
        'mahasiswa_id' => $profileB->id,
        'kamar_id' => $fx['room2']->id,
        'periode_id' => $fx['period']->id,
        'tanggal_mulai' => today()->toDateString(),
        'status' => 'aktif',
    ]);
    $profileB->update(['status_huni' => 'aktif']);

    $this->actingAs($fx['fasilitator'])
        ->post(route('andalas.pending-placements.replace-occupant'), [
            'kamar_id' => $fx['room2']->id,
            'target_kind' => 'active',
            'target_id' => $placeB->id,
            'identifier' => $maleUser->email,
        ])
        ->assertSessionHasErrors('identifier');

    $this->actingAs($fx['fasilitator'])
        ->post(route('andalas.pending-placements.replace-occupant'), [
            'kamar_id' => $fx['room2']->id,
            'target_kind' => 'active',
            'target_id' => $placeB->id,
            'identifier' => $femaleA->email,
        ])
        ->assertSessionHasErrors('identifier');
});

test('fasilitator can move an active resident between compatible rooms and auto-records refund if tariff drops (Gambar 2)', function () {
    $fx = rev21Fixture();
    [$studentUser, $profile] = rev21Student('Nadia Pindah', '2611520010', 'perempuan');

    $policy = ResidencePolicy::create([
        'category' => 'local_non_kipk',
        'version' => 1,
        'published_at' => now(),
        'settings' => [
            'open' => true,
            'building_ids' => [$fx['building']->id],
            'rates' => [
                ['gedung_id' => $fx['building']->id, 'type' => 'standar', 'unit' => 'year', 'amount' => 2500000, 'room_amount' => 5000000],
                ['gedung_id' => $fx['building']->id, 'type' => 'medium', 'unit' => 'year', 'amount' => 4000000, 'room_amount' => 8000000],
            ],
            'month_days' => 30,
            'day_basis' => 'nights',
        ],
    ]);

    $invoice = Tagihan::create([
        'nomor' => 'INV-MOVE-01',
        'mahasiswa_id' => $profile->id,
        'status' => TagihanStatus::Lunas,
        'subtotal' => 4000000,
        'total' => 4000000,
        'total_dibayar' => 4000000,
        'amount_due_now' => 0,
        'tanggal_terbit' => today(),
    ]);
    $invoice->items()->create(['deskripsi' => 'Hunian Medium', 'kuantitas' => 1, 'harga_satuan' => 4000000, 'jumlah' => 4000000]);

    $placement = PenempatanKamar::create([
        'mahasiswa_id' => $profile->id,
        'kamar_id' => $fx['roomMedium']->id,
        'periode_id' => $fx['period']->id,
        'tanggal_mulai' => today()->toDateString(),
        'status' => 'aktif',
    ]);
    $profile->update(['status_huni' => 'aktif']);

    $reg = ResidenceRegistration::create([
        'workflow_version' => 2,
        'residence_policy_id' => $policy->id,
        'student_profile_id' => $profile->id,
        'periode_id' => $fx['period']->id,
        'stay_kind' => 'regular',
        'status' => 'accepted',
        'billing_basis' => 'person',
        'rate_unit' => 'year',
        'starts_at' => '2026-08-01',
        'ends_at' => '2027-07-31',
        'reserved_room_id' => $fx['roomMedium']->id,
        'penempatan_kamar_id' => $placement->id,
        'tagihan_id' => $invoice->id,
        'allocation_status' => 'admin_occupied',
        'completed_at' => now(),
    ]);

    $this->actingAs($fx['fasilitator'])
        ->post(route('andalas.pending-placements.move-occupant'), [
            'placement_id' => $placement->id,
            'target_kamar_id' => $fx['room1']->id,
            'reason' => 'Turun tipe kamar dari Medium ke Standar',
        ])
        ->assertSessionHasNoErrors();

    expect($placement->fresh()->status)->toBe('berakhir')
        ->and($profile->penempatanKamar()->where('status', 'aktif')->value('kamar_id'))->toBe($fx['room1']->id)
        ->and((float) $invoice->fresh()->total)->toBe(2500000.0)
        ->and($fx['roomMedium']->fresh()->status)->toBe('kosong')
        ->and($fx['room1']->fresh()->status)->toBe('terisi_sebagian');

    $refund = ResidenceCashRefund::where('residence_registration_id', $reg->id)->where('status', 'due')->first();
    expect($refund)->not->toBeNull()
        ->and((float) $refund->amount)->toBe(1500000.0);
});

test('public booking enforces H+1 working day schedule and locks booked room as penuh immediately (Gambar 3 & 8)', function () {
    $fx = rev21Fixture();

    // Unit schedule checks (Asia/Jakarta):
    // Mon 10:00 -> Tue; Mon 17:00 -> Wed; Fri 10:00 -> Mon; Fri 16:30 -> Tue; Sun 12:00 -> Tue.
    expect(PublicStaySchedule::earliestCheckInDate(Carbon::parse('2026-12-21 10:00:00', 'Asia/Jakarta'))->toDateString())->toBe('2026-12-22')
        ->and(PublicStaySchedule::earliestCheckInDate(Carbon::parse('2026-12-21 17:00:00', 'Asia/Jakarta'))->toDateString())->toBe('2026-12-23')
        ->and(PublicStaySchedule::earliestCheckInDate(Carbon::parse('2026-12-25 10:00:00', 'Asia/Jakarta'))->toDateString())->toBe('2026-12-28')
        ->and(PublicStaySchedule::earliestCheckInDate(Carbon::parse('2026-12-25 16:30:00', 'Asia/Jakarta'))->toDateString())->toBe('2026-12-29')
        ->and(PublicStaySchedule::earliestCheckInDate(Carbon::parse('2026-12-20 12:00:00', 'Asia/Jakarta'))->toDateString())->toBe('2026-12-22');

    Carbon::setTestNow(Carbon::parse('2026-12-21 10:00:00', 'Asia/Jakarta')); // Monday 10:00 WIB

    $policyService = app(ResidencePolicyService::class);
    foreach (['non_student', 'summer_course'] as $cat) {
        ResidencePolicy::create([
            'category' => $cat,
            'version' => 1,
            'published_at' => now(),
            'settings' => [
                'open' => true,
                'building_ids' => [$fx['building']->id],
                'rates' => [
                    ['gedung_id' => $fx['building']->id, 'type' => 'standar', 'unit' => 'day', 'amount' => 100000],
                ],
                'month_days' => 30,
                'day_basis' => 'nights',
            ],
        ]);
    }

    // Same-day rejected
    $this->post(route('public-booking.store'), [
        'kind' => 'non_student',
        'nama' => 'Tamu Hari Ini',
        'identity_number' => '137199990001',
        'email' => 'today@example.test',
        'no_hp' => '08120000001',
        'gender' => 'perempuan',
        'kamar_ids' => [$fx['room1']->id],
        'rate_unit' => 'day',
        'starts_at' => '2026-12-21',
        'ends_at' => '2026-12-22',
    ])->assertSessionHasErrors('starts_at');

    // Weekend check-in (Saturday Dec 26) rejected
    $this->post(route('public-booking.store'), [
        'kind' => 'non_student',
        'nama' => 'Tamu Sabtu',
        'identity_number' => '137199990002',
        'email' => 'sabtu@example.test',
        'no_hp' => '08120000002',
        'gender' => 'perempuan',
        'kamar_ids' => [$fx['room1']->id],
        'rate_unit' => 'day',
        'starts_at' => '2026-12-26',
        'ends_at' => '2026-12-27',
    ])->assertSessionHasErrors('starts_at');

    // H+1 working day (Tuesday Dec 22) accepted and room immediately marked penuh!
    $this->post(route('public-booking.store'), [
        'kind' => 'summer_course',
        'nama' => 'Peserta Summer Course',
        'identity_number' => 'PASPOR-SC-99',
        'email' => 'sc99@example.test',
        'no_hp' => '08120000003',
        'gender' => 'perempuan',
        'institution' => 'Kyoto University',
        'kamar_ids' => [$fx['room1']->id],
        'rate_unit' => 'day',
        'starts_at' => '2026-12-22',
        'ends_at' => '2026-12-24',
    ])->assertSessionHasNoErrors();

    expect($fx['room1']->fresh()->status)->toBe('penuh');

    // Second guest cannot book the same room while locked
    $this->post(route('public-booking.store'), [
        'kind' => 'non_student',
        'nama' => 'Tamu Kedua',
        'identity_number' => '137199990004',
        'email' => 'guest2@example.test',
        'no_hp' => '08120000004',
        'gender' => 'perempuan',
        'kamar_ids' => [$fx['room1']->id],
        'rate_unit' => 'day',
        'starts_at' => '2026-12-22',
        'ends_at' => '2026-12-23',
    ])->assertSessionHasErrors('kamar_ids');

    Carbon::setTestNow();
});

test('checked-out resident sees empty room state on Kamar Saya page (Gambar 4)', function () {
    $fx = rev21Fixture();
    [$studentUser, $profile] = rev21Student('Respi Checkout', '2611520020', 'perempuan');

    PenempatanKamar::create([
        'mahasiswa_id' => $profile->id,
        'kamar_id' => $fx['room1']->id,
        'periode_id' => $fx['period']->id,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => today()->toDateString(),
        'status' => 'berakhir',
    ]);
    $profile->update(['status_huni' => 'keluar']);

    $this->actingAs($studentUser)
        ->get(route('mahasiswa.detail-kamar'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('penempatan', []));
});

test('Maba can submit daily rate registration cleanly (Gambar 5)', function () {
    $fx = rev21Fixture();
    [$mabaUser, $mabaProfile] = rev21Student('Maba Harian', '2611520030', 'perempuan', 2026);
    withHousingIdentity($mabaProfile);
    $mabaProfile->update([
        'prodi_id' => workflowTestProgram(),
        'email_pribadi' => 'maba.harian@gmail.com',
        'no_hp_orang_tua' => '081234567899',
    ]);

    ResidencePolicy::create([
        'category' => 'local_non_kipk',
        'version' => 1,
        'published_at' => now(),
        'settings' => [
            'open' => true,
            'building_ids' => [$fx['building']->id],
            'rates' => [
                ['gedung_id' => $fx['building']->id, 'type' => 'standar', 'unit' => 'year', 'amount' => 2500000],
                ['gedung_id' => $fx['building']->id, 'type' => 'standar', 'unit' => 'day', 'amount' => 50000],
            ],
            'documents' => [],
            'month_days' => 30,
            'day_basis' => 'nights',
        ],
    ]);

    $this->actingAs($mabaUser)
        ->post(route('andalas.registrations.store'), [
            'periode_id' => $fx['period']->id,
            'rate_unit' => 'day',
            'billing_basis' => 'person',
            'starts_at' => today()->addDay()->toDateString(),
            'ends_at' => today()->addDays(3)->toDateString(),
            'preferences' => [['kamar_id' => $fx['room1']->id, 'priority' => 1]],
            'agreement_accepted' => true,
        ])
        ->assertSessionHasNoErrors();

    $reg = ResidenceRegistration::where('student_profile_id', $mabaUser->mahasiswaProfil->id)->first();
    expect($reg)->not->toBeNull()
        ->and($reg->rate_unit)->toBe('day')
        ->and((float) $reg->tagihan->total)->toBe(100000.0);
});

test('room map payload includes detailed open damage reports for damaged rooms (Gambar 6 & 7)', function () {
    $fx = rev21Fixture();
    [$studentUser, $profile] = rev21Student('Pelapor Rusak', '2611520040', 'perempuan');

    $asset = Aset::create([
        'kamar_id' => $fx['room1']->id,
        'nama_aset' => 'Pintu Kamar Mandi',
        'kode_inventaris' => 'AST-001',
        'jumlah' => 1,
        'kondisi' => 'rusak_ringan',
    ]);

    $report = LaporanKerusakan::create([
        'nomor_tiket' => '0001/A/1A.01/2026',
        'gedung_id' => $fx['building']->id,
        'kamar_id' => $fx['room1']->id,
        'aset_id' => $asset->id,
        'dilaporkan_oleh' => $studentUser->id,
        'deskripsi' => 'Engsel pintu kamar mandi patah',
        'status' => LaporanKerusakanStatus::MenungguTriage,
        'tanggal_lapor' => now(),
    ]);
    DamageReportItem::create([
        'laporan_kerusakan_id' => $report->id,
        'aset_id' => $asset->id,
        'reported_by' => $studentUser->id,
        'description' => 'Engsel bawah lepas',
        'location_label' => 'Kamar Mandi',
    ]);

    $this->actingAs($fx['fasilitator'])
        ->get(route('fasilitator.pemetaan-kamar'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('gedung.0.lantai.0.kamar.0.open_damage_count', 1)
            ->where('gedung.0.lantai.0.kamar.0.open_damage_reports.0.nomor_tiket', '0001/A/1A.01/2026')
            ->where('gedung.0.lantai.0.kamar.0.open_damage_reports.0.deskripsi', 'Engsel pintu kamar mandi patah')
            ->where('gedung.0.lantai.0.kamar.0.open_damage_reports.0.items.0.description', 'Engsel bawah lepas'));
});

test('attendance recap spreadsheet saves batch Muslim and Non-Muslim edits and recalculates recap (Gambar 9)', function () {
    $fx = rev21Fixture();
    [, $muslimProfile] = rev21Student('Binaan Muslim', '2611520050', 'perempuan', 2026, 'islam');
    [, $nonMuslimProfile] = rev21Student('Binaan Kristen', '2611520051', 'perempuan', 2026, 'kristen');

    foreach ([$muslimProfile, $nonMuslimProfile] as $prof) {
        PenempatanKamar::create([
            'mahasiswa_id' => $prof->id,
            'kamar_id' => $fx['room1']->id,
            'periode_id' => $fx['period']->id,
            'tanggal_mulai' => '2026-12-01',
            'status' => 'aktif',
        ]);
        $prof->update(['status_huni' => 'aktif']);
    }

    foreach (['2026-12-10', '2026-12-11', '2026-12-12'] as $sessionDate) {
        $opensLocal = Carbon::parse($sessionDate.' 05:00:00', config('residence.timezone'));
        $kegiatan = Kegiatan::create([
            'judul' => 'Shalat Subuh',
            'lokasi' => $fx['building']->nama_gedung,
            'tanggal_mulai' => $opensLocal,
            'tanggal_selesai' => $opensLocal->copy()->addMinutes(30),
            'dibuat_oleh' => $fx['fasilitator']->id,
            'gedung_id' => $fx['building']->id,
        ]);
        $token = Str::random(32);
        AttendanceSession::create([
            'kegiatan_id' => $kegiatan->id,
            'facilitator_id' => $fx['fasilitator']->id,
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
    }

    // Save batch Muslim edits (H, S, P) on existing session dates
    $this->actingAs($fx['fasilitator'])
        ->postJson(route('andalas.absensi.rekap.spreadsheet'), [
            'gedung_id' => $fx['building']->id,
            'month' => '2026-12',
            'mode' => 'muslim',
            'changes' => [
                ['mahasiswa_id' => $muslimProfile->id, 'date' => '2026-12-10', 'code' => 'H'],
                ['mahasiswa_id' => $muslimProfile->id, 'date' => '2026-12-11', 'code' => 'S'],
                ['mahasiswa_id' => $muslimProfile->id, 'date' => '2026-12-12', 'code' => 'P'],
            ],
        ])
        ->assertOk()
        ->assertJsonPath('saved', 3)
        ->assertJsonPath('recap.muslim.rows.0.hadir', 1)
        ->assertJsonPath('recap.muslim.rows.0.sakit', 1)
        ->assertJsonPath('recap.muslim.rows.0.pulkam', 1);

    // Clear one cell
    $this->actingAs($fx['fasilitator'])
        ->postJson(route('andalas.absensi.rekap.spreadsheet'), [
            'gedung_id' => $fx['building']->id,
            'month' => '2026-12',
            'mode' => 'muslim',
            'changes' => [
                ['mahasiswa_id' => $muslimProfile->id, 'date' => '2026-12-11', 'code' => null],
            ],
        ])
        ->assertOk()
        ->assertJsonPath('recap.muslim.rows.0.sakit', 0);

    // Save Non-Muslim weekend edit (Sunday 2026-12-13)
    $this->actingAs($fx['fasilitator'])
        ->postJson(route('andalas.absensi.rekap.spreadsheet'), [
            'gedung_id' => $fx['building']->id,
            'month' => '2026-12',
            'mode' => 'non_muslim',
            'changes' => [
                ['mahasiswa_id' => $nonMuslimProfile->id, 'date' => '2026-12-13', 'code' => 'H'],
            ],
        ])
        ->assertOk()
        ->assertJsonPath('saved', 1);

    expect(NonMuslimWorshipAttendance::where('mahasiswa_id', $nonMuslimProfile->id)->where('is_present', true)->exists())->toBeTrue();
});

test('fasilitator and admin can adjust resident tariff scheme or cancel stay after payment with automatic refund (Gambar 10)', function () {
    $fx = rev21Fixture();
    [, $profile] = rev21Student('Penghuni Ubah Tarif', '2611520060', 'perempuan', 2025);

    $policy = ResidencePolicy::create([
        'category' => 'local_non_kipk',
        'version' => 1,
        'published_at' => now(),
        'settings' => [
            'open' => true,
            'building_ids' => [$fx['building']->id],
            'rates' => [
                ['gedung_id' => $fx['building']->id, 'type' => 'standar', 'unit' => 'year', 'amount' => 2500000, 'room_amount' => 5000000],
                ['gedung_id' => $fx['building']->id, 'type' => 'standar', 'unit' => 'semester', 'amount' => 1250000, 'room_amount' => 2500000],
            ],
            'month_days' => 30,
            'day_basis' => 'nights',
        ],
    ]);

    $invoice = Tagihan::create([
        'nomor' => 'INV-SCHEME-01',
        'mahasiswa_id' => $profile->id,
        'status' => TagihanStatus::Lunas,
        'subtotal' => 5000000,
        'total' => 5000000,
        'total_dibayar' => 5000000,
        'amount_due_now' => 0,
        'tanggal_terbit' => today(),
    ]);
    $invoice->items()->create(['deskripsi' => 'Hunian Eksklusif 1 Tahun', 'kuantitas' => 1, 'harga_satuan' => 5000000, 'jumlah' => 5000000]);

    $placement = PenempatanKamar::create([
        'mahasiswa_id' => $profile->id,
        'kamar_id' => $fx['room1']->id,
        'periode_id' => $fx['period']->id,
        'tanggal_mulai' => '2026-08-01',
        'status' => 'aktif',
    ]);
    $fx['room1']->update(['status' => 'penuh']);
    $profile->update(['status_huni' => 'aktif']);

    $reg = ResidenceRegistration::create([
        'workflow_version' => 2,
        'residence_policy_id' => $policy->id,
        'student_profile_id' => $profile->id,
        'periode_id' => $fx['period']->id,
        'stay_kind' => 'regular',
        'status' => 'accepted',
        'billing_basis' => 'room',
        'rate_unit' => 'year',
        'starts_at' => '2026-08-01',
        'ends_at' => '2027-07-31',
        'reserved_room_id' => $fx['room1']->id,
        'penempatan_kamar_id' => $placement->id,
        'tagihan_id' => $invoice->id,
        'allocation_status' => 'admin_occupied',
        'completed_at' => now(),
    ]);

    // 1. Fasilitator changes scheme from room/year (5M) to person/semester (1.25M) -> refund 3.75M automatically recorded!
    $this->actingAs($fx['fasilitator'])
        ->post(route('andalas.mahasiswa.scheme-adjust', $profile), [
            'rate_unit' => 'semester',
            'billing_basis' => 'person',
            'starts_at' => '2026-08-01',
            'ends_at' => '2027-01-31',
            'reason' => 'Berubah pikiran ke sharing 1 semester setelah membayar',
            'create_refund_if_overpaid' => true,
        ])
        ->assertSessionHasNoErrors();

    expect($reg->fresh()->rate_unit)->toBe('semester')
        ->and($reg->fresh()->billing_basis)->toBe('person')
        ->and((float) $invoice->fresh()->total)->toBe(1250000.0)
        ->and($fx['room1']->fresh()->status)->toBe('terisi_sebagian');

    $refund = ResidenceCashRefund::where('tagihan_id', $invoice->id)->where('status', 'due')->first();
    expect($refund)->not->toBeNull()
        ->and((float) $refund->amount)->toBe(3750000.0);

    // 2. Pengelola cancels stay completely after resident withdraws -> room becomes kosong, full 5M refund recorded!
    $this->actingAs($fx['admin'])
        ->post(route('andalas.mahasiswa.cancel-stay', $profile), [
            'reason' => 'Mengundurkan diri dari asrama setelah membayar',
            'record_refund' => true,
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    expect($reg->fresh()->status->value)->toBe('cancelled')
        ->and($placement->fresh()->status)->toBe('berakhir')
        ->and($profile->fresh()->status_huni)->toBe('keluar')
        ->and($fx['room1']->fresh()->status)->toBe('kosong')
        ->and($invoice->fresh()->status)->toBe(TagihanStatus::Batal)
        ->and((float) $refund->fresh()->amount)->toBe(5000000.0);
});

test('housing profile and settings profile return clean validation error when NIK already belongs to another account', function () {
    rev21Fixture();
    $prodiId = workflowTestProgram();
    [, $existingProfile] = rev21Student('Pemilik NIK', '2611520070', 'perempuan', 2026);
    withHousingIdentity($existingProfile);
    $existingProfile->update(['nik' => '1231231231231231', 'prodi_id' => $prodiId]);

    [$secondUser] = rev21Student('Akun Kedua', '2611520071', 'perempuan', 2026);

    $this->actingAs($secondUser)
        ->post(route('residence.housing-profile'), [
            'nama' => 'Akun Kedua',
            'gender' => 'perempuan',
            'agama' => 'islam',
            'prodi_id' => $prodiId,
            'no_hp' => '081234567890',
            'no_hp_orang_tua' => '081234567891',
            'nik' => '1231231231231231',
            'city_id' => $existingProfile->city_id,
            'alamat' => 'Jl. Pengujian No. 2',
        ])
        ->assertSessionHasErrors('nik');

    $this->actingAs($secondUser)
        ->patch(route('profile.update'), [
            'nama' => 'Akun Kedua',
            'email' => $secondUser->email,
            'nik' => '1231231231231231',
        ])
        ->assertSessionHasErrors('nik');
});
