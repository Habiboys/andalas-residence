<?php

use App\Models\AttendanceSession;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\JenisKegiatan;
use App\Models\Kamar;
use App\Models\Kegiatan;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\PenempatanKamar;
use App\Models\PengajuanIzinPulang;
use App\Models\Periode;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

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

    $this->building = Gedung::create(['kode_gedung' => 'A', 'nama_gedung' => '(A) RPX']);
    $this->facilitator = User::factory()->create(['nama' => 'Uda Syauqi'])->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $this->facilitator->id, 'gedung_id' => $this->building->id]);

    $this->floor = Lantai::create(['gedung_id' => $this->building->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1']);
    $this->room = Kamar::create(['lantai_id' => $this->floor->id, 'nomor_kamar' => '1A.04', 'kapasitas' => 4, 'status' => 'terisi_sebagian']);

    $studentUser = User::factory()->student()->create(['nama' => 'Ahmad Binaan', 'client_profile_category' => 'local_non_kipk'])->assignRole('mahasiswa');
    $this->student = MahasiswaProfil::create([
        'user_id' => $studentUser->id,
        'barcode_code' => Str::random(24),
        'angkatan' => '2026',
        'agama' => 'islam',
        'status_huni' => 'aktif',
        'tanggal_masuk' => '2026-08-10',
    ]);
    PenempatanKamar::create([
        'mahasiswa_id' => $this->student->id,
        'kamar_id' => $this->room->id,
        'tanggal_mulai' => '2026-08-10',
        'status' => 'aktif',
    ]);
});

