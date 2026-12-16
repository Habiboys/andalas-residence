<?php

namespace App\Http\Responses;

use Illuminate\Http\JsonResponse;
use Laravel\Fortify\Contracts\SuccessfulPasswordResetLinkRequestResponse as SuccessfulPasswordResetLinkRequestResponseContract;
use Laravel\Fortify\Fortify;
use Symfony\Component\HttpFoundation\Response;

class SuccessfulPasswordResetLinkRequestResponse implements SuccessfulPasswordResetLinkRequestResponseContract
{
    public function __construct(protected string $status) {}

    public function toResponse($request): Response
    {
        $broker = (string) config('auth.defaults.passwords', 'users');
        $expireMinutes = max(1, (int) config("auth.passwords.{$broker}.expire", 60));
        $expiresAt = now()->addMinutes($expireMinutes)->timestamp;
        $sentEmail = strtolower(trim((string) $request->input(Fortify::email(), '')));

        if ($request->hasSession()) {
            $request->session()->put('password_reset_sent_until', $expiresAt);
            if ($sentEmail !== '') {
                $request->session()->put('password_reset_sent_email', $sentEmail);
            }
        }

        return $request->wantsJson()
            ? new JsonResponse([
                'message' => trans($this->status),
                'expires_at' => $expiresAt,
                'expire_minutes' => $expireMinutes,
            ], 200)
            : back()->with('status', trans($this->status));
    }
}
