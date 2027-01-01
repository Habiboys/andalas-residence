<?php

use App\Actions\Billing\SendPaymentDueReminders;
use App\Enums\ClientProfileCategory;
use App\Enums\StatusIzinPulang;
use App\Enums\TagihanStatus;
use App\Models\AttendanceParticipant;
use App\Models\AttendanceSession;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\JenisKegiatan;
use App\Models\Kamar;
use App\Models\Kegiatan;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\PengajuanIzinPulang;
use App\Models\Periode;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRegistration;
use App\Models\RoomType;
use App\Models\Tagihan;
use App\Models\User;
use App\Notifications\PaymentDueReminderNotification;
use App\Services\FacilitatorDashboardMetrics;
use App\Services\ResidencePolicyService;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

function batch11SetupBuilding(string $kode = 'A', string $nama = 'RPX'): array
{
    $period = Periode::query()->where('status', 'aktif')->first() ?? Periode::create([
        'nama_periode' => '2026/2027',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-07-01',
        'tanggal_selesai' => '2027-06-30',
        'status' => 'aktif',
    ]);

    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);

    $building = Gedung::create([
        'kode_gedung' => $kode,
        'nama_gedung' => $nama,
        'gender_peruntukan' => 'perempuan',
        'allowed_categories' => ['local_non_kipk', 'local_kipk', 'non_student', 'summer_course'],
    ]);
    $floor = Lantai::create([
        'gedung_id' => $building->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
        'booking_priority' => 1,
    ]);

    return compact('period', 'building', 'floor');
}

it('grants Pengelola access to Gedung & Kamar, Pemetaan Kamar, Aset & Fasilitas, Landing Page, removes Review Pendaftaran, and serves matching executive dashboard for Pengelola & Pimpinan', function (): void {
    $this->seed(RolePermissionSeeder::class);

    $pengelola = User::factory()->create(['email_verified_at' => now()]);
    $pengelola->assignRole('admin_layanan');

    $pimpinan = User::factory()->create(['email_verified_at' => now()]);
    $pimpinan->assignRole('pimpinan');

    $this->actingAs($pengelola)->get('/admin_layanan/kelola-bangunan')->assertOk();
    $this->actingAs($pengelola)->get('/admin_layanan/kelola-kamar')->assertOk();
    $this->actingAs($pengelola)->get('/admin_layanan/pemetaan-kamar')->assertOk();
    $this->actingAs($pengelola)->get('/admin_layanan/stok-aset')->assertOk();
    $this->actingAs($pengelola)->get('/admin_layanan/kelola-aset')->assertOk();

    $this->actingAs($pengelola)
        ->get('/andalas/landing/manage/beranda')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/landing-manage')
            ->where('role', 'admin_layanan')
        );

    $this->actingAs($pengelola)
        ->get('/admin_layanan/registration-review')
        ->assertNotFound();

    $this->actingAs($pengelola)
        ->get('/admin_layanan/dashboard')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/dashboard')
            ->has('executive_dashboard.residents')
            ->has('executive_dashboard.rooms')
            ->has('executive_dashboard.charts.subuh_daily_ah')
            ->where('can_update_room_status', true)
        );

    $this->actingAs($pimpinan)
        ->get('/pimpinan/dashboard')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('pimpinan/dashboard')
            ->has('executive_dashboard.residents')
            ->has('executive_dashboard.rooms')
            ->has('executive_dashboard.charts.subuh_daily_ah')
        );
});

