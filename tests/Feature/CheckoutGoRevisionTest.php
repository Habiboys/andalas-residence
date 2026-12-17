<?php

use App\Enums\CheckoutRequestStatus;
use App\Enums\LaporanKerusakanStatus;
use App\Enums\RoomInspectionStatus;
use App\Models\CheckoutRequest;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\LaporanKerusakan;
use App\Models\MahasiswaProfil;
use App\Models\PenempatanKamar;
use App\Models\User;
use App\Support\GoInspectionChecklist;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->seed(RolePermissionSeeder::class);
    Notification::fake();
});

function makeResidentInRoom(Kamar $room, string $name): array
{
    $user = User::factory()->create(['nama' => $name]);
    $user->assignRole('mahasiswa');
    $profile = MahasiswaProfil::create([
        'user_id' => $user->id,
        'barcode_code' => 'BC-'.$user->id,
        'status_huni' => 'aktif',
    ]);
    $placement = PenempatanKamar::create([
        'mahasiswa_id' => $profile->id,
        'kamar_id' => $room->id,
        'tanggal_mulai' => now()->toDateString(),
        'status' => 'aktif',
    ]);

    return compact('user', 'profile', 'placement');
}

function makeRoom(string $code, string $roomNumber = '101', int $capacity = 2): array
{
    $building = Gedung::firstOrCreate(
        ['kode_gedung' => $code],
        ['nama_gedung' => "Gedung {$code}"]
    );
    $floor = Lantai::firstOrCreate(
        ['gedung_id' => $building->id, 'nomor_lantai' => 1],
        ['nama_lantai' => 'Lantai 1']
    );
    $room = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => $roomNumber,
        'kapasitas' => $capacity,
        'status' => 'penuh',
    ]);

    return compact('building', 'floor', 'room');
}

it('excludes Nakes and ASN buildings from GO checkout inspection queue and blocks GO inspect', function (string $code) {
    ['building' => $building, 'room' => $room] = makeRoom($code, 'N-01');
    ['user' => $resident, 'profile' => $profile] = makeResidentInRoom($room, 'Penghuni '.$code);

    $go = User::factory()->create();
    $go->assignRole('go');
    FasilitatorWilayah::create(['user_id' => $go->id, 'gedung_id' => $building->id]);

    $this->actingAs($resident)
        ->post(route('andalas.checkout.store'), ['scope' => 'room'])
        ->assertRedirect();

    $checkout = CheckoutRequest::where('mahasiswa_id', $profile->id)->firstOrFail();
    $this->assertDatabaseMissing('room_inspections', ['checkout_request_id' => $checkout->id]);
    Notification::assertNothingSentTo($go);

    $this->actingAs($go)
        ->get('/go/checkout-inspection')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('go_building_exempt', true)
            ->has('checkout', 0)
        );

    $this->actingAs($go)
        ->put(route('andalas.checkout.inspection.update', $checkout), [
            'status' => 'selesai',
            'ready_for_checkin' => true,
        ])
        ->assertForbidden();
})->with(['Nakes', 'ASN']);

