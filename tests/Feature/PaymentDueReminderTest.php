<?php

use App\Actions\Billing\SendPaymentDueReminders;
use App\Enums\TagihanStatus;
use App\Models\JadwalCicilan;
use App\Models\MahasiswaProfil;
use App\Models\PaymentBankAccount;
use App\Models\Pembayaran;
use App\Models\Tagihan;
use App\Models\User;
use App\Notifications\PaymentDueReminderNotification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;

function createReminderInvoiceFixture(array $overrides = []): array
{
    $user = User::factory()->student()->create([
        'nama' => $overrides['nama'] ?? 'REZKI',
        'email' => $overrides['email'] ?? fake()->unique()->safeEmail(),
        'nim_nip' => $overrides['nim_nip'] ?? fake()->unique()->numerify('26########'),
    ]);
    $profile = MahasiswaProfil::create([
        'user_id' => $user->id,
        'angkatan' => 2026,
        'email_pribadi' => array_key_exists('email_pribadi', $overrides)
            ? $overrides['email_pribadi']
            : fake()->unique()->safeEmail(),
        'barcode_code' => 'BC-REM-'.uniqid(),
    ]);
    $invoice = Tagihan::create([
        'nomor' => $overrides['nomor'] ?? 'REG-'.fake()->unique()->numerify('########'),
        'mahasiswa_id' => $profile->id,
        'status' => $overrides['status'] ?? TagihanStatus::Sebagian,
        'total' => $overrides['total'] ?? 7500000,
        'total_dibayar' => $overrides['total_dibayar'] ?? 1000000,
        'jatuh_tempo' => $overrides['jatuh_tempo'] ?? '2026-12-31',
    ]);

    if ($overrides['with_installments'] ?? true) {
        JadwalCicilan::create([
            'tagihan_id' => $invoice->id,
            'termin_ke' => 1,
            'jatuh_tempo' => '2026-12-16',
            'jumlah' => 1000000,
            'status' => 'lunas',
        ]);
        JadwalCicilan::create([
            'tagihan_id' => $invoice->id,
            'termin_ke' => 2,
            'jatuh_tempo' => $overrides['termin2_due'] ?? '2026-12-31',
            'jumlah' => 6500000,
            'status' => 'belum_bayar',
        ]);
    }

    return compact('user', 'profile', 'invoice');
}

it('sends installment payment reminders at configured offsets without duplicating on repeated runs', function (): void {
    Notification::fake();

    ['user' => $user, 'invoice' => $invoice] = createReminderInvoiceFixture();
    $action = app(SendPaymentDueReminders::class);

    // 14 days before due date -> skipped.
    expect($action->handle(Carbon::parse('2026-12-17 09:00:00', 'Asia/Jakarta'))['sent'])->toBe(0);
    Notification::assertNothingSent();

    // H-30 (1 Dec), H-15 (16 Dec), H-7 (24 Dec) -> sent for non-monthly invoices.
    expect($action->handle(Carbon::parse('2026-12-01 08:00:00', 'Asia/Jakarta'))['sent'])->toBe(1);
    expect($action->handle(Carbon::parse('2026-12-16 08:00:00', 'Asia/Jakarta'))['sent'])->toBe(1);
    expect($action->handle(Carbon::parse('2026-12-24 08:00:00', 'Asia/Jakarta'))['sent'])->toBe(1);

    // H-3 (28 Dec) -> sent once, repeated run same day -> skipped.
    expect($action->handle(Carbon::parse('2026-12-28 08:00:00', 'Asia/Jakarta'))['sent'])->toBe(1);
    expect($action->handle(Carbon::parse('2026-12-28 15:00:00', 'Asia/Jakarta'))['sent'])->toBe(0);

    // H-2 (29 Dec) -> sent.
    expect($action->handle(Carbon::parse('2026-12-29 08:00:00', 'Asia/Jakarta'))['sent'])->toBe(1);

    // H-5 (26 Dec) -> skipped.
    expect($action->handle(Carbon::parse('2026-12-26 08:00:00', 'Asia/Jakarta'))['sent'])->toBe(0);

    // H-0 (31 Dec, due date today) -> sent with Termin 2 Rp 6.500.000.
    expect($action->handle(Carbon::parse('2026-12-31 07:00:00', 'Asia/Jakarta'))['sent'])->toBe(1);

    // H+1 (1 Jan, overdue) -> sent.
    expect($action->handle(Carbon::parse('2027-01-01 07:00:00', 'Asia/Jakarta'))['sent'])->toBe(1);

    Notification::assertSentToTimes($user, PaymentDueReminderNotification::class, 7);
    Notification::assertSentTo($user, PaymentDueReminderNotification::class, function (PaymentDueReminderNotification $n) use ($invoice): bool {
        return $n->invoiceId === $invoice->id
            && $n->terminKe === 2
            && $n->daysUntilDue === 0
            && (float) $n->amountDue === 6500000.0
            && $n->reminderKey === 't2:2026-12-31:h0';
    });
});

