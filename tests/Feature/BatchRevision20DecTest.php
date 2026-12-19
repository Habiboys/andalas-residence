<?php

use App\Mail\PaymentReceiptMail;
use App\Models\City;
use App\Models\Departemen;
use App\Models\Faculty;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\PaymentBankAccount;
use App\Models\PendingRoomPlacement;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\Province;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\RoomContract;
use App\Models\RoomInvitation;
use App\Models\RoomType;
use App\Models\User;
use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflow;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->seed(RolePermissionSeeder::class);
    Notification::fake();
    Queue::fake();
    Storage::fake('local');
});

function batchRev20Hierarchy(): array
{
    $faculty = Faculty::firstOrCreate(['name' => 'Fakultas Teknologi Informasi']);
    $dept = Departemen::firstOrCreate(['name' => 'Sistem Informasi', 'faculty_id' => $faculty->id]);
    $prodi = Prodi::firstOrCreate(['name' => 'Sistem Informasi', 'jenjang' => 'S1', 'departemen_id' => $dept->id]);
    $province = Province::firstOrCreate(['name' => 'Sumatera Barat']);
    $city = City::firstOrCreate(['name' => 'Kota Padang', 'province_id' => $province->id]);

    return compact('faculty', 'dept', 'prodi', 'province', 'city');
}

function batchRev20Room(string $code, string $name, string $roomNumber, int $capacity = 2, string $gender = 'perempuan', string $type = 'standar'): array
{
    RoomType::firstOrCreate(['code' => $type], ['name' => ucfirst($type), 'active' => true]);
    $building = Gedung::firstOrCreate(
        ['kode_gedung' => $code],
        [
            'nama_gedung' => $name,
            'gender_peruntukan' => $gender,
            'room_types' => [['type' => $type, 'enabled' => true, 'max_capacity' => $capacity, 'facilities' => 'Dipan, Meja, Lemari']],
        ],
    );
    $floor = Lantai::firstOrCreate(
        ['gedung_id' => $building->id, 'nomor_lantai' => 1],
        ['nama_lantai' => 'Lantai 1', 'booking_open' => true, 'booking_priority' => 1],
    );
    $room = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => $roomNumber,
        'kapasitas' => $capacity,
        'tipe_kamar' => $type,
        'tarif_per_periode' => 2500000,
        'status' => 'kosong',
    ]);

    return compact('building', 'floor', 'room');
}

function batchRev20CompleteStudent(array $geo, string $nama, string $nim, string $email, string $gender = 'perempuan', string $category = 'local_non_kipk', int $angkatan = 2025): array
{
    $user = User::factory()->create([
        'nama' => $nama,
        'nim_nip' => $nim,
        'email' => $email,
        'gender' => $gender,
        'no_hp' => '081234567890',
        'client_profile_category' => $category,
    ]);
    $user->assignRole('mahasiswa');

    $profile = MahasiswaProfil::create([
        'user_id' => $user->id,
        'barcode_code' => 'BC-'.$nim,
        'prodi_id' => $category === 'asn' ? null : $geo['prodi']->id,
        'angkatan' => $category === 'asn' ? null : $angkatan,
        'nik' => '137101010105'.str_pad((string) random_int(1000, 9999), 4, '0', STR_PAD_LEFT),
        'email_pribadi' => $email,
        'no_hp_orang_tua' => $category === 'asn' ? null : '081298765432',
        'city_id' => $geo['city']->id,
        'alamat' => 'Jl. Limau Manis Padang',
        'agama' => 'islam',
        'status_huni' => 'calon',
    ]);

    return compact('user', 'profile');
}

