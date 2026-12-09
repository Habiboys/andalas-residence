<?php

use App\Enums\ResidenceRegistrationStatus;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\ResidenceRegistration;
use App\Models\Tagihan;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Inertia\Testing\AssertableInertia as Assert;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;

function batchTwoRoomFixture(): array
{
    $buildingA = Gedung::create([
        'kode_gedung' => 'B2A',
        'nama_gedung' => 'Asrama Batch Dua A',
        'gender_peruntukan' => 'campur',
    ]);
    $buildingB = Gedung::create([
        'kode_gedung' => 'B2B',
        'nama_gedung' => 'Asrama Batch Dua B',
        'gender_peruntukan' => 'campur',
    ]);
    $floorA = Lantai::create([
        'gedung_id' => $buildingA->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
    ]);
    $floorB = Lantai::create([
        'gedung_id' => $buildingB->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
    ]);
    $roomA = Kamar::create([
        'lantai_id' => $floorA->id,
        'nomor_kamar' => '101',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tipe_kamar' => 'standar',
    ]);
    $roomB = Kamar::create([
        'lantai_id' => $floorB->id,
        'nomor_kamar' => '201',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tipe_kamar' => 'standar',
    ]);
    $periode = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'angkatan_maba' => 2026,
    ]);

    return compact('buildingA', 'buildingB', 'floorA', 'floorB', 'roomA', 'roomB', 'periode');
}

function batchTwoResident(string $name, string $nim): MahasiswaProfil
{
    $user = User::factory()->create([
        'nama' => $name,
        'nim_nip' => $nim,
        'client_profile_category' => 'local_non_kipk',
    ])->assignRole('mahasiswa');

    return MahasiswaProfil::create([
        'user_id' => $user->id,
        'barcode_code' => (string) fake()->unique()->numberBetween(100000, 999999),
        'status_huni' => 'aktif',
        'angkatan' => '2026',
    ]);
}

function loadStreamedXlsx(string $content): Spreadsheet
{
    $temp = tempnam(sys_get_temp_dir(), 'xlsx_test_');
    file_put_contents($temp, $content);
    $spreadsheet = IOFactory::load($temp);
    @unlink($temp);

    return $spreadsheet;
}

