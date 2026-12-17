<?php

use App\Models\User;
use App\Notifications\EmailVerificationCodeNotification;
use App\Services\EmailVerificationCodeService;
use Database\Seeders\RolePermissionSeeder;
use Database\Seeders\SuperadminSeeder;
use Illuminate\Auth\Events\Verified;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;

it('issues a hashed 6-digit code, blocks unverified access to protected routes, and verifies on valid code', function (): void {
    Notification::fake();

    $user = User::factory()->unverified()->student()->create([
        'nama' => 'Budi Santoso',
        'email' => 'budi.baru@example.com',
    ]);

    // Unverified user is redirected to verification notice.
    $this->actingAs($user)
        ->get('/dashboard/redirect')
        ->assertRedirect(route('verification.notice'));

    $capturedCode = null;
    app(EmailVerificationCodeService::class)->issueAndSend($user);

    Notification::assertSentOnDemand(
        EmailVerificationCodeNotification::class,
        function (EmailVerificationCodeNotification $notification, array $channels, AnonymousNotifiable $notifiable) use (&$capturedCode): bool {
            $capturedCode = $notification->code;
            $mail = $notification->toMail($notifiable);
            $html = view($mail->view, $mail->viewData)->render();

            expect($notifiable->routes['mail'])->toBe('budi.baru@example.com')
                ->and($notification->code)->toMatch('/^\d{6}$/')
                ->and($html)->toContain('Budi Santoso', $notification->code, '15 menit');

            return true;
        },
    );

    $row = DB::table('email_verification_codes')->where('user_id', $user->id)->first();
    expect($row)->not->toBeNull()
        ->and($row->code_hash)->not->toBe($capturedCode);

    Event::fake([Verified::class]);

    $this->actingAs($user)
        ->post(route('verification.verify-code'), ['code' => $capturedCode])
        ->assertRedirect('/dashboard/redirect')
        ->assertSessionHasNoErrors();

    Event::assertDispatched(Verified::class);
    expect($user->fresh()->hasVerifiedEmail())->toBeTrue()
        ->and(DB::table('email_verification_codes')->where('user_id', $user->id)->exists())->toBeFalse();
});

it('invalidates the code after 5 wrong attempts', function (): void {
    Notification::fake();

    $user = User::factory()->unverified()->create(['email' => 'retry@example.com']);
    app(EmailVerificationCodeService::class)->issueAndSend($user);

    $capturedCode = null;
    Notification::assertSentOnDemand(EmailVerificationCodeNotification::class, function (EmailVerificationCodeNotification $n) use (&$capturedCode): bool {
        $capturedCode = $n->code;

        return true;
    });
    $wrongCode = $capturedCode === '000001' ? '000002' : '000001';

    for ($i = 1; $i <= 4; $i++) {
        $this->actingAs($user)
            ->post(route('verification.verify-code'), ['code' => $wrongCode])
            ->assertSessionHasErrors('code');

        $attempts = (int) DB::table('email_verification_codes')->where('user_id', $user->id)->value('attempts');
        expect($attempts)->toBe($i);
    }

    // 5th wrong attempt removes the code.
    $this->actingAs($user)
        ->post(route('verification.verify-code'), ['code' => $wrongCode])
        ->assertSessionHasErrors('code');

    expect($user->fresh()->hasVerifiedEmail())->toBeFalse()
        ->and(DB::table('email_verification_codes')->where('user_id', $user->id)->exists())->toBeFalse();
});

it('rejects expired verification codes', function (): void {
    Notification::fake();

    $user = User::factory()->unverified()->create(['email' => 'expired@example.com']);
    app(EmailVerificationCodeService::class)->issueAndSend($user);

    $capturedCode = null;
    Notification::assertSentOnDemand(EmailVerificationCodeNotification::class, function (EmailVerificationCodeNotification $n) use (&$capturedCode): bool {
        $capturedCode = $n->code;

        return true;
    });

    $this->travel(16)->minutes();

    $this->actingAs($user)
        ->post(route('verification.verify-code'), ['code' => $capturedCode])
        ->assertSessionHasErrors('code');

    expect($user->fresh()->hasVerifiedEmail())->toBeFalse()
        ->and(DB::table('email_verification_codes')->where('user_id', $user->id)->exists())->toBeFalse();
});

it('enforces a 60-second resend cooldown and bypasses it when the user changes email', function (): void {
    Notification::fake();

    $user = User::factory()->unverified()->create(['email' => 'cooldown@example.com']);

    $this->actingAs($user)
        ->post(route('verification.code.resend'))
        ->assertSessionHasNoErrors()
        ->assertSessionHas('status', 'verification-code-sent');

    // Immediate resend is blocked by cooldown.
    $this->actingAs($user)
        ->post(route('verification.code.resend'))
        ->assertSessionHasErrors('resend');

    // After 61 seconds resend succeeds again.
    $this->travel(61)->seconds();
    $this->actingAs($user)
        ->post(route('verification.code.resend'))
        ->assertSessionHasNoErrors();

    Notification::assertSentOnDemandTimes(EmailVerificationCodeNotification::class, 2);

    // Changing email on a verified user resets email_verified_at and immediately sends OTP to the new email.
    $user->forceFill(['email_verified_at' => now()])->save();
    Notification::fake();

    $this->actingAs($user)
        ->patch(route('profile.update'), [
            'name' => $user->nama,
            'email' => 'new-address@example.com',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('profile.edit'));

    expect($user->fresh()->hasVerifiedEmail())->toBeFalse();
    Notification::assertSentOnDemand(
        EmailVerificationCodeNotification::class,
        fn (EmailVerificationCodeNotification $n, array $channels, AnonymousNotifiable $notifiable): bool => $notifiable->routes['mail'] === 'new-address@example.com',
    );
});

it('marks existing users as verified via the backfill migration and persists email_verified_at for seeded and admin-created staff', function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->seed(SuperadminSeeder::class);

    $superadmin = User::where('email', 'superadmin.legacy@unand.ac.id')->firstOrFail();
    expect($superadmin->hasVerifiedEmail())->toBeTrue();

    // Admin creating an internal staff account automatically verifies it.
    $this->actingAs($superadmin)
        ->post(route('andalas.admin.users.store'), [
            'nim_nip' => 'STF-9988',
            'nama' => 'Staf Uji',
            'email' => 'staf.uji@unand.ac.id',
            'password' => 'Password123!',
            'role' => 'admin_layanan',
        ])
        ->assertSessionHasNoErrors();

    $staff = User::where('email', 'staf.uji@unand.ac.id')->firstOrFail();
    expect($staff->hasVerifiedEmail())->toBeTrue();

    // Backfill migration sets email_verified_at on pre-existing unverified rows.
    $legacy = User::factory()->unverified()->create(['email' => 'legacy.unverified@example.com']);
    expect($legacy->hasVerifiedEmail())->toBeFalse();

    $migration = require database_path('migrations/2026_12_17_095021_mark_existing_users_as_email_verified.php');
    $migration->up();

    expect($legacy->fresh()->hasVerifiedEmail())->toBeTrue();
});
