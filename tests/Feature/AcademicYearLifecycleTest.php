<?php

use App\Actions\Checkout\CompleteCheckout;
use App\Actions\Checkout\CreateCheckoutRequest;
use App\Actions\Registration\ConfirmResidenceCheckIn;
use App\Actions\Registration\SubmitResidenceRegistration;
use App\Mail\NewAcademicYearBinaanNoticeMail;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\ResidenceRate;
use App\Models\RoomType;
use App\Models\User;
use App\Services\AcademicPeriodService;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * @return array{
 *     pengelola: User,
 *     superadmin: User,
 *     fasilitator: User,
 *     periodCurrent: Periode,
 *     building: Gedung,
 *     roomBinaan: Kamar,
 *     roomHunian: Kamar,
 *     roomVacant: Kamar,
 *     roomMaintenance: Kamar,
 *     binaanUser: User,
 *     binaanProfile: MahasiswaProfil,
 *     binaanPlacement: PenempatanKamar,
 *     hunianUser: User,
 *     hunianProfile: MahasiswaProfil,
 *     hunianPlacement: PenempatanKamar,
 *     prodiId: string
 * }
 */
function academicYearFixture(): array
{
    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);

    $pengelola = User::factory()->create(['email_verified_at' => now()])->assignRole('admin_layanan');
    $superadmin = User::factory()->create(['email_verified_at' => now()])->assignRole('superadmin');
    $fasilitator = User::factory()->create(['email_verified_at' => now()])->assignRole('fasilitator');

    $periodCurrent = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-07-01',
        'tanggal_selesai' => '2027-06-30',
        'reservation_hours' => 168,
    ]);

    $building = Gedung::create([
        'kode_gedung' => 'A',
        'nama_gedung' => '(A) RPX',
        'gender_peruntukan' => 'perempuan',
    ]);
    $floor = Lantai::create([
        'gedung_id' => $building->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
        'booking_priority' => 1,
    ]);

    $roomBinaan = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.01',
        'kapasitas' => 1,
        'status' => 'penuh',
        'tipe_kamar' => 'standar',
        'tarif_per_periode' => 2500000,
    ]);
    $roomHunian = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.02',
        'kapasitas' => 1,
        'status' => 'penuh',
        'tipe_kamar' => 'standar',
        'tarif_per_periode' => 2500000,
    ]);
    $roomVacant = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.03',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tipe_kamar' => 'standar',
        'tarif_per_periode' => 2500000,
    ]);
    $roomMaintenance = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.04',
        'kapasitas' => 2,
        'status' => 'maintenance',
        'tipe_kamar' => 'standar',
        'tarif_per_periode' => 2500000,
    ]);

    ResidenceRate::create(['gedung_id' => $building->id, 'tipe_kamar' => 'standar', 'unit' => 'year', 'amount' => 2500000]);
    ResidenceRate::create(['gedung_id' => $building->id, 'tipe_kamar' => 'standar', 'unit' => 'semester', 'amount' => 1250000]);
    ResidenceRate::create(['gedung_id' => $building->id, 'tipe_kamar' => 'standar', 'unit' => 'month', 'amount' => 300000]);
    FasilitatorWilayah::create(['user_id' => $fasilitator->id, 'gedung_id' => $building->id]);

    $prodiId = workflowTestProgram();

    $binaanUser = User::factory()->create([
        'nama' => 'Siti Binaan',
        'nim_nip' => '2611521001',
        'email' => 'siti.binaan@student.unand.ac.id',
        'gender' => 'perempuan',
        'status' => 'aktif',
        'client_profile_category' => 'local_non_kipk',
        'email_verified_at' => now(),
    ])->assignRole('mahasiswa');
    $binaanProfile = MahasiswaProfil::create([
        'user_id' => $binaanUser->id,
        'prodi_id' => $prodiId,
        'periode_id' => $periodCurrent->id,
        'angkatan' => 2026,
        'status_huni' => 'aktif',
        'tanggal_masuk' => '2026-07-01',
        'email_pribadi' => 'siti.pribadi@example.test',
        'barcode_code' => 'BC-BINAAN-26',
    ]);
    withHousingIdentity($binaanProfile);
    $binaanPlacement = PenempatanKamar::create([
        'mahasiswa_id' => $binaanProfile->id,
        'kamar_id' => $roomBinaan->id,
        'periode_id' => $periodCurrent->id,
        'tanggal_mulai' => '2026-07-01',
        'tanggal_selesai' => '2027-06-30',
        'status' => 'aktif',
    ]);

    $hunianUser = User::factory()->create([
        'nama' => 'Dewi Hunian',
        'nim_nip' => '2411521002',
        'email' => 'dewi.hunian@student.unand.ac.id',
        'gender' => 'perempuan',
        'status' => 'aktif',
        'client_profile_category' => 'local_non_kipk',
        'email_verified_at' => now(),
    ])->assignRole('mahasiswa');
    $hunianProfile = MahasiswaProfil::create([
        'user_id' => $hunianUser->id,
        'prodi_id' => $prodiId,
        'periode_id' => $periodCurrent->id,
        'angkatan' => 2024,
        'status_huni' => 'aktif',
        'tanggal_masuk' => '2026-07-01',
        'email_pribadi' => 'dewi.pribadi@example.test',
        'barcode_code' => 'BC-HUNIAN-24',
    ]);
    withHousingIdentity($hunianProfile);
    $hunianPlacement = PenempatanKamar::create([
        'mahasiswa_id' => $hunianProfile->id,
        'kamar_id' => $roomHunian->id,
        'periode_id' => $periodCurrent->id,
        'tanggal_mulai' => '2026-07-01',
        'tanggal_selesai' => '2027-06-30',
        'status' => 'aktif',
    ]);

    workflowTestPolicies(['local_non_kipk', 'local_kipk']);

    return compact(
        'pengelola',
        'superadmin',
        'fasilitator',
        'periodCurrent',
        'building',
        'roomBinaan',
        'roomHunian',
        'roomVacant',
        'roomMaintenance',
        'binaanUser',
        'binaanProfile',
        'binaanPlacement',
        'hunianUser',
        'hunianProfile',
        'hunianPlacement',
        'prodiId',
    );
}

