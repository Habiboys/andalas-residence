<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class EmailVerificationCodeNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public function __construct(
        public readonly string $code,
        public readonly string $recipientName,
        public readonly int $ttlMinutes,
    ) {
        $this->afterCommit();
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject("Kode Verifikasi Email: {$this->code} - Andalas Residence")
            ->view('emails.verify-email-code', [
                'code' => $this->code,
                'recipientName' => $this->recipientName,
                'ttlMinutes' => $this->ttlMinutes,
            ]);
    }
}
