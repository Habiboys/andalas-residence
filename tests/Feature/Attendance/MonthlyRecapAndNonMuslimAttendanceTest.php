<?php

use App\Actions\Attendance\OpenAttendanceSession;
use App\Actions\Attendance\RecordAttendanceAttempt;
use App\Enums\AttendanceRejectionReason;
use App\Models\AuditLog;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\JenisKegiatan;
use App\Models\Kamar;
use App\Models\Kegiatan;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\NonMuslimWorshipAttendance;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use PhpOffice\PhpSpreadsheet\IOFactory;

beforeEach(function () {
    $this->seed(RolePermissionSeeder::class);
    $this->withoutVite();
    Storage::fake('local');

    Periode::where('status', 'aktif')->update(['status' => 'nonaktif']);
    Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
    ]);

    $this->building = Gedung::create(['kode_gedung' => 'OREN', 'nama_gedung' => 'Asrama Oren']);
    $this->otherBuilding = Gedung::create(['kode_gedung' => 'BIRU', 'nama_gedung' => 'Asrama Biru']);

    $this->facilitator = User::factory()->create()->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $this->facilitator->id, 'gedung_id' => $this->building->id]);

    $this->otherFacilitator = User::factory()->create()->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $this->otherFacilitator->id, 'gedung_id' => $this->otherBuilding->id]);
});

function createBinaanResident(
    Gedung $building,
    string $name,
    string $agama = 'islam',
    string $angkatan = '2026',
    string $category = 'local_non_kipk',
    bool $external = false,
    string $placedAt = '2026-08-10',
): MahasiswaProfil {
    $user = User::factory()->student()->create([
        'nama' => $name,
        'client_profile_category' => $category,
    ])->assignRole('mahasiswa');

    $student = MahasiswaProfil::create([
        'user_id' => $user->id,
        'barcode_code' => Str::random(24),
        'angkatan' => $angkatan,
        'agama' => $agama,
        'is_external_campus' => $external,
        'status_huni' => 'aktif',
        'tanggal_masuk' => $placedAt,
    ]);

    $floor = Lantai::firstOrCreate(
        ['gedung_id' => $building->id, 'nomor_lantai' => 1],
        ['nama_lantai' => 'Lantai 1'],
    );
    $room = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => fake()->unique()->numerify('###'),
        'kapasitas' => 4,
        'status' => 'terisi_sebagian',
    ]);
    PenempatanKamar::create([
        'mahasiswa_id' => $student->id,
        'kamar_id' => $room->id,
        'tanggal_mulai' => $placedAt,
        'status' => 'aktif',
    ]);

    return $student;
}

function createDailySession(Gedung $building, User $facilitator, string $wibDateTime, string $title = 'Sholat Subuh'): array
{
    $start = Carbon::parse($wibDateTime, 'Asia/Jakarta')->utc();
    Carbon::setTestNow($start);

    $typeId = JenisKegiatan::where('nama', 'Sholat Subuh')->value('id');
    $activity = Kegiatan::create([
        'judul' => $title,
        'jenis_kegiatan_id' => $typeId,
        'gedung_id' => $building->id,
        'dibuat_oleh' => $facilitator->id,
        'tanggal_mulai' => $start,
        'tanggal_selesai' => $start->copy()->addMinutes(20),
    ]);

    return app(OpenAttendanceSession::class)->handle(
        $activity,
        $facilitator,
        $activity->tanggal_selesai,
        -0.9145,
        100.4600,
        100,
        50,
        5,
    );
}