it('auto-increments academic year on 1 July with 1 July to 30 June boundaries without manual creation', function () {
    $this->seed(RolePermissionSeeder::class);
    $this->travelTo(now()->setDate(2027, 6, 30));
    $f = academicYearFixture();

    $beforeRollover = app(AcademicPeriodService::class)->syncAcademicYear();
    expect($beforeRollover?->id)->toBe($f['periodCurrent']->id)
        ->and($f['periodCurrent']->fresh()->status)->toBe('aktif');

    $this->travelTo(now()->setDate(2027, 7, 1));
    $afterRollover = app(AcademicPeriodService::class)->syncAcademicYear();

    expect($afterRollover)->not->toBeNull()
        ->and($afterRollover->nama_periode)->toBe('2027/2028')
        ->and((int) $afterRollover->angkatan_maba)->toBe(2027)
        ->and($afterRollover->tanggal_mulai->toDateString())->toBe('2027-07-01')
        ->and($afterRollover->tanggal_selesai->toDateString())->toBe('2028-06-30')
        ->and($afterRollover->status)->toBe('aktif')
        ->and($f['periodCurrent']->fresh()->status)->toBe('nonaktif');
});

it('lets pengelola activate early new academic year registration, emails only active mahasiswa binaan, and shows login popup', function () {
    Mail::fake();
    $this->seed(RolePermissionSeeder::class);
    $this->travelTo(now()->setDate(2027, 4, 15));
    $f = academicYearFixture();

    // Non-managers cannot activate upcoming academic year.
    $this->actingAs($f['binaanUser'])
        ->post(route('residence.periods.activate-upcoming'))
        ->assertForbidden();
    $this->actingAs($f['fasilitator'])
        ->post(route('residence.periods.activate-upcoming'))
        ->assertForbidden();

    // Pengelola activates new academic year registration while 2026/2027 is still running.
    $this->actingAs($f['pengelola'])
        ->post(route('residence.periods.activate-upcoming'))
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $upcoming = Periode::where('nama_periode', '2027/2028')->first();
    expect($upcoming)->not->toBeNull()
        ->and($upcoming->status)->toBe('nonaktif')
        ->and($upcoming->registration_opened_at)->not->toBeNull()
        ->and($upcoming->binaan_notified_at)->not->toBeNull()
        ->and((int) $upcoming->angkatan_maba)->toBe(2027)
        ->and($upcoming->tanggal_mulai->toDateString())->toBe('2027-07-01')
        ->and($upcoming->tanggal_selesai->toDateString())->toBe('2028-06-30')
        ->and($f['periodCurrent']->fresh()->status)->toBe('aktif');

    // Only Mahasiswa Binaan gets the email, NOT Mahasiswa Hunian.
    Mail::assertSent(NewAcademicYearBinaanNoticeMail::class, 1);
    Mail::assertSent(NewAcademicYearBinaanNoticeMail::class, function (NewAcademicYearBinaanNoticeMail $mail): bool {
        return $mail->hasTo('siti.pribadi@example.test')
            && $mail->periodName === '2027/2028'
            && str_contains($mail->noticeBody, 'Pendaftaran Asrama Tahun Ajaran 2027/2028 sudah di buka')
            && str_contains($mail->portalUrl, '/mahasiswa/registration');
    });
    Mail::assertNotSent(NewAcademicYearBinaanNoticeMail::class, fn (NewAcademicYearBinaanNoticeMail $mail): bool => $mail->hasTo('dewi.pribadi@example.test'));

    // Login popup appears immediately for active Mahasiswa Binaan, and NOT for Mahasiswa Hunian.
    $this->actingAs($f['binaanUser'])
        ->get(route('mahasiswa.dashboard'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initialUser.binaan_renewal_notice.period_name', '2027/2028')
            ->where('initialUser.binaan_renewal_notice.message', fn (string $msg): bool => str_contains($msg, 'Pendaftaran Asrama Tahun Ajaran 2027/2028 sudah di buka, silakan booking kamar yang ingin anda tempati pada tahun ajaran 2027/2028 sebelum mahasiswa baru mengambil kamar yang anda ingin huni'))
            ->where('initialUser.binaan_renewal_notice.register_url', route('mahasiswa.registration')));

    $this->actingAs($f['hunianUser'])
        ->get(route('mahasiswa.dashboard'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initialUser.binaan_renewal_notice', null));

    // Mahasiswa Hunian remains active untouched.
    expect($f['hunianPlacement']->fresh()->status)->toBe('aktif')
        ->and($f['hunianProfile']->fresh()->status_huni)->toBe('aktif');
});

it('classifies incoming maba as binaan, lets running-year binaan register as hunian with 6-month tariff, and treats binaan slots as empty for the new academic year', function () {
    Mail::fake();
    $this->seed(RolePermissionSeeder::class);
    $this->travelTo(now()->setDate(2027, 4, 20));
    $f = academicYearFixture();

    app(AcademicPeriodService::class)->activateUpcomingRegistration($f['pengelola']);
    $upcoming = Periode::where('nama_periode', '2027/2028')->firstOrFail();

    // Active Mahasiswa Binaan visits /mahasiswa/registration -> eligible to continue, sees Binaan room & vacant room, NOT Hunian room or Maintenance room.
    $this->actingAs($f['binaanUser'])
        ->get(route('mahasiswa.registration'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('continuation.eligible', true)
            ->where('continuation.to_period', '2027/2028')
            ->where('is_upcoming_academic_year', true)
            ->where('rooms', function ($rooms) use ($f): bool {
                $ids = collect($rooms)->pluck('id')->all();

                return in_array($f['roomBinaan']->id, $ids, true)
                    && in_array($f['roomVacant']->id, $ids, true)
                    && ! in_array($f['roomHunian']->id, $ids, true)
                    && ! in_array($f['roomMaintenance']->id, $ids, true);
            }));

    // Active Mahasiswa Binaan books roomVacant for 2027/2028 with 6-month ('semester') tariff -> allowed & classified as 'hunian'!
    $binaanRenewal = app(SubmitResidenceRegistration::class)->handle($f['binaanProfile'], [
        'periode_id' => $upcoming->id,
        'preferences' => [['kamar_id' => $f['roomVacant']->id]],
        'rate_unit' => 'semester',
        'billing_basis' => 'person',
        'funding' => 'personal',
        'agreement_accepted' => true,
    ]);

    expect($binaanRenewal->checkin_classification)->toBe('hunian')
        ->and($binaanRenewal->rate_unit)->toBe('semester')
        ->and($binaanRenewal->starts_at->toDateString())->toBe('2027-07-01')
        ->and($f['binaanPlacement']->fresh()->status)->toBe('aktif');

    // Popup disappears after Binaan submits registration for 2027/2028.
    expect(app(AcademicPeriodService::class)->binaanRenewalNoticeFor($f['binaanUser']))->toBeNull();

    // Incoming 2027 Maba registers for 2027/2028 into roomBinaan (currently occupied by 2026 Binaan!).
    $mabaUser = User::factory()->create([
        'nama' => 'Aisyah Maba 2027',
        'nim_nip' => '2711521009',
        'email' => 'aisyah.2027@student.unand.ac.id',
        'gender' => 'perempuan',
        'status' => 'aktif',
        'client_profile_category' => 'local_non_kipk',
        'email_verified_at' => now(),
    ])->assignRole('mahasiswa');
    $mabaProfile = MahasiswaProfil::create([
        'barcode_code' => fake()->unique()->bothify('BC-####-????'),
        'user_id' => $mabaUser->id,
        'prodi_id' => $f['prodiId'],
        'angkatan' => 2027,
        'status_huni' => 'calon',
    ]);
    withHousingIdentity($mabaProfile);

    // 2027 Maba cannot pick 6-month ('semester') tariff.
    expect(fn () => app(SubmitResidenceRegistration::class)->handle($mabaProfile, [
        'periode_id' => $upcoming->id,
        'preferences' => [['kamar_id' => $f['roomBinaan']->id]],
        'rate_unit' => 'semester',
        'billing_basis' => 'person',
        'funding' => 'personal',
        'agreement_accepted' => true,
    ]))->toThrow(ValidationException::class);

    // 2027 Maba CAN book roomBinaan (slot treated as empty!) with 'year' tariff and is classified as 'binaan'.
    $mabaReg = app(SubmitResidenceRegistration::class)->handle($mabaProfile, [
        'periode_id' => $upcoming->id,
        'preferences' => [['kamar_id' => $f['roomBinaan']->id]],
        'rate_unit' => 'year',
        'billing_basis' => 'person',
        'funding' => 'personal',
        'agreement_accepted' => true,
    ]);

    expect($mabaReg->checkin_classification)->toBe('binaan')
        ->and($mabaReg->reserved_room_id)->toBe($f['roomBinaan']->id)
        ->and($mabaReg->starts_at->toDateString())->toBe('2027-07-01');
});

it('separates current and upcoming room maps and promotes the upcoming room map automatically on 1 July', function () {
    Mail::fake();
    $this->seed(RolePermissionSeeder::class);
    $this->travelTo(now()->setDate(2027, 5, 1));
    $f = academicYearFixture();

    app(AcademicPeriodService::class)->activateUpcomingRegistration($f['pengelola']);
    $upcoming = Periode::where('nama_periode', '2027/2028')->firstOrFail();

    // Register a 2027 Maba in roomVacant and submit payment proof so she is admin_occupied for 2027/2028.
    $mabaUser = User::factory()->create([
        'nama' => 'Nadia Maba 2027',
        'nim_nip' => '2711521010',
        'gender' => 'perempuan',
        'status' => 'aktif',
        'client_profile_category' => 'local_non_kipk',
        'email_verified_at' => now(),
    ])->assignRole('mahasiswa');
    $mabaProfile = MahasiswaProfil::create([
        'barcode_code' => fake()->unique()->bothify('BC-####-????'),
        'user_id' => $mabaUser->id,
        'prodi_id' => $f['prodiId'],
        'angkatan' => 2027,
        'status_huni' => 'calon',
    ]);
    withHousingIdentity($mabaProfile);
    $mabaReg = app(SubmitResidenceRegistration::class)->handle($mabaProfile, [
        'periode_id' => $upcoming->id,
        'preferences' => [['kamar_id' => $f['roomVacant']->id]],
        'rate_unit' => 'year',
        'billing_basis' => 'person',
        'funding' => 'personal',
        'agreement_accepted' => true,
    ]);
    $mabaReg->update(['allocation_status' => 'admin_occupied', 'ready_at' => now()]);

    // Before 1 July: Pemetaan Kamar returns BOTH current and upcoming maps cleanly separated.
    $this->actingAs($f['superadmin'])
        ->get(route('admin.pemetaan-kamar'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('period_maps.current.nama_periode', '2026/2027')
            ->where('period_maps.upcoming.nama_periode', '2027/2028')
            ->where('gedung.0.lantai.0.kamar', function ($rooms) use ($f): bool {
                $byId = collect($rooms)->keyBy('id');

                return count($byId[$f['roomBinaan']->id]['penempatan_kamar']) === 1
                    && count($byId[$f['roomHunian']->id]['penempatan_kamar']) === 1
                    && count($byId[$f['roomVacant']->id]['penempatan_kamar']) === 0;
            })
            ->where('upcoming_gedung.0.lantai.0.kamar', function ($rooms) use ($f): bool {
                $byId = collect($rooms)->keyBy('id');

                // roomBinaan is VACANT on 2027/2028 map; roomHunian stays occupied; roomVacant shows Nadia!
                return $byId[$f['roomBinaan']->id]['status'] === 'kosong'
                    && count($byId[$f['roomBinaan']->id]['penempatan_kamar']) === 0
                    && $byId[$f['roomHunian']->id]['status'] === 'penuh'
                    && count($byId[$f['roomHunian']->id]['penempatan_kamar']) === 1
                    && $byId[$f['roomVacant']->id]['status'] === 'terisi_sebagian'
                    && count($byId[$f['roomVacant']->id]['penempatan_kamar']) === 1
                    && $byId[$f['roomVacant']->id]['penempatan_kamar'][0]['status'] === 'terdaftar_ta_baru'
                    && $byId[$f['roomMaintenance']->id]['status'] === 'maintenance';
            }));

    // Facilitator also receives the dual room map for their building.
    $this->actingAs($f['fasilitator'])
        ->get(route('fasilitator.pemetaan-kamar'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('period_maps.current.nama_periode', '2026/2027')
            ->where('period_maps.upcoming.nama_periode', '2027/2028'));

    // On 1 July 2027: visiting Pemetaan Kamar automatically promotes 2027/2028 to current active period.
    $this->travelTo(now()->setDate(2027, 7, 1));
    $this->actingAs($f['superadmin'])
        ->get(route('admin.pemetaan-kamar'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('period_maps.current.nama_periode', '2027/2028')
            ->where('period_maps.upcoming', null)
            ->where('upcoming_gedung', null));

    expect($upcoming->fresh()->status)->toBe('aktif')
        ->and($f['periodCurrent']->fresh()->status)->toBe('nonaktif')
        ->and($mabaReg->fresh()->penempatan_kamar_id)->not->toBeNull()
        ->and($mabaReg->fresh()->placement?->tanggal_mulai?->toDateString())->toBe('2027-07-01');
});

it('automatically activates mahasiswa hunian placement in the new room upon binaan checkout and applies 1 July vs checkin-date start rules', function () {
    Mail::fake();
    $this->seed(RolePermissionSeeder::class);
    $this->travelTo(now()->setDate(2027, 6, 15));
    $f = academicYearFixture();

    app(AcademicPeriodService::class)->activateUpcomingRegistration($f['pengelola']);
    $upcoming = Periode::where('nama_periode', '2027/2028')->firstOrFail();

    // Binaan registers for 2027/2028 in roomVacant with per-6-bulan ('semester') tariff and uploads payment proof.
    $renewalReg = app(SubmitResidenceRegistration::class)->handle($f['binaanProfile'], [
        'periode_id' => $upcoming->id,
        'preferences' => [['kamar_id' => $f['roomVacant']->id]],
        'rate_unit' => 'semester',
        'billing_basis' => 'person',
        'funding' => 'personal',
        'agreement_accepted' => true,
    ]);
    Pembayaran::create([
        'mahasiswa_id' => $f['binaanProfile']->id,
        'tagihan_id' => $renewalReg->tagihan_id,
        'kode_transaksi' => 'TRX-RENEWAL-1',
        'jenis_pembayaran' => 'sewa_asrama',
        'nominal' => 1250000,
        'status' => 'lunas',
        'tanggal_bayar' => now(),
    ]);
    $renewalReg->update(['allocation_status' => 'admin_occupied', 'ready_at' => now()]);

    // Binaan checks out from old room (roomBinaan) via facilitator finalization.
    $checkout = app(CreateCheckoutRequest::class)->handle($f['binaanProfile'], 'Selesai tahun pembinaan');
    app(CompleteCheckout::class)->handle($checkout, $f['fasilitator']->id, [
        'room_status' => 'kosong',
        'keys_returned' => true,
        'room_empty' => true,
        'admin_complete' => true,
    ]);

    $renewalReg->refresh();
    $f['binaanProfile']->refresh();

    // Old placement ended; new placement in roomVacant automatically activated as Mahasiswa Hunian starting 1 July!
    expect($f['binaanPlacement']->fresh()->status)->toBe('berakhir')
        ->and($renewalReg->penempatan_kamar_id)->not->toBeNull()
        ->and($renewalReg->checkin_classification)->toBe('hunian')
        ->and($renewalReg->placement->kamar_id)->toBe($f['roomVacant']->id)
        ->and($renewalReg->placement->periode_id)->toBe($upcoming->id)
        ->and($renewalReg->placement->status)->toBe('aktif')
        ->and($renewalReg->placement->tanggal_mulai->toDateString())->toBe('2027-07-01')
        ->and($f['binaanProfile']->status_huni)->toBe('aktif')
        ->and($f['binaanProfile']->periode_id)->toBe($upcoming->id);

    // Monthly tariff starts on actual check-in date (today), NOT 1 July.
    $this->travelTo(now()->setDate(2027, 7, 10));
    $monthlyUser = User::factory()->create([
        'nama' => 'Rina Bulanan',
        'nim_nip' => '2211521055',
        'gender' => 'perempuan',
        'status' => 'aktif',
        'client_profile_category' => 'local_non_kipk',
        'email_verified_at' => now(),
    ])->assignRole('mahasiswa');
    $monthlyProfile = MahasiswaProfil::create([
        'barcode_code' => 'BC-MONTHLY-22',
        'user_id' => $monthlyUser->id,
        'prodi_id' => $f['prodiId'],
        'angkatan' => 2022,
        'status_huni' => 'calon',
    ]);
    withHousingIdentity($monthlyProfile);

    app(AcademicPeriodService::class)->promoteUpcomingIfStarted();
    $monthlyReg = app(SubmitResidenceRegistration::class)->handle($monthlyProfile, [
        'periode_id' => $upcoming->id,
        'preferences' => [['kamar_id' => $f['roomBinaan']->id]],
        'rate_unit' => 'month',
        'billing_basis' => 'person',
        'funding' => 'personal',
        'agreement_accepted' => true,
    ]);
    Pembayaran::create([
        'mahasiswa_id' => $monthlyProfile->id,
        'tagihan_id' => $monthlyReg->tagihan_id,
        'kode_transaksi' => 'TRX-MONTH-1',
        'jenis_pembayaran' => 'sewa_asrama',
        'nominal' => 300000,
        'status' => 'lunas',
        'tanggal_bayar' => now(),
    ]);
    $monthlyReg->tagihan->update(['total_dibayar' => 300000, 'status' => 'lunas']);
    app(ConfirmResidenceCheckIn::class)->handle($monthlyReg->fresh(), $f['pengelola']);

    expect($monthlyReg->fresh()->placement?->tanggal_mulai?->toDateString())->toBe('2027-07-10');
});
