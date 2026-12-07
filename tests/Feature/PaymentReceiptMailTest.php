<?php

use App\Enums\TagihanStatus;
use App\Mail\PaymentReceiptMail;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\PaymentBankAccount;
use App\Models\Pembayaran;
use App\Models\Periode;
use App\Models\ResidenceRate;
use App\Models\Tagihan;
use App\Models\TagihanItem;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;

it('sends an E-Receipt email when student uploads payment proof and again with LUNAS stamp when verified', function () {
    Mail::fake();
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);

    $studentUser = User::factory()->student()->create([
        'nama' => 'SYAUQI NABIIH MARWA',
        'nim_nip' => '2211523012',
        'email' => '2211523012_syauqi@student.unand.ac.id',
        'no_hp' => '083184162245',
    ])->assignRole('mahasiswa');

    $student = MahasiswaProfil::create([
        'user_id' => $studentUser->id,
        'barcode_code' => 'BC-RECEIPT-1',
        'email_pribadi' => 'syauqinabiihmarwa@gmail.com',
        'status_huni' => 'calon',
    ]);

    $bank = PaymentBankAccount::create([
        'bank_name' => 'BSI',
        'account_number' => '7001234567',
        'account_name' => 'Andalas Residence UNAND',
        'is_active' => true,
    ]);

    $invoice = Tagihan::create([
        'nomor' => 'INV-2026-0099',
        'mahasiswa_id' => $student->id,
        'total' => 2500000,
        'total_dibayar' => 0,
        'status' => TagihanStatus::Terbit,
    ]);
    TagihanItem::create([
        'tagihan_id' => $invoice->id,
        'deskripsi' => 'Sewa Asrama Gedung A (RPX) - 1 Tahun',
        'kuantitas' => 1,
        'harga_satuan' => 2500000,
        'jumlah' => 2500000,
    ]);

    $this->actingAs($studentUser)->post(route('andalas.pembayaran.store'), [
        'tagihan_id' => $invoice->id,
        'jenis_pembayaran' => 'sewa_asrama',
        'nominal' => 2500000,
        'metode_pembayaran' => 'transfer_bank',
        'payment_bank_account_id' => $bank->id,
        'nama_bank' => 'BSI',
        'nomor_rekening_pengirim' => '1234567890',
        'atas_nama_pengirim' => 'SYAUQI NABIIH MARWA',
        'bukti_transfer' => UploadedFile::fake()->image('bukti.jpg'),
    ])->assertSessionHasNoErrors();

    $payment = Pembayaran::sole();

    Mail::assertSent(PaymentReceiptMail::class, function (PaymentReceiptMail $mail) use ($payment): bool {
        $html = $mail->render();

        return $mail->hasTo('syauqinabiihmarwa@gmail.com')
            && $mail->hasCc('2211523012_syauqi@student.unand.ac.id')
            && $mail->pembayaran->id === $payment->id
            && str_contains($html, $payment->kode_transaksi)
            && str_contains($html, 'SYAUQI NABIIH MARWA')
            && str_contains($html, 'MENUNGGU VERIFIKASI BANK')
            && str_contains($html, '2.500.000,00');
    });

    Mail::fake();
    $admin = User::factory()->create()->assignRole('admin_layanan');
    $this->actingAs($admin)
        ->post(route('andalas.pembayaran.verify', $payment), ['status' => 'lunas'])
        ->assertSessionHasNoErrors();

    Mail::assertSent(PaymentReceiptMail::class, function (PaymentReceiptMail $mail) use ($payment): bool {
        $html = $mail->render();

        return $mail->hasTo('syauqinabiihmarwa@gmail.com')
            && $mail->pembayaran->id === $payment->id
            && $mail->receipt['is_paid'] === true
            && str_contains($html, 'LUNAS')
            && str_contains($html, 'INV-2026-0099');
    });
});

it('sends an E-Receipt email when a public stay applicant uploads payment proof', function () {
    Mail::fake();
    Storage::fake('local');
    $this->seed(RolePermissionSeeder::class);

    Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'angkatan_maba' => 2026,
        'tanggal_mulai' => now()->toDateString(),
        'tanggal_selesai' => now()->addYear()->toDateString(),
    ]);
    $building = Gedung::create([
        'kode_gedung' => 'A',
        'nama_gedung' => 'RPX (A)',
        'gender_peruntukan' => 'perempuan',
        'allowed_categories' => ['non_student', 'summer_course'],
        'room_types' => [['type' => 'standar', 'enabled' => true, 'max_capacity' => 2, 'facilities' => 'Dipan']],
    ]);
    $floor = Lantai::create(['gedung_id' => $building->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1', 'booking_open' => true]);
    $room = Kamar::create(['lantai_id' => $floor->id, 'nomor_kamar' => '1A.01', 'kapasitas' => 2, 'tipe_kamar' => 'standar', 'status' => 'kosong']);
    ResidenceRate::create(['gedung_id' => $building->id, 'tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 100000, 'student_amount' => 75000]);
    $bank = PaymentBankAccount::create(['bank_name' => 'BNI', 'account_number' => '888000111', 'account_name' => 'Andalas Residence', 'is_active' => true]);

    $response = $this->post(route('public-booking.store'), [
        'kind' => 'non_student',
        'nama' => 'Tamu Umum',
        'identity_number' => '1371019999990001',
        'email' => 'tamu.umum@gmail.com',
        'no_hp' => '081234567800',
        'gender' => 'perempuan',
        'kamar_id' => $room->id,
        'rate_unit' => 'day',
        'starts_at' => now()->addDays(2)->toDateString(),
        'ends_at' => now()->addDays(4)->toDateString(),
    ]);
    $response->assertRedirect();
    $token = basename((string) $response->headers->get('Location'));

    $this->post(route('public-booking.proof', ['token' => $token]), [
        'payment_bank_account_id' => $bank->id,
        'nama_bank' => 'BNI',
        'nomor_rekening_pengirim' => '555111222',
        'atas_nama_pengirim' => 'Tamu Umum',
        'tanggal_bayar' => now()->toDateString(),
        'bukti_transfer' => UploadedFile::fake()->image('proof.jpg'),
    ])->assertSessionHasNoErrors();

    Mail::assertSent(PaymentReceiptMail::class, fn (PaymentReceiptMail $mail): bool => $mail->hasTo('tamu.umum@gmail.com'));
});