it('includes occupants for full rooms and lets facilitator replace a mistaken occupant in Penempatan Penghuni', function () {
    $geo = batchRev20Hierarchy();
    ['building' => $buildingA, 'room' => $roomA] = batchRev20Room('A', '(A) RPX', '1A.01', 2);
    ['building' => $buildingB, 'room' => $roomB] = batchRev20Room('B', '(B) Rusunawa', '1B.01', 2);

    Periode::create([
        'nama_periode' => '2026/2027',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'status' => 'aktif',
    ]);

    $fasA = User::factory()->create();
    $fasA->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasA->id, 'gedung_id' => $buildingA->id]);

    $wrongStudent = batchRev20CompleteStudent($geo, 'PENGHUNI SALAH', '2611520001', 'salah@student.unand.ac.id');
    $secondStudent = batchRev20CompleteStudent($geo, 'PENGHUNI KEDUA', '2611520002', 'kedua@student.unand.ac.id');
    $rightStudent = batchRev20CompleteStudent($geo, 'PENGHUNI BENAR', '2611520099', 'benar@student.unand.ac.id');

    $wrongPlacement = PenempatanKamar::create([
        'mahasiswa_id' => $wrongStudent['profile']->id,
        'kamar_id' => $roomA->id,
        'tanggal_mulai' => today()->toDateString(),
        'status' => 'aktif',
    ]);
    $wrongStudent['profile']->update(['status_huni' => 'aktif']);

    PenempatanKamar::create([
        'mahasiswa_id' => $secondStudent['profile']->id,
        'kamar_id' => $roomA->id,
        'tanggal_mulai' => today()->toDateString(),
        'status' => 'aktif',
    ]);
    $secondStudent['profile']->update(['status_huni' => 'aktif']);
    $roomA->update(['status' => 'penuh']);

    // Page returns full room with its 2 occupants
    $this->actingAs($fasA)
        ->get('/fasilitator/penempatan-penghuni')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('rooms.0.available_slots', 0)
            ->has('rooms.0.occupants', 2)
        );

    // Cross-building replacement is forbidden
    $this->actingAs($fasA)
        ->post(route('andalas.pending-placements.replace-occupant'), [
            'kamar_id' => $roomB->id,
            'target_kind' => 'active',
            'target_id' => $wrongPlacement->id,
            'identifier' => '2611520099',
        ])
        ->assertForbidden();

    // Replacing wrong occupant with already-complete student releases wrong placement & auto-places right student
    $this->actingAs($fasA)
        ->post(route('andalas.pending-placements.replace-occupant'), [
            'kamar_id' => $roomA->id,
            'target_kind' => 'active',
            'target_id' => $wrongPlacement->id,
            'identifier' => '2611520099',
            'catatan' => 'Koreksi NIM typo',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    expect($wrongPlacement->fresh()->status)->toBe('berakhir')
        ->and($wrongStudent['profile']->fresh()->status_huni)->toBe('keluar')
        ->and($rightStudent['profile']->fresh()->status_huni)->toBe('aktif');

    $this->assertDatabaseHas('penempatan_kamar', [
        'mahasiswa_id' => $rightStudent['profile']->id,
        'kamar_id' => $roomA->id,
        'status' => 'aktif',
    ]);
});

