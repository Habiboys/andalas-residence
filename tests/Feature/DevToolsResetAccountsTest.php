<?php

use App\Actions\Dev\ResetResidentAccounts;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\LaporanKerusakan;
use App\Models\MahasiswaProfil;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\PengajuanIzinPulang;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

it('forbids non-superadmins and blocks reset entirely in production environment', function (): void {
    $f = toBeFixture('local_non_kipk', 2);

    $this->actingAs($f['user'])
        ->post(route('admin.dev-tools.reset-preview'), ['scope' => 'uat'])
        ->assertForbidden();

    $this->actingAs($f['manager'])
        ->post(route('admin.dev-tools.reset-accounts'), ['scope' => 'uat', 'confirmation' => 'RESET'])
        ->assertForbidden();

    $superadmin = toBeOfficer('superadmin');
    $this->app->detectEnvironment(static fn (): string => 'production');

    try {
        $this->actingAs($superadmin)
            ->get(route('admin.dev-tools'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('resetAllowed', false));

        $this->actingAs($superadmin)
            ->withSession(['_token' => 'csrf-test'])
            ->post(route('admin.dev-tools.reset-preview'), ['_token' => 'csrf-test', 'scope' => 'uat'])
            ->assertForbidden();

        $this->actingAs($superadmin)
            ->withSession(['_token' => 'csrf-test'])
            ->post(route('admin.dev-tools.reset-accounts'), ['_token' => 'csrf-test', 'scope' => 'uat', 'confirmation' => 'RESET'])
            ->assertForbidden();

        $this->artisan('dev:reset-accounts --scope=uat --dry-run')->assertFailed();

        expect(fn () => app(ResetResidentAccounts::class)->handle('uat'))
            ->toThrow(RuntimeException::class);
    } finally {
        $this->app->detectEnvironment(static fn (): string => 'testing');
    }
});

it('requires exact confirmation phrase and resets only targeted UAT resident records while preserving master data, staff, and other students', function (): void {
    Storage::fake('local');

    $f = toBeFixture('local_non_kipk', 2);
    $superadmin = toBeOfficer('superadmin');
    $uatStaff = toBeOfficer('admin_layanan');
    $uatStaff->update(['email' => 'uat.pengelola@unand.ac.id']);

    // Turn fixture student into a UAT student with full transactional records.
    $f['user']->update(['email' => 'uat.tester@student.unand.ac.id']);
    $reg = toBeSubmit($f);
    $proofPath = 'bukti-pembayaran/uat-proof.pdf';
    Storage::disk('local')->put($proofPath, 'PDF');

    $placement = PenempatanKamar::create([
        'mahasiswa_id' => $f['profile']->id,
        'kamar_id' => $f['room']->id,
        'periode_id' => $f['period']->id,
        'tanggal_mulai' => now()->toDateString(),
        'status' => 'aktif',
    ]);
    $reg->update(['penempatan_kamar_id' => $placement->id]);
    $f['room']->update(['status' => 'penuh']);
    $f['profile']->update(['status_huni' => 'aktif', 'tanggal_masuk' => now()->toDateString()]);

    Pembayaran::create([
        'kode_transaksi' => 'PAY-UAT-RESET-1',
        'mahasiswa_id' => $f['profile']->id,
        'tagihan_id' => $reg->tagihan_id,
        'jenis_pembayaran' => 'sewa_asrama',
        'nominal' => 500000,
        'metode_pembayaran' => 'transfer_bank',
        'bukti_transfer_path' => $proofPath,
        'status' => 'menunggu_verifikasi',
    ]);

    PengajuanIzinPulang::create([
        'mahasiswa_id' => $f['profile']->id,
        'tanggal_mulai' => now()->addDay()->toDateString(),
        'tanggal_kembali' => now()->addDays(3)->toDateString(),
        'alasan' => 'Uji coba izin',
        'status' => 'diajukan',
    ]);

    LaporanKerusakan::create([
        'nomor_tiket' => 'TKT-UAT-RESET-1',
        'kamar_id' => $f['room']->id,
        'gedung_id' => $f['building']->id,
        'dilaporkan_oleh' => $f['user']->id,
        'deskripsi' => 'Uji coba laporan',
        'status' => 'menunggu_triage',
        'tanggal_lapor' => now(),
    ]);

    // A maintenance room must stay maintenance.
    $maintenanceRoom = Kamar::create([
        'lantai_id' => $f['floor']->id,
        'nomor_kamar' => '999',
        'tipe_kamar' => 'standar',
        'kapasitas' => 2,
        'tarif_per_periode' => 1000000,
        'status' => 'maintenance',
    ]);

    // A separate non-UAT student must stay completely untouched.
    $otherUser = User::factory()->student()->create(['email' => 'real.student@student.unand.ac.id']);
    $otherUser->assignRole('mahasiswa');
    $otherProfile = MahasiswaProfil::create([
        'user_id' => $otherUser->id,
        'angkatan' => 2026,
        'barcode_code' => 'BC-REAL-1',
        'status_huni' => 'aktif',
    ]);
    PengajuanIzinPulang::create([
        'mahasiswa_id' => $otherProfile->id,
        'tanggal_mulai' => now()->addDay()->toDateString(),
        'tanggal_kembali' => now()->addDays(2)->toDateString(),
        'alasan' => 'Harus tetap ada',
        'status' => 'diajukan',
    ]);

    // Wrong confirmation phrase fails.
    $this->actingAs($superadmin)
        ->post(route('admin.dev-tools.reset-accounts'), [
            'scope' => 'uat',
            'confirmation' => 'SALAH',
        ])
        ->assertSessionHasErrors('confirmation');

    // Preview does not delete records.
    $this->actingAs($superadmin)
        ->post(route('admin.dev-tools.reset-preview'), ['scope' => 'uat'])
        ->assertRedirect(route('admin.dev-tools'))
        ->assertSessionHas('dev_tools_reset_preview', fn (array $preview): bool => $preview['users_count'] === 1
            && $preview['counts']['pendaftaran'] === 1
            && $preview['counts']['pembayaran'] === 1
            && $preview['counts']['laporan_kerusakan'] === 1);

    expect(DB::table('residence_registrations')->count())->toBe(1);

    // Execute UAT reset.
    $this->actingAs($superadmin)
        ->post(route('admin.dev-tools.reset-accounts'), [
            'scope' => 'uat',
            'confirmation' => 'RESET',
        ])
        ->assertRedirect(route('admin.dev-tools'))
        ->assertSessionHasNoErrors();

    // UAT account & profile remain verified & reusable, all transactional records wiped.
    expect($f['user']->fresh())->not->toBeNull()
        ->and($f['user']->fresh()->hasVerifiedEmail())->toBeTrue()
        ->and($f['profile']->fresh()->status_huni)->toBe('calon')
        ->and($f['profile']->fresh()->tanggal_masuk)->toBeNull()
        ->and(DB::table('residence_registrations')->count())->toBe(0)
        ->and(DB::table('penempatan_kamar')->count())->toBe(0)
        ->and(DB::table('tagihan')->count())->toBe(0)
        ->and(DB::table('pembayaran')->count())->toBe(0)
        ->and(DB::table('laporan_kerusakan')->count())->toBe(0)
        ->and(Storage::disk('local')->exists($proofPath))->toBeFalse();

    // Room status recalculated to kosong; maintenance room untouched; master building untouched.
    expect($f['room']->fresh()->status)->toBe('kosong')
        ->and($maintenanceRoom->fresh()->status)->toBe('maintenance')
        ->and(Gedung::whereKey($f['building']->id)->exists())->toBeTrue();

    // UAT staff & real student untouched.
    expect($uatStaff->fresh())->not->toBeNull()
        ->and($otherUser->fresh())->not->toBeNull()
        ->and(PengajuanIzinPulang::where('mahasiswa_id', $otherProfile->id)->count())->toBe(1);

    // Audit log recorded.
    expect(DB::table('audit_logs')->where('event', 'dev_tools_accounts_reset')->exists())->toBeTrue();

    // Delete selected non-UAT student permanently via delete_accounts=true.
    $this->actingAs($superadmin)
        ->post(route('admin.dev-tools.reset-accounts'), [
            'scope' => 'selected',
            'user_ids' => [$otherUser->id],
            'delete_accounts' => true,
            'confirmation' => 'RESET',
        ])
        ->assertRedirect(route('admin.dev-tools'))
        ->assertSessionHasNoErrors();

    expect($otherUser->fresh())->toBeNull()
        ->and(PengajuanIzinPulang::count())->toBe(0)
        ->and($superadmin->fresh())->not->toBeNull();
});

it('runs dev:reset-accounts artisan command cleanly in non-production', function (): void {
    $f = toBeFixture('local_non_kipk', 2);
    $f['user']->update(['email' => 'uat.cli@student.unand.ac.id']);
    toBeSubmit($f);

    $this->artisan('dev:reset-accounts --scope=uat --dry-run')
        ->expectsOutputToContain('Preview reset (uat): 1 akun')
        ->assertSuccessful();

    $this->artisan('dev:reset-accounts --scope=uat')
        ->expectsOutputToContain('Reset selesai (uat): 1 akun diproses')
        ->assertSuccessful();

    expect(DB::table('residence_registrations')->count())->toBe(0);
});
