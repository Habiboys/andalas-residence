<?php

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Support\Facades\Notification;
use Laravel\Fortify\Features;

beforeEach(function () {
    $this->skipUnlessFortifyHas(Features::resetPasswords());
});

test('reset password link screen can be rendered', function () {
    $response = $this->get(route('password.request'));

    $response->assertOk();
});

test('reset password link can be requested', function () {
    Notification::fake();

    $user = User::factory()->create();

    $this->post(route('password.email'), ['email' => $user->email]);

    Notification::assertSentTo($user, ResetPassword::class);
});

test('reset password screen can be rendered', function () {
    Notification::fake();

    $user = User::factory()->create();

    $this->post(route('password.email'), ['email' => $user->email]);

    Notification::assertSentTo($user, ResetPassword::class, function ($notification) {
        $response = $this->get(route('password.reset', $notification->token));

        $response->assertOk();

        return true;
    });
});

test('password can be reset with valid token', function () {
    Notification::fake();

    $user = User::factory()->create();

    $this->post(route('password.email'), ['email' => $user->email]);

    Notification::assertSentTo($user, ResetPassword::class, function ($notification) use ($user) {
        $response = $this->post(route('password.update'), [
            'token' => $notification->token,
            'email' => $user->email,
            'password' => 'password',
            'password_confirmation' => 'password',
        ]);

        $response
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('login'));

        return true;
    });
});

test('password cannot be reset with invalid token', function () {
    $user = User::factory()->create();

    $response = $this->post(route('password.update'), [
        'token' => 'invalid-token',
        'email' => $user->email,
        'password' => 'newpassword123',
        'password_confirmation' => 'newpassword123',
    ]);

    $response->assertSessionHasErrors('email');
});

test('password reset uses indonesian translations and email customization', function () {
    Notification::fake();

    $user = User::factory()->create(['email' => 'reset-id@gmail.com']);

    $this->post(route('password.email'), ['email' => $user->email])
        ->assertSessionHas('status', trans('passwords.sent'))
        ->assertSessionHas('password_reset_sent_until')
        ->assertSessionHas('password_reset_sent_email', 'reset-id@gmail.com');

    expect(trans('passwords.sent'))
        ->toContain('Tautan pemulihan kata sandi')
        ->toContain('Spam')
        ->toContain('Penting')
        ->toContain('Semua Kotak Masuk');
    expect(trans('passwords.throttled'))->toContain('Silakan tunggu sekitar 1 menit');

    $this->get(route('password.request'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('auth/forgot-password')
            ->where('resetLinkExpireMinutes', 60)
            ->where('resetLinkSentEmail', 'reset-id@gmail.com')
            ->where('resetLinkSentUntil', fn ($ts) => is_int($ts) && $ts > now()->timestamp)
        );

    Notification::assertSentTo(
        $user,
        ResetPassword::class,
        function (ResetPassword $notification) use ($user): bool {
            $mail = $notification->toMail($user);

            return $mail->subject === 'Atur Ulang Kata Sandi - Andalas Residence';
        }
    );

    expect(filter_var(config('mail.from.address'), FILTER_VALIDATE_EMAIL))->not->toBeFalse();
});
