<?php

use App\Actions\Checkout\CompleteCheckout;
use App\Actions\Checkout\CreateCheckoutRequest;
use App\Enums\CheckoutRequestStatus;
use App\Enums\RoomInspectionStatus;
use App\Enums\TagihanStatus;
use App\Models\CheckoutRequest;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\PenempatanKamar;
use App\Models\Tagihan;
use App\Models\User;
use App\Support\GoInspectionChecklist;
use Spatie\Permission\Models\Permission;

function checkoutFixture(int $capacity = 1, string $buildingCode = 'A'): array
{
    $user = User::factory()->create();
    $mahasiswa = MahasiswaProfil::create([
        'user_id' => $user->id,
        'barcode_code' => 'BC-'.$user->id,
        'status_huni' => 'aktif',
    ]);
    $gedung = Gedung::firstOrCreate(
        ['kode_gedung' => $buildingCode],
        ['nama_gedung' => "({$buildingCode}) Gedung Uji"]
    );
    $lantai = Lantai::create(['gedung_id' => $gedung->id, 'nomor_lantai' => fake()->unique()->numberBetween(1, 900), 'nama_lantai' => 'Lantai 1']);
    $kamar = Kamar::create([
        'lantai_id' => $lantai->id,
        'nomor_kamar' => fake()->unique()->numerify('R-###'),
        'kapasitas' => $capacity,
        'status' => 'penuh',
    ]);
    $placement = PenempatanKamar::create([
        'mahasiswa_id' => $mahasiswa->id,
        'kamar_id' => $kamar->id,
        'tanggal_mulai' => now()->toDateString(),
        'status' => 'aktif',
    ]);

    return compact('user', 'mahasiswa', 'gedung', 'kamar', 'placement');
}

function validChecklistPayload(string $buildingCode = 'A'): array
{
    $template = GoInspectionChecklist::forBuilding($buildingCode);

    return [
        'items' => array_map(
            fn (array $entry): array => ['key' => $entry['key'], 'condition' => 'lengkap'],
            $template['items'],
        ),
        'cleanliness' => array_map(
            fn (array $entry): array => ['key' => $entry['key'], 'status' => 'bersih'],
            $template['cleanliness'],
        ),
    ];
}

it('creates one checkout request and required reviews idempotently for A-H buildings', function () {
    $fixture = checkoutFixture();
    $action = new CreateCheckoutRequest;

    $first = $action->handle($fixture['mahasiswa'], 'Selesai masa huni');
    $second = $action->handle($fixture['mahasiswa'], 'Permintaan duplikat');

    expect($second->id)->toBe($first->id)
        ->and($first->status)->toBe(CheckoutRequestStatus::Diajukan)
        ->and($first->scope)->toBe(CheckoutRequest::SCOPE_INDIVIDUAL);
    $this->assertDatabaseCount('checkout_requests', 1);
    $this->assertDatabaseHas('room_inspections', ['checkout_request_id' => $first->id]);
});

it('allows facilitator to finalize checkout even before GO inspection completes', function () {
    $fixture = checkoutFixture();
    $request = (new CreateCheckoutRequest)->handle($fixture['mahasiswa'], null, CheckoutRequest::SCOPE_ROOM);

    $completed = (new CompleteCheckout)->handle($request, null, [
        'keys_returned' => true,
        'room_empty' => true,
        'admin_complete' => true,
        'room_status' => 'ready',
    ]);

    expect($completed->status)->toBe(CheckoutRequestStatus::Selesai)
        ->and($completed->finalization_checklist['bypassed_go_inspection'])->toBeTrue();
    $this->assertDatabaseHas('penempatan_kamar', ['id' => $fixture['placement']->id, 'status' => 'berakhir']);
    $this->assertDatabaseHas('mahasiswa_profil', ['id' => $fixture['mahasiswa']->id, 'status_huni' => 'keluar']);
    $this->assertDatabaseHas('kamar', ['id' => $fixture['kamar']->id, 'status' => 'kosong']);
});

it('allows checkout finalization while keeping unsettled personal invoices intact', function () {
    $fixture = checkoutFixture();
    $request = (new CreateCheckoutRequest)->handle($fixture['mahasiswa']);
    $request->inspection->update(['status' => RoomInspectionStatus::Selesai, 'inspected_at' => now()]);
    $invoice = Tagihan::create([
        'mahasiswa_id' => $fixture['mahasiswa']->id,
        'nomor' => 'DEBT-'.fake()->unique()->numerify('####'),
        'status' => TagihanStatus::Terbit,
        'subtotal' => 500000,
        'total' => 500000,
        'total_dibayar' => 0,
        'tanggal_terbit' => now(),
    ]);
    $invoice->items()->create(['deskripsi' => 'Sewa', 'kuantitas' => 1, 'harga_satuan' => 500000, 'jumlah' => 500000]);

    (new CompleteCheckout)->handle($request);

    $this->assertDatabaseHas('penempatan_kamar', ['id' => $fixture['placement']->id, 'status' => 'berakhir']);
    $this->assertDatabaseHas('checkout_requests', ['id' => $request->id, 'status' => 'selesai']);
    $this->assertDatabaseHas('tagihan', ['id' => $invoice->id, 'status' => 'terbit', 'total_dibayar' => 0]);
});

