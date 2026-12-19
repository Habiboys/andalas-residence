<?php

use App\Models\CheckoutRequest;
use App\Models\City;
use App\Models\Departemen;
use App\Models\Faculty;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\LegacyResident;
use App\Models\MahasiswaProfil;
use App\Models\PendingRoomPlacement;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\Province;
use App\Models\User;
use App\Notifications\ResidenceWorkflowNotification;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->seed(RolePermissionSeeder::class);
    Notification::fake();
});

function makeBuildingRoom(string $code, string $name, string $roomNumber, int $capacity = 2): array
{
    $building = Gedung::firstOrCreate(['kode_gedung' => $code], ['nama_gedung' => $name]);
    $floor = Lantai::firstOrCreate(['gedung_id' => $building->id, 'nomor_lantai' => 1], ['nama_lantai' => 'Lantai 1']);
    $room = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => $roomNumber,
        'kapasitas' => $capacity,
        'status' => 'kosong',
    ]);

    return compact('building', 'floor', 'room');
}

it('scopes fasilitator Data Penghuni page and Excel export strictly to assigned buildings', function () {
    ['building' => $buildingA, 'room' => $roomA] = makeBuildingRoom('A', '(A) RPX', '1A.01');
    ['building' => $buildingB, 'room' => $roomB] = makeBuildingRoom('B', '(B) Rusunawa', '1B.01');

    $fasA = User::factory()->create();
    $fasA->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasA->id, 'gedung_id' => $buildingA->id]);

    $uA = User::factory()->create(['nama' => 'Penghuni Gedung A', 'nim_nip' => '2611520001']);
    $uA->assignRole('mahasiswa');
    $pA = MahasiswaProfil::create(['user_id' => $uA->id, 'barcode_code' => 'BC-A1', 'status_huni' => 'aktif']);
    PenempatanKamar::create(['mahasiswa_id' => $pA->id, 'kamar_id' => $roomA->id, 'tanggal_mulai' => now()->toDateString(), 'status' => 'aktif']);

    $uB = User::factory()->create(['nama' => 'Penghuni Gedung B', 'nim_nip' => '2611520002']);
    $uB->assignRole('mahasiswa');
    $pB = MahasiswaProfil::create(['user_id' => $uB->id, 'barcode_code' => 'BC-B1', 'status_huni' => 'aktif']);
    PenempatanKamar::create(['mahasiswa_id' => $pB->id, 'kamar_id' => $roomB->id, 'tanggal_mulai' => now()->toDateString(), 'status' => 'aktif']);

    $this->actingAs($fasA)
        ->get('/fasilitator/mahasiswa')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('can_manage', false)
            ->where('scoped_building_only', true)
            ->has('mahasiswa', 1)
            ->where('mahasiswa.0.user.nama', 'Penghuni Gedung A')
        );

    $exportResponse = $this->actingAs($fasA)
        ->get(route('andalas.mahasiswa.export', ['gedung_id' => $buildingB->id]));
    $exportResponse->assertOk();
    expect($exportResponse->headers->get('content-type'))
        ->toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
});

it('provides year-by-year Riwayat Penghuni and Excel export to admin, superadmin, admin_layanan, and pimpinan', function () {
    ['building' => $buildingA, 'room' => $roomA] = makeBuildingRoom('A', '(A) RPX', '1A.02');
    $period2026 = Periode::create([
        'nama_periode' => '2026/2027',
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'status' => 'aktif',
    ]);

    $residentUser = User::factory()->create(['nama' => 'Alumni 2026', 'nim_nip' => '2611520010']);
    $residentUser->assignRole('mahasiswa');
    $profile = MahasiswaProfil::create(['user_id' => $residentUser->id, 'barcode_code' => 'BC-HIST', 'status_huni' => 'aktif']);
    PenempatanKamar::create([
        'mahasiswa_id' => $profile->id,
        'kamar_id' => $roomA->id,
        'periode_id' => $period2026->id,
        'tanggal_mulai' => '2026-08-10',
        'status' => 'aktif',
    ]);

    $pimpinan = User::factory()->create();
    $pimpinan->assignRole('pimpinan');
    LegacyResident::create([
        'nim' => '2111520099',
        'nama' => 'Alumni 2021',
        'angkatan' => 2021,
        'gedung_id' => $buildingA->id,
        'checked_out_at' => '2022-07-01',
        'recorded_by' => $pimpinan->id,
    ]);

    $this->actingAs($pimpinan)
        ->get('/pimpinan/riwayat-penghuni')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->has('records', 2)
            ->has('yearly_summary', 2)
        );

    $admin = User::factory()->create();
    $admin->assignRole('staff_admin');
    $this->actingAs($admin)->get('/admin/riwayat-penghuni')->assertOk();

    $adminLayanan = User::factory()->create();
    $adminLayanan->assignRole('admin_layanan');
    $this->actingAs($adminLayanan)->get('/admin_layanan/riwayat-penghuni')->assertOk();

    $exportResponse = $this->actingAs($pimpinan)->get(route('andalas.riwayat-penghuni.export'));
    $exportResponse->assertOk();
    expect($exportResponse->headers->get('content-type'))
        ->toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    // Mahasiswa cannot export
    $this->actingAs($residentUser)->get(route('andalas.riwayat-penghuni.export'))->assertForbidden();
});

