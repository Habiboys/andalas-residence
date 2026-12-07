<?php

use App\Models\MahasiswaProfil;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;

it('allows SSO users to reset password and log in using their personal email_pribadi', function () {
    Notification::fake();
    $this->seed(RolePermissionSeeder::class);

    $user = User::factory()->student()->create([
        'nama' => 'SYAUQI NABIIH MARWA',
        'nim_nip' => '2211523012',
        'email' => '2211523012_syauqi@student.unand.ac.id',
        'password' => 'RandomSsoPassword!999',
        'status' => 'aktif',
    ])->assignRole('mahasiswa');
    $user->forceFill(['sso_id' => 'sso-subject-2211523012'])->save();

    MahasiswaProfil::create([
        'user_id' => $user->id,
        'barcode_code' => 'BC-2211523012',
        'email_pribadi' => 'syauqinabiihmarwa@gmail.com',
        'status_huni' => 'calon',
    ]);

    // 1. Before setting a local password, attempting login with personal email shows clear SSO guidance
    $this->post(route('login.store'), [
        'email' => 'syauqinabiihmarwa@gmail.com',
        'password' => 'wrong-password',
    ])->assertSessionHasErrors('email');

    // 2. Requesting forgot password via personal email finds the SSO user and routes email to BOTH addresses
    $this->post(route('password.email'), [
        'email' => 'syauqinabiihmarwa@gmail.com',
    ])->assertSessionHas('status');

    expect($user->fresh()->routeNotificationForMail())->toBe([
        '2211523012_syauqi@student.unand.ac.id',
        'syauqinabiihmarwa@gmail.com',
    ]);

    Notification::assertSentTo($user, ResetPassword::class, function (ResetPassword $notification): bool {
        // 3. Reset password succeeds even when submitting personal email in the reset form
        $this->post(route('password.update'), [
            'token' => $notification->token,
            'email' => 'syauqinabiihmarwa@gmail.com',
            'password' => 'LocalPass#2026!',
            'password_confirmation' => 'LocalPass#2026!',
        ])->assertSessionHasNoErrors()->assertRedirect(route('login'));

        return true;
    });

    // 4. After reset, user can log in using personal email_pribadi!
    $this->post(route('login.store'), [
        'email' => 'syauqinabiihmarwa@gmail.com',
        'password' => 'LocalPass#2026!',
    ])->assertRedirect();

    $this->assertAuthenticatedAs($user);
});

it('allows an active SSO session to set a local password in security settings without current_password', function () {
    $this->seed(RolePermissionSeeder::class);

    $user = User::factory()->student()->create([
        'email' => '2211523099_test@student.unand.ac.id',
        'password' => 'UnknownRandomSsoPassword!123',
        'status' => 'aktif',
    ])->assignRole('mahasiswa');
    $user->forceFill(['sso_id' => 'sso-subject-2211523099'])->save();

    MahasiswaProfil::create([
        'user_id' => $user->id,
        'barcode_code' => 'BC-2211523099',
        'email_pribadi' => 'sso.personal@gmail.com',
        'status_huni' => 'calon',
    ]);

    // Active SSO session can set local password directly without current_password
    $this->actingAs($user)
        ->withSession(['unand_sso_authenticated' => true])
        ->put(route('user-password.update'), [
            'password' => 'MyNewLocalPass#2026',
            'password_confirmation' => 'MyNewLocalPass#2026',
        ])
        ->assertSessionHasNoErrors();

    expect(Hash::check('MyNewLocalPass#2026', $user->fresh()->password))->toBeTrue();

    // Logout and log in using personal email + newly set password
    $this->post(route('logout'));
    $this->post(route('login.store'), [
        'email' => 'sso.personal@gmail.com',
        'password' => 'MyNewLocalPass#2026',
    ])->assertRedirect();

    $this->assertAuthenticatedAs($user);
});

it('prevents assigning an email_pribadi already owned by another account', function () {
    $this->seed(RolePermissionSeeder::class);

    $owner = User::factory()->student()->create(['email' => 'owner@student.unand.ac.id'])->assignRole('mahasiswa');
    MahasiswaProfil::create([
        'user_id' => $owner->id,
        'barcode_code' => 'BC-OWNER',
        'email_pribadi' => 'taken.personal@gmail.com',
        'status_huni' => 'calon',
    ]);

    $other = User::factory()->student()->create(['email' => 'other@student.unand.ac.id'])->assignRole('mahasiswa');
    MahasiswaProfil::create([
        'user_id' => $other->id,
        'barcode_code' => 'BC-OTHER',
        'status_huni' => 'calon',
    ]);

    $this->actingAs($other)
        ->patch(route('profile.update'), [
            'name' => $other->nama,
            'email' => $other->email,
            'email_pribadi' => 'taken.personal@gmail.com',
        ])
        ->assertSessionHasErrors('email_pribadi');
});