it('requires gedung_id when creating or updating fasilitator and go accounts and allows staff_admin to manage both', function () {
    $this->seed(RolePermissionSeeder::class);
    $fx = batchTwoRoomFixture();
    $staffAdmin = User::factory()->create()->assignRole('staff_admin');

    // Missing gedung_id fails validation for fasilitator and go
    $this->actingAs($staffAdmin)
        ->post(route('andalas.admin.users.store'), [
            'nim_nip' => 'FAS-NO-GEDUNG',
            'nama' => 'Fasilitator Tanpa Gedung',
            'email' => 'fas-nogedung@example.test',
            'password' => 'Password123!',
            'role' => 'fasilitator',
        ])
        ->assertSessionHasErrors('gedung_id');

    $this->actingAs($staffAdmin)
        ->post(route('andalas.admin.users.store'), [
            'nim_nip' => 'GO-NO-GEDUNG',
            'nama' => 'GO Tanpa Gedung',
            'email' => 'go-nogedung@example.test',
            'password' => 'Password123!',
            'role' => 'go',
        ])
        ->assertSessionHasErrors('gedung_id');

    // Valid creation with gedung_id succeeds and links building assignment
    $this->actingAs($staffAdmin)
        ->post(route('andalas.admin.users.store'), [
            'nim_nip' => 'FAS-GEDUNG-A',
            'nama' => 'Fasilitator Gedung A',
            'email' => 'fas-gedunga@example.test',
            'password' => 'Password123!',
            'role' => 'fasilitator',
            'gedung_id' => $fx['buildingA']->id,
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $fasUser = User::where('email', 'fas-gedunga@example.test')->sole();
    expect(FasilitatorWilayah::where('user_id', $fasUser->id)->where('gedung_id', $fx['buildingA']->id)->exists())->toBeTrue();

    $this->actingAs($staffAdmin)
        ->post(route('andalas.admin.users.store'), [
            'nim_nip' => 'GO-GEDUNG-B',
            'nama' => 'GO Gedung B',
            'email' => 'go-gedungb@example.test',
            'password' => 'Password123!',
            'role' => 'go',
            'gedung_id' => $fx['buildingB']->id,
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $goUser = User::where('email', 'go-gedungb@example.test')->sole();
    expect(FasilitatorWilayah::where('user_id', $goUser->id)->where('gedung_id', $fx['buildingB']->id)->exists())->toBeTrue();

    // Updating without gedung_id fails validation
    $this->actingAs($staffAdmin)
        ->put(route('andalas.admin.users.update', $fasUser), [
            'nim_nip' => 'FAS-GEDUNG-A',
            'nama' => 'Fasilitator Gedung A Updated',
            'email' => 'fas-gedunga@example.test',
            'role' => 'fasilitator',
            'gedung_id' => '',
        ])
        ->assertSessionHasErrors('gedung_id');
});

it('lets managers update non-checked-in registration status, enforces rejection reason, and blocks checked-in edits', function () {
    $this->seed(RolePermissionSeeder::class);
    $fx = batchTwoRoomFixture();
    $admin = User::factory()->create()->assignRole('staff_admin');
    $student = batchTwoResident('Calon Status', '261100001');

    $invoice = Tagihan::create([
        'mahasiswa_id' => $student->id,
        'nomor' => 'INV-STATUS-01',
        'status' => 'terbit',
        'subtotal' => 2500000,
        'total' => 2500000,
        'total_dibayar' => 0,
    ]);
    $registration = ResidenceRegistration::create([
        'student_profile_id' => $student->id,
        'periode_id' => $fx['periode']->id,
        'reserved_room_id' => $fx['roomA']->id,
        'tagihan_id' => $invoice->id,
        'status' => ResidenceRegistrationStatus::Submitted,
        'is_kipk' => false,
        'funding' => 'personal',
        'workflow_version' => 2,
    ]);

    // Student cannot change status
    $this->actingAs($student->user)
        ->post(route('residence.registrations.status', $registration), ['status' => 'accepted'])
        ->assertForbidden();

    // Manager accepts registration
    $this->actingAs($admin)
        ->post(route('residence.registrations.status', $registration), [
            'status' => 'accepted',
            'notes' => 'Disetujui pengelola',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();
    expect($registration->fresh()->status)->toBe(ResidenceRegistrationStatus::Accepted);

    // Rejecting without reason fails validation
    $this->actingAs($admin)
        ->post(route('residence.registrations.status', $registration), [
            'status' => 'rejected',
            'notes' => '',
        ])
        ->assertSessionHasErrors('notes');

    // Rejecting with reason releases room and cancels unpaid invoice
    $this->actingAs($admin)
        ->post(route('residence.registrations.status', $registration), [
            'status' => 'rejected',
            'notes' => 'Mengundurkan diri',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $registration->refresh();
    expect($registration->status)->toBe(ResidenceRegistrationStatus::Rejected)
        ->and($registration->reserved_room_id)->toBeNull()
        ->and($registration->notes)->toBe('Mengundurkan diri')
        ->and($invoice->fresh()->status->value)->toBe('batal');

    // Checked-in registration cannot be modified via status endpoint
    $placement = PenempatanKamar::create([
        'mahasiswa_id' => $student->id,
        'kamar_id' => $fx['roomA']->id,
        'periode_id' => $fx['periode']->id,
        'status' => 'aktif',
        'tanggal_mulai' => now()->toDateString(),
    ]);
    $checkedInReg = ResidenceRegistration::create([
        'student_profile_id' => $student->id,
        'periode_id' => $fx['periode']->id,
        'penempatan_kamar_id' => $placement->id,
        'status' => ResidenceRegistrationStatus::Accepted,
        'is_kipk' => false,
        'funding' => 'personal',
        'workflow_version' => 2,
    ]);

    $this->actingAs($admin)
        ->post(route('residence.registrations.status', $checkedInReg), [
            'status' => 'cancelled',
            'notes' => 'Coba batalkan',
        ])
        ->assertSessionHasErrors('status');
});

it('exports filtered payments to xlsx and exposes payment KPI summary without DPUB archives', function () {
    $this->seed(RolePermissionSeeder::class);
    $admin = User::factory()->create()->assignRole('staff_admin');
    $student = batchTwoResident('Penghuni Bayar', '261100002');
    $invoice = Tagihan::create([
        'mahasiswa_id' => $student->id,
        'nomor' => 'INV-EXP-01',
        'status' => 'sebagian',
        'subtotal' => 2500000,
        'total' => 2500000,
        'total_dibayar' => 1500000,
    ]);
    Pembayaran::create([
        'kode_transaksi' => 'PAY-LUNAS-001',
        'mahasiswa_id' => $student->id,
        'tagihan_id' => $invoice->id,
        'jenis_pembayaran' => 'sewa_asrama',
        'nominal' => 1500000,
        'status' => 'lunas',
        'tanggal_bayar' => now(),
    ]);
    Pembayaran::create([
        'kode_transaksi' => 'PAY-WAIT-002',
        'mahasiswa_id' => $student->id,
        'tagihan_id' => $invoice->id,
        'jenis_pembayaran' => 'sewa_asrama',
        'nominal' => 1000000,
        'status' => 'menunggu_verifikasi',
        'tanggal_bayar' => now(),
    ]);

    $this->actingAs($admin)
        ->get(route('admin.verifikasi-pembayaran'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('summary.lunas', 1)
            ->where('summary.menunggu_verifikasi', 1)
            ->where('summary.total_nominal_lunas', 1500000)
            ->missing('bank_statements'));

    // Student is forbidden from exporting
    $this->actingAs($student->user)
        ->get(route('andalas.pembayaran.export'))
        ->assertForbidden();

    // Filtered export contains only matching rows
    $response = $this->actingAs($admin)
        ->get(route('andalas.pembayaran.export', ['status' => 'lunas']));
    $response->assertOk();
    expect($response->headers->get('content-type'))
        ->toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    $sheet = loadStreamedXlsx($response->streamedContent())->getActiveSheet();
    expect($sheet->getCell('B5')->getValue())->toBe('PAY-LUNAS-001')
        ->and($sheet->getCell('D5')->getValue())->toBe('Penghuni Bayar')
        ->and($sheet->getCell('B6')->getValue())->not->toBe('PAY-WAIT-002');
});

it('allows admins and assigned facilitators to toggle room maintenance status while blocking unassigned facilitators', function () {
    $this->seed(RolePermissionSeeder::class);
    $fx = batchTwoRoomFixture();
    $admin = User::factory()->create()->assignRole('staff_admin');
    $assignedFas = User::factory()->create()->assignRole('fasilitator');
    $unassignedFas = User::factory()->create()->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $assignedFas->id, 'gedung_id' => $fx['buildingA']->id]);
    FasilitatorWilayah::create(['user_id' => $unassignedFas->id, 'gedung_id' => $fx['buildingB']->id]);

    $student = batchTwoResident('Penghuni Kamar A', '261100003');
    PenempatanKamar::create([
        'mahasiswa_id' => $student->id,
        'kamar_id' => $fx['roomA']->id,
        'periode_id' => $fx['periode']->id,
        'status' => 'aktif',
        'tanggal_mulai' => now()->toDateString(),
    ]);
    $fx['roomA']->update(['status' => 'terisi_sebagian']);

    // Unassigned facilitator gets 403
    $this->actingAs($unassignedFas)
        ->patch(route('andalas.kamar.status', $fx['roomA']), ['status' => 'maintenance'])
        ->assertForbidden();

    // Student gets 403
    $this->actingAs($student->user)
        ->patch(route('andalas.kamar.status', $fx['roomA']), ['status' => 'maintenance'])
        ->assertForbidden();

    // Assigned facilitator marks room maintenance
    $this->actingAs($assignedFas)
        ->patch(route('andalas.kamar.status', $fx['roomA']), [
            'status' => 'maintenance',
            'catatan' => 'Atap bocor sedang diperbaiki',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();
    expect($fx['roomA']->fresh()->status)->toBe('maintenance');

    // Explicit kosong rejected when room has active occupant
    $this->actingAs($admin)
        ->patch(route('andalas.kamar.status', $fx['roomA']), ['status' => 'kosong'])
        ->assertSessionHasErrors('status');

    // Restoring to normal auto-computes terisi_sebagian (1/2 occupants)
    $this->actingAs($assignedFas)
        ->patch(route('andalas.kamar.status', $fx['roomA']), ['status' => 'normal'])
        ->assertRedirect()
        ->assertSessionHasNoErrors();
    expect($fx['roomA']->fresh()->status)->toBe('terisi_sebagian');
});

it('filters and exports Data Penghuni by building and keeps penempatan-kamar payload lean', function () {
    $this->seed(RolePermissionSeeder::class);
    $fx = batchTwoRoomFixture();
    $admin = User::factory()->create()->assignRole('staff_admin');

    $residentA = batchTwoResident('Penghuni Asrama A', '261100010');
    $residentB = batchTwoResident('Penghuni Asrama B', '261100020');

    PenempatanKamar::create([
        'mahasiswa_id' => $residentA->id,
        'kamar_id' => $fx['roomA']->id,
        'periode_id' => $fx['periode']->id,
        'status' => 'aktif',
        'tanggal_mulai' => now()->toDateString(),
    ]);
    PenempatanKamar::create([
        'mahasiswa_id' => $residentB->id,
        'kamar_id' => $fx['roomB']->id,
        'periode_id' => $fx['periode']->id,
        'status' => 'aktif',
        'tanggal_mulai' => now()->toDateString(),
    ]);

    // Data Penghuni page provides gedung list and active building info per resident
    $this->actingAs($admin)
        ->get(route('admin.mahasiswa'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/data-mahasiswa')
            ->has('gedung', 2)
            ->has('mahasiswa', 2));

    // Export filtered by building A includes only Penghuni Asrama A
    $exportResponse = $this->actingAs($admin)
        ->get(route('andalas.mahasiswa.export', ['gedung_id' => $fx['buildingA']->id]));
    $exportResponse->assertOk();
    expect($exportResponse->headers->get('content-type'))
        ->toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    $sheet = loadStreamedXlsx($exportResponse->streamedContent())->getActiveSheet();
    expect($sheet->getCell('C5')->getValue())->toBe('Penghuni Asrama A')
        ->and($sheet->getCell('H5')->getValue())->toBe('Asrama Batch Dua A')
        ->and($sheet->getCell('C6')->getValue())->toBeNull();

    // Student cannot export residents
    $this->actingAs($residentA->user)
        ->get(route('andalas.mahasiswa.export'))
        ->assertForbidden();

    // Penempatan Kamar returns lean payload (no giant mahasiswa/gedung dumps that caused OOM)
    $this->actingAs($admin)
        ->get(route('admin.penempatan-kamar'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/penempatan-kamar')
            ->has('penempatan', 2)
            ->missing('mahasiswa')
            ->missing('gedung'));
});
