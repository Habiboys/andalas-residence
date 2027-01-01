<?php

use App\Http\Controllers\Admin\DevToolsController;
use App\Http\Controllers\Admin\MasterDataPageController;
use App\Http\Controllers\Admin\WilayahSyncController;
use App\Http\Controllers\RolePageController;
use Illuminate\Support\Facades\Route;

$pages = [
    'mahasiswa' => ['dashboard', 'registration', 'data-hunian', 'detail-kamar', 'tagihan', 'checkout', 'perizinan', 'jadwal', 'absensi', 'lapor-kerusakan'],
    'admin' => ['residence-management', 'invoices', 'dashboard', 'registration-review', 'mahasiswa', 'riwayat-penghuni', 'verifikasi-pembayaran', 'penempatan-kamar', 'pemetaan-kamar', 'kelola-bangunan', 'kelola-kamar', 'kelola-aset', 'keuangan', 'kelola-profil', 'kelola-informasi', 'kelola-program', 'kelola-testimoni', 'jadwal-kegiatan', 'penilaian-teknisi', 'stok-aset', 'perizinan'],
    'admin_layanan' => ['residence-management', 'invoices', 'dashboard', 'mahasiswa', 'riwayat-penghuni', 'verifikasi-pembayaran', 'penempatan-kamar', 'pemetaan-kamar', 'kelola-bangunan', 'kelola-kamar', 'stok-aset', 'kelola-aset', 'keuangan', 'jadwal-kegiatan'],
    'fasilitator' => ['dashboard', 'mahasiswa', 'penempatan-penghuni', 'jadwal-kegiatan', 'kelola-kamar', 'pemetaan-kamar', 'monitoring-kamar', 'checkout-approval', 'perizinan', 'kelola-aset'],
    'go' => ['dashboard', 'pemetaan-kamar', 'monitoring-kamar', 'checkout-inspection'],
    'admin_aset' => ['dashboard', 'pemetaan-kamar', 'kelola-bangunan', 'kelola-kamar', 'kelola-aset', 'stok-aset'],
    'orang_tua' => ['dashboard'],
    'teknisi' => ['dashboard', 'tiket', 'update-tiket', 'riwayat-penilaian'],
    'pimpinan' => ['dashboard', 'mahasiswa', 'riwayat-penghuni', 'pemetaan-kamar', 'perizinan', 'laporan-keuangan', 'laporan-aset'],
];

Route::middleware('role:superadmin|staff_admin|admin_layanan|fasilitator')->group(function () {
    Route::get('fasilitator/jadwal-kegiatan/buat', [RolePageController::class, 'show'])
        ->middleware('role:fasilitator')
        ->defaults('component', 'admin/buat-kegiatan')
        ->defaults('role', 'fasilitator')
        ->defaults('page', 'buat-kegiatan')
        ->name('fasilitator.jadwal-kegiatan.buat');

    Route::get('admin/jadwal-kegiatan/buat', [RolePageController::class, 'show'])
        ->middleware('role:staff_admin|superadmin')
        ->defaults('component', 'admin/buat-kegiatan')
        ->defaults('role', 'staff_admin')
        ->defaults('page', 'buat-kegiatan')
        ->name('admin.jadwal-kegiatan.buat');

    Route::get('admin_layanan/jadwal-kegiatan/buat', [RolePageController::class, 'show'])
        ->middleware('role:admin_layanan')
        ->defaults('component', 'admin/buat-kegiatan')
        ->defaults('role', 'admin_layanan')
        ->defaults('page', 'buat-kegiatan')
        ->name('admin_layanan.jadwal-kegiatan.buat');
});

Route::middleware('role:superadmin|staff_admin')->group(function () {
    Route::get('admin/akun-internal', [RolePageController::class, 'show'])
        ->defaults('component', 'admin/akun-internal')
        ->defaults('role', 'admin')
        ->defaults('page', 'akun-internal')
        ->name('admin.akun-internal');
});
Route::middleware('role:superadmin')->group(function () {
    Route::get('admin/audit-log', [RolePageController::class, 'show'])
        ->defaults('component', 'admin/audit-log')
        ->defaults('role', 'superadmin')
        ->defaults('page', 'audit-log')
        ->name('admin.audit-log');

    Route::get('admin/dev-tools', [DevToolsController::class, 'index'])
        ->name('admin.dev-tools');
    Route::post('admin/dev-tools/seeders', [DevToolsController::class, 'runSeeders'])
        ->name('admin.dev-tools.seeders');
    Route::post('admin/dev-tools/command', [DevToolsController::class, 'runCommand'])
        ->name('admin.dev-tools.command');
    Route::post('admin/dev-tools/test-mail', [DevToolsController::class, 'sendTestMail'])
        ->name('admin.dev-tools.test-mail');
    Route::post('admin/dev-tools/reset-preview', [DevToolsController::class, 'previewReset'])
        ->name('admin.dev-tools.reset-preview');
    Route::post('admin/dev-tools/reset-accounts', [DevToolsController::class, 'resetAccounts'])
        ->name('admin.dev-tools.reset-accounts');
});

Route::get('admin/master-data', MasterDataPageController::class)
    ->middleware('role:staff_admin|superadmin')
    ->name('admin.master-data');

Route::post('admin/master-data/wilayah/sync', WilayahSyncController::class)
    ->middleware(['role:staff_admin|superadmin', 'throttle:2,1'])
    ->name('admin.master-data.wilayah.sync');