it('atomically completes room checkout and updates room status idempotently', function () {
    $fixture = checkoutFixture();
    $request = (new CreateCheckoutRequest)->handle($fixture['mahasiswa'], null, CheckoutRequest::SCOPE_ROOM);
    $request->inspection->update(['status' => RoomInspectionStatus::Selesai, 'ready_for_checkin' => true, 'inspected_at' => now()]);

    $completed = (new CompleteCheckout)->handle($request, null, ['room_status' => 'ready']);
    $repeated = (new CompleteCheckout)->handle($completed);

    expect($completed->status)->toBe(CheckoutRequestStatus::Selesai)
        ->and($repeated->id)->toBe($completed->id);
    $this->assertDatabaseHas('penempatan_kamar', ['id' => $fixture['placement']->id, 'status' => 'berakhir']);
    $this->assertDatabaseHas('mahasiswa_profil', ['id' => $fixture['mahasiswa']->id, 'status_huni' => 'keluar']);
    $this->assertDatabaseHas('kamar', ['id' => $fixture['kamar']->id, 'status' => 'kosong']);
});

it('leaves room status unchanged for individual checkout finalization when another roommate stays', function () {
    $fixture = checkoutFixture(capacity: 2);
    $roommateUser = User::factory()->create();
    $roommate = MahasiswaProfil::create([
        'user_id' => $roommateUser->id,
        'barcode_code' => 'BC-'.$roommateUser->id,
        'status_huni' => 'aktif',
    ]);
    PenempatanKamar::create([
        'mahasiswa_id' => $roommate->id,
        'kamar_id' => $fixture['kamar']->id,
        'tanggal_mulai' => now()->toDateString(),
        'status' => 'aktif',
    ]);

    $request = (new CreateCheckoutRequest)->handle($fixture['mahasiswa'], null, CheckoutRequest::SCOPE_INDIVIDUAL);

    expect($request->inspection)->toBeNull();
    (new CompleteCheckout)->handle($request);

    expect($fixture['mahasiswa']->fresh()->status_huni)->toBe('keluar');
    $this->assertDatabaseHas('kamar', ['id' => $fixture['kamar']->id, 'status' => 'penuh']);
    $this->assertDatabaseHas('residence_histories', ['mahasiswa_id' => $fixture['mahasiswa']->id, 'event' => 'checked_out']);
});

it('records GO spreadsheet checklist, optional damage findings, and refuses later inspection edits', function () {
    $fixture = checkoutFixture();
    $request = (new CreateCheckoutRequest)->handle($fixture['mahasiswa']);
    $officer = User::factory()->create();
    $officer->givePermissionTo(Permission::findOrCreate('inspection.manage'));

    $this->actingAs($officer)->put(route('andalas.checkout.inspection.update', $request), [
        'status' => 'selesai',
    ])->assertSessionHasErrors('ready_for_checkin');

    $checklist = validChecklistPayload('A');
    $checklist['items'][0] = ['key' => 'item_kunci_pintu', 'condition' => 'kurang', 'missing_qty' => 1, 'note' => 'Hilang 1'];
    $checklist['cleanliness'][0] = ['key' => 'clean_kamar_mandi_umum', 'status' => 'tidak_bersih'];

    $this->actingAs($officer)->put(route('andalas.checkout.inspection.update', $request), [
        'status' => 'selesai',
        'ready_for_checkin' => false,
        'catatan' => 'Kamar diperiksa GO',
        'checklist_data' => $checklist,
        'findings' => [['description' => 'Engsel pintu patah', 'severity' => 'rusak_ringan']],
    ])->assertSessionHasNoErrors();

    $inspection = $request->inspection->fresh();
    expect($inspection->status)->toBe(RoomInspectionStatus::Selesai)
        ->and($inspection->ready_for_checkin)->toBeFalse()
        ->and($inspection->checklist_data['building_code'])->toBe('A')
        ->and($inspection->checklist_data['items'][0]['condition'])->toBe('kurang')
        ->and($inspection->checklist_data['items'][0]['missing_qty'])->toBe(1);
    $this->assertDatabaseHas('laporan_kerusakan', [
        'kamar_id' => $fixture['kamar']->id,
        'source' => 'checkout',
        'deskripsi' => 'Engsel pintu patah',
    ]);
    $this->actingAs($officer)->put(route('andalas.checkout.inspection.update', $request), ['status' => 'menunggu'])
        ->assertSessionHasErrors('status');
});

it('rejects checkout for a reserved room before resident activation', function () {
    $fixture = checkoutFixture();
    $fixture['mahasiswa']->update(['status_huni' => 'calon']);
    $fixture['user']->givePermissionTo(Permission::findOrCreate('checkout.submit'));

    $this->actingAs($fixture['user'])
        ->post(route('andalas.checkout.store'), ['alasan' => 'Belum masuk'])
        ->assertSessionHasErrors('placement');

    $this->assertDatabaseCount('checkout_requests', 0);
    $this->assertDatabaseHas('penempatan_kamar', ['id' => $fixture['placement']->id, 'status' => 'aktif']);
});
