<?php

namespace App\Services;

use App\Mail\PaymentReceiptMail;
use App\Models\Pembayaran;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

class PaymentReceiptMailer
{
    public function send(Pembayaran $pembayaran): void
    {
        $recipients = $this->resolveRecipients($pembayaran);
        if ($recipients === []) {
            return;
        }

        $primary = array_shift($recipients);

        try {
            $pending = Mail::to($primary);
            if ($recipients !== []) {
                $pending->cc($recipients);
            }
            $pending->send(new PaymentReceiptMail($pembayaran));
        } catch (Throwable $exception) {
            Log::warning('Gagal mengirim E-Receipt pembayaran', [
                'pembayaran_id' => $pembayaran->id,
                'kode_transaksi' => $pembayaran->kode_transaksi,
                'recipients' => [$primary, ...$recipients],
                'message' => $exception->getMessage(),
            ]);
        }
    }

    /**
     * Collect valid, unique non-synthetic email addresses for the payer,
     * prioritizing personal email and public booking recipient email.
     *
     * @return list<string>
     */
    public function resolveRecipients(Pembayaran $pembayaran): array
    {
        $pembayaran->loadMissing([
            'mahasiswa.user',
            'tagihan.registration.application',
        ]);

        $candidates = [
            $pembayaran->tagihan?->registration?->application?->recipient_email,
            $pembayaran->mahasiswa?->email_pribadi,
            $pembayaran->mahasiswa?->user?->email,
        ];

        $resolved = [];
        foreach ($candidates as $raw) {
            if (! is_string($raw)) {
                continue;
            }
            $email = strtolower(trim($raw));
            if ($email === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
                continue;
            }
            if (str_ends_with($email, '@import.invalid') || str_ends_with($email, '@guest.invalid')) {
                continue;
            }
            if (! in_array($email, $resolved, true)) {
                $resolved[] = $email;
            }
        }

        return $resolved;
    }
}
