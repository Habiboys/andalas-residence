<?php

use App\Actions\Attendance\OpenAttendanceSession;
use App\Actions\Attendance\RecordAttendanceAttempt;
use App\Enums\KondisiAset;
use App\Enums\LaporanKerusakanStatus;
use App\Enums\StatusIzinPulang;
use App\Models\Aset;
use App\Models\DamageReportComplaint;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\JenisKegiatan;
use App\Models\Kamar;
use App\Models\Kegiatan;
use App\Models\Lantai;
use App\Models\LaporanKerusakan;
use App\Models\MahasiswaProfil;
use App\Models\NonMuslimWorshipAttendance;
use App\Models\PenempatanKamar;
use App\Models\PengajuanIzinPulang;
use App\Models\PenilaianTeknisi;
use App\Models\Periode;
use App\Models\User;
use App\Services\AttendanceStatusResolver;
use App\Services\DamageReportRevision;
use App\Services\DamageReportWorkflow;
use App\Services\MonthlyLeaveAllowance;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;

function makeBinaanSetup(string $agama = 'islam'): array
{
    Periode::where('status', 'aktif')->update(['status' => 'nonaktif']);
    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'status' => 'aktif',
    ]);
    $building = Gedung::create([
        'kode_gedung' => 'A',
        'nama_gedung' => 'RPX',
        'gender_peruntukan' => 'laki-laki',
        'alamat' => 'Limau Manis',
    ]);
    $floor = Lantai::create([
        'gedung_id' => $building->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
    ]);
    $room = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.05',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'tarif_per_periode' => 2500000,
        'status' => 'terisi_sebagian',
    ]);
    $studentUser = User::factory()->student()->create([
        'status' => 'aktif',
        'no_hp' => '081234567890',
        'client_profile_category' => 'local_non_kipk',
    ])->assignRole('mahasiswa');
    $student = MahasiswaProfil::create([
        'user_id' => $studentUser->id,
        'barcode_code' => 'BC-'.Str::upper(Str::random(12)),
        'status_huni' => 'aktif',
        'angkatan' => '2026',
        'agama' => $agama,
        'is_external_campus' => false,
        'tanggal_masuk' => '2026-08-10',
    ]);
    PenempatanKamar::create([
        'mahasiswa_id' => $student->id,
        'kamar_id' => $room->id,
        'periode_id' => $period->id,
        'tanggal_mulai' => '2026-08-10',
        'status' => 'aktif',
    ]);
    $facilitator = User::factory()->create(['status' => 'aktif'])->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $facilitator->id, 'gedung_id' => $building->id]);

    return compact('building', 'floor', 'room', 'period', 'studentUser', 'student', 'facilitator');
}