it('calculates Muslim monthly recap with Reward, Bebas Iqob, Menerima Iqob, leave exemptions, and strict binaan-only scope', function () {
    $rewardStudent = createBinaanResident($this->building, 'Ahmad Reward', 'islam');
    $leaveStudent = createBinaanResident($this->building, 'Budi Izin', 'islam');
    $boundaryStudent = createBinaanResident($this->building, 'Candra Batas Enam', 'islam');
    $iqobStudent = createBinaanResident($this->building, 'Dedi Iqob', 'islam');
    $nonMuslimStudent = createBinaanResident($this->building, 'Josya Nonis', 'kristen');
    $seniorNonBinaan = createBinaanResident($this->building, 'Senior 2024', 'islam', '2024');
    $externalNonBinaan = createBinaanResident($this->building, 'Luar Kampus', 'islam', '2026', 'local_non_kipk', true);

    // Leave 1 (Pulkam on Oct 7, submitted without optional tujuan_alamat)
    $this->travelTo(Carbon::parse('2026-10-06 10:00:00', 'Asia/Jakarta')->utc());
    $this->actingAs($leaveStudent->user)->post(route('andalas.perizinan.store'), [
        'jenis' => 'pulkam',
        'tanggal_mulai' => '2026-10-07',
        'tanggal_kembali' => '2026-10-07',
        'alasan' => 'Pulang ke rumah orang tua',
    ])->assertSessionHasNoErrors();

    // After Leave 1 ends (Oct 8), student can submit Leave 2 (Kegiatan on Oct 8) without uploading optional GPS proofs
    $this->travelTo(Carbon::parse('2026-10-08 04:00:00', 'Asia/Jakarta')->utc());
    $this->actingAs($leaveStudent->user)->post(route('andalas.perizinan.store'), [
        'jenis' => 'kegiatan',
        'tanggal_mulai' => '2026-10-08',
        'tanggal_kembali' => '2026-10-08',
        'alasan' => 'Mengikuti lomba nasional',
    ])->assertSessionHasNoErrors();

    // Run 8 Sholat Subuh sessions across Oct 1..8 (05:00 WIB)
    $recorder = app(RecordAttendanceAttempt::class);
    foreach (range(1, 8) as $day) {
        $sessionData = createDailySession(
            $this->building,
            $this->facilitator,
            sprintf('2026-10-%02d 05:00:00', $day),
        );

        // Non-Muslim & non-binaan must NOT be in Muslim session roster
        expect($sessionData['session']->participants()->where('mahasiswa_id', $nonMuslimStudent->id)->exists())->toBeFalse()
            ->and($sessionData['session']->participants()->where('mahasiswa_id', $seniorNonBinaan->id)->exists())->toBeFalse()
            ->and($sessionData['session']->participants()->where('mahasiswa_id', $externalNonBinaan->id)->exists())->toBeFalse();

        // Reward student scans every day (8/8 -> Reward)
        expect($recorder->handle($sessionData['session'], $rewardStudent, $sessionData['token'], -0.9145, 100.4600, 5)->rejection_reason)->toBeNull();

        // Leave student scans days 1..6; days 7 & 8 covered by P & I -> 0 Alfa, Bebas Iqob
        if ($day <= 6) {
            expect($recorder->handle($sessionData['session'], $leaveStudent, $sessionData['token'], -0.9145, 100.4600, 5)->rejection_reason)->toBeNull();
        }

        // Boundary student scans days 1..2, misses 6 days -> 6 Alfa -> Bebas Iqob (iqob is > 6)
        if ($day <= 2) {
            expect($recorder->handle($sessionData['session'], $boundaryStudent, $sessionData['token'], -0.9145, 100.4600, 5)->rejection_reason)->toBeNull();
        }

        // Iqob student scans day 1 only, misses 7 days -> 7 Alfa (> 6) -> Menerima Iqob (red)
        if ($day === 1) {
            expect($recorder->handle($sessionData['session'], $iqobStudent, $sessionData['token'], -0.9145, 100.4600, 5)->rejection_reason)->toBeNull();
        }

        // Non-Muslim attempting to scan Muslim QR is rejected
        if ($day === 1) {
            expect($recorder->handle($sessionData['session'], $nonMuslimStudent, $sessionData['token'], -0.9145, 100.4600, 5)->rejection_reason)
                ->toBe(AttendanceRejectionReason::Ineligible);
        }
    }

    // Move to end of October 2026
    $this->travelTo(Carbon::parse('2026-10-31 20:00:00', 'Asia/Jakarta')->utc());

    // Facilitator monthly recap
    $response = $this->actingAs($this->facilitator)
        ->getJson(route('andalas.absensi.rekap.show', ['month' => '2026-10']))
        ->assertOk()
        ->assertJsonPath('muslim.summary.total_students', 4)
        ->assertJsonPath('muslim.summary.reward_count', 1)
        ->assertJsonPath('muslim.summary.bebas_iqob_count', 2)
        ->assertJsonPath('muslim.summary.dapat_iqob_count', 1);

    $rowsByName = collect($response->json('muslim.rows'))->keyBy('nama');
    expect($rowsByName['Ahmad Reward']['hadir'])->toBe(8)
        ->and($rowsByName['Ahmad Reward']['alfa'])->toBe(0)
        ->and($rowsByName['Ahmad Reward']['status_key'])->toBe('reward')
        ->and($rowsByName['Ahmad Reward']['badge_color'])->toBe('green');

    expect($rowsByName['Budi Izin']['hadir'])->toBe(6)
        ->and($rowsByName['Budi Izin']['alfa'])->toBe(0)
        ->and($rowsByName['Budi Izin']['pulkam'])->toBe(1)
        ->and($rowsByName['Budi Izin']['izin'])->toBe(1)
        ->and($rowsByName['Budi Izin']['pulkam_izin'])->toBe(2)
        ->and($rowsByName['Budi Izin']['days'][7])->toBe('P')
        ->and($rowsByName['Budi Izin']['days'][8])->toBe('I')
        ->and($rowsByName['Budi Izin']['status_key'])->toBe('bebas_iqob');

    expect($rowsByName['Candra Batas Enam']['alfa'])->toBe(6)
        ->and($rowsByName['Candra Batas Enam']['status_key'])->toBe('bebas_iqob');

    expect($rowsByName['Dedi Iqob']['alfa'])->toBe(7)
        ->and($rowsByName['Dedi Iqob']['status_key'])->toBe('dapat_iqob')
        ->and($rowsByName['Dedi Iqob']['badge_color'])->toBe('red');

    // Individual student personal recap (Reward & Iqob)
    $this->actingAs($rewardStudent->user)
        ->getJson(route('andalas.absensi.rekap.show', ['month' => '2026-10']))
        ->assertOk()
        ->assertJsonPath('mode', 'muslim')
        ->assertJsonPath('summary.status_key', 'reward')
        ->assertJsonPath('summary.hadir', 8);

    $this->actingAs($iqobStudent->user)
        ->getJson(route('andalas.absensi.rekap.show', ['month' => '2026-10']))
        ->assertOk()
        ->assertJsonPath('summary.status_key', 'dapat_iqob')
        ->assertJsonPath('summary.alfa', 7);

    // Non-binaan senior cannot access recap or attendance page
    $this->actingAs($seniorNonBinaan->user)
        ->getJson(route('andalas.absensi.rekap.show', ['month' => '2026-10']))
        ->assertForbidden();

    // Foreign facilitator cannot view this building's recap
    $this->actingAs($this->otherFacilitator)
        ->getJson(route('andalas.absensi.rekap.show', ['month' => '2026-10', 'gedung_id' => $this->building->id]))
        ->assertForbidden();
});

