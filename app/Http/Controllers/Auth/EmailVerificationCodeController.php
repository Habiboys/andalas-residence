<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Services\EmailVerificationCodeService;
use Illuminate\Auth\Events\Verified;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class EmailVerificationCodeController extends Controller
{
    public function verify(Request $request, EmailVerificationCodeService $service): RedirectResponse
    {
        $user = $request->user();
        $home = rtrim((string) config('fortify.home', '/dashboard/redirect'), '/').'?verified=1';

        if ($user->hasVerifiedEmail()) {
            return redirect()->intended($home);
        }

        $normalized = preg_replace('/\D+/', '', (string) $request->input('code', '')) ?? '';
        $request->merge(['code' => $normalized]);
        $validated = $request->validate([
            'code' => ['required', 'string', 'regex:/^\d{6}$/'],
        ], [
            'code.required' => 'Masukkan kode verifikasi 6 digit.',
            'code.regex' => 'Kode verifikasi harus berupa 6 digit angka.',
        ]);

        $result = $service->verify($user, $validated['code']);
        if (! $result['ok']) {
            $message = match ($result['reason'] ?? 'invalid') {
                'missing' => 'Kode verifikasi tidak ditemukan. Silakan klik "Kirim Ulang Kode".',
                'expired' => 'Kode verifikasi sudah kedaluwarsa. Silakan klik "Kirim Ulang Kode".',
                'max_attempts' => 'Terlalu banyak percobaan salah (5 kali). Kode sebelumnya dibatalkan; silakan kirim ulang kode baru.',
                default => 'Kode verifikasi salah. Sisa percobaan: '.($result['remaining_attempts'] ?? 0).' kali.',
            };

            throw ValidationException::withMessages(['code' => $message]);
        }

        if ($user->markEmailAsVerified()) {
            event(new Verified($user));
        }

        return redirect()->intended($home)->with('toast', [
            'type' => 'success',
            'message' => 'Alamat email berhasil diverifikasi.',
        ]);
    }

    public function resend(Request $request, EmailVerificationCodeService $service): RedirectResponse
    {
        $user = $request->user();
        if ($user->hasVerifiedEmail()) {
            return redirect()->intended((string) config('fortify.home', '/dashboard/redirect'));
        }

        $result = $service->issueAndSend($user, enforceCooldown: true);
        if (! $result['sent'] && $result['retry_after'] > 0) {
            throw ValidationException::withMessages([
                'resend' => "Mohon tunggu {$result['retry_after']} detik sebelum meminta kode verifikasi baru.",
            ]);
        }

        return back()->with('status', 'verification-code-sent');
    }
}
