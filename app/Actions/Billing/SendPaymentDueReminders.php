<?php

namespace App\Actions\Billing;

use App\Enums\TagihanStatus;
use App\Models\PaymentBankAccount;
use App\Models\Pembayaran;
use App\Models\ResidenceRegistration;
use App\Models\Tagihan;
use App\Models\User;
use App\Notifications\PaymentDueReminderNotification;
use App\Services\BillingDocumentRenderer;
use App\Services\ResidenceWorkflow;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

class SendPaymentDueReminders
{
    public function __construct(private ResidenceWorkflow $workflow) {}

    /**
     * Send email reminders for unpaid invoices/installments whose due date hits a configured offset.
     *
     * @return array{sent: int, skipped: int}
     */
    public function handle(?Carbon $asOf = null): array
    {
        $tz = (string) config('residence.timezone', 'Asia/Jakarta');
        $today = ($asOf !== null ? $asOf->copy() : now())->timezone($tz)->startOfDay();
        $defaultOffsets = array_map(
            static fn (mixed $value): int => (int) $value,
            (array) config('residence.payment_reminder_offsets_days', [30, 15, 7, 3, 2, 1, 0, -1, -3, -7]),
        );
        $monthlyOffsets = array_map(
            static fn (mixed $value): int => (int) $value,
            (array) config('residence.payment_reminder_monthly_offsets_days', [3, 2, 1, 0, -1, -3, -7]),
        );

        if ($defaultOffsets === [] && $monthlyOffsets === []) {
            return ['sent' => 0, 'skipped' => 0];
        }

        $bankAccounts = PaymentBankAccount::query()
            ->where('is_active', true)
            ->orderBy('bank_name')
            ->orderBy('account_number')
            ->get(['bank_name', 'account_number', 'account_name'])
            ->map(static fn (PaymentBankAccount $account): array => [
                'bank_name' => (string) $account->bank_name,
                'account_number' => (string) $account->account_number,
                'account_name' => (string) $account->account_name,
            ])
            ->all();

        $sent = 0;
        $skipped = 0;

        Tagihan::query()
            ->whereIn('status', [TagihanStatus::Terbit->value, TagihanStatus::Sebagian->value])
            ->where('total', '>', 0)
            ->orderBy('id')
            ->chunkById(100, function (Collection $invoices) use ($today, $tz, $defaultOffsets, $monthlyOffsets, $bankAccounts, &$sent, &$skipped): void {
                foreach ($invoices as $candidate) {
                    $dispatched = DB::transaction(function () use ($candidate, $today, $tz, $defaultOffsets, $monthlyOffsets, $bankAccounts): bool {
                        $invoice = Tagihan::query()
                            ->lockForUpdate()
                            ->with([
                                'mahasiswa.user',
                                'jadwalCicilan',
                                'registration.policy',
                                'registration.documents',
                                'registration.reservedRoom.lantai.gedung',
                                'registration.placement.kamar.lantai.gedung',
                                'registration.application',
                            ])
                            ->find($candidate->id);

                        if ($invoice === null
                            || ! in_array($invoice->status, [TagihanStatus::Terbit, TagihanStatus::Sebagian], true)) {
                            return false;
                        }

                        $registration = $invoice->registration;
                        if ($registration !== null && $this->shouldSkipRegistration($registration)) {
                            return false;
                        }

                        $total = (float) $invoice->total;
                        $paid = (float) $invoice->total_dibayar;
                        $remaining = max(0.0, $total - $paid);
                        $pendingTotal = (float) Pembayaran::query()
                            ->where('tagihan_id', $invoice->id)
                            ->where('status', 'menunggu_verifikasi')
                            ->sum('nominal');
                        $covered = $paid + $pendingTotal;
                        $unsubmittedRemaining = max(0.0, $remaining - $pendingTotal);

                        if ($unsubmittedRemaining <= 0.005) {
                            return false;
                        }

                        if ($registration !== null
                            && $registration->workflow_version === 2
                            && $registration->completed_at === null
                            && $covered <= 0.005
                            && ! $this->workflow->paymentUnlocked($registration)) {
                            return false;
                        }

                        $target = $this->resolveDueTarget($invoice, $registration, $covered, $unsubmittedRemaining, $tz);
                        if ($target === null) {
                            return false;
                        }

                        $applicableOffsets = $this->isMonthlyInvoice($registration)
                            ? $monthlyOffsets
                            : $defaultOffsets;
                        $daysUntilDue = (int) $today->diffInDays($target['due_date'], false);
                        if (! in_array($daysUntilDue, $applicableOffsets, true)) {
                            return false;
                        }

                        $user = $invoice->mahasiswa?->user;
                        $userHasEmail = $user !== null && $this->userHasDeliverableEmail($user);
                        $guestEmail = ! $userHasEmail ? $this->resolveGuestEmail($registration) : null;
                        if (! $userHasEmail && $guestEmail === null) {
                            return false;
                        }

                        $dueDateString = $target['due_date']->toDateString();
                        $offsetToken = $daysUntilDue > 0
                            ? "h-{$daysUntilDue}"
                            : ($daysUntilDue === 0 ? 'h0' : 'h+'.abs($daysUntilDue));
                        $reminderKey = ($target['termin_ke'] !== null ? "t{$target['termin_ke']}" : 'full')
                            .':'.$dueDateString.':'.$offsetToken;

                        $inserted = DB::table('payment_reminders')->insertOrIgnore([
                            'id' => (string) Str::uuid(),
                            'tagihan_id' => $invoice->id,
                            'termin_ke' => $target['termin_ke'],
                            'due_date' => $dueDateString,
                            'reminder_key' => $reminderKey,
                            'amount_due' => round($target['amount_due'], 2),
                            'sent_at' => now(),
                            'created_at' => now(),
                            'updated_at' => now(),
                        ]);

                        if ($inserted === 0) {
                            return false;
                        }

                        $room = $registration?->placement !== null
                            ? $registration->placement->kamar
                            : $registration?->reservedRoom;
                        $building = $room?->lantai?->gedung;
                        $roomLabel = $room !== null
                            ? trim(($building?->nama_gedung ? $building->nama_gedung.' · ' : '').'Kamar '.$room->nomor_kamar)
                            : null;

                        $portalUrl = $registration?->application?->booking_token
                            ? route('public-booking.show', ['token' => $registration->application->booking_token])
                            : route('mahasiswa.tagihan.show', ['tagihan' => $invoice->id]);

                        $recipientName = $user?->nama ?? 'Penghuni Asrama';

                        $notification = new PaymentDueReminderNotification(
                            invoiceId: (string) $invoice->id,
                            invoiceNumber: (string) $invoice->nomor,
                            recipientName: (string) $recipientName,
                            roomLabel: $roomLabel,
                            terminKe: $target['termin_ke'],
                            dueDateLabel: $target['due_date_label'],
                            daysUntilDue: $daysUntilDue,
                            amountDue: $target['amount_due'],
                            remainingTotal: $unsubmittedRemaining,
                            portalUrl: $portalUrl,
                            bankAccounts: $bankAccounts,
                            reminderKey: $reminderKey,
                        );

                        if ($userHasEmail && $user !== null) {
                            $user->notify($notification);
                        } else {
                            Notification::route('mail', (string) $guestEmail)->notify($notification);
                        }

                        return true;
                    });

                    if ($dispatched) {
                        $sent++;
                    } else {
                        $skipped++;
                    }
                }
            });

        return ['sent' => $sent, 'skipped' => $skipped];
    }