it('updates student dashboard and registration immediately when pre-placed and unlocks data-hunian for incomplete active residents', function () {
    $geo = batchRev20Hierarchy();
    ['building' => $buildingA, 'room' => $roomA] = batchRev20Room('A', '(A) RPX', '1A.05', 2);
    Periode::create([
        'nama_periode' => '2026/2027',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'status' => 'aktif',
    ]);

    $fas = User::factory()->create();
    $fas->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fas->id, 'gedung_id' => $buildingA->id]);

    $studentUser = User::factory()->create([
        'nama' => 'Sulhayati',
        'nim_nip' => User::PENDING_NIM_PREFIX.'TEST01',
        'email' => 'sulhayati051@gmail.com',
        'gender' => 'perempuan',
        'client_profile_category' => 'local_non_kipk',
    ]);
    $studentUser->assignRole('mahasiswa');
    $studentProfile = MahasiswaProfil::create([
        'user_id' => $studentUser->id,
        'barcode_code' => 'BC-SULHA',
        'angkatan' => 2026,
        'status_huni' => 'calon',
    ]);

    PendingRoomPlacement::create([
        'gedung_id' => $buildingA->id,
        'kamar_id' => $roomA->id,
        'identifier' => 'sulhayati051@gmail.com',
        'normalized_identifier' => 'sulhayati051@gmail.com',
        'identifier_type' => 'email',
        'status' => PendingRoomPlacement::STATUS_WAITING,
        'created_by' => $fas->id,
    ]);

    // Dashboard immediately reflects pre-placement and disables generic service selection modal
    $this->actingAs($studentUser)
        ->get('/mahasiswa/dashboard')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initialUser.has_pending_room_placement', true)
            ->where('initialUser.needs_service_selection', false)
            ->where('resident_dashboard.pending_room_placement.kamar_nomor', '1A.05')
        );

    // Registration page immediately shows pre-placement instead of room picker
    $this->actingAs($studentUser)
        ->get('/mahasiswa/registration')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('pending_room_placement.kamar_nomor', '1A.05')
            ->where('pending_room_placement.gedung_nama', '(A) RPX')
        );

    // Also test already-active imported resident with incomplete data-hunian -> NOT locked & can submit!
    $importedUser = User::factory()->create([
        'nama' => 'Imported Incomplete',
        'nim_nip' => '2511520777',
        'email' => 'imported@student.unand.ac.id',
        'gender' => 'perempuan',
        'client_profile_category' => 'local_non_kipk',
    ]);
    $importedUser->assignRole('mahasiswa');
    $importedProfile = MahasiswaProfil::create([
        'user_id' => $importedUser->id,
        'barcode_code' => 'BC-IMP-777',
        'angkatan' => 2025,
        'status_huni' => 'aktif',
    ]);
    PenempatanKamar::create([
        'mahasiswa_id' => $importedProfile->id,
        'kamar_id' => $roomA->id,
        'tanggal_mulai' => today()->toDateString(),
        'status' => 'aktif',
    ]);

    $this->actingAs($importedUser)
        ->get('/mahasiswa/data-hunian')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('locked', false)
            ->where('pending_room_placement.kamar_nomor', '1A.05')
        );

    $this->actingAs($importedUser)
        ->post(route('residence.housing-profile'), [
            'nama' => 'IMPORTED INCOMPLETE',
            'gender' => 'perempuan',
            'agama' => 'islam',
            'email_pribadi' => 'imported.personal@gmail.com',
            'no_hp' => '081234567890',
            'no_hp_orang_tua' => '081298765432',
            'prodi_id' => $geo['prodi']->id,
            'nik' => '1371010101050777',
            'city_id' => $geo['city']->id,
            'alamat' => 'Jl. Padang Baru',
        ])
        ->assertRedirect(route('mahasiswa.detail-kamar'))
        ->assertSessionHasNoErrors();

    expect($importedProfile->fresh()->hasCompleteHousingIdentity())->toBeTrue();
});