it('auto-places a pre-system resident into the facilitator-assigned room right after completing housing profile', function () {
    ['building' => $buildingA, 'room' => $roomA] = makeBuildingRoom('A', '(A) RPX', '1A.09', 2);
    ['building' => $buildingB, 'room' => $roomB] = makeBuildingRoom('B', '(B) Rusunawa', '1B.09', 2);

    Periode::create([
        'nama_periode' => '2026/2027',
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'status' => 'aktif',
    ]);

    $fasA = User::factory()->create();
    $fasA->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasA->id, 'gedung_id' => $buildingA->id]);

    // Fasilitator cannot pre-place into another building
    $this->actingAs($fasA)
        ->post(route('andalas.pending-placements.store'), [
            'identifier' => '2411520123',
            'kamar_id' => $roomB->id,
        ])
        ->assertForbidden();

    // Fasilitator records pre-system resident by NIM
    $this->actingAs($fasA)
        ->post(route('andalas.pending-placements.store'), [
            'identifier' => '2411520123',
            'kamar_id' => $roomA->id,
            'catatan' => 'Penghuni lama belum masuk sistem',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $pending = PendingRoomPlacement::where('normalized_identifier', '2411520123')->sole();
    expect($pending->status)->toBe(PendingRoomPlacement::STATUS_WAITING);

    // Later, the student logs in / creates account and visits data-hunian -> sees banner
    $faculty = Faculty::create(['name' => 'FTI']);
    $dept = Departemen::create(['name' => 'SI', 'faculty_id' => $faculty->id]);
    $prodi = Prodi::create(['name' => 'Sistem Informasi', 'jenjang' => 'S1', 'departemen_id' => $dept->id]);
    $province = Province::create(['name' => 'Sumatera Barat']);
    $city = City::create(['name' => 'Kota Padang', 'province_id' => $province->id]);

    $studentUser = User::factory()->create([
        'nama' => 'Siti Penghuni Lama',
        'nim_nip' => '2411520123',
        'email' => '2411520123@student.unand.ac.id',
        'gender' => 'perempuan',
        'client_profile_category' => 'local_non_kipk',
    ]);
    $studentUser->assignRole('mahasiswa');
    $studentProfile = MahasiswaProfil::create([
        'user_id' => $studentUser->id,
        'barcode_code' => 'BC-OLD-01',
        'status_huni' => 'calon',
    ]);

    $this->actingAs($studentUser)
        ->get('/mahasiswa/data-hunian')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('pending_room_placement.kamar_nomor', '1A.09')
        );

    // Student saves housing profile -> automatically placed in Kamar 1A.09!
    $this->actingAs($studentUser)
        ->post(route('residence.housing-profile'), [
            'nama' => 'SITI PENGHUNI LAMA',
            'gender' => 'perempuan',
            'agama' => 'islam',
            'email_pribadi' => 'siti.lama@gmail.com',
            'no_hp' => '081234567890',
            'no_hp_orang_tua' => '081298765432',
            'prodi_id' => $prodi->id,
            'nik' => '1371010101040001',
            'city_id' => $city->id,
            'alamat' => 'Jl. Limau Manis No. 1',
        ])
        ->assertRedirect(route('mahasiswa.detail-kamar'))
        ->assertSessionHasNoErrors();

    expect($studentProfile->fresh()->status_huni)->toBe('aktif')
        ->and($pending->fresh()->status)->toBe(PendingRoomPlacement::STATUS_APPLIED)
        ->and($pending->fresh()->matched_user_id)->toBe($studentUser->id)
        ->and($roomA->fresh()->status)->toBe('terisi_sebagian');
    $this->assertDatabaseHas('penempatan_kamar', [
        'mahasiswa_id' => $studentProfile->id,
        'kamar_id' => $roomA->id,
        'status' => 'aktif',
    ]);
});

it('requires GO inspection when a sole occupant submits either Check-Out Sendiri or Check-Out Sekamar in A-H', function (string $scope) {
    ['building' => $buildingA, 'room' => $roomA] = makeBuildingRoom('A', '(A) RPX', '1A.55', 2);
    $roomA->update(['status' => 'terisi_sebagian']);

    $go = User::factory()->create();
    $go->assignRole('go');
    FasilitatorWilayah::create(['user_id' => $go->id, 'gedung_id' => $buildingA->id]);

    $soloUser = User::factory()->create(['nama' => 'Penghuni Tunggal']);
    $soloUser->assignRole('mahasiswa');
    $soloProfile = MahasiswaProfil::create([
        'user_id' => $soloUser->id,
        'barcode_code' => 'BC-SOLO-'.$scope,
        'status_huni' => 'aktif',
    ]);
    PenempatanKamar::create([
        'mahasiswa_id' => $soloProfile->id,
        'kamar_id' => $roomA->id,
        'tanggal_mulai' => now()->toDateString(),
        'status' => 'aktif',
    ]);

    $this->actingAs($soloUser)
        ->post(route('andalas.checkout.store'), ['scope' => $scope, 'alasan' => 'Keluar'])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $checkout = CheckoutRequest::where('mahasiswa_id', $soloProfile->id)->sole();
    $this->assertDatabaseHas('room_inspections', ['checkout_request_id' => $checkout->id]);
    Notification::assertSentTo($go, ResidenceWorkflowNotification::class);

    $this->actingAs($go)
        ->get('/go/checkout-inspection')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->has('checkout', 1)
            ->where('checkout.0.id', $checkout->id)
        );
})->with(['individual', 'room']);