it('lets a student cancel a sedang_izin leave before arrival proof, restores monthly quota, excludes it from attendance, and blocks cancel after arrival proof', function () {
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);
    $this->travelTo(Carbon::parse('2026-12-10 08:00:00', 'Asia/Jakarta')->utc());

    $ctx = makeBinaanSetup();
    $otherUser = User::factory()->student()->create(['status' => 'aktif'])->assignRole('mahasiswa');

    // Submit 4-day leave (Dec 11 - Dec 14)
    $this->actingAs($ctx['studentUser'])
        ->post(route('andalas.perizinan.store'), [
            'jenis' => 'pulkam',
            'tanggal_mulai' => '2026-12-11',
            'tanggal_kembali' => '2026-12-14',
            'alasan' => 'Pulang kampung keluarga',
            'tujuan_alamat' => 'Bukittinggi',
        ])
        ->assertSessionHasNoErrors();

    $leave = PengajuanIzinPulang::firstOrFail();
    expect($leave->status)->toBe(StatusIzinPulang::SedangIzin)
        ->and(app(MonthlyLeaveAllowance::class)->usedDaysForStudents([$ctx['student']->id])[$ctx['student']->id])->toBe(4);

    // Foreign user cannot cancel
    $this->actingAs($otherUser)
        ->post(route('andalas.perizinan.cancel', $leave))
        ->assertForbidden();

    // Owner cancels while sedang_izin
    $this->actingAs($ctx['studentUser'])
        ->post(route('andalas.perizinan.cancel', $leave))
        ->assertSessionHasNoErrors();

    expect($leave->fresh()->status)->toBe(StatusIzinPulang::Dibatalkan)
        ->and(app(MonthlyLeaveAllowance::class)->usedDaysForStudents([$ctx['student']->id])[$ctx['student']->id])->toBe(0);

    // Student can immediately submit a new 5-day leave (quota restored)
    $this->actingAs($ctx['studentUser'])
        ->post(route('andalas.perizinan.store'), [
            'jenis' => 'kegiatan',
            'tanggal_mulai' => '2026-12-12',
            'tanggal_kembali' => '2026-12-16',
            'alasan' => 'Lomba nasional',
            'tujuan_alamat' => 'Padang Panjang',
        ])
        ->assertSessionHasNoErrors();

    $secondLeave = PengajuanIzinPulang::whereKeyNot($leave->id)->firstOrFail();
    expect(app(MonthlyLeaveAllowance::class)->usedDaysForStudents([$ctx['student']->id])[$ctx['student']->id])->toBe(5);

    // Upload arrival proof transitions to sudah_sampai -> cancellation must now be blocked
    $this->actingAs($ctx['studentUser'])
        ->post(route('andalas.perizinan.proof', ['perizinan' => $secondLeave->id, 'kind' => 'sampai']), [
            'foto' => UploadedFile::fake()->image('sampai.jpg'),
            'latitude' => -0.4631,
            'longitude' => 100.3991,
            'accuracy' => 15,
        ])
        ->assertSessionHasNoErrors();

    expect($secondLeave->fresh()->status)->toBe(StatusIzinPulang::SudahSampai);

    $this->actingAs($ctx['studentUser'])
        ->post(route('andalas.perizinan.cancel', $secondLeave))
        ->assertSessionHasErrors('status');
});