it('renders dedicated create activity page, saves manual map pin with optional lokasi, and accepts student scan without facilitator heartbeat', function () {
    $this->travelTo(Carbon::parse('2026-12-15 05:00:00', 'Asia/Jakarta')->utc());

    $this->actingAs($this->facilitator)
        ->get(route('fasilitator.jadwal-kegiatan.buat'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/buat-kegiatan')
            ->where('assigned_building.nama_gedung', '(A) RPX'));

    $typeId = JenisKegiatan::where('nama', 'Sholat Subuh')->value('id');
    $this->actingAs($this->facilitator)
        ->post(route('andalas.kegiatan.store'), [
            'jenis_kegiatan_id' => $typeId,
            'lokasi' => 'Masjid Nurul Ilmi',
            'duration_minutes' => 30,
            'radius_meters' => 50,
            'latitude' => -0.9175755,
            'longitude' => 100.4535479,
            'is_manual_location' => true,
        ])
        ->assertRedirect(route('fasilitator.jadwal-kegiatan'))
        ->assertSessionHas('activity_session_id');

    $activity = Kegiatan::firstOrFail();
    $session = AttendanceSession::firstOrFail();

    expect($activity->lokasi)->toBe('Masjid Nurul Ilmi')
        ->and($session->manual_location)->toBeTrue();

    // Advance 5 minutes (past 60s facilitator heartbeat window) -> manual pin still accepts student inside radius!
    $this->travel(5)->minutes();
    $this->actingAs($this->student->user)
        ->post(route('andalas.absensi.sesi.record', $session), [
            'token' => $session->qr_token,
            'latitude' => -0.9175755,
            'longitude' => 100.4535479,
            'accuracy_meters' => 10,
        ])
        ->assertSessionHas('toast.type', 'success');

    expect(session('attendance_attempt.rejection_reason'))->toBeNull();
    $this->assertDatabaseHas('activity_attendances', [
        'attendance_session_id' => $session->id,
        'mahasiswa_id' => $this->student->id,
    ]);
});

it('flashes clear Indonesian messages for expired QR and outside geofencing radius', function () {
    $this->travelTo(Carbon::parse('2026-12-15 05:00:00', 'Asia/Jakarta')->utc());

    $typeId = JenisKegiatan::where('nama', 'Sholat Subuh')->value('id');
    $this->actingAs($this->facilitator)->post(route('andalas.kegiatan.store'), [
        'jenis_kegiatan_id' => $typeId,
        'duration_minutes' => 15,
        'radius_meters' => 50,
        'latitude' => -0.9175755,
        'longitude' => 100.4535479,
        'is_manual_location' => true,
    ])->assertSessionHasNoErrors();

    $session = AttendanceSession::firstOrFail();

    // Outside radius -> "Anda tidak berada dalam lokasi absensi."
    $this->actingAs($this->student->user)
        ->post(route('andalas.absensi.sesi.record', $session), [
            'token' => $session->qr_token,
            'latitude' => -0.9000000,
            'longitude' => 100.4535479,
            'accuracy_meters' => 10,
        ])
        ->assertSessionHas('attendance_attempt.rejection_reason', 'outside_radius')
        ->assertSessionHas('attendance_attempt.radius_meters', 50)
        ->assertSessionHas('toast.message', 'Anda tidak berada dalam lokasi absensi.');

    // After QR expires -> "Absensi Sudah Selesai."
    $this->travel(16)->minutes();
    $this->actingAs($this->student->user)
        ->post(route('andalas.absensi.sesi.record', $session), [
            'token' => $session->qr_token,
            'latitude' => -0.9175755,
            'longitude' => 100.4535479,
            'accuracy_meters' => 10,
        ])
        ->assertSessionHas('attendance_attempt.rejection_reason', 'token_expired')
        ->assertSessionHas('toast.message', 'Absensi Sudah Selesai.');
});

it('reflects manual pulkam, izin, and sakit corrections in monthly recap without requiring correction reason', function () {
    $typeId = JenisKegiatan::where('nama', 'Sholat Subuh')->value('id');

    foreach ([1 => 'pulkam', 2 => 'izin', 3 => 'sakit'] as $day => $status) {
        $this->travelTo(Carbon::parse("2026-12-0{$day} 05:00:00", 'Asia/Jakarta')->utc());
        $this->actingAs($this->facilitator)->post(route('andalas.kegiatan.store'), [
            'jenis_kegiatan_id' => $typeId,
            'duration_minutes' => 15,
            'radius_meters' => 50,
            'latitude' => -0.9145,
            'longitude' => 100.46,
            'is_manual_location' => true,
        ])->assertSessionHasNoErrors();

        $session = AttendanceSession::latest('opens_at')->firstOrFail();
        $this->actingAs($this->facilitator)
            ->put(route('andalas.absensi.sesi.correct', [$session, $this->student]), ['status' => $status])
            ->assertSessionHasNoErrors();
    }

    $this->travelTo(Carbon::parse('2026-12-20 10:00:00', 'Asia/Jakarta')->utc());
    $recap = $this->actingAs($this->facilitator)
        ->getJson(route('andalas.absensi.rekap.show', ['month' => '2026-12']))
        ->assertOk()
        ->json('muslim.rows.0');

    expect($recap['days'][1])->toBe('P')
        ->and($recap['days'][2])->toBe('I')
        ->and($recap['days'][3])->toBe('S')
        ->and($recap['pulkam'])->toBe(1)
        ->and($recap['izin'])->toBe(1)
        ->and($recap['sakit'])->toBe(1)
        ->and($recap['alfa'])->toBe(0);
});

it('returns facilitator_name on perizinan, allows departure-day arrival proof upload, and enriches both dashboards', function () {
    $this->travelTo(Carbon::parse('2026-12-15 19:00:00', 'Asia/Jakarta')->utc());

    // Submit leave starting tomorrow (H+1 leaves dorm)
    $this->actingAs($this->student->user)->post(route('andalas.perizinan.store'), [
        'jenis' => 'pulkam',
        'tanggal_mulai' => '2026-12-16',
        'tanggal_kembali' => '2026-12-17',
        'alasan' => 'Pulang kampung akhir pekan',
        'tujuan_alamat' => 'Bukittinggi',
    ])->assertSessionHasNoErrors();

    $leave = PengajuanIzinPulang::firstOrFail();

    // Perizinan payload includes assigned facilitator_name ("Uda Syauqi")
    $this->actingAs($this->student->user)
        ->get('/mahasiswa/perizinan')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('perizinan.0.facilitator_name', 'Uda Syauqi')
            ->where('perizinan.0.status', 'sedang_izin'));

    // Resident dashboard shows active room + active leave needing arrival proof + monthly attendance
    $this->actingAs($this->student->user)
        ->get('/mahasiswa/dashboard')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('resident_dashboard.active_room.nomor_kamar', '1A.04')
            ->where('resident_dashboard.active_leave.needs_arrival_proof', true)
            ->where('resident_dashboard.monthly_attendance.mode', 'muslim'));

    // Student can upload arrival proof even on departure evening (H-0 before tanggal_mulai H+1)
    $this->actingAs($this->student->user)
        ->post(route('andalas.perizinan.proof', [$leave, 'sampai']), [
            'foto' => UploadedFile::fake()->image('sampai.jpg'),
            'latitude' => -0.3055,
            'longitude' => 100.3692,
            'accuracy' => 15,
        ])
        ->assertSessionHasNoErrors();

    expect($leave->fresh()->status->value)->toBe('sudah_sampai');

    // Facilitator dashboard returns enriched operational summary
    $this->actingAs($this->facilitator)
        ->get('/fasilitator/dashboard')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('assigned_building.nama_gedung', '(A) RPX')
            ->where('fasilitator_summary.binaan_aktif', 1)
            ->where('fasilitator_summary.izin_berjalan', 1));
});
