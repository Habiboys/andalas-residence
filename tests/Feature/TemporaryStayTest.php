<?php

use App\Actions\Checkout\EndTemporaryStays;
use App\Actions\Registration\CreateTemporaryStay;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\KipkRecipient;
use App\Models\Lantai;
use App\Models\Periode;
use App\Models\ResidenceApplication;
use App\Models\ResidenceDecision;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\Tagihan;
use App\Models\User;
use App\Notifications\ResidenceWorkflowNotification;
use App\Services\ResidenceLifecycle;
use Database\Seeders\RolePermissionSeeder;
use Inertia\Testing\AssertableInertia as Assert;

function temporaryStayFixture(): array
{
    $admin = User::factory()->create()->assignRole('admin_layanan');
    $facilitator = User::factory()->create()->assignRole('fasilitator');
    Periode::create(['nama_periode' => '2026', 'status' => 'aktif', 'tanggal_mulai' => '2026-01-01', 'tanggal_selesai' => '2026-12-31', 'angkatan_maba' => 2026]);
    $building = Gedung::create(['kode_gedung' => 'TEMP', 'nama_gedung' => 'Sementara', 'gender_peruntukan' => 'campur']);
    $floor = Lantai::create(['gedung_id' => $building->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1']);
    $room = Kamar::create(['lantai_id' => $floor->id, 'nomor_kamar' => '101', 'kapasitas' => 2, 'status' => 'kosong', 'tipe_kamar' => 'standar', 'tarif_per_periode' => 100000]);
    ResidenceRate::create(['gedung_id' => $building->id, 'tipe_kamar' => 'standar', 'unit' => 'day', 'amount' => 100000]);
    FasilitatorWilayah::create(['user_id' => $facilitator->id, 'gedung_id' => $building->id]);
    $data = ['nama' => 'Peserta', 'nim_nip' => 'PASPOR-123', 'email' => 'peserta@example.test', 'gender' => 'perempuan', 'stay_kind' => 'non_student', 'client_profile_category' => 'non_student', 'kamar_id' => $room->id, 'starts_at' => '2026-09-26', 'ends_at' => '2026-09-28'];

    workflowTestPolicies();

    return compact('admin', 'facilitator', 'building', 'room', 'data');
}

it('records a temporary guest without requesting email or participant category', function () {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();
    unset($f['data']['email'], $f['data']['client_profile_category']);
    $this->actingAs($f['admin'])->post(route('andalas.temporary-stays.store'), $f['data'])->assertSessionHasNoErrors();
    $stay = ResidenceRegistration::sole();
    expect($stay->studentProfile->user->nama)->toBe('Peserta');
    expect($stay->studentProfile->user->email)->toEndWith('@guest.invalid');
    expect((float) $stay->tagihan->total)->toBe(200000.0);
});

it('uses the published public tariff regardless of a self declared student category', function (string $category, float $expected) {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();
    ResidenceRate::query()->delete();
    ResidenceRate::create(['gedung_id' => $f['building']->id, 'tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 100000, 'student_amount' => 75000]);
    $this->actingAs($f['admin'])->post(route('andalas.temporary-stays.store'), [...$f['data'], 'nim_nip' => '2612345678', 'client_profile_category' => $category])->assertSessionHasNoErrors();
    expect((float) ResidenceRegistration::sole()->tagihan->total)->toBe($expected);
})->with(['student' => ['local_non_kipk', 200000.0], 'nonstudent' => ['non_student', 200000.0]]);

it('creates a daily invoice and automatically releases the room once stay period ends without requiring checkout or erasing debt', function () {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();
    $this->actingAs($f['admin'])->post(route('andalas.temporary-stays.store'), $f['data'])->assertSessionHasNoErrors();
    $stay = ResidenceRegistration::sole();
    expect((float) $stay->tagihan->total)->toBe(200000.0)->and($stay->placement)->toBeNull();
    temporaryCheckIn($stay);
    app(EndTemporaryStays::class)->handle();
    expect($stay->fresh()->ended_at)->toBeNull();

    $this->travelTo(now()->setDate(2026, 9, 28));
    app(EndTemporaryStays::class)->handle();
    app(EndTemporaryStays::class)->handle();

    expect($stay->fresh()->ended_at)->not->toBeNull()
        ->and($stay->fresh()->allocation_status)->toBe('released')
        ->and($stay->fresh()->placement->status)->toBe('berakhir')
        ->and($f['room']->fresh()->status)->toBe('kosong')
        ->and((float) Tagihan::sole()->total_dibayar)->toBe(0.0);
    expect($f['facilitator']->notifications()->where('type', ResidenceWorkflowNotification::class)->get()->filter(fn ($notification) => $notification->data['subject'] === 'Masa tinggal berakhir')->count())->toBe(1);
    $this->actingAs($f['facilitator'])->get(route('fasilitator.temporary-stays'))->assertOk()->assertInertia(fn (Assert $page) => $page->has('stays', 1));
});

it('allows managers to create public stays while forbidding facilitators from creating and scoping facilitator visibility', function () {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();
    $room2 = Kamar::create([
        'lantai_id' => $f['room']->lantai_id,
        'nomor_kamar' => '102',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tipe_kamar' => 'standar',
        'tarif_per_periode' => 100000,
    ]);
    $this->actingAs($f['facilitator'])->post(route('andalas.temporary-stays.store'), $f['data'])->assertForbidden();
    $this->actingAs($f['admin'])->post(route('andalas.temporary-stays.store'), $f['data'])->assertRedirect()->assertSessionHasNoErrors();
    $this->actingAs($f['admin'])->post(route('andalas.temporary-stays.store'), [...$f['data'], 'kamar_id' => $room2->id, 'nama' => 'Peserta Admin', 'nim_nip' => 'PASPOR-999', 'email' => 'admin-guest@example.test'])->assertRedirect()->assertSessionHasNoErrors();
    $this->actingAs($f['facilitator'])
        ->get(route('fasilitator.temporary-stays'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('facilitator', true)
            ->has('stays', 2)
            ->has('rooms', 0)
            ->where('publicBookingCatalog', []));
    $outsider = User::factory()->create()->assignRole('fasilitator');
    $this->actingAs($outsider)->post(route('andalas.temporary-stays.store'), [...$f['data'], 'stay_kind' => 'non_student'])->assertForbidden();
    $this->get(route('fasilitator.temporary-stays'))->assertInertia(fn (Assert $page) => $page->has('stays', 0)->has('rooms', 0));
    $student = User::factory()->create()->assignRole('mahasiswa');
    $this->actingAs($student)->post(route('andalas.temporary-stays.store'), $f['data'])->assertForbidden();
    $this->assertDatabaseCount('residence_registrations', 2);
});

it('rolls back account invoice and placement when the daily rate is missing or room unavailable', function (string $failure) {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();
    if ($failure === 'rate') {
        ResidencePolicy::query()->delete();
        ResidenceRate::query()->delete();
    } else {
        $f['room']->update(['status' => 'maintenance']);
    }
    $this->actingAs($f['admin'])->post(route('andalas.temporary-stays.store'), $f['data'])->assertSessionHasErrors();
    $this->assertDatabaseMissing('users', ['email' => $f['data']['email']]);
    $this->assertDatabaseCount('tagihan', 0);
    $this->assertDatabaseCount('penempatan_kamar', 0);
})->with(['rate', 'maintenance']);

it('locks room during temporary stay and preserves maintenance status when a temporary stay ends', function (bool $maintenance) {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();
    $this->actingAs($f['admin'])->post(route('andalas.temporary-stays.store'), $f['data'])->assertSessionHasNoErrors();
    expect($f['room']->fresh()->status)->toBe('penuh');

    // Second unrelated temporary guest cannot book the same room during the overlapping stay window
    $this->post(route('andalas.temporary-stays.store'), [...$f['data'], 'nama' => 'Peserta kedua', 'nim_nip' => 'PASPOR-456', 'email' => 'kedua@example.test', 'ends_at' => '2026-09-30'])->assertSessionHasErrors();

    $first = ResidenceRegistration::sole();
    temporaryCheckIn($first);
    expect($f['room']->fresh()->status)->toBe('penuh');

    if ($maintenance) {
        $f['room']->update(['status' => 'maintenance']);
    }
    $this->travelTo(now()->setDate(2026, 9, 28));
    app(EndTemporaryStays::class)->handle();
    expect($f['room']->fresh()->status)->toBe($maintenance ? 'maintenance' : 'kosong');
    expect($f['room']->penempatanKamar()->where('status', 'aktif')->count())->toBe(0);
    expect($first->fresh()->ended_at)->not->toBeNull();
})->with([false, true]);

it('treats a listed local public guest as a temporary personal payer', function () {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();
    KipkRecipient::create(['nim' => '2612345678', 'angkatan' => 2026, 'nama' => 'Peserta']);
    $f['building']->update(['allowed_categories' => ['summer_course']]);
    $this->actingAs($f['admin'])->post(route('andalas.temporary-stays.store'), [...$f['data'], 'nim_nip' => '2612345678', 'client_profile_category' => 'local_non_kipk'])->assertSessionHasNoErrors();
    $stay = ResidenceRegistration::sole();
    expect(app(ResidenceLifecycle::class)->isBinaan($stay->studentProfile))->toBeFalse();
    expect((float) $stay->tagihan->total)->toBe(200000.0);
});

it('keeps temporary occupants out of the student role, roster and dashboard', function (string $stayKind) {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();

    if ($stayKind === 'summer_course') {
        $application = ResidenceApplication::factory()->create(['kind' => 'summer_course', 'starts_at' => $f['data']['starts_at'], 'ends_at' => $f['data']['ends_at']]);
        app(CreateTemporaryStay::class)->handle([...$f['data'], 'stay_kind' => $stayKind, 'residence_application_id' => $application->id], $f['admin']);
    } else {
        $this->actingAs($f['admin'])->post(route('andalas.temporary-stays.store'), $f['data'])->assertRedirect()->assertSessionHasNoErrors();
    }

    $occupant = User::where('email', $f['data']['email'])->sole();
    expect($occupant->hasRole('tamu'))->toBeTrue()
        ->and($occupant->hasRole('mahasiswa'))->toBeFalse()
        ->and($occupant->getAllPermissions())->toHaveCount(0);

    $this->actingAs($occupant)->get(route('dashboard.redirect'))->assertForbidden();
    $this->actingAs($occupant)->get(route('mahasiswa.dashboard'))->assertForbidden();

    $this->actingAs($f['admin'])->get(route('admin_layanan.mahasiswa'))
        ->assertInertia(fn (Assert $page) => $page->has('mahasiswa', 0));
    $this->actingAs($f['facilitator'])->get(route('fasilitator.dashboard'))
        ->assertInertia(fn (Assert $page) => $page->where('stats.penghuni_aktif', 0));
})->with(['summer_course', 'non_student']);

it('reuses the non-login occupant record when the same person returns', function () {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();
    $this->actingAs($f['admin'])->post(route('andalas.temporary-stays.store'), $f['data'])->assertSessionHasNoErrors();
    $occupant = User::where('email', $f['data']['email'])->sole();
    $stay = ResidenceRegistration::sole();
    temporaryCheckIn($stay);

    $this->travelTo(now()->setDate(2026, 9, 29));
    app(EndTemporaryStays::class)->handle();
    $this->post(route('andalas.temporary-stays.store'), [...$f['data'], 'starts_at' => '2026-09-29', 'ends_at' => '2026-10-02'])
        ->assertSessionHasNoErrors();

    expect(User::where('email', $f['data']['email'])->count())->toBe(1)
        ->and(ResidenceRegistration::count())->toBe(2)
        ->and($occupant->fresh()->hasRole('tamu'))->toBeTrue();
});

it('automatically returns unchecked-in Sewa Umum and Summer Course rooms to kosong once stay period ends', function (string $stayKind) {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();

    if ($stayKind === 'summer_course') {
        $application = ResidenceApplication::factory()->create([
            'kind' => 'summer_course',
            'starts_at' => $f['data']['starts_at'],
            'ends_at' => $f['data']['ends_at'],
        ]);
        app(CreateTemporaryStay::class)->handle([
            ...$f['data'],
            'stay_kind' => 'summer_course',
            'residence_application_id' => $application->id,
        ], $f['admin']);
    } else {
        $this->actingAs($f['admin'])
            ->post(route('andalas.temporary-stays.store'), $f['data'])
            ->assertSessionHasNoErrors();
    }

    $stay = ResidenceRegistration::sole();
    // Simulate payment proof uploaded (admin_occupied) without physical check-in
    $stay->update(['allocation_status' => 'admin_occupied']);
    expect($f['room']->fresh()->status)->toBe('penuh')
        ->and($stay->completed_at)->toBeNull()
        ->and($stay->penempatan_kamar_id)->toBeNull();

    // Travel past stay end date; visiting Pemetaan Kamar triggers automatic release
    $this->travelTo(now()->setDate(2026, 9, 28));

    $superadmin = User::factory()->create()->assignRole('superadmin');
    $this->actingAs($superadmin)
        ->get(route('admin.pemetaan-kamar'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('gedung.0.lantai.0.kamar.0.status', 'kosong')
            ->where('gedung.0.lantai.0.kamar.0.temporary_stay_hold', null));

    expect($f['room']->fresh()->status)->toBe('kosong')
        ->and($stay->fresh()->ended_at)->not->toBeNull()
        ->and($stay->fresh()->allocation_status)->toBe('released');

    // Same guest can immediately book the room again after auto-release
    $this->actingAs($f['admin'])
        ->post(route('andalas.temporary-stays.store'), [
            ...$f['data'],
            'starts_at' => '2026-09-29',
            'ends_at' => '2026-10-01',
        ])
        ->assertSessionHasNoErrors();
})->with(['non_student', 'summer_course']);

it('provides enriched room metadata and estimated tariff on registration detail for visual room move modal', function () {
    $this->travelTo(now()->setDate(2026, 9, 26));
    $this->seed(RolePermissionSeeder::class);
    $f = temporaryStayFixture();

    $otherRoom = Kamar::create([
        'lantai_id' => $f['room']->lantai_id,
        'nomor_kamar' => '102',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tipe_kamar' => 'standar',
        'tarif_per_periode' => 100000,
    ]);

    $this->actingAs($f['admin'])
        ->post(route('andalas.temporary-stays.store'), $f['data'])
        ->assertSessionHasNoErrors();

    $stay = ResidenceRegistration::sole();

    $this->actingAs($f['admin'])
        ->get(route('residence.registrations.show', $stay))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('detailMode', true)
            ->has('rooms', 1)
            ->where('rooms.0.id', $otherRoom->id)
            ->where('rooms.0.available_places', 2)
            ->where('rooms.0.estimated_total', 200000));
});

function temporaryCheckIn(ResidenceRegistration $registration): void
{
    $leader = User::factory()->create()->assignRole('pimpinan');
    ResidenceDecision::factory()->create(['residence_registration_id' => $registration->id, 'kind' => 'defer', 'status' => 'approved', 'decided_by' => $leader->id, 'decided_at' => now(), 'terms' => ['initial_amount' => 0]]);
    workflowTestCheckin($registration);
}
