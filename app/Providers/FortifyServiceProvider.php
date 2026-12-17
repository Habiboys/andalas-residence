<?php

namespace App\Providers;

use App\Actions\Fortify\CreateNewUser;
use App\Actions\Fortify\ResetUserPassword;
use App\Http\Responses\LoginResponse;
use App\Http\Responses\LogoutResponse;
use App\Http\Responses\RegisterResponse;
use App\Http\Responses\SuccessfulPasswordResetLinkRequestResponse;
use App\Models\Departemen;
use App\Models\Faculty;
use App\Models\Prodi;
use App\Models\User;
use App\Services\EmailVerificationCodeService;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Laravel\Fortify\Contracts\LoginResponse as LoginResponseContract;
use Laravel\Fortify\Contracts\LogoutResponse as LogoutResponseContract;
use Laravel\Fortify\Contracts\RegisterResponse as RegisterResponseContract;
use Laravel\Fortify\Contracts\SuccessfulPasswordResetLinkRequestResponse as SuccessfulPasswordResetLinkRequestResponseContract;
use Laravel\Fortify\Features;
use Laravel\Fortify\Fortify;

class FortifyServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->singleton(LoginResponseContract::class, LoginResponse::class);
        $this->app->singleton(LogoutResponseContract::class, LogoutResponse::class);
        $this->app->singleton(RegisterResponseContract::class, RegisterResponse::class);
        $this->app->bind(SuccessfulPasswordResetLinkRequestResponseContract::class, SuccessfulPasswordResetLinkRequestResponse::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureActions();
        $this->configureAuthentication();
        $this->configurePasswordResetMail();
        $this->configureViews();
        $this->configureRateLimiting();
    }

    private function configurePasswordResetMail(): void
    {
        ResetPassword::toMailUsing(function (object $notifiable, string $token): MailMessage {
            $email = method_exists($notifiable, 'getEmailForPasswordReset')
                ? $notifiable->getEmailForPasswordReset()
                : ($notifiable->email ?? '');

            $resetUrl = url(route('password.reset', [
                'token' => $token,
                'email' => $email,
            ], false));

            $expireMinutes = (int) config('auth.passwords.'.config('auth.defaults.passwords').'.expire', 60);

            return (new MailMessage)
                ->subject('Atur Ulang Kata Sandi - Andalas Residence')
                ->greeting('Halo, '.($notifiable->name ?? 'Penghuni').'!')
                ->line('Anda menerima email ini karena ada permintaan untuk mengatur ulang kata sandi akun Andalas Residence Anda.')
                ->action('Atur Ulang Kata Sandi', $resetUrl)
                ->line("Tautan pemulihan kata sandi ini hanya berlaku selama {$expireMinutes} menit.")
                ->line('Jika Anda tidak merasa mengajukan permintaan ini, abaikan email ini dan kata sandi Anda tetap aman.')
                ->salutation('Salam hormat, Pengelola Andalas Residence');
        });
    }

    /**
     * Configure Fortify actions.
     */
    private function configureActions(): void
    {
        Fortify::resetUserPasswordsUsing(ResetUserPassword::class);
        Fortify::createUsersUsing(CreateNewUser::class);
    }

    private function configureAuthentication(): void
    {
        Fortify::authenticateUsing(function (Request $request) {
            $rawLogin = trim((string) $request->input('email', ''));
            if ($rawLogin === '') {
                return null;
            }
            $lowerLogin = strtolower($rawLogin);
            $user = User::query()
                ->whereRaw('LOWER(email) = ?', [$lowerLogin])
                ->orWhere('nim_nip', $rawLogin)
                ->orWhereHas('mahasiswaProfil', static function ($query) use ($lowerLogin): void {
                    $query->whereRaw('LOWER(email_pribadi) = ?', [$lowerLogin]);
                })
                ->first();

            if ($user && ($user->status === 'aktif' || $user->inactive_reason === 'letter_issued') && Hash::check((string) $request->password, $user->password)) {
                return $user;
            }

            if ($user && filled($user->sso_id) && ($user->status === 'aktif' || $user->inactive_reason === 'letter_issued')) {
                throw ValidationException::withMessages([
                    Fortify::username() => 'Kata sandi tidak cocok. Akun ini terdaftar via SSO UNAND — masuk melalui tombol SSO UNAND, atau gunakan menu "Lupa password?" dengan email pribadi Anda untuk membuat kata sandi lokal.',
                ]);
            }

            return null;
        });
    }

    /**
     * Configure Fortify views.
     */
    private function configureViews(): void
    {
        Fortify::registerView(fn (Request $request) => Inertia::render('auth/register', [
            'fakultas' => Faculty::orderBy('name')->get(['id', 'name']),
            'departemen' => Departemen::orderBy('name')->get(['id', 'name', 'faculty_id']),
            'prodi' => Prodi::orderBy('name')->get(['id', 'name', 'jenjang', 'departemen_id']),
            'initialCategory' => (string) $request->query('category', ''),
            'ssoAsnUrl' => route('sso.redirect', ['intent' => 'asn']),
        ]));

        Fortify::loginView(fn (Request $request) => Inertia::render('auth/login', [
            'canResetPassword' => Features::enabled(Features::resetPasswords()),
            'status' => $request->session()->get('status'),
            'ssoUrl' => route('sso.redirect'),
            'ssoAsnUrl' => route('sso.redirect', ['intent' => 'asn']),
        ]));

        Fortify::resetPasswordView(fn (Request $request) => Inertia::render('auth/reset-password', [
            'email' => $request->email,
            'token' => $request->route('token'),
            'passwordRules' => Password::defaults()->toPasswordRulesString(),
        ]));

        Fortify::requestPasswordResetLinkView(function (Request $request) {
            $broker = (string) config('auth.defaults.passwords', 'users');
            $expireMinutes = max(1, (int) config("auth.passwords.{$broker}.expire", 60));
            $sentUntil = $request->session()->get('password_reset_sent_until');
            $activeSentUntil = is_numeric($sentUntil) && (int) $sentUntil > now()->timestamp
                ? (int) $sentUntil
                : null;

            return Inertia::render('auth/forgot-password', [
                'status' => $request->session()->get('status'),
                'resetLinkExpireMinutes' => $expireMinutes,
                'resetLinkSentUntil' => $activeSentUntil,
                'resetLinkSentEmail' => $activeSentUntil !== null
                    ? $request->session()->get('password_reset_sent_email')
                    : null,
            ]);
        });

        Fortify::verifyEmailView(function (Request $request) {
            $user = $request->user();
            $service = app(EmailVerificationCodeService::class);
            $retryAfter = $user !== null ? $service->cooldownRemainingSeconds($user) : 0;

            return Inertia::render('auth/verify-email', [
                'status' => $request->session()->get('status'),
                'email' => $user?->email ?? '',
                'codeTtlMinutes' => $service->ttlMinutes(),
                'resendCooldownSeconds' => $service->cooldownSeconds(),
                'resendRetryAfter' => $retryAfter,
                'maxAttempts' => $service->maxAttempts(),
            ]);
        });

    }

    /**
     * Configure rate limiting.
     */
    private function configureRateLimiting(): void
    {

        RateLimiter::for('login', function (Request $request) {
            $throttleKey = Str::transliterate(Str::lower($request->input(Fortify::username())).'|'.$request->ip());

            return Limit::perMinute(5)->by($throttleKey);
        });

    }
}