it('sends payment reminders on H-30, H-15, H-7, H-3, H-2, H-1, H-0 for non-monthly tariffs and only H-3..H-0 for monthly tariffs', function (): void {
    Notification::fake();
    $this->seed(RolePermissionSeeder::class);

    ['period' => $period] = batch11SetupBuilding('B', 'Asrama B');

    $policy = ResidencePolicy::create([
        'category' => 'local_non_kipk',
        'version' => 1,
        'settings' => ['open' => true, 'building_ids' => [], 'rates' => []],
        'published_at' => now(),
    ]);

    $makeInvoice = function (string $rateUnit, string $paymentPlan) use ($period, $policy): array {
        $user = User::factory()->student()->create([
            'email' => fake()->unique()->safeEmail(),
            'email_verified_at' => now(),
        ]);
        $profile = MahasiswaProfil::create([
            'user_id' => $user->id,
            'angkatan' => 2026,
            'barcode_code' => 'BC-'.uniqid(),
        ]);
        $invoice = Tagihan::create([
            'nomor' => 'REG-'.fake()->unique()->numerify('########'),
            'mahasiswa_id' => $profile->id,
            'status' => TagihanStatus::Terbit,
            'total' => 2500000,
            'total_dibayar' => 0,
            'jatuh_tempo' => '2026-12-31',
        ]);
        ResidenceRegistration::create([
            'student_profile_id' => $profile->id,
            'periode_id' => $period->id,
            'residence_policy_id' => $policy->id,
            'workflow_version' => 1,
            'status' => 'accepted',
            'rate_unit' => $rateUnit,
            'billing_basis' => 'person',
            'payment_plan' => $paymentPlan,
            'tagihan_id' => $invoice->id,
            'completed_at' => now(),
        ]);

        return [$user, $invoice];
    };

    [$annualUser] = $makeInvoice('year', 'full');
    [$monthlyUser] = $makeInvoice('month', 'monthly');

    $action = app(SendPaymentDueReminders::class);

    // H-30, H-15, H-7 -> only annual gets reminded, monthly is skipped.
    foreach (['2026-12-01', '2026-12-16', '2026-12-24'] as $date) {
        expect($action->handle(Carbon::parse($date.' 08:00:00', 'Asia/Jakarta'))['sent'])->toBe(1);
    }

    // H-3, H-2, H-1, H-0 -> BOTH annual and monthly get reminded (2 per day).
    foreach (['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'] as $date) {
        expect($action->handle(Carbon::parse($date.' 08:00:00', 'Asia/Jakarta'))['sent'])->toBe(2);
    }

    Notification::assertSentToTimes($annualUser, PaymentDueReminderNotification::class, 7);
    Notification::assertSentToTimes($monthlyUser, PaymentDueReminderNotification::class, 4);
});

it('deletes resident accounts with active placements, invoices, and payments cleanly while freeing room status', function (): void {
    $this->seed(RolePermissionSeeder::class);
    ['period' => $period, 'floor' => $floor] = batch11SetupBuilding('C', 'Asrama C');

    $superadmin = User::factory()->create(['email_verified_at' => now()]);
    $superadmin->assignRole('superadmin');

    $room = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1C.01',
        'kapasitas' => 2,
        'status' => 'terisi_sebagian',
        'tipe_kamar' => 'standar',
    ]);

    $resident = User::factory()->student()->create(['email_verified_at' => now()]);
    $resident->assignRole('mahasiswa');
    $profile = MahasiswaProfil::create([
        'user_id' => $resident->id,
        'angkatan' => 2026,
        'status_huni' => 'aktif',
        'barcode_code' => 'BC-DEL-1',
    ]);
    $placement = PenempatanKamar::create([
        'mahasiswa_id' => $profile->id,
        'kamar_id' => $room->id,
        'periode_id' => $period->id,
        'tanggal_mulai' => '2026-07-01',
        'status' => 'aktif',
    ]);
    $invoice = Tagihan::create([
        'nomor' => 'REG-DEL-001',
        'mahasiswa_id' => $profile->id,
        'status' => TagihanStatus::Sebagian,
        'total' => 2500000,
        'total_dibayar' => 1000000,
    ]);
    Pembayaran::create([
        'kode_transaksi' => 'PAY-DEL-001',
        'mahasiswa_id' => $profile->id,
        'tagihan_id' => $invoice->id,
        'jenis_pembayaran' => 'sewa_asrama',
        'nominal' => 1000000,
        'metode_pembayaran' => 'transfer_bank',
        'status' => 'lunas',
    ]);

    $this->actingAs($superadmin)
        ->delete("/andalas/mahasiswa/{$profile->id}")
        ->assertRedirect();

    expect(MahasiswaProfil::find($profile->id))->toBeNull()
        ->and(User::find($resident->id))->toBeNull()
        ->and(PenempatanKamar::find($placement->id))->toBeNull()
        ->and(Tagihan::find($invoice->id))->toBeNull()
        ->and($room->fresh()->status)->toBe('kosong');
});