it('keeps H-0 morning attendance as hadir, allows H-0 evening arrival proof before H+1 start date, and marks H+1 as Pulkam while exposing quota and room in leave payload', function () {
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);
    $h0Start = Carbon::parse('2026-12-15 05:15:00', 'Asia/Jakarta')->utc();
    $this->travelTo($h0Start);

    $ctx = makeBinaanSetup();
    $typeId = JenisKegiatan::where('nama', 'Sholat Subuh')->value('id');

    // H-0 morning Sholat Subuh -> Student scans & attends (hadir)
    $activityH0 = Kegiatan::create([
        'gedung_id' => $ctx['building']->id,
        'jenis_kegiatan_id' => $typeId,
        'judul' => 'Sholat Subuh',
        'tanggal_mulai' => $h0Start,
        'tanggal_selesai' => $h0Start->copy()->addMinutes(20),
        'dibuat_oleh' => $ctx['facilitator']->id,
    ]);
    $openedH0 = app(OpenAttendanceSession::class)->handle(
        $activityH0,
        $ctx['facilitator'],
        $activityH0->tanggal_selesai,
        -0.9145,
        100.4600,
        100,
        50,
        5,
    );
    app(RecordAttendanceAttempt::class)->handle($openedH0['session'], $ctx['student'], $openedH0['token'], -0.9145, 100.4600, 10);

    // Student submits leave starting H+1 (2026-12-16 to 2026-12-18 = 3 days)
    $this->actingAs($ctx['studentUser'])
        ->post(route('andalas.perizinan.store'), [
            'jenis' => 'pulkam',
            'tanggal_mulai' => '2026-12-16',
            'tanggal_kembali' => '2026-12-18',
            'alasan' => 'Pulang kampung',
            'tujuan_alamat' => 'Bukittinggi',
        ])
        ->assertSessionHasNoErrors();

    $leave = PengajuanIzinPulang::firstOrFail();

    // Student arrives home on H-0 evening (2026-12-15 21:00 WIB) -> upload arrival proof BEFORE tanggal_mulai succeeds!
    $this->travelTo(Carbon::parse('2026-12-15 21:00:00', 'Asia/Jakarta')->utc());
    $this->actingAs($ctx['studentUser'])
        ->post(route('andalas.perizinan.proof', ['perizinan' => $leave->id, 'kind' => 'sampai']), [
            'foto' => UploadedFile::fake()->image('sampai-rumah.jpg'),
            'latitude' => -0.3055,
            'longitude' => 100.3692,
            'accuracy' => 12,
        ])
        ->assertSessionHasNoErrors();

    expect($leave->fresh()->status)->toBe(StatusIzinPulang::SudahSampai);

    // H-0 morning session MUST still resolve as hadir!
    $h0Row = app(AttendanceStatusResolver::class)->forSession($openedH0['session'])->firstWhere('id', $ctx['student']->id);
    expect($h0Row['attendance_status'])->toBe('hadir');

    // H+1 morning session (2026-12-16) resolves as izin/pulkam (exempted)!
    $h1Time = Carbon::parse('2026-12-16 05:15:00', 'Asia/Jakarta')->utc();
    $this->travelTo($h1Time);
    $activityH1 = Kegiatan::create([
        'gedung_id' => $ctx['building']->id,
        'jenis_kegiatan_id' => $typeId,
        'judul' => 'Sholat Subuh',
        'tanggal_mulai' => $h1Time,
        'tanggal_selesai' => $h1Time->copy()->addMinutes(20),
        'dibuat_oleh' => $ctx['facilitator']->id,
    ]);
    $openedH1 = app(OpenAttendanceSession::class)->handle(
        $activityH1,
        $ctx['facilitator'],
        $activityH1->tanggal_selesai,
        -0.9145,
        100.4600,
        100,
        50,
        5,
    );
    $h1Row = app(AttendanceStatusResolver::class)->forSession($openedH1['session'])->firstWhere('id', $ctx['student']->id);
    expect($h1Row['attendance_status'])->toBe('izin')
        ->and($h1Row['leave_jenis'])->toBe('pulkam');

    // Payload exposes monthly quota used & room number for both student and facilitator
    $this->actingAs($ctx['studentUser'])
        ->get(route('mahasiswa.perizinan'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('student_used_days', 3)
            ->where('perizinan.0.kuota_terpakai_bulan_ini', 3)
        );

    $this->actingAs($ctx['facilitator'])
        ->get(route('fasilitator.perizinan'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('perizinan.0.kuota_terpakai_bulan_ini', 3)
            ->where('perizinan.0.kamar_nomor', '1A.05')
        );
});

it('merges rework complaints into an existing open room damage report instead of creating duplicate open tickets', function () {
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);

    $ctx = makeBinaanSetup();
    $technician = User::factory()->create(['status' => 'aktif'])->assignRole('teknisi');
    $asset = Aset::create([
        'kamar_id' => $ctx['room']->id,
        'kode_inventaris' => 'AST-MERGE-01',
        'nama_aset' => 'Lampu Kamar Mandi',
        'kategori' => 'Listrik',
        'jumlah' => 1,
        'kondisi' => KondisiAset::RusakRingan,
        'nilai_aset' => 75000,
    ]);

    // Ticket 1: created, claimed, and completed
    $completedTicket = app(DamageReportRevision::class)->submit($ctx['studentUser'], [
        ['description' => 'Lampu kamar mandi mati', 'aset_id' => $asset->id, 'location_label' => 'Plafon kamar mandi'],
    ]);
    app(DamageReportWorkflow::class)->claim($completedTicket, $technician);
    app(DamageReportRevision::class)->completeItem($completedTicket->items()->sole(), $technician, 'Bohlam diganti baru', [], true);
    expect($completedTicket->fresh()->status)->toBe(LaporanKerusakanStatus::Selesai);

    // Ticket 2: a NEW open ticket already exists in the SAME room 1A.05
    $openRoomTicket = app(DamageReportRevision::class)->submit($ctx['studentUser'], [
        ['description' => 'Keramik kamar pecah', 'location_label' => 'Kamar 1A.05'],
    ]);
    expect($openRoomTicket->status)->toBe(LaporanKerusakanStatus::MenungguTriage);

    // Resident submits rework complaint on completed Ticket 1 -> MUST merge into Ticket 2, NOT create Ticket 3!
    $this->actingAs($ctx['studentUser'])
        ->post(route('damage-reports.complain', $completedTicket), [
            'reason' => 'Lampu kamar mandi sekarang padam lagi',
            'request_rework' => true,
            'request_key' => (string) Str::uuid(),
        ])
        ->assertSessionHasNoErrors();

    $openTicketsInRoom = LaporanKerusakan::where('kamar_id', $ctx['room']->id)
        ->whereIn('status', [
            LaporanKerusakanStatus::MenungguTriage,
            LaporanKerusakanStatus::Didisposisikan,
            LaporanKerusakanStatus::SedangDikerjakan,
        ])
        ->get();

    expect($openTicketsInRoom)->toHaveCount(1)
        ->and($openTicketsInRoom->first()->id)->toBe($openRoomTicket->id)
        ->and($openRoomTicket->items()->count())->toBe(2)
        ->and($openRoomTicket->items()->where('is_new', true)->where('description', 'like', '[Perbaikan Ulang]%')->exists())->toBeTrue();

    $complaint = DamageReportComplaint::firstOrFail();
    expect($complaint->rework_report_id)->toBe($openRoomTicket->id);
});

