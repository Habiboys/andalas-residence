<?php

namespace App\Services;

use App\Models\User;
use App\Notifications\EmailVerificationCodeNotification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

class EmailVerificationCodeService
{
    public function ttlMinutes(): int
    {
        return max(1, (int) config('residence.email_verification_code_ttl_minutes', 15));
    }

    public function cooldownSeconds(): int
    {
        return max(1, (int) config('residence.email_verification_resend_cooldown_seconds', 60));
    }

    public function maxAttempts(): int
    {
        return max(1, (int) config('residence.email_verification_max_attempts', 5));
    }

    public function cooldownRemainingSeconds(User $user): int
    {
        $record = DB::table('email_verification_codes')
            ->where('user_id', $user->id)
            ->first(['email', 'sent_at']);

        if ($record === null) {
            return 0;
        }

        if (strtolower(trim((string) $record->email)) !== strtolower(trim((string) $user->email))) {
            return 0;
        }

        $unlockTimestamp = Carbon::parse($record->sent_at)->addSeconds($this->cooldownSeconds())->timestamp;

        return max(0, $unlockTimestamp - now()->timestamp);
    }

    /**
     * @return array{sent: bool, retry_after: int, expires_at: Carbon|null}
     */
    public function issueAndSend(User $user, bool $enforceCooldown = true): array
    {
        $email = strtolower(trim((string) $user->email));
        if ($email === ''
            || ! filter_var($email, FILTER_VALIDATE_EMAIL)
            || str_ends_with($email, '@import.invalid')
            || str_ends_with($email, '@guest.invalid')) {
            return ['sent' => false, 'retry_after' => 0, 'expires_at' => null];
        }

        return DB::transaction(function () use ($user, $email, $enforceCooldown): array {
            $existing = DB::table('email_verification_codes')
                ->where('user_id', $user->id)
                ->lockForUpdate()
                ->first(['email', 'sent_at', 'expires_at']);

            if ($enforceCooldown
                && $existing !== null
                && strtolower(trim((string) $existing->email)) === $email) {
                $unlockAt = Carbon::parse($existing->sent_at)->addSeconds($this->cooldownSeconds());
                $remaining = max(0, $unlockAt->timestamp - now()->timestamp);
                if ($remaining > 0) {
                    return [
                        'sent' => false,
                        'retry_after' => $remaining,
                        'expires_at' => Carbon::parse($existing->expires_at),
                    ];
                }
            }

            $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
            $ttl = $this->ttlMinutes();
            $now = now();
            $expiresAt = $now->copy()->addMinutes($ttl);

            DB::table('email_verification_codes')->where('user_id', $user->id)->delete();
            DB::table('email_verification_codes')->insert([
                'id' => (string) Str::uuid(),
                'user_id' => $user->id,
                'email' => $email,
                'code_hash' => Hash::make($code),
                'attempts' => 0,
                'expires_at' => $expiresAt,
                'sent_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            Notification::route('mail', $email)->notify(
                new EmailVerificationCodeNotification($code, $user->nama ?: 'Penghuni', $ttl)
            );

            return [
                'sent' => true,
                'retry_after' => $this->cooldownSeconds(),
                'expires_at' => $expiresAt,
            ];
        });
    }

    /**
     * @return array{ok: bool, reason?: 'missing'|'expired'|'max_attempts'|'invalid', remaining_attempts?: int}
     */
    public function verify(User $user, string $rawCode): array
    {
        $email = strtolower(trim((string) $user->email));
        $code = preg_replace('/\D+/', '', $rawCode) ?? '';

        return DB::transaction(function () use ($user, $email, $code): array {
            $record = DB::table('email_verification_codes')
                ->where('user_id', $user->id)
                ->lockForUpdate()
                ->first();

            if ($record === null || strtolower(trim((string) $record->email)) !== $email) {
                return ['ok' => false, 'reason' => 'missing'];
            }

            if (Carbon::parse($record->expires_at)->isPast()) {
                DB::table('email_verification_codes')->where('user_id', $user->id)->delete();

                return ['ok' => false, 'reason' => 'expired'];
            }

            if (strlen($code) !== 6 || ! Hash::check($code, (string) $record->code_hash)) {
                $attempts = ((int) $record->attempts) + 1;
                $maxAttempts = $this->maxAttempts();

                if ($attempts >= $maxAttempts) {
                    DB::table('email_verification_codes')->where('user_id', $user->id)->delete();

                    return ['ok' => false, 'reason' => 'max_attempts', 'remaining_attempts' => 0];
                }

                DB::table('email_verification_codes')
                    ->where('user_id', $user->id)
                    ->update(['attempts' => $attempts, 'updated_at' => now()]);

                return [
                    'ok' => false,
                    'reason' => 'invalid',
                    'remaining_attempts' => $maxAttempts - $attempts,
                ];
            }

            DB::table('email_verification_codes')->where('user_id', $user->id)->delete();

            return ['ok' => true];
        });
    }
}