Route::get('admin/master-data/{section}', MasterDataPageController::class)
    ->whereIn('section', ['tipe-kamar', 'jenis-kegiatan', 'penugasan', 'fakultas', 'departemen', 'prodi', 'periode', 'provinsi', 'kota', 'kategori', 'rekening-pembayaran'])
    ->middleware('role:staff_admin|superadmin')
    ->name('admin.master-data-section');

$componentAliases = [
    'admin_layanan.temporary-stays' => 'admin/temporary-stays',
    'fasilitator.temporary-stays' => 'admin/temporary-stays',
    'admin_layanan.residence-management' => 'admin/residence-management',
    'admin_layanan.invoices' => 'admin/invoices',
    'fasilitator.kelola-aset' => 'admin/kelola-aset',
    'admin_aset.stok-aset' => 'admin/stok-aset',
    'admin_layanan.dashboard' => 'admin/dashboard',
    'admin_layanan.keuangan' => 'admin/keuangan',
    'admin_layanan.jadwal-kegiatan' => 'admin/jadwal-kegiatan',
    'fasilitator.jadwal-kegiatan' => 'admin/jadwal-kegiatan',
    'admin.mahasiswa' => 'admin/data-mahasiswa',
    'admin_layanan.mahasiswa' => 'admin/data-mahasiswa',
    'fasilitator.mahasiswa' => 'admin/data-mahasiswa',
    'pimpinan.mahasiswa' => 'admin/data-mahasiswa',
    'admin_layanan.riwayat-penghuni' => 'admin/riwayat-penghuni',
    'pimpinan.riwayat-penghuni' => 'admin/riwayat-penghuni',
    'admin_layanan.verifikasi-pembayaran' => 'admin/verifikasi-pembayaran',
    'admin_layanan.penempatan-kamar' => 'admin/penempatan-kamar',
    'admin_layanan.pemetaan-kamar' => 'admin/pemetaan-kamar',
    'admin_layanan.kelola-bangunan' => 'admin/kelola-bangunan',
    'admin_layanan.kelola-kamar' => 'admin/kelola-kamar',
    'admin_layanan.stok-aset' => 'admin/stok-aset',
    'admin_layanan.kelola-aset' => 'admin/kelola-aset',
    'admin_aset.pemetaan-kamar' => 'admin/pemetaan-kamar',
    'fasilitator.pemetaan-kamar' => 'admin/pemetaan-kamar',
    'go.pemetaan-kamar' => 'admin/pemetaan-kamar',
    'pimpinan.pemetaan-kamar' => 'admin/pemetaan-kamar',
    'pimpinan.perizinan' => 'admin/perizinan',
    'admin_aset.kelola-bangunan' => 'admin/kelola-bangunan',
    'admin_aset.kelola-kamar' => 'admin/kelola-kamar',
    'fasilitator.kelola-kamar' => 'admin/kelola-kamar',
    'admin_aset.kelola-aset' => 'admin/kelola-aset',
    'go.monitoring-kamar' => 'fasilitator/monitoring-kamar',
    'fasilitator.checkout-approval' => 'fasilitator/checkout-approval',
    'go.checkout-inspection' => 'go/checkout-inspection',
    'teknisi.tiket' => 'teknisi/tiket-masuk',
];

foreach ($pages as $role => $rolePages) {
    if (in_array($role, ['admin', 'admin_layanan', 'fasilitator'], true)) {
        $rolePages[] = 'temporary-stays';
    }
    $middlewareRole = $role === 'admin' ? 'staff_admin|superadmin' : $role;

    Route::prefix($role)->name($role.'.')->middleware('role:'.$middlewareRole)->group(function () use ($role, $rolePages, $componentAliases) {
        foreach ($rolePages as $page) {
            $key = $role.'.'.$page;
            $component = $componentAliases[$key] ?? str_replace('.', '/', $key);
            $pageKey = match ($key) {
                'fasilitator.jadwal-kegiatan' => 'jadwal-kegiatan',
                'admin.mahasiswa' => 'data-mahasiswa',
                'admin_layanan.mahasiswa' => 'data-mahasiswa',
                'fasilitator.mahasiswa' => 'data-mahasiswa',
                'pimpinan.mahasiswa' => 'data-mahasiswa',
                'admin_layanan.verifikasi-pembayaran' => 'verifikasi-pembayaran',
                'admin_layanan.penempatan-kamar' => 'penempatan-kamar',
                'admin_layanan.pemetaan-kamar' => 'pemetaan-kamar',
                'admin_layanan.kelola-bangunan' => 'kelola-bangunan',
                'admin_layanan.kelola-kamar' => 'kelola-kamar',
                'admin_layanan.stok-aset' => 'stok-aset',
                'admin_layanan.kelola-aset' => 'kelola-aset',
                'admin_aset.pemetaan-kamar' => 'pemetaan-kamar',
                'admin_aset.kelola-bangunan' => 'kelola-bangunan',
                'admin_aset.kelola-kamar' => 'kelola-kamar',
                'admin_aset.kelola-aset' => 'kelola-aset',
                'go.monitoring-kamar' => 'monitoring-kamar',
                'fasilitator.checkout-approval' => 'checkout-approval',
                'go.checkout-inspection' => 'checkout-inspection',
                'teknisi.tiket' => 'tiket-masuk',
                default => $page,
            };

            Route::get($page, [RolePageController::class, 'show'])
                ->defaults('component', $component)
                ->defaults('role', $role === 'admin' ? 'staff_admin' : $role)
                ->defaults('page', $pageKey)
                ->name($page);
        }
    });
}