it('keeps Non-Muslim worship attendance open every day for 1x weekly submission, requires selfie and summary, and flags Alfa > 1 as Menerima Iqob', function () {
    $goodNonMuslim = createBinaanResident($this->building, 'Josya Hadir', 'kristen');
    $iqobNonMuslim = createBinaanResident($this->building, 'Agustinus Iqob', 'katolik');
    $muslimStudent = createBinaanResident($this->building, 'Hasan Muslim', 'islam');
    $seniorNonMuslim = createBinaanResident($this->building, 'Senior Nonis', 'kristen', '2024');

    // Saturday Oct 3, 2026 (Week 1) -> OPEN
    $this->travelTo(Carbon::parse('2026-10-03 18:30:00', 'Asia/Jakarta')->utc());

    // Muslim student rejected
    $this->actingAs($muslimStudent->user)->post(route('andalas.absensi.non-muslim.store'), [
        'selfie' => UploadedFile::fake()->image('selfie.jpg'),
        'ringkasan_ibadah' => 'Mencoba submit jalur non muslim.',
    ])->assertSessionHasErrors('selfie');

    // Senior non-binaan Non-Muslim rejected
    $this->actingAs($seniorNonMuslim->user)->post(route('andalas.absensi.non-muslim.store'), [
        'selfie' => UploadedFile::fake()->image('selfie.jpg'),
        'ringkasan_ibadah' => 'Mahasiswa senior non binaan.',
    ])->assertSessionHasErrors('selfie');

    // Good Non-Muslim submits Week 1 on Saturday
    $this->actingAs($goodNonMuslim->user)->post(route('andalas.absensi.non-muslim.store'), [
        'selfie' => UploadedFile::fake()->image('week1.jpg'),
        'worship_time' => '18:00',
        'ringkasan_ibadah' => 'Ibadah pemuda Sabtu malam di Gereja HKBP Padang.',
    ])->assertSessionHasNoErrors();

    $record = NonMuslimWorshipAttendance::firstOrFail();
    Storage::disk('local')->assertExists($record->selfie_path);

    // Duplicate submission on Sunday of the SAME week (Oct 4) rejected
    $this->travelTo(Carbon::parse('2026-10-04 10:00:00', 'Asia/Jakarta')->utc());
    $this->actingAs($goodNonMuslim->user)->post(route('andalas.absensi.non-muslim.store'), [
        'selfie' => UploadedFile::fake()->image('dup.jpg'),
        'ringkasan_ibadah' => 'Coba submit ulang di hari Minggu yang sama.',
    ])->assertSessionHasErrors('selfie');

    // Selfie access control: owner & building facilitator allowed; foreign student & foreign facilitator forbidden
    $this->actingAs($goodNonMuslim->user)->get(route('andalas.absensi.non-muslim.selfie', $record))->assertOk();
    $this->actingAs($this->facilitator)->get(route('andalas.absensi.non-muslim.selfie', $record))->assertOk();
    $this->actingAs($iqobNonMuslim->user)->get(route('andalas.absensi.non-muslim.selfie', $record))->assertForbidden();
    $this->actingAs($this->otherFacilitator)->get(route('andalas.absensi.non-muslim.selfie', $record))->assertForbidden();

    // Weekday submission on Wednesday Oct 7, 2026 (Week 2) -> ALLOWED (open every day, 1x per week)
    $this->travelTo(Carbon::parse('2026-10-07 10:00:00', 'Asia/Jakarta')->utc());
    $this->actingAs($goodNonMuslim->user)->post(route('andalas.absensi.non-muslim.store'), [
        'selfie' => UploadedFile::fake()->image('gereja.jpg'),
        'ringkasan_ibadah' => 'Ibadah tengah minggu di gereja bersama persekutuan.',
    ])->assertSessionHasNoErrors();

    // Duplicate submission on Sunday Oct 11 of the SAME Mon-Sun week rejected
    $this->travelTo(Carbon::parse('2026-10-11 10:00:00', 'Asia/Jakarta')->utc());
    $this->actingAs($goodNonMuslim->user)->post(route('andalas.absensi.non-muslim.store'), [
        'selfie' => UploadedFile::fake()->image('dup-week2.jpg'),
        'ringkasan_ibadah' => 'Coba kirim kedua di minggu yang sama.',
    ])->assertSessionHasErrors('selfie');

    // Good Non-Muslim also submits Week 3 (Oct 18), misses Week 4 (Oct 25) -> 3 H, 1 A -> Bebas Iqob
    $this->travelTo(Carbon::parse('2026-10-18 10:00:00', 'Asia/Jakarta')->utc());
    $this->actingAs($goodNonMuslim->user)->post(route('andalas.absensi.non-muslim.store'), [
        'selfie' => UploadedFile::fake()->image('ibadah.jpg'),
        'ringkasan_ibadah' => 'Ibadah Minggu pagi dan persekutuan jemaat.',
    ])->assertSessionHasNoErrors();

    // Iqob Non-Muslim submits Week 1 & Week 2 only, misses Week 3 & Week 4 -> 2 H, 2 A (> 1) -> Menerima Iqob
    foreach (['2026-10-04 09:30:00', '2026-10-11 09:30:00'] as $dt) {
        $this->travelTo(Carbon::parse($dt, 'Asia/Jakarta')->utc());
        $this->actingAs($iqobNonMuslim->user)->post(route('andalas.absensi.non-muslim.store'), [
            'selfie' => UploadedFile::fake()->image('misa.jpg'),
            'ringkasan_ibadah' => 'Misa Minggu pagi di Gereja Katedral.',
        ])->assertSessionHasNoErrors();
    }

    // Evaluate end of October 2026 (Oct 30 WIB; all 4 Sundays of Oct: 4, 11, 18, 25 have elapsed)
    $this->travelTo(Carbon::parse('2026-10-30 10:00:00', 'Asia/Jakarta')->utc());

    $recap = $this->actingAs($this->facilitator)
        ->getJson(route('andalas.absensi.rekap.show', ['month' => '2026-10']))
        ->assertOk()
        ->assertJsonPath('non_muslim.summary.total_students', 2)
        ->assertJsonPath('non_muslim.summary.bebas_iqob_count', 1)
        ->assertJsonPath('non_muslim.summary.dapat_iqob_count', 1);

    $nmRows = collect($recap->json('non_muslim.rows'))->keyBy('nama');
    expect($nmRows['Josya Hadir']['hadir'])->toBe(3)
        ->and($nmRows['Josya Hadir']['alfa'])->toBe(1)
        ->and($nmRows['Josya Hadir']['status_key'])->toBe('bebas_iqob');

    expect($nmRows['Agustinus Iqob']['hadir'])->toBe(2)
        ->and($nmRows['Agustinus Iqob']['alfa'])->toBe(2)
        ->and($nmRows['Agustinus Iqob']['status_key'])->toBe('dapat_iqob')
        ->and($nmRows['Agustinus Iqob']['badge_color'])->toBe('red');

    // Non-Muslim student Inertia page shows non_muslim monthly recap
    $this->actingAs($iqobNonMuslim->user)
        ->get('/mahasiswa/absensi')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initialUser.is_non_muslim', true)
            ->where('monthly_recap.mode', 'non_muslim')
            ->where('monthly_recap.summary.alfa', 2)
            ->where('monthly_recap.summary.status_key', 'dapat_iqob'));

    // Facilitator manual correction updates Non-Muslim status with audit trail
    $this->actingAs($this->otherFacilitator)->put(route('andalas.absensi.non-muslim.correct'), [
        'mahasiswa_id' => $iqobNonMuslim->id,
        'weekend_sunday' => '2026-10-18',
        'is_present' => true,
        'reason' => 'Lintas gedung tidak boleh',
    ])->assertForbidden();

    $this->actingAs($this->facilitator)->put(route('andalas.absensi.non-muslim.correct'), [
        'mahasiswa_id' => $iqobNonMuslim->id,
        'weekend_sunday' => '2026-10-18',
        'is_present' => true,
        'reason' => 'Sudah melapor langsung dengan bukti foto saat gangguan sinyal',
    ])->assertSessionHasNoErrors();

    expect(AuditLog::where('event', 'attendance.non_muslim.corrected')->count())->toBe(1);

    $this->actingAs($iqobNonMuslim->user)
        ->getJson(route('andalas.absensi.rekap.show', ['month' => '2026-10']))
        ->assertOk()
        ->assertJsonPath('summary.hadir', 3)
        ->assertJsonPath('summary.alfa', 1)
        ->assertJsonPath('summary.status_key', 'bebas_iqob');
});