it('aggregates all rooms and combined total in minimalist E-Receipt for multi-room summer course bookings', function () {
    Mail::fake();
    ['building' => $buildingA, 'room' => $roomA] = batchRev20Room('A', '(A) RPX', '1A.16', 2, 'campur', 'standar');
    ['building' => $buildingB, 'room' => $roomB] = batchRev20Room('B', '(B) Rusunawa', '1B.03', 2, 'campur', 'premium');
    $buildingA->update(['allowed_categories' => ['non_student', 'summer_course']]);
    $buildingB->update(['allowed_categories' => ['non_student', 'summer_course']]);

    Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => today()->toDateString(),
        'tanggal_selesai' => today()->addYear()->toDateString(),
    ]);

    ResidenceRate::create(['gedung_id' => $buildingA->id, 'tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 100000]);
    ResidenceRate::create(['gedung_id' => $buildingB->id, 'tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 300000]);
    $bank = PaymentBankAccount::create([
        'bank_name' => 'BSI',
        'account_number' => '7004496277',
        'account_name' => 'PN UNAND DPUB',
        'is_active' => true,
    ]);

    $response = $this->post(route('public-booking.store'), [
        'kind' => 'summer_course',
        'nama' => 'Syakur',
        'identity_number' => '1223123123122',
        'email' => 'syakur.multi@gmail.com',
        'no_hp' => '08123123123',
        'gender' => 'perempuan',
        'institution' => 'BEM KM UNAND',
        'kamar_ids' => [$roomA->id, $roomB->id],
        'rate_unit' => 'day',
        'starts_at' => today()->addDay()->toDateString(),
        'ends_at' => today()->addDays(7)->toDateString(), // 6 nights: 600.000 + 1.800.000 = 2.400.000
    ]);
    $response->assertRedirect();
    $token = basename((string) $response->headers->get('Location'));

    $this->post(route('public-booking.proof', ['token' => $token]), [
        'payment_bank_account_id' => $bank->id,
        'nama_bank' => 'NAGARI',
        'nomor_rekening_pengirim' => '11223344',
        'atas_nama_pengirim' => 'BEM KM UNAND',
        'tanggal_bayar' => now()->toDateTimeString(),
        'bukti_transfer' => UploadedFile::fake()->image('multi-proof.jpg'),
    ])->assertSessionHasNoErrors();

    Mail::assertSent(PaymentReceiptMail::class, function (PaymentReceiptMail $mail): bool {
        $html = $mail->render();

        return $mail->hasTo('syakur.multi@gmail.com')
            && (float) $mail->receipt['amount_paid'] === 2400000.0
            && (float) $mail->receipt['invoice_total'] === 2400000.0
            && count($mail->receipt['items']) === 2
            && str_contains($html, '2.400.000,00')
            && str_contains($html, '1A.16')
            && str_contains($html, '1B.03')
            && str_contains($html, 'background-color:#ffffff')
            && ! str_contains($html, '#0d1526');
    });
});

it('records agreement consent on invitee package submission and recalculates group billing when a roommate cancels', function () {
    $geo = batchRev20Hierarchy();
    ['building' => $buildingA, 'room' => $roomA] = batchRev20Room('A', '(A) RPX', '1B.32', 2, 'perempuan', 'standar');
    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
    ]);
    ResidenceRate::create([
        'gedung_id' => $buildingA->id,
        'tipe_kamar' => 'standar',
        'unit' => 'year',
        'amount' => 2500000,
        'room_amount' => 5000000,
    ]);

    $admin = User::factory()->create();
    $admin->assignRole('staff_admin');
    $policy = ResidencePolicy::create([
        'category' => 'local_non_kipk',
        'version' => 1,
        'published_at' => now(),
        'created_by' => $admin->id,
        'settings' => [
            'open' => true,
            'building_ids' => [$buildingA->id],
            'documents' => ['surat_perjanjian_tinggal_di_andalas_residence'],
            'agreement_clauses' => ResidencePolicyService::defaultAgreementClauses('local_non_kipk'),
            'reservation_hours' => 168,
            'month_days' => 30,
            'day_basis' => 'nights',
            'rates' => [
                [
                    'gedung_id' => $buildingA->id,
                    'type' => 'standar',
                    'unit' => 'year',
                    'amount' => 2500000,
                    'room_amount' => 5000000,
                ],
            ],
        ],
    ]);

    $host = batchRev20CompleteStudent($geo, 'HOST MAHASISWA', '2511520101', 'host@student.unand.ac.id');
    $friend = batchRev20CompleteStudent($geo, 'TEMAN DIUNDANG', '2511520102', 'friend@student.unand.ac.id');

    // Host submits group registration inviting Friend
    $this->actingAs($host['user'])
        ->post(route('andalas.registrations.store'), [
            'periode_id' => $period->id,
            'preferences' => [['kamar_id' => $roomA->id]],
            'rate_unit' => 'period',
            'billing_basis' => 'group',
            'invitee_nims' => ['2511520102'],
            'agreement_accepted' => true,
        ])
        ->assertSessionHasNoErrors();

    $hostReg = ResidenceRegistration::where('student_profile_id', $host['profile']->id)->sole();
    $invitation = RoomInvitation::where('invitee_id', $friend['user']->id)->sole();

    // Friend accepts invitation -> both bills split to Rp 2.500.000
    $this->actingAs($friend['user'])
        ->put(route('andalas.room-invitations.update', $invitation), ['accept' => true])
        ->assertSessionHasNoErrors();

    $friendReg = ResidenceRegistration::where('student_profile_id', $friend['profile']->id)->sole();
    expect($friendReg->agreement_accepted_at)->toBeNull()
        ->and((float) $hostReg->fresh()->tagihan->total)->toBe(2500000.0)
        ->and((float) $friendReg->fresh()->tagihan->total)->toBe(2500000.0);

    // Friend submits permanent package with agreement_accepted = true -> agreement_accepted_at persisted!
    $this->actingAs($friend['user'])
        ->post(route('residence.package.submit', $friendReg), [
            'files' => [
                'surat_perjanjian_tinggal_di_andalas_residence' => UploadedFile::fake()->create('perjanjian.pdf', 50, 'application/pdf'),
            ],
            'agreement_accepted' => true,
        ])
        ->assertSessionHasNoErrors();

    expect($friendReg->fresh()->agreement_accepted_at)->not->toBeNull()
        ->and($friendReg->fresh()->agreement_clauses)->toHaveCount(5);

    // Now Host cancels to switch building -> Friend's invoice immediately recalculates from Rp 2.500.000 to Rp 5.000.000!
    $this->actingAs($host['user'])
        ->post(route('residence.cancel', $hostReg))
        ->assertRedirect(route('mahasiswa.registration'))
        ->assertSessionHasNoErrors();

    $friendRegFresh = $friendReg->fresh(['tagihan.items', 'roomContract', 'policy', 'studentProfile.user']);
    $contract = RoomContract::find($friendRegFresh->room_contract_id);

    expect($hostReg->fresh()->status->value)->toBe('cancelled')
        ->and($contract->occupants)->toBe(1)
        ->and($contract->members)->toBe([$friendReg->id])
        ->and((float) $friendRegFresh->tagihan->total)->toBe(5000000.0)
        ->and((float) $friendRegFresh->tagihan->items->first()->jumlah)->toBe(5000000.0)
        ->and(app(ResidenceWorkflow::class)->hasPendingGroupInvitations($friendRegFresh))->toBeFalse();
});