it('skips sending when a pending verification proof covers the due term, and resumes if that proof is rejected', function (): void {
    Notification::fake();

    ['user' => $user, 'profile' => $profile, 'invoice' => $invoice] = createReminderInvoiceFixture();
    $payment = Pembayaran::create([
        'kode_transaksi' => 'PAY-PEND-1',
        'mahasiswa_id' => $profile->id,
        'tagihan_id' => $invoice->id,
        'jenis_pembayaran' => 'cicilan',
        'nominal' => 6500000,
        'termin_ke' => 2,
        'metode_pembayaran' => 'transfer_bank',
        'status' => 'menunggu_verifikasi',
    ]);

    $action = app(SendPaymentDueReminders::class);

    // Covered by pending proof -> no reminder on H-1.
    expect($action->handle(Carbon::parse('2026-12-30 08:00:00', 'Asia/Jakarta'))['sent'])->toBe(0);
    Notification::assertNothingSent();

    // Proof rejected -> next run on H-1 sends reminder!
    $payment->update(['status' => 'ditolak', 'catatan_verifikasi' => 'bukti transfer salah']);
    expect($action->handle(Carbon::parse('2026-12-30 09:00:00', 'Asia/Jakarta'))['sent'])->toBe(1);
    Notification::assertSentToTimes($user, PaymentDueReminderNotification::class, 1);
});

it('skips settled, cancelled, KIP-K, and synthetic-email-only invoices', function (): void {
    Notification::fake();

    createReminderInvoiceFixture(['status' => TagihanStatus::Lunas, 'total_dibayar' => 7500000]);
    createReminderInvoiceFixture(['status' => TagihanStatus::Batal]);
    createReminderInvoiceFixture(['email' => 'import@import.invalid', 'email_pribadi' => null]);

    $kipk = toBeFixture('local_non_kipk', 2);
    $kipkReg = toBeSubmit($kipk);
    $kipkReg->update(['is_kipk' => true]);
    $kipkReg->tagihan->update(['status' => TagihanStatus::Terbit, 'jatuh_tempo' => '2026-12-31']);

    Notification::fake();

    $result = app(SendPaymentDueReminders::class)->handle(Carbon::parse('2026-12-31 08:00:00', 'Asia/Jakarta'));
    expect($result['sent'])->toBe(0);
    Notification::assertNothingSent();
});

it('renders a clear Indonesian reminder email and runs cleanly via artisan command', function (): void {
    Notification::fake();
    $this->travelTo(Carbon::parse('2026-12-31 08:00:00', 'Asia/Jakarta'));

    PaymentBankAccount::create([
        'bank_name' => 'Bank Syariah Indonesia (BSI)',
        'account_number' => '7004496277',
        'account_name' => 'PN UNAND DPUB',
        'is_active' => true,
    ]);

    ['user' => $user, 'invoice' => $invoice] = createReminderInvoiceFixture(['nomor' => 'REG-26393949-3']);

    $this->artisan('billing:send-payment-reminders')
        ->expectsOutputToContain('1 terkirim')
        ->assertSuccessful();

    Notification::assertSentTo($user, PaymentDueReminderNotification::class, function (PaymentDueReminderNotification $notification) use ($user, $invoice): bool {
        $channels = $notification->via($user);
        $mail = $notification->toMail($user);
        $html = view($mail->view, $mail->viewData)->render();

        expect($channels)->toBe(['database', 'mail'])
            ->and($mail->subject)->toContain('REG-26393949-3', 'Termin 2', 'Jatuh Tempo Hari Ini')
            ->and($html)->toContain(
                'REZKI',
                'REG-26393949-3',
                'Termin 2',
                '31 Desember 2026, 23:59 WIB',
                'Rp 6.500.000',
                'Bank Syariah Indonesia (BSI)',
                '7004496277',
                route('mahasiswa.tagihan.show', ['tagihan' => $invoice->id]),
            );

        return true;
    });
});

it('sends reminders for non-installment invoices and skips locked v2 registrations without uploaded documents', function (): void {
    Notification::fake();

    ['user' => $singleUser, 'invoice' => $singleInvoice] = createReminderInvoiceFixture([
        'with_installments' => false,
        'status' => TagihanStatus::Terbit,
        'total' => 2500000,
        'total_dibayar' => 0,
        'jatuh_tempo' => '2026-12-31',
    ]);

    $locked = toBeFixture('local_non_kipk', 2);
    $lockedReg = toBeSubmit($locked);
    $lockedReg->tagihan->update(['status' => TagihanStatus::Terbit, 'jatuh_tempo' => '2026-12-31']);

    $result = app(SendPaymentDueReminders::class)->handle(Carbon::parse('2026-12-31 08:00:00', 'Asia/Jakarta'));

    expect($result['sent'])->toBe(1);
    Notification::assertSentTo($singleUser, PaymentDueReminderNotification::class, function (PaymentDueReminderNotification $n) use ($singleInvoice): bool {
        return $n->invoiceId === $singleInvoice->id
            && $n->terminKe === null
            && (float) $n->amountDue === 2500000.0
            && $n->reminderKey === 'full:2026-12-31:h0';
    });
    Notification::assertNotSentTo($locked['user'], PaymentDueReminderNotification::class);
});