it('allows building facilitator to update binaan religion and export monthly Excel recap', function () {
    $student = createBinaanResident($this->building, 'Rygat Binaan', 'islam');
    $this->travelTo(Carbon::parse('2026-10-17 10:00:00', 'Asia/Jakarta')->utc());

    // Foreign facilitator cannot update religion
    $this->actingAs($this->otherFacilitator)
        ->patch(route('andalas.absensi.binaan.agama', $student), ['agama' => 'kristen'])
        ->assertForbidden();

    // Assigned facilitator updates religion with audit log
    $this->actingAs($this->facilitator)
        ->patch(route('andalas.absensi.binaan.agama', $student), ['agama' => 'kristen'])
        ->assertSessionHasNoErrors();

    expect($student->fresh()->agama)->toBe('kristen')
        ->and(AuditLog::where('event', 'student.religion.updated')->count())->toBe(1);

    // Export Excel recap
    $response = $this->actingAs($this->facilitator)
        ->get(route('andalas.absensi.rekap.export', ['month' => '2026-10']))
        ->assertOk();

    expect($response->headers->get('content-type'))
        ->toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    $tmp = tempnam(sys_get_temp_dir(), 'recap_').'.xlsx';
    file_put_contents($tmp, $response->streamedContent());
    try {
        $spreadsheet = IOFactory::load($tmp);
        expect($spreadsheet->getSheetNames())->toBe(['Rekap Oktober 2026', 'Ibadah Non-Muslim']);
        $sheetText = json_encode($spreadsheet->getSheet(0)->toArray());
        expect($sheetText)->toContain('Rygat Binaan')
            ->and($sheetText)->toContain('REKAP ABSENSI IBADAH MAHASISWA BINAAN NON-MUSLIM');
    } finally {
        @unlink($tmp);
    }

    // Foreign facilitator & students cannot download building Excel export
    $this->actingAs($this->otherFacilitator)
        ->get(route('andalas.absensi.rekap.export', ['month' => '2026-10', 'gedung_id' => $this->building->id]))
        ->assertForbidden();
    $this->actingAs($student->user)
        ->get(route('andalas.absensi.rekap.export', ['month' => '2026-10']))
        ->assertForbidden();
});