it('links all roommates on Check-Out Sekamar, blocks duplicate roommate submissions, and finalizes together with maintenance status', function () {
    ['building' => $building, 'room' => $room] = makeRoom('A', '1A.01', 2);
    ['user' => $alice, 'profile' => $aliceProfile] = makeResidentInRoom($room, 'Alice');
    ['user' => $budi, 'profile' => $budiProfile] = makeResidentInRoom($room, 'Budi');

    $go = User::factory()->create();
    $go->assignRole('go');
    FasilitatorWilayah::create(['user_id' => $go->id, 'gedung_id' => $building->id]);

    $fasilitator = User::factory()->create();
    $fasilitator->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasilitator->id, 'gedung_id' => $building->id]);

    // Alice submits Check-Out Sekamar
    $this->actingAs($alice)
        ->post(route('andalas.checkout.store'), ['scope' => 'room', 'alasan' => 'Pulang akhir semester'])
        ->assertRedirect();

    $aliceReq = CheckoutRequest::where('mahasiswa_id', $aliceProfile->id)->firstOrFail();
    $budiReq = CheckoutRequest::where('mahasiswa_id', $budiProfile->id)->firstOrFail();

    expect($aliceReq->scope)->toBe(CheckoutRequest::SCOPE_ROOM)
        ->and($budiReq->scope)->toBe(CheckoutRequest::SCOPE_ROOM)
        ->and($aliceReq->room_checkout_group_id)->not->toBeNull()
        ->and($budiReq->room_checkout_group_id)->toBe($aliceReq->room_checkout_group_id);

    // Budi sees active_room_checkout referencing Alice and cannot submit again
    $this->actingAs($budi)
        ->get('/mahasiswa/checkout')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('active_room_checkout.requested_by_name', 'Alice')
            ->where('active_room_checkout.is_mine', false)
        );

    $this->actingAs($budi)
        ->post(route('andalas.checkout.store'), ['scope' => 'room'])
        ->assertSessionHasErrors('checkout');

    // GO sees deduplicated single room card with both names
    $this->actingAs($go)
        ->get('/go/checkout-inspection')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->has('checkout', 1)
            ->where('checkout.0.scope', 'room')
        );

    // GO inspects the room once -> synced to sibling without duplicating damage report
    $template = GoInspectionChecklist::forBuilding('A');
    $this->actingAs($go)
        ->put(route('andalas.checkout.inspection.update', $aliceReq), [
            'status' => 'selesai',
            'ready_for_checkin' => false,
            'checklist_data' => [
                'items' => array_map(fn (array $e): array => ['key' => $e['key'], 'condition' => 'lengkap'], $template['items']),
                'cleanliness' => array_map(fn (array $e): array => ['key' => $e['key'], 'status' => 'bersih'], $template['cleanliness']),
            ],
            'findings' => [['description' => 'Kran bocor', 'severity' => 'rusak_ringan']],
        ])
        ->assertSessionHasNoErrors();

    expect($budiReq->inspection->fresh()->status)->toBe(RoomInspectionStatus::Selesai)
        ->and($budiReq->inspection->fresh()->ready_for_checkin)->toBeFalse();
    expect(LaporanKerusakan::where('kamar_id', $room->id)->count())->toBe(1);

    // GO monitoring shows room as not_ready
    $this->actingAs($go)
        ->get('/go/pemetaan-kamar')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('gedung.0.lantai.0.kamar.0.go_inspection_status', 'not_ready')
        );

    // Facilitator finalizes as maintenance -> both residents exit, room becomes maintenance
    $this->actingAs($fasilitator)
        ->post(route('andalas.checkout.complete', $aliceReq), [
            'keys_returned' => true,
            'room_empty' => true,
            'admin_complete' => true,
            'room_status' => 'maintenance',
        ])
        ->assertSessionHasNoErrors();

    expect($aliceReq->fresh()->status)->toBe(CheckoutRequestStatus::Selesai)
        ->and($budiReq->fresh()->status)->toBe(CheckoutRequestStatus::Selesai)
        ->and($aliceProfile->fresh()->status_huni)->toBe('keluar')
        ->and($budiProfile->fresh()->status_huni)->toBe('keluar')
        ->and($room->fresh()->status)->toBe('maintenance');
});

it('separates GO checkout damage reports from resident damage reports in technician view', function () {
    ['building' => $building, 'room' => $room] = makeRoom('B', '1B.01');
    ['profile' => $resident] = makeResidentInRoom($room, 'Rina');

    $teknisi = User::factory()->create();
    $teknisi->assignRole('teknisi');

    LaporanKerusakan::create([
        'gedung_id' => $building->id,
        'kamar_id' => $room->id,
        'source' => 'resident',
        'location_label' => 'Kamar 1B.01',
        'nomor_tiket' => 'RES-001/B/1B.01/2026',
        'dilaporkan_oleh' => $resident->user_id,
        'deskripsi' => 'Laporan penghuni',
        'status' => LaporanKerusakanStatus::MenungguTriage,
        'tanggal_lapor' => now(),
    ]);

    LaporanKerusakan::create([
        'gedung_id' => $building->id,
        'kamar_id' => $room->id,
        'source' => 'checkout',
        'location_label' => 'Kamar 1B.01',
        'nomor_tiket' => 'GO-001/B/1B.01/2026',
        'dilaporkan_oleh' => $teknisi->id,
        'deskripsi' => 'Temuan inspeksi GO',
        'status' => LaporanKerusakanStatus::MenungguTriage,
        'tanggal_lapor' => now(),
    ]);

    $this->actingAs($teknisi)
        ->get('/pelaporan?source=checkout')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('source_counts.all', 2)
            ->where('source_counts.resident', 1)
            ->where('source_counts.checkout', 1)
            ->has('reports.data', 1)
            ->where('reports.data.0.source', 'checkout')
        );

    $this->actingAs($teknisi)
        ->get('/pelaporan?source=resident')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->has('reports.data', 1)
            ->where('reports.data.0.source', 'resident')
        );
});
