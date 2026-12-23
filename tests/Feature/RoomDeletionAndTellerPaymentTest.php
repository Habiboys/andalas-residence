<?php

use App\Enums\ClientProfileCategory;
use App\Enums\TagihanStatus;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\PaymentBankAccount;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\ResidenceApplication;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\RoomType;
use App\Models\Tagihan;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

test('empty room can be deleted after occupants are moved out while preserving historical placement records', function () {
    $this->seed(RolePermissionSeeder::class);
    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);

    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
    ]);

    $building = Gedung::create([
        'kode_gedung' => 'A',
        'nama_gedung' => '(A) RPX',
        'gender_peruntukan' => 'perempuan',
        'allowed_categories' => ['local_non_kipk'],
        'room_types' => [['type' => 'standar', 'enabled' => true, 'max_capacity' => 2]],
    ]);
    $floor = Lantai::create([
        'gedung_id' => $building->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
        'booking_open' => true,
        'booking_priority' => 1,
    ]);
    $roomOld = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.04',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'status' => 'terisi_sebagian',
        'tarif_per_periode' => 2500000,
    ]);
    $roomNew = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.10',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'status' => 'kosong',
        'tarif_per_periode' => 2500000,
    ]);

    ResidenceRate::create([
        'gedung_id' => $building->id,
        'tipe_kamar' => 'standar',
        'unit' => 'year',
        'category' => ResidenceRate::DEFAULT_CATEGORY,
        'amount' => 2500000,
        'room_amount' => 5000000,
    ]);

    $fasilitator = User::factory()->create(['nama' => 'Fasilitator A', 'gender' => 'perempuan', 'status' => 'aktif']);
    $fasilitator->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasilitator->id, 'gedung_id' => $building->id, 'aktif' => true]);

    $studentUser = User::factory()->create([
        'nama' => 'Penghuni Pindah',
        'nim_nip' => '2611528001',
        'email' => '2611528001@student.unand.ac.id',
        'gender' => 'perempuan',
        'status' => 'aktif',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ]);
    $studentUser->assignRole('mahasiswa');
    $profile = MahasiswaProfil::create([
        'user_id' => $studentUser->id,
        'barcode_code' => 'BC-'.Str::uuid(),
        'angkatan' => 2026,
        'agama' => 'islam',
        'status_huni' => 'aktif',
    ]);

    $placement = PenempatanKamar::create([
        'mahasiswa_id' => $profile->id,
        'kamar_id' => $roomOld->id,
        'periode_id' => $period->id,
        'tanggal_mulai' => today()->toDateString(),
        'status' => 'aktif',
    ]);

    // 1. While occupied, deleting room 1A.04 must be blocked
    $this->actingAs($fasilitator)
        ->from(route('fasilitator.kelola-kamar'))
        ->delete(route('andalas.kamar.destroy', $roomOld))
        ->assertRedirect(route('fasilitator.kelola-kamar'))
        ->assertSessionHas('toast.type', 'error');

    expect(Kamar::find($roomOld->id))->not->toBeNull();

    // 2. Move the occupant from 1A.04 to 1A.10 (leaves historical 'berakhir' placement on 1A.04)
    $this->actingAs($fasilitator)
        ->post(route('andalas.pending-placements.move-occupant'), [
            'placement_id' => $placement->id,
            'target_kamar_id' => $roomNew->id,
            'old_room_condition' => 'ready',
            'reason' => '1A.04 kamar fasilitator',
        ])
        ->assertSessionHasNoErrors();

    expect($placement->fresh()->status)->toBe('berakhir');

    // 3. Now 1A.04 is empty — fasilitator can delete 1A.04 cleanly without FK error
    $this->actingAs($fasilitator)
        ->delete(route('andalas.kamar.destroy', $roomOld))
        ->assertRedirect(route('fasilitator.kelola-kamar'))
        ->assertSessionHas('toast.type', 'success');

    expect(Kamar::find($roomOld->id))->toBeNull();
    $placement->refresh();
    expect($placement->kamar_id)->toBeNull()
        ->and($placement->catatan)->toContain('1A.04');
});