it('allows fasilitator to edit residents in their assigned building but blocks editing residents outside their building', function (): void {
    $this->seed(RolePermissionSeeder::class);
    ['period' => $period, 'building' => $buildingA, 'floor' => $floorA] = batch11SetupBuilding('A', 'RPX');
    ['building' => $buildingB, 'floor' => $floorB] = batch11SetupBuilding('B', 'Sani');

    $fasilitator = User::factory()->create(['email_verified_at' => now()]);
    $fasilitator->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasilitator->id, 'gedung_id' => $buildingA->id]);

    $roomA = Kamar::create(['lantai_id' => $floorA->id, 'nomor_kamar' => '1A.01', 'kapasitas' => 2, 'status' => 'terisi_sebagian', 'tipe_kamar' => 'standar']);
    $roomB = Kamar::create(['lantai_id' => $floorB->id, 'nomor_kamar' => '1B.01', 'kapasitas' => 2, 'status' => 'terisi_sebagian', 'tipe_kamar' => 'standar']);

    $userA = User::factory()->student()->create(['nama' => 'Penghuni A', 'email_verified_at' => now()]);
    $profileA = MahasiswaProfil::create(['user_id' => $userA->id, 'angkatan' => 2026, 'status_huni' => 'aktif', 'barcode_code' => 'BC-A']);
    PenempatanKamar::create(['mahasiswa_id' => $profileA->id, 'kamar_id' => $roomA->id, 'periode_id' => $period->id, 'tanggal_mulai' => '2026-07-01', 'status' => 'aktif']);

    $userB = User::factory()->student()->create(['nama' => 'Penghuni B', 'email_verified_at' => now()]);
    $profileB = MahasiswaProfil::create(['user_id' => $userB->id, 'angkatan' => 2026, 'status_huni' => 'aktif', 'barcode_code' => 'BC-B']);
    PenempatanKamar::create(['mahasiswa_id' => $profileB->id, 'kamar_id' => $roomB->id, 'periode_id' => $period->id, 'tanggal_mulai' => '2026-07-01', 'status' => 'aktif']);

    $this->actingAs($fasilitator)
        ->get('/fasilitator/mahasiswa')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('can_edit', true)
            ->where('can_create', false)
            ->where('can_delete', false)
        );

    $this->actingAs($fasilitator)
        ->put("/andalas/mahasiswa/{$profileA->id}", [
            'nama' => 'Penghuni A Diperbarui',
            'no_hp' => '+6281234567890',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    expect($userA->fresh()->nama)->toBe('Penghuni A Diperbarui');

    $this->actingAs($fasilitator)
        ->put("/andalas/mahasiswa/{$profileB->id}", [
            'nama' => 'Tidak Boleh Berubah',
        ])
        ->assertForbidden();

    expect($userB->fresh()->nama)->toBe('Penghuni B');
});

