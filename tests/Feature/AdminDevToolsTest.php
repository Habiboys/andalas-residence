<?php

use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Support\Facades\Mail;
use Inertia\Testing\AssertableInertia as Assert;

it('restricts dev tools routes strictly to superadmin', function (string $role) {
    $this->seed(RolePermissionSeeder::class);
    $user = User::factory()->create()->assignRole($role);

    $this->actingAs($user)->get(route('admin.dev-tools'))->assertForbidden();
    $this->actingAs($user)->post(route('admin.dev-tools.seeders'), ['seeders' => ['role_permission']])->assertForbidden();
    $this->actingAs($user)->post(route('admin.dev-tools.command'), ['command_key' => 'seed_master_dry_run'])->assertForbidden();
    $this->actingAs($user)->post(route('admin.dev-tools.test-mail'), ['recipient' => 'test@example.com'])->assertForbidden();
})->with(['staff_admin', 'admin_layanan', 'fasilitator', 'mahasiswa', 'pimpinan']);

it('allows superadmin to view dev tools, run selected seeders, run allowlisted commands, and reject unlisted keys', function () {
    $this->withoutVite();
    $this->seed(RolePermissionSeeder::class);
    $superadmin = User::factory()->create()->assignRole('superadmin');

    $this->actingAs($superadmin)
        ->get(route('admin.dev-tools'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/dev-tools')
            ->has('seeders')
            ->has('commands')
            ->has('mailStatus')
            ->has('migrations')
        );

    // Reject unknown seeder and arbitrary command keys
    $this->actingAs($superadmin)
        ->post(route('admin.dev-tools.seeders'), ['seeders' => ['nonexistent_seeder']])
        ->assertSessionHasErrors('seeders.0');

    $this->actingAs($superadmin)
        ->post(route('admin.dev-tools.command'), ['command_key' => 'migrate_fresh'])
        ->assertSessionHasErrors('command_key');

    // Run allowlisted dry-run command
    $this->actingAs($superadmin)
        ->post(route('admin.dev-tools.command'), ['command_key' => 'seed_master_dry_run'])
        ->assertRedirect(route('admin.dev-tools'))
        ->assertSessionHas('dev_tools_result.success', true);

    // Run multiple allowlisted seeders
    $this->actingAs($superadmin)
        ->post(route('admin.dev-tools.seeders'), ['seeders' => ['role_permission', 'document_system']])
        ->assertRedirect(route('admin.dev-tools'))
        ->assertSessionHas('dev_tools_result.success', true);

    // Send test SMTP email
    Mail::fake();
    $this->actingAs($superadmin)
        ->post(route('admin.dev-tools.test-mail'), ['recipient' => 'devcheck@example.com'])
        ->assertRedirect(route('admin.dev-tools'))
        ->assertSessionHas('dev_tools_result.success', true);

    $this->assertDatabaseHas('audit_logs', ['event' => 'dev_tools_command_run']);
    $this->assertDatabaseHas('audit_logs', ['event' => 'dev_tools_seeders_run']);
    $this->assertDatabaseHas('audit_logs', ['event' => 'dev_tools_test_mail']);
});