it('allows residents to rate a completed damage repair independently without creating a complaint or rework and blocks duplicate ratings', function () {
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);

    $ctx = makeBinaanSetup();
    $technician = User::factory()->create(['status' => 'aktif'])->assignRole('teknisi');

    $report = app(DamageReportRevision::class)->submit($ctx['studentUser'], [
        ['description' => 'Air keran menetes', 'location_label' => 'Kamar mandi'],
    ]);
    app(DamageReportWorkflow::class)->claim($report, $technician);

    // Cannot rate before report is completed
    $this->actingAs($ctx['studentUser'])
        ->post(route('damage-reports.rate', $report), ['rating' => 5])
        ->assertForbidden();

    // Complete repair
    app(DamageReportRevision::class)->completeItem($report->items()->sole(), $technician, 'Keran diperbaiki', [], true);

    // Standalone rating succeeds with zero complaints and zero rework created
    $this->actingAs($ctx['studentUser'])
        ->post(route('damage-reports.rate', $report), [
            'rating' => 5,
            'catatan' => 'Teknisi sangat ramah dan cepat.',
        ])
        ->assertSessionHasNoErrors();

    expect(PenilaianTeknisi::where('laporan_kerusakan_id', $report->id)->where('status', 'final')->exists())->toBeTrue()
        ->and(DamageReportComplaint::count())->toBe(0)
        ->and(LaporanKerusakan::count())->toBe(1);

    // Duplicate rating rejected
    $this->actingAs($ctx['studentUser'])
        ->post(route('damage-reports.rate', $report), ['rating' => 4])
        ->assertSessionHasErrors('rating');
});

it('lets Non-Muslim binaan submit worship attendance on any weekday (1x per calendar week)', function () {
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);

    $ctx = makeBinaanSetup('kristen');

    // Tuesday Dec 15, 2026 WIB -> Open!
    $this->travelTo(Carbon::parse('2026-12-15 11:00:00', 'Asia/Jakarta')->utc());
    $this->actingAs($ctx['studentUser'])
        ->post(route('andalas.absensi.non-muslim.store'), [
            'selfie' => UploadedFile::fake()->image('ibadah-selasa.jpg'),
            'ringkasan_ibadah' => 'Ibadah persekutuan mahasiswa di gereja.',
        ])
        ->assertSessionHasNoErrors();

    expect(NonMuslimWorshipAttendance::count())->toBe(1);

    // Thursday Dec 17, 2026 (same Mon-Sun week) -> Rejected (already submitted once this week)
    $this->travelTo(Carbon::parse('2026-12-17 15:00:00', 'Asia/Jakarta')->utc());
    $this->actingAs($ctx['studentUser'])
        ->post(route('andalas.absensi.non-muslim.store'), [
            'selfie' => UploadedFile::fake()->image('ibadah-kamis.jpg'),
            'ringkasan_ibadah' => 'Coba kirim kedua di minggu yang sama.',
        ])
        ->assertSessionHasErrors('selfie');

    // Next Monday Dec 21, 2026 (next week) -> Allowed!
    $this->travelTo(Carbon::parse('2026-12-21 09:00:00', 'Asia/Jakarta')->utc());
    $this->actingAs($ctx['studentUser'])
        ->post(route('andalas.absensi.non-muslim.store'), [
            'selfie' => UploadedFile::fake()->image('ibadah-senin.jpg'),
            'ringkasan_ibadah' => 'Ibadah pagi minggu berikutnya di tempat ibadah.',
        ])
        ->assertSessionHasNoErrors();

    expect(NonMuslimWorshipAttendance::count())->toBe(2);
});