    private function shouldSkipRegistration(ResidenceRegistration $registration): bool
    {
        $statusValue = $registration->status->value;
        if (in_array($statusValue, ['draft', 'rejected', 'cancelled'], true)) {
            return true;
        }

        if ($registration->is_kipk || $registration->funding === 'sponsor' || $registration->stay_kind === 'summer_course') {
            return true;
        }

        return false;
    }

    private function isMonthlyInvoice(?ResidenceRegistration $registration): bool
    {
        if ($registration === null) {
            return false;
        }

        return $registration->rate_unit === 'month' || $registration->payment_plan === 'monthly';
    }

    /**
     * @return array{termin_ke: int|null, amount_due: float, due_date: Carbon, due_date_label: string}|null
     */
    private function resolveDueTarget(
        Tagihan $invoice,
        ?ResidenceRegistration $registration,
        float $covered,
        float $unsubmittedRemaining,
        string $tz,
    ): ?array {
        $activeTerms = $invoice->jadwalCicilan
            ->where('status', '!=', 'diganti')
            ->sortBy('termin_ke')
            ->values();

        if ($activeTerms->isNotEmpty()) {
            $cumulative = 0.0;
            foreach ($activeTerms as $term) {
                $cumulative += (float) $term->jumlah;
                if ($cumulative > $covered + 0.005) {
                    $dateString = Carbon::parse($term->jatuh_tempo)->toDateString();
                    $dueDate = Carbon::parse($dateString, $tz)->startOfDay();

                    return [
                        'termin_ke' => (int) $term->termin_ke,
                        'amount_due' => min($unsubmittedRemaining, max(0.0, $cumulative - $covered)),
                        'due_date' => $dueDate,
                        'due_date_label' => BillingDocumentRenderer::formatDate($dateString).', 23:59 WIB',
                    ];
                }
            }

            return null;
        }

        if ($invoice->jatuh_tempo !== null) {
            $dateString = $invoice->jatuh_tempo->toDateString();
            $dueDate = Carbon::parse($dateString, $tz)->startOfDay();

            return [
                'termin_ke' => null,
                'amount_due' => $unsubmittedRemaining,
                'due_date' => $dueDate,
                'due_date_label' => BillingDocumentRenderer::formatDate($dateString).', 23:59 WIB',
            ];
        }

        if ($registration?->reservation_expires_at !== null) {
            $expiresWib = $registration->reservation_expires_at->copy()->timezone($tz);

            return [
                'termin_ke' => null,
                'amount_due' => $unsubmittedRemaining,
                'due_date' => $expiresWib->copy()->startOfDay(),
                'due_date_label' => BillingDocumentRenderer::formatDate($expiresWib).', '.$expiresWib->format('H:i').' WIB',
            ];
        }

        return null;
    }

    private function userHasDeliverableEmail(User $user): bool
    {
        $routes = (array) $user->routeNotificationForMail();
        foreach ($routes as $raw) {
            if (! is_string($raw)) {
                continue;
            }
            $email = strtolower(trim($raw));
            if ($email !== ''
                && filter_var($email, FILTER_VALIDATE_EMAIL)
                && ! str_ends_with($email, '@import.invalid')
                && ! str_ends_with($email, '@guest.invalid')) {
                return true;
            }
        }

        return false;
    }

    private function resolveGuestEmail(?ResidenceRegistration $registration): ?string
    {
        $raw = $registration?->application?->recipient_email;
        if (! is_string($raw)) {
            return null;
        }
        $email = strtolower(trim($raw));
        if ($email === ''
            || ! filter_var($email, FILTER_VALIDATE_EMAIL)
            || str_ends_with($email, '@import.invalid')
            || str_ends_with($email, '@guest.invalid')) {
            return null;
        }

        return $email;
    }
}