test('payment proof upload allows empty sender account number for bank teller deposits on student and public flows', function () {
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);

    $bankAccount = PaymentBankAccount::create([
        'bank_name' => 'Bank Nagari',
        'account_number' => '2100020199999',
        'account_name' => 'RPL UNAND Asrama',
        'is_active' => true,
    ]);

    $studentUser = User::factory()->create([
        'nama' => 'Mahasiswa Teller',
        'nim_nip' => '2611528002',
        'email' => '2611528002@student.unand.ac.id',
        'gender' => 'laki_laki',
        'status' => 'aktif',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ]);
    $studentUser->assignRole('mahasiswa');
    $profile = MahasiswaProfil::create([
        'user_id' => $studentUser->id,
        'barcode_code' => 'BC-'.Str::uuid(),
        'angkatan' => 2026,
        'status_huni' => 'calon',
    ]);

    $invoice = Tagihan::create([
        'nomor' => 'INV-TELLER-01',
        'mahasiswa_id' => $profile->id,
        'status' => TagihanStatus::Terbit,
        'subtotal' => 2500000,
        'total' => 2500000,
        'total_dibayar' => 0,
        'amount_due_now' => 2500000,
        'tanggal_terbit' => today(),
    ]);

    // 1. Student payment proof upload without nomor_rekening_pengirim
    $this->actingAs($studentUser)
        ->post(route('andalas.pembayaran.store'), [
            'tagihan_id' => $invoice->id,
            'jenis_pembayaran' => 'sewa_asrama',
            'nominal' => 2500000,
            'metode_pembayaran' => 'transfer_bank',
            'payment_bank_account_id' => $bankAccount->id,
            'nama_bank' => 'Bank Nagari (Teller)',
            'nomor_rekening_pengirim' => '',
            'atas_nama_pengirim' => 'Mahasiswa Teller',
            'tanggal_bayar' => now()->format('Y-m-d H:i:s'),
            'bukti_transfer' => UploadedFile::fake()->image('slip-teller.jpg'),
        ])
        ->assertSessionHasNoErrors();

    $studentPayment = Pembayaran::where('tagihan_id', $invoice->id)->firstOrFail();
    expect($studentPayment->nomor_rekening_pengirim)->toBeNull()
        ->and($studentPayment->nama_bank)->toBe('Bank Nagari (Teller)');

    // 2. Public stay payment proof upload without nomor_rekening_pengirim
    $policy = ResidencePolicy::create([
        'category' => 'non_student',
        'version' => 1,
        'published_at' => now(),
        'settings' => ['open' => true, 'building_ids' => [], 'rates' => [], 'month_days' => 30, 'day_basis' => 'nights'],
    ]);
    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
    ]);
    $publicInvoice = Tagihan::create([
        'nomor' => 'INV-PUB-TELLER-01',
        'mahasiswa_id' => $profile->id,
        'status' => TagihanStatus::Terbit,
        'subtotal' => 250000,
        'total' => 250000,
        'total_dibayar' => 0,
        'amount_due_now' => 250000,
        'tanggal_terbit' => today(),
    ]);
    $token = Str::random(32);
    $application = ResidenceApplication::create([
        'number' => 'APP-TELLER-01',
        'booking_token' => $token,
        'kind' => 'non_student',
        'institution' => 'Perorangan',
        'recipient_email' => 'tamu.teller@example.com',
        'applicant_name' => 'Tamu Teller',
        'applicant_phone' => '+6281234567890',
        'letter_path' => 'dummy.pdf',
        'starts_at' => today()->addDay(),
        'ends_at' => today()->addDays(2),
        'funding' => 'personal',
        'created_by' => $studentUser->id,
    ]);
    ResidenceRegistration::create([
        'student_profile_id' => $profile->id,
        'periode_id' => $period->id,
        'residence_policy_id' => $policy->id,
        'residence_application_id' => $application->id,
        'tagihan_id' => $publicInvoice->id,
        'stay_kind' => 'non_student',
        'rate_unit' => 'day',
        'billing_basis' => 'room',
        'status' => 'submitted',
        'allocation_status' => 'held',
        'reservation_expires_at' => now()->addHours(12),
        'workflow_version' => 2,
    ]);

    $this->post(route('public-booking.proof', $token), [
        'payment_bank_account_id' => $bankAccount->id,
        'nama_bank' => 'BRI Teller',
        'nomor_rekening_pengirim' => '',
        'atas_nama_pengirim' => 'Tamu Teller',
        'tanggal_bayar' => now()->format('Y-m-d\TH:i'),
        'bukti_transfer' => UploadedFile::fake()->image('slip-public.jpg'),
    ])->assertSessionHasNoErrors();

    $publicPayment = Pembayaran::where('tagihan_id', $publicInvoice->id)->firstOrFail();
    expect($publicPayment->nomor_rekening_pengirim)->toBeNull()
        ->and($publicPayment->nama_bank)->toBe('BRI Teller');
});
