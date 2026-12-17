<?php

namespace App\Notifications;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class PaymentDueReminderNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    /**
     * @param  list<array{bank_name: string, account_number: string, account_name: string}>  $bankAccounts
     */
    public function __construct(
        public readonly string $invoiceId,
        public readonly string $invoiceNumber,
        public readonly string $recipientName,
        public readonly ?string $roomLabel,
        public readonly ?int $terminKe,
        public readonly string $dueDateLabel,
        public readonly int $daysUntilDue,
        public readonly float $amountDue,
        public readonly float $remainingTotal,
        public readonly string $portalUrl,
        public readonly array $bankAccounts = [],
        public readonly ?string $reminderKey = null,
    ) {
        $this->afterCommit();
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        if (! $notifiable instanceof User) {
            return ['mail'];
        }

        $routes = (array) $notifiable->routeNotificationForMail();
        $hasValidMail = false;
        foreach ($routes as $raw) {
            if (! is_string($raw)) {
                continue;
            }
            $email = strtolower(trim($raw));
            if ($email !== ''
                && filter_var($email, FILTER_VALIDATE_EMAIL)
                && ! str_ends_with($email, '@import.invalid')
                && ! str_ends_with($email, '@guest.invalid')) {
                $hasValidMail = true;
                break;
            }
        }

        return $hasValidMail ? ['database', 'mail'] : ['database'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject($this->subjectLine())
            ->view('emails.payment-due-reminder', [
                'headline' => $this->headline(),
                'statusNote' => $this->statusNote(),
                'recipientName' => $this->recipientName,
                'invoiceNumber' => $this->invoiceNumber,
                'roomLabel' => $this->roomLabel,
                'terminKe' => $this->terminKe,
                'dueDateLabel' => $this->dueDateLabel,
                'amountDueFormatted' => 'Rp '.number_format($this->amountDue, 0, ',', '.'),
                'remainingTotalFormatted' => 'Rp '.number_format($this->remainingTotal, 0, ',', '.'),
                'showRemainingTotal' => abs($this->remainingTotal - $this->amountDue) > 0.5,
                'portalUrl' => $this->portalUrl,
                'bankAccounts' => $this->bankAccounts,
                'isOverdue' => $this->daysUntilDue < 0,
            ]);
    }

    /** @return array<string, mixed> */
    public function toArray(object $notifiable): array
    {
        return [
            'subject' => $this->subjectLine(),
            'message' => $this->summaryMessage(),
            'tagihan_id' => $this->invoiceId,
            'invoice_number' => $this->invoiceNumber,
            'termin_ke' => $this->terminKe,
            'amount_due' => $this->amountDue,
            'remaining_total' => $this->remainingTotal,
            'days_until_due' => $this->daysUntilDue,
            'due_date_label' => $this->dueDateLabel,
            'reminder_key' => $this->reminderKey,
        ];
    }

    public function subjectLine(): string
    {
        $termSuffix = $this->terminKe !== null ? " (Termin {$this->terminKe})" : '';

        if ($this->daysUntilDue === 0) {
            return "[Jatuh Tempo Hari Ini] Tagihan {$this->invoiceNumber}{$termSuffix} - Andalas Residence";
        }

        if ($this->daysUntilDue > 0) {
            return "[Pengingat Pembayaran] Tagihan {$this->invoiceNumber}{$termSuffix} Jatuh Tempo {$this->daysUntilDue} Hari Lagi";
        }

        $lateDays = abs($this->daysUntilDue);

        return "[Lewat Jatuh Tempo] Tagihan {$this->invoiceNumber}{$termSuffix} ({$lateDays} Hari)";
    }

    private function headline(): string
    {
        if ($this->daysUntilDue === 0) {
            return 'Batas Waktu Pembayaran Hari Ini';
        }

        if ($this->daysUntilDue > 0) {
            return "Pengingat Pembayaran ({$this->daysUntilDue} Hari Lagi)";
        }

        return 'Pembayaran Melewati Jatuh Tempo';
    }

    private function statusNote(): string
    {
        $stage = $this->terminKe !== null ? "pembayaran Termin {$this->terminKe}" : 'pelunasan tagihan asrama';

        if ($this->daysUntilDue === 0) {
            return "Tenggat {$stage} Anda jatuh pada hari ini ({$this->dueDateLabel}). Mohon segera menyelesaikan transfer dan mengunggah bukti pembayaran melalui portal.";
        }

        if ($this->daysUntilDue > 0) {
            return "Tenggat {$stage} Anda akan jatuh dalam {$this->daysUntilDue} hari ({$this->dueDateLabel}). Mohon mempersiapkan transfer dan mengunggah bukti pembayaran sebelum batas waktu berakhir.";
        }

        $lateDays = abs($this->daysUntilDue);

        return "Berdasarkan catatan akun Anda, {$stage} telah melewati jatuh tempo selama {$lateDays} hari ({$this->dueDateLabel}) dan belum terdapat pembayaran yang tercatat. Mohon segera menyelesaikan pembayaran atau menghubungi pengelola asrama.";
    }

    private function summaryMessage(): string
    {
        $amount = 'Rp '.number_format($this->amountDue, 0, ',', '.');
        $termLabel = $this->terminKe !== null ? " Termin {$this->terminKe}" : '';

        if ($this->daysUntilDue === 0) {
            return "Tagihan {$this->invoiceNumber}{$termLabel} sebesar {$amount} jatuh tempo hari ini ({$this->dueDateLabel}).";
        }

        if ($this->daysUntilDue > 0) {
            return "Tagihan {$this->invoiceNumber}{$termLabel} sebesar {$amount} jatuh tempo dalam {$this->daysUntilDue} hari ({$this->dueDateLabel}).";
        }

        $lateDays = abs($this->daysUntilDue);

        return "Tagihan {$this->invoiceNumber}{$termLabel} sebesar {$amount} telah melewati jatuh tempo {$lateDays} hari ({$this->dueDateLabel}).";
    }
}