it('forces ASN billing_basis to person so ASN unit registration always bills 1 family unit', function () {
    $geo = batchRev20Hierarchy();
    ['building' => $buildingAsn, 'room' => $roomAsn] = batchRev20Room('ASN', 'Rusun ASN', 'ASN-101', 1, 'campur', 'premium');
    $buildingAsn->update(['allowed_categories' => ['asn']]);

    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
    ]);
    ResidenceRate::create([
        'gedung_id' => $buildingAsn->id,
        'tipe_kamar' => 'premium',
        'unit' => 'year',
        'amount' => 10800000,
        'room_amount' => 10800000,
    ]);

    $admin = User::factory()->create();
    $admin->assignRole('staff_admin');
    ResidencePolicy::create([
        'category' => 'asn',
        'version' => 1,
        'published_at' => now(),
        'created_by' => $admin->id,
        'settings' => [
            'open' => true,
            'always_open' => true,
            'building_ids' => [$buildingAsn->id],
            'documents' => [],
            'agreement_clauses' => ResidencePolicyService::defaultAgreementClauses('asn'),
            'reservation_hours' => 168,
            'month_days' => 30,
            'day_basis' => 'nights',
            'rates' => [
                [
                    'gedung_id' => $buildingAsn->id,
                    'type' => 'premium',
                    'unit' => 'year',
                    'amount' => 10800000,
                    'room_amount' => 10800000,
                ],
            ],
        ],
    ]);

    $asn = batchRev20CompleteStudent($geo, 'DOSEN ASN', '198001012010121001', 'dosen@unand.ac.id', 'laki_laki', 'asn');

    $this->actingAs($asn['user'])
        ->post(route('andalas.registrations.store'), [
            'periode_id' => $period->id,
            'preferences' => [['kamar_id' => $roomAsn->id]],
            'rate_unit' => 'period',
            'billing_basis' => 'room',
            'agreement_accepted' => true,
        ])
        ->assertSessionHasNoErrors();

    $reg = ResidenceRegistration::where('student_profile_id', $asn['profile']->id)->sole();
    expect($reg->billing_basis)->toBe('person')
        ->and((float) $reg->tagihan->total)->toBe(10800000.0);
});