it('supports kotor and maintenance room statuses with up to 5 condition photos, blocks booking, and auto-deletes photos when restored to normal', function (): void {
    Storage::fake('public');
    $this->seed(RolePermissionSeeder::class);

    ['building' => $building, 'floor' => $floor] = batch11SetupBuilding('D', 'Asrama D');
    $fasilitator = User::factory()->create(['email_verified_at' => now()]);
    $fasilitator->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasilitator->id, 'gedung_id' => $building->id]);

    $room = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1D.05',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tipe_kamar' => 'standar',
    ]);

    // Reject 6 photos (> max 5).
    $sixPhotos = array_map(
        static fn (int $i): UploadedFile => UploadedFile::fake()->image("dirty-{$i}.jpg", 200, 200),
        range(1, 6),
    );
    $this->actingAs($fasilitator)
        ->post("/andalas/kamar/{$room->id}/status", [
            '_method' => 'PATCH',
            'status' => 'kotor',
            'catatan' => 'Kamar kotor',
            'condition_photos' => $sixPhotos,
        ])
        ->assertSessionHasErrors('condition_photos');

    // Upload 2 photos with status kotor -> saved & stored on public disk.
    $twoPhotos = [
        UploadedFile::fake()->image('kotor-1.jpg', 200, 200),
        UploadedFile::fake()->image('kotor-2.png', 200, 200),
    ];
    $this->actingAs($fasilitator)
        ->post("/andalas/kamar/{$room->id}/status", [
            '_method' => 'PATCH',
            'status' => 'kotor',
            'catatan' => 'Lantai perlu dipel',
            'condition_photos' => $twoPhotos,
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $room->refresh();
    expect($room->status)->toBe('kotor')
        ->and($room->condition_notes)->toBe('Lantai perlu dipel')
        ->and($room->condition_photos)->toHaveCount(2);

    $storedPaths = $room->condition_photos;
    foreach ($storedPaths as $path) {
        Storage::disk('public')->assertExists($path);
    }

    // Dirty room must NOT appear in student booking catalog.
    $policy = ResidencePolicy::create([
        'category' => 'local_non_kipk',
        'version' => 1,
        'settings' => [
            'open' => true,
            'building_ids' => [$building->id],
            'rates' => [
                ['gedung_id' => $building->id, 'type' => 'standar', 'unit' => 'year', 'amount' => 2500000],
            ],
        ],
        'published_at' => now(),
    ]);
    $applicantUser = User::factory()->student()->create(['gender' => 'perempuan', 'email_verified_at' => now()]);
    $applicantProfile = MahasiswaProfil::create(['user_id' => $applicantUser->id, 'angkatan' => 2026, 'barcode_code' => 'BC-CAT-1']);
    $catalog = app(ResidencePolicyService::class)->catalog($policy, $applicantProfile);
    expect($catalog->pluck('id')->all())->not->toContain($room->id);

    // Restore room to normal -> auto-deletes ALL condition photo files & clears DB fields!
    $this->actingAs($fasilitator)
        ->post("/andalas/kamar/{$room->id}/status", [
            '_method' => 'PATCH',
            'status' => 'normal',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $room->refresh();
    expect($room->status)->toBe('kosong')
        ->and($room->condition_photos)->toBeNull()
        ->and($room->condition_notes)->toBeNull();

    foreach ($storedPaths as $path) {
        Storage::disk('public')->assertMissing($path);
    }
});

it('computes accurate FacilitatorDashboardMetrics including room/group slot blocking, debtor rooms, leave vs stay, iqob count, and both charts', function (): void {
    $this->seed(RolePermissionSeeder::class);
    $now = Carbon::parse('2027-01-15 08:00:00', 'Asia/Jakarta');
    $this->travelTo($now);

    ['period' => $period, 'building' => $building, 'floor' => $floor] = batch11SetupBuilding('A', 'RPX');

    $fasilitator = User::factory()->create(['email_verified_at' => now()]);
    $fasilitator->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasilitator->id, 'gedung_id' => $building->id]);

    // 5 rooms (kapasitas 4 each = 20 total slots):
    // 1. rSharing: 1 binaan (sedang izin) + 1 binaan (stay) -> 2/4 used -> 2 slots available
    // 2. rExclusive: 1 hunian with billing_basis = 'room' -> consumes ALL 4 slots -> 0 slots available
    // 3. rReady: kosong -> 4 slots available
    // 4. rDamaged: maintenance -> 0 slots available
    // 5. rDirty: kotor -> 0 slots available
    // Expected available slots = 2 + 0 + 4 + 0 + 0 = 6!
    $rSharing = Kamar::create(['lantai_id' => $floor->id, 'nomor_kamar' => '1A.01', 'kapasitas' => 4, 'status' => 'terisi_sebagian', 'tipe_kamar' => 'standar']);
    $rExclusive = Kamar::create(['lantai_id' => $floor->id, 'nomor_kamar' => '1A.02', 'kapasitas' => 4, 'status' => 'penuh', 'tipe_kamar' => 'standar']);
    $rReady = Kamar::create(['lantai_id' => $floor->id, 'nomor_kamar' => '1A.03', 'kapasitas' => 4, 'status' => 'kosong', 'tipe_kamar' => 'standar']);
    $rDamaged = Kamar::create(['lantai_id' => $floor->id, 'nomor_kamar' => '1A.04', 'kapasitas' => 4, 'status' => 'maintenance', 'tipe_kamar' => 'standar']);
    $rDirty = Kamar::create(['lantai_id' => $floor->id, 'nomor_kamar' => '1A.05', 'kapasitas' => 4, 'status' => 'kotor', 'tipe_kamar' => 'standar']);

    // Binaan 1 (stay, Muslim, has 7 alfa -> Iqob!)
    $uBinaan1 = User::factory()->student()->create(['email_verified_at' => now(), 'client_profile_category' => ClientProfileCategory::LocalNonKipk]);
    $pBinaan1 = MahasiswaProfil::create(['user_id' => $uBinaan1->id, 'angkatan' => 2026, 'agama' => 'islam', 'status_huni' => 'aktif', 'barcode_code' => 'BC-B1']);
    PenempatanKamar::create(['mahasiswa_id' => $pBinaan1->id, 'kamar_id' => $rSharing->id, 'periode_id' => $period->id, 'tanggal_mulai' => '2026-07-01', 'status' => 'aktif']);

    // Binaan 2 (sedang izin, has unpaid invoice -> rSharing counts as 1 kamar piutang)
    $uBinaan2 = User::factory()->student()->create(['email_verified_at' => now(), 'client_profile_category' => ClientProfileCategory::LocalNonKipk]);
    $pBinaan2 = MahasiswaProfil::create(['user_id' => $uBinaan2->id, 'angkatan' => 2026, 'agama' => 'islam', 'status_huni' => 'aktif', 'barcode_code' => 'BC-B2']);
    PenempatanKamar::create(['mahasiswa_id' => $pBinaan2->id, 'kamar_id' => $rSharing->id, 'periode_id' => $period->id, 'tanggal_mulai' => '2026-07-01', 'status' => 'aktif']);
    PengajuanIzinPulang::create([
        'mahasiswa_id' => $pBinaan2->id,
        'gedung_id' => $building->id,
        'jenis' => 'pulang_kampung',
        'tanggal_mulai' => '2027-01-14',
        'tanggal_kembali' => '2027-01-17',
        'alasan' => 'Keluarga',
        'status' => StatusIzinPulang::SedangIzin,
    ]);
    Tagihan::create([
        'nomor' => 'REG-PIUTANG-1',
        'mahasiswa_id' => $pBinaan2->id,
        'status' => TagihanStatus::Sebagian,
        'total' => 2500000,
        'total_dibayar' => 1000000,
    ]);

    // Hunian (senior angkatan 2024, exclusive room booking on rExclusive)
    $uHunian = User::factory()->student()->create(['email_verified_at' => now(), 'client_profile_category' => ClientProfileCategory::LocalNonKipk]);
    $pHunian = MahasiswaProfil::create(['user_id' => $uHunian->id, 'angkatan' => 2024, 'agama' => 'islam', 'status_huni' => 'aktif', 'barcode_code' => 'BC-H1']);
    $plHunian = PenempatanKamar::create(['mahasiswa_id' => $pHunian->id, 'kamar_id' => $rExclusive->id, 'periode_id' => $period->id, 'tanggal_mulai' => '2026-07-01', 'status' => 'aktif']);
    ResidenceRegistration::create([
        'student_profile_id' => $pHunian->id,
        'periode_id' => $period->id,
        'workflow_version' => 2,
        'status' => 'accepted',
        'billing_basis' => 'room',
        'rate_unit' => 'year',
        'reserved_room_id' => $rExclusive->id,
        'penempatan_kamar_id' => $plHunian->id,
        'completed_at' => now(),
        'checked_in_at' => now(),
    ]);

    // 7 Subuh sessions in Jan 2027 where Binaan 1 never attends -> > 6 alfa -> 1 Iqob recipient!
    $subuhType = JenisKegiatan::firstOrCreate(['nama' => 'Shalat Subuh'], ['is_other' => false]);
    for ($day = 1; $day <= 7; $day++) {
        $opens = Carbon::create(2027, 1, $day, 5, 0, 0, 'Asia/Jakarta');
        $kegiatan = Kegiatan::create([
            'gedung_id' => $building->id,
            'jenis_kegiatan_id' => $subuhType->id,
            'judul' => 'Shalat Subuh',
            'tanggal_mulai' => $opens,
            'tanggal_selesai' => $opens->copy()->addMinutes(30),
            'dibuat_oleh' => $fasilitator->id,
        ]);
        $session = AttendanceSession::create([
            'kegiatan_id' => $kegiatan->id,
            'facilitator_id' => $fasilitator->id,
            'qr_token' => 'test-token-'.$day,
            'qr_token_hash' => hash('sha256', 'test-token-'.$day),
            'opens_at' => $opens->copy()->utc(),
            'expires_at' => $opens->copy()->addMinutes(30)->utc(),
            'closed_at' => $opens->copy()->addMinutes(30)->utc(),
            'anchor_latitude' => -0.9145,
            'anchor_longitude' => 100.4600,
            'radius_meters' => 100,
            'maximum_accuracy_meters' => 100,
        ]);
        AttendanceParticipant::create([
            'attendance_session_id' => $session->id,
            'mahasiswa_id' => $pBinaan1->id,
            'floor' => 'Lantai 1',
            'room' => $rSharing->nomor_kamar,
        ]);
    }

    $metrics = app(FacilitatorDashboardMetrics::class)->build($fasilitator, $now);

    expect($metrics['penghuni_aktif'])->toBe(3)
        ->and($metrics['mahasiswa_binaan'])->toBe(2)
        ->and($metrics['mahasiswa_hunian'])->toBe(1)
        ->and($metrics['total_kamar'])->toBe(5)
        ->and($metrics['kamar_terisi'])->toBe(2)
        ->and($metrics['kamar_ready_kosong'])->toBe(1)
        ->and($metrics['kamar_rusak'])->toBe(1)
        ->and($metrics['kamar_kotor'])->toBe(1)
        ->and($metrics['slot_tersedia'])->toBe(6)
        ->and($metrics['kamar_piutang'])->toBe(1)
        ->and((float) $metrics['total_piutang_nominal'])->toBe(1500000.0)
        ->and($metrics['binaan_sedang_izin'])->toBe(1)
        ->and($metrics['binaan_stay_asrama'])->toBe(1)
        ->and($metrics['binaan_iqob_bulan_ini'])->toBe(1)
        ->and($metrics['charts']['subuh_daily'])->toHaveCount(7)
        ->and($metrics['charts']['iqob_monthly'])->toHaveCount(6)
        ->and($metrics['charts']['iqob_monthly'][5]['iqob'])->toBe(1);
});
