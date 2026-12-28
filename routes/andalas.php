<?php

use App\Http\Controllers\AbsensiController;
use App\Http\Controllers\ActivityMasterController;
use App\Http\Controllers\Admin\FinanceBillingRecapController;
use App\Http\Controllers\Admin\PricingSettingsController;
use App\Http\Controllers\AdminUserController;
use App\Http\Controllers\AsetController;
use App\Http\Controllers\AttendanceRecapController;
use App\Http\Controllers\Auth\EmailVerificationCodeController;
use App\Http\Controllers\CheckoutController;
use App\Http\Controllers\DamageReportController;
use App\Http\Controllers\DepartemenController;
use App\Http\Controllers\DocumentSignerController;
use App\Http\Controllers\DocumentVerificationController;
use App\Http\Controllers\FakultasController;
use App\Http\Controllers\GedungController;
use App\Http\Controllers\InvoiceController;
use App\Http\Controllers\KamarController;
use App\Http\Controllers\KategoriTransaksiController;
use App\Http\Controllers\KegiatanController;
use App\Http\Controllers\KeuanganController;
use App\Http\Controllers\KotaController;
use App\Http\Controllers\LandingContentController;
use App\Http\Controllers\LandingController;
use App\Http\Controllers\LandingPageManagementController;
use App\Http\Controllers\MahasiswaController;
use App\Http\Controllers\MediaAssetController;
use App\Http\Controllers\NonMuslimAttendanceController;
use App\Http\Controllers\OrganizationPositionController;
use App\Http\Controllers\PembayaranController;
use App\Http\Controllers\PendingRoomPlacementController;
use App\Http\Controllers\PengajuanController;
use App\Http\Controllers\PeriodeController;
use App\Http\Controllers\PerizinanController;
use App\Http\Controllers\ProdiController;
use App\Http\Controllers\ProvinsiController;
use App\Http\Controllers\PublicStayApplicationController;
use App\Http\Controllers\ResidenceDetailController;
use App\Http\Controllers\ResidenceManagementController;
use App\Http\Controllers\ResidenceRegistrationController;
use App\Http\Controllers\ResidentHistoryController;
use App\Http\Controllers\ResidentSchemeController;
use App\Http\Controllers\RoomInvitationController;
use App\Http\Controllers\RoomTypeController;
use App\Http\Controllers\StokAsetController;
use App\Http\Controllers\TeknisiController;
use App\Http\Controllers\TemporaryStayController;
use App\Http\Controllers\TiketController;
use App\Http\Middleware\EnsureResidenceAccountAccess;
use Illuminate\Support\Facades\Route;

// ─── Public landing pages ────────────────────────────────────────────────────
Route::get('/', [LandingController::class, 'beranda'])->name('landing');
Route::get('/profil/{section}', [LandingController::class, 'profil'])->name('landing.profil');
Route::get('/unit', [LandingController::class, 'unit'])->name('landing.unit');
Route::get('/informasi/{kategori}', [LandingController::class, 'informasi'])->name('landing.informasi');
Route::get('/program', [LandingController::class, 'programIndex'])->name('landing.program');
Route::get('/program/{program}', [LandingController::class, 'programDetail'])->name('landing.program.detail');
Route::get('/kontak', [LandingController::class, 'kontak'])->name('landing.kontak');

// Pengajuan langsung Sewa Umum & Summer Course dari halaman Beranda.
Route::post('/pengajuan-hunian', [PublicStayApplicationController::class, 'store'])
    ->middleware('throttle:10,1')
    ->name('public-booking.store');
Route::get('/pengajuan-hunian/{token}', [PublicStayApplicationController::class, 'show'])
    ->name('public-booking.show');
Route::post('/pengajuan-hunian/{token}/bukti-bayar', [PublicStayApplicationController::class, 'uploadProof'])
    ->middleware('throttle:10,1')
    ->name('public-booking.proof');

// Halaman publik untuk memindai QR pada surat resmi.
Route::get('/dokumen/verifikasi/{token}', [DocumentVerificationController::class, 'show'])->name('dokumen.verifikasi');

Route::middleware(['auth', 'throttle:15,1'])->group(function (): void {
    Route::post('/email/verify-code', [EmailVerificationCodeController::class, 'verify'])
        ->name('verification.verify-code');
    Route::post('/email/verification-code/resend', [EmailVerificationCodeController::class, 'resend'])
        ->name('verification.code.resend');
});

Route::middleware(['auth', 'verified', EnsureResidenceAccountAccess::class])->group(function () {
    Route::get('/pelaporan', [DamageReportController::class, 'index'])->name('damage-reports.index');
    Route::post('/pelaporan/logbook', [DamageReportController::class, 'logbook'])->name('damage-reports.logbook');
    Route::get('/pelaporan/logbook/foto/{photo}', [DamageReportController::class, 'logbookPhoto'])->name('damage-reports.logbook.photo');
    Route::post('/pelaporan/items/{item}/complete', [DamageReportController::class, 'completeItem'])->name('damage-reports.items.complete');
    Route::post('/pelaporan/{laporan}/complaints', [DamageReportController::class, 'complain'])->name('damage-reports.complain');
    Route::post('/pelaporan/{laporan}/rate', [DamageReportController::class, 'rate'])->name('damage-reports.rate');
    Route::post('/pelaporan/notifications/{notification}/read', [DamageReportController::class, 'readNotification'])->name('damage-reports.notifications.read');
    Route::post('/pekerjaan-teknisi', [DamageReportController::class, 'order'])->name('damage-reports.order');
    require __DIR__.'/role-pages.php';
    require __DIR__.'/residence-workflow.php';

    Route::get('/mahasiswa/layanan', function () {
        return redirect()->route('mahasiswa.registration');
    })->middleware('role:mahasiswa')->name('mahasiswa.layanan');

    // Layanan Surat Bebas Asrama ditiadakan & dialihkan ke Rekap Tagihan Keuangan (Clearing UKT).
    Route::get('/mahasiswa/bebas-asrama', function () {
        return redirect()->route('mahasiswa.tagihan')->with('toast', [
            'type' => 'info',
            'message' => 'Layanan Surat Bebas Asrama telah ditiadakan. Bagian Keuangan memverifikasi status lunas asrama Anda langsung melalui Rekap Tagihan Keuangan (Clearing UKT).',
        ]);
    })->middleware('role:mahasiswa')->name('mahasiswa.bebas-asrama');

    Route::get('/admin/approval-bebas-asrama', fn () => redirect()->route('keuangan.rekap-tagihan'))
        ->middleware('role:staff_admin|superadmin')
        ->name('admin.approval-bebas-asrama');

    Route::get('/admin_layanan/approval-bebas-asrama', fn () => redirect()->route('keuangan.rekap-tagihan'))
        ->middleware('role:admin_layanan')
        ->name('admin_layanan.approval-bebas-asrama');

    Route::middleware('role:staff_admin|admin_layanan|pimpinan|superadmin')->group(function () {
        Route::get('/keuangan/rekap-tagihan', [FinanceBillingRecapController::class, 'index'])->name('keuangan.rekap-tagihan');
        Route::get('/keuangan/rekap-tagihan/export', [FinanceBillingRecapController::class, 'export'])->name('keuangan.rekap-tagihan.export');
    });

    Route::get('/mahasiswa/tagihan/{tagihan}', [PembayaranController::class, 'show'])
        ->middleware('role:mahasiswa')
        ->name('mahasiswa.tagihan.show');

    Route::get('/dashboard/redirect', function () {
        $role = request()->user()->roles->first()?->name ?? 'mahasiswa';
        if ($role === 'mahasiswa' && request()->user()->mahasiswaProfil?->status_huni !== 'aktif') {
            return redirect()->route('mahasiswa.registration');
        }
        $prefix = in_array($role, ['staff_admin', 'superadmin'], true) ? 'admin' : $role;

        abort_unless(Route::has($prefix.'.dashboard'), 403, 'Akun ini tidak memiliki akses dasbor.');

        return redirect()->route($prefix.'.dashboard');
    })->name('dashboard.redirect');

    Route::middleware('role:staff_admin|admin_layanan|admin_aset|superadmin')->group(function () {
        Route::get('/admin/pengaturan-harga', [PricingSettingsController::class, 'index'])->name('admin.pengaturan-harga');
        Route::post('/admin/pengaturan-harga', [PricingSettingsController::class, 'store'])->name('admin.pengaturan-harga.store');
        Route::post('/admin/pengaturan-harga/batch', [PricingSettingsController::class, 'storeBatch'])->name('admin.pengaturan-harga.batch');
        Route::delete('/admin/pengaturan-harga/{rate}', [PricingSettingsController::class, 'destroy'])->name('admin.pengaturan-harga.destroy');
    });

    Route::middleware('role:staff_admin|admin_layanan|superadmin')->group(function () {
        Route::get('/admin/kelola-penandatangan', [DocumentSignerController::class, 'index'])->name('admin.kelola-penandatangan');
        Route::post('/admin/penandatangan', [DocumentSignerController::class, 'store'])->name('admin.penandatangan.store');
        Route::put('/admin/penandatangan/{signer}', [DocumentSignerController::class, 'update'])->name('admin.penandatangan.update');
        Route::post('/admin/penandatangan/{signer}/aktifkan', [DocumentSignerController::class, 'activate'])->name('admin.penandatangan.activate');
        Route::delete('/admin/penandatangan/{signer}', [DocumentSignerController::class, 'destroy'])->name('admin.penandatangan.destroy');
    });

    Route::prefix('admin/master-data')->name('admin.master-data.')->middleware('role:staff_admin|superadmin')->group(function () {
        Route::post('/tipe-kamar', [RoomTypeController::class, 'store'])->name('tipe-kamar.store');
        Route::put('/tipe-kamar/{roomType}', [RoomTypeController::class, 'update'])->name('tipe-kamar.update');
        Route::post('/jenis-kegiatan', [ActivityMasterController::class, 'storeType'])->name('jenis-kegiatan.store');
        Route::put('/jenis-kegiatan/{type}', [ActivityMasterController::class, 'updateType'])->name('jenis-kegiatan.update');
        Route::delete('/jenis-kegiatan/{type}', [ActivityMasterController::class, 'destroyType'])->name('jenis-kegiatan.destroy');
        Route::post('/penugasan', [ActivityMasterController::class, 'storeAssignment'])->name('penugasan.store');
        Route::put('/penugasan/{assignment}', [ActivityMasterController::class, 'updateAssignment'])->name('penugasan.update');
        Route::delete('/penugasan/{assignment}', [ActivityMasterController::class, 'destroyAssignment'])->name('penugasan.destroy');
        Route::post('/fakultas', [FakultasController::class, 'store'])->name('fakultas.store');
        Route::put('/fakultas/{faculty}', [FakultasController::class, 'update'])->name('fakultas.update');
        Route::delete('/fakultas/{faculty}', [FakultasController::class, 'destroy'])->name('fakultas.destroy');
        Route::post('/departemen', [DepartemenController::class, 'store'])->name('departemen.store');
        Route::put('/departemen/{departemen}', [DepartemenController::class, 'update'])->name('departemen.update');
        Route::delete('/departemen/{departemen}', [DepartemenController::class, 'destroy'])->name('departemen.destroy');
        Route::post('/prodi', [ProdiController::class, 'store'])->name('prodi.store');
        Route::put('/prodi/{prodi}', [ProdiController::class, 'update'])->name('prodi.update');
        Route::delete('/prodi/{prodi}', [ProdiController::class, 'destroy'])->name('prodi.destroy');
        Route::post('/periode', [PeriodeController::class, 'store'])->name('periode.store');
        Route::put('/periode/{periode}', [PeriodeController::class, 'update'])->name('periode.update');
        Route::delete('/periode/{periode}', [PeriodeController::class, 'destroy'])->name('periode.destroy');
        Route::post('/provinsi', [ProvinsiController::class, 'store'])->name('provinsi.store');
        Route::put('/provinsi/{province}', [ProvinsiController::class, 'update'])->name('provinsi.update');
        Route::delete('/provinsi/{province}', [ProvinsiController::class, 'destroy'])->name('provinsi.destroy');
        Route::post('/kota', [KotaController::class, 'store'])->name('kota.store');
        Route::put('/kota/{city}', [KotaController::class, 'update'])->name('kota.update');
        Route::delete('/kota/{city}', [KotaController::class, 'destroy'])->name('kota.destroy');
        Route::post('/kategori', [KategoriTransaksiController::class, 'store'])->name('kategori.store');
        Route::put('/kategori/{kategori}', [KategoriTransaksiController::class, 'update'])->name('kategori.update');
        Route::delete('/kategori/{kategori}', [KategoriTransaksiController::class, 'destroy'])->name('kategori.destroy');
    });

    Route::prefix('andalas')->name('andalas.')->group(function () {
        Route::get('/landing/manage/{section?}', [LandingPageManagementController::class, 'index'])->name('landing.manage');
        Route::put('/landing/settings', [LandingPageManagementController::class, 'updateSettings'])->name('landing.settings');
        Route::post('/landing/gallery-upload', [LandingPageManagementController::class, 'uploadGalleryPhoto'])->name('landing.gallery.upload');
        Route::get('/landing/media', [MediaAssetController::class, 'index'])->name('landing.media.index');
        Route::post('/landing/media', [MediaAssetController::class, 'store'])->name('landing.media.store');
        Route::delete('/landing/media/{asset}', [MediaAssetController::class, 'destroy'])->name('landing.media.destroy');
        Route::post('/landing/organization', [OrganizationPositionController::class, 'store'])->name('landing.organization.store');
        Route::put('/landing/organization/{position}', [OrganizationPositionController::class, 'update'])->name('landing.organization.update');
        Route::delete('/landing/organization/{position}', [OrganizationPositionController::class, 'destroy'])->name('landing.organization.destroy');
        // Landing content management (admin)
        Route::get('/landing/editor/{section}/create', [LandingContentController::class, 'create'])->name('landing.editor.create');
        Route::get('/landing/editor/{section}/{id}/edit', [LandingContentController::class, 'edit'])->name('landing.editor.edit');
        Route::post('/landing/editor/images', [LandingContentController::class, 'uploadImage'])->middleware('throttle:30,1')->name('landing.editor.images');
        Route::put('/landing/contents/{content}', [LandingContentController::class, 'updateContent'])->name('landing.contents.update');

        Route::post('/landing/informasi', [LandingContentController::class, 'storeInformasi'])->name('landing.informasi.store');
        Route::put('/landing/informasi/{informasi}', [LandingContentController::class, 'updateInformasi'])->name('landing.informasi.update');
        Route::delete('/landing/informasi/{informasi}', [LandingContentController::class, 'destroyInformasi'])->name('landing.informasi.destroy');

        Route::post('/landing/program', [LandingContentController::class, 'storeProgram'])->name('landing.program.store');
        Route::put('/landing/program/{program}', [LandingContentController::class, 'updateProgram'])->name('landing.program.update');
        Route::delete('/landing/program/{program}', [LandingContentController::class, 'destroyProgram'])->name('landing.program.destroy');
        Route::post('/landing/program-sub', [LandingContentController::class, 'storeProgramSub'])->name('landing.program-sub.store');
        Route::put('/landing/program-sub/{programSub}', [LandingContentController::class, 'updateProgramSub'])->name('landing.program-sub.update');
        Route::delete('/landing/program-sub/{programSub}', [LandingContentController::class, 'destroyProgramSub'])->name('landing.program-sub.destroy');

        Route::post('/landing/testimoni', [LandingContentController::class, 'storeTestimoni'])->name('landing.testimoni.store');
        Route::put('/landing/testimoni/{testimoni}', [LandingContentController::class, 'updateTestimoni'])->name('landing.testimoni.update');
        Route::delete('/landing/testimoni/{testimoni}', [LandingContentController::class, 'destroyTestimoni'])->name('landing.testimoni.destroy');

        // Keuangan
        Route::post('/transaksi-keuangan', [KeuanganController::class, 'store'])->name('keuangan.store');
        Route::put('/transaksi-keuangan/{transaksi}', [KeuanganController::class, 'update'])->name('keuangan.update');
        Route::delete('/transaksi-keuangan/{transaksi}', [KeuanganController::class, 'destroy'])->name('keuangan.destroy');

        // Mahasiswa CRUD
        Route::get('/mahasiswa/export', [MahasiswaController::class, 'export'])->name('mahasiswa.export');
        Route::get('/riwayat-penghuni/export', [ResidentHistoryController::class, 'export'])->name('riwayat-penghuni.export');
        Route::post('/pending-placements', [PendingRoomPlacementController::class, 'store'])->name('pending-placements.store');
        Route::post('/pending-placements/replace-occupant', [PendingRoomPlacementController::class, 'replaceOccupant'])->name('pending-placements.replace-occupant');
        Route::post('/pending-placements/move-occupant', [PendingRoomPlacementController::class, 'moveOccupant'])->name('pending-placements.move-occupant');
        Route::delete('/pending-placements/{pendingRoomPlacement}', [PendingRoomPlacementController::class, 'destroy'])->name('pending-placements.destroy');
        Route::post('/mahasiswa', [MahasiswaController::class, 'store'])->name('mahasiswa.store');
        Route::put('/mahasiswa/{mahasiswa}', [MahasiswaController::class, 'update'])->name('mahasiswa.update');
        Route::post('/mahasiswa/{mahasiswa}/scheme-adjust', [ResidentSchemeController::class, 'adjustScheme'])->name('mahasiswa.scheme-adjust');
        Route::post('/mahasiswa/{mahasiswa}/cancel-stay', [ResidentSchemeController::class, 'cancelStay'])->name('mahasiswa.cancel-stay');
        Route::delete('/mahasiswa/{mahasiswa}', [MahasiswaController::class, 'destroy'])->name('mahasiswa.destroy');

        // Gedung / lantai / kamar
        Route::get('/gedung/create', [GedungController::class, 'create'])->name('gedung.create');
        Route::get('/gedung/{gedung}/edit', [GedungController::class, 'edit'])->name('gedung.edit');
        Route::get('/gedung/{gedung}', [ResidenceDetailController::class, 'building'])->name('gedung.show');
        Route::get('/lantai/{lantai}', [ResidenceDetailController::class, 'floor'])->name('lantai.show');
        Route::get('/kamar/{kamar}', [ResidenceDetailController::class, 'room'])->name('kamar.show');
        Route::get('/mahasiswa/{mahasiswa}', [ResidenceDetailController::class, 'resident'])->name('mahasiswa.show');
        Route::post('/gedung', [GedungController::class, 'store'])->name('gedung.store');
        Route::put('/gedung/{gedung}', [GedungController::class, 'update'])->name('gedung.update');
        Route::delete('/gedung/{gedung}', [GedungController::class, 'destroy'])->name('gedung.destroy');
        Route::post('/lantai', [KamarController::class, 'storeLantai'])->name('lantai.store');
        Route::put('/lantai/{lantai}', [KamarController::class, 'updateLantai'])->name('lantai.update');
        Route::put('/lantai/{lantai}/availability', [KamarController::class, 'updateAvailability'])->name('lantai.availability');
        Route::delete('/lantai/{lantai}', [KamarController::class, 'destroyLantai'])->name('lantai.destroy');
        Route::post('/kamar', [KamarController::class, 'store'])->name('kamar.store');
        Route::post('/kamar/room-types', [KamarController::class, 'storeBuildingRoomType'])->name('kamar.room-types.store');
        Route::put('/kamar/{kamar}', [KamarController::class, 'update'])->name('kamar.update');
        Route::patch('/kamar/{kamar}/status', [KamarController::class, 'updateStatus'])->name('kamar.status');
        Route::delete('/kamar/{kamar}', [KamarController::class, 'destroy'])->name('kamar.destroy');

        // Aset
        Route::post('/stok-aset', [StokAsetController::class, 'store'])->name('stok-aset.store');
        Route::put('/stok-aset/{stokAset}', [StokAsetController::class, 'update'])->name('stok-aset.update');
        Route::delete('/stok-aset/{stokAset}', [StokAsetController::class, 'destroy'])->name('stok-aset.destroy');
        Route::get('/aset/template', [AsetController::class, 'template'])->name('aset.template');
        Route::get('/aset/export', [AsetController::class, 'export'])->name('aset.export');
        Route::put('/aset/room-inventory/{kamar}', [AsetController::class, 'saveRoomInventory'])->name('aset.room-inventory.save');
        Route::get('/aset/{aset}', [ResidenceDetailController::class, 'asset'])->name('aset.show');
        Route::post('/aset/import', [AsetController::class, 'import'])->name('aset.import');
        Route::post('/aset', [AsetController::class, 'store'])->name('aset.store');
        Route::put('/aset/{aset}', [AsetController::class, 'update'])->name('aset.update');
        Route::delete('/aset/{aset}', [AsetController::class, 'destroy'])->name('aset.destroy');

        // Kegiatan
        Route::post('/kegiatan', [KegiatanController::class, 'store'])->name('kegiatan.store');
        Route::put('/kegiatan/{kegiatan}', [KegiatanController::class, 'update'])->name('kegiatan.update');
        Route::delete('/kegiatan/{kegiatan}', [KegiatanController::class, 'destroy'])->name('kegiatan.destroy');

        // Superadmin
        Route::post('/admin/users', [AdminUserController::class, 'store'])->name('admin.users.store');
        Route::put('/admin/users/{user}', [AdminUserController::class, 'update'])->name('admin.users.update');
        Route::delete('/admin/users/{user}', [AdminUserController::class, 'destroy'])->name('admin.users.destroy');

        // Registration, placement, payment, tiket, absensi, pengajuan
        Route::post('/registrations', [ResidenceRegistrationController::class, 'store'])->name('registrations.store');
        Route::post('/temporary-stays', [TemporaryStayController::class, 'store'])->middleware('role:superadmin|staff_admin|admin_layanan')->name('temporary-stays.store');
        Route::patch('/registrations/{registration}', [ResidenceRegistrationController::class, 'update'])->name('registrations.update');
        Route::post('/checkout', [CheckoutController::class, 'store'])->name('checkout.store');
        Route::post('/checkout/initiate/{placement}', [CheckoutController::class, 'initiateByOfficer'])->name('checkout.initiate');
        Route::put('/checkout/{checkoutRequest}/inspection', [CheckoutController::class, 'inspect'])->name('checkout.inspection.update');
        Route::post('/checkout/findings/{finding}/damage-report', [CheckoutController::class, 'createDamageReport'])->name('checkout.findings.damage-report');
        Route::post('/checkout/{checkoutRequest}/complete', [CheckoutController::class, 'complete'])->name('checkout.complete');
        Route::get('/dokumen-tagihan/{document}', [PembayaranController::class, 'document'])->name('tagihan.document');
        Route::post('/pembayaran', [PembayaranController::class, 'store'])->name('pembayaran.store');
        Route::get('/pembayaran/export', [PembayaranController::class, 'export'])->name('pembayaran.export');
        Route::post('/pembayaran/{pembayaran}/verify', [PembayaranController::class, 'verify'])->name('pembayaran.verify');
        Route::get('/pembayaran/{pembayaran}/bukti', [PembayaranController::class, 'downloadBukti'])->name('pembayaran.bukti');
        Route::post('/laporan-kerusakan', [TiketController::class, 'store'])->name('laporan.store');
        Route::get('/tiket/foto/{photo}', [TiketController::class, 'photo'])->name('tiket.photo');
        Route::put('/tiket/{laporan}', [TiketController::class, 'update'])->name('tiket.update');
        Route::post('/tiket/{laporan}/claim', [DamageReportController::class, 'claim'])->name('tiket.claim');
        Route::post('/tiket/{laporan}/progress', [DamageReportController::class, 'progress'])->name('tiket.progress');
        Route::post('/tiket/{laporan}/team', [DamageReportController::class, 'team'])->name('tiket.team');
        Route::post('/tiket/{laporan}/cancel', [DamageReportController::class, 'cancel'])->name('tiket.cancel');
        Route::post('/tiket/{laporan}/confirm', [DamageReportController::class, 'confirm'])->name('tiket.confirm');
        Route::post('/tiket/{laporan}/asset', [DamageReportController::class, 'linkAsset'])->name('tiket.asset');
        Route::get('/absensi/sesi/{session}', [AbsensiController::class, 'show'])->name('absensi.sesi.show');
        Route::put('/absensi/sesi/{session}/participants/{student}', [AbsensiController::class, 'correct'])->name('absensi.sesi.correct');
        Route::post('/absensi/sesi/{session}/location', [AbsensiController::class, 'updateLocation'])->name('absensi.sesi.location');
        Route::post('/absensi/sesi/{session}/close', [AbsensiController::class, 'closeSession'])->name('absensi.sesi.close');
        Route::post('/absensi/sesi/{session}/record', [AbsensiController::class, 'recordActivity'])->name('absensi.sesi.record');
        Route::get('/absensi/rekap', [AttendanceRecapController::class, 'show'])->name('absensi.rekap.show');
        Route::get('/absensi/rekap/export', [AttendanceRecapController::class, 'export'])->name('absensi.rekap.export');
        Route::post('/absensi/rekap/spreadsheet', [AttendanceRecapController::class, 'saveSpreadsheet'])->name('absensi.rekap.spreadsheet');
        Route::patch('/absensi/binaan/{student}/agama', [AttendanceRecapController::class, 'updateReligion'])->name('absensi.binaan.agama');
        Route::post('/absensi/non-muslim', [NonMuslimAttendanceController::class, 'store'])->name('absensi.non-muslim.store');
        Route::get('/absensi/non-muslim/{attendance}/selfie', [NonMuslimAttendanceController::class, 'selfie'])->name('absensi.non-muslim.selfie');
        Route::put('/absensi/non-muslim/correct', [NonMuslimAttendanceController::class, 'correct'])->name('absensi.non-muslim.correct');
        Route::post('/penilaian/{laporan}', [TeknisiController::class, 'storePenilaian'])->name('penilaian.store');
        Route::post('/residence-management/{kind}', [ResidenceManagementController::class, 'save'])->name('residence-management.save');
        Route::post('/room-invitations', [RoomInvitationController::class, 'store'])->middleware('throttle:20,1')->name('room-invitations.store');
        Route::put('/room-invitations/{invitation}', [RoomInvitationController::class, 'update'])->name('room-invitations.update');
        Route::delete('/room-invitations/{invitation}', [RoomInvitationController::class, 'destroy'])->name('room-invitations.destroy');
        Route::delete('/residence-management/{kind}', [ResidenceManagementController::class, 'destroy'])->name('residence-management.destroy');
        Route::post('/legacy-residents/import', [ResidenceManagementController::class, 'import'])->name('legacy-residents.import');
        Route::post('/kipk-recipients/import', [ResidenceManagementController::class, 'importKipk'])->name('kipk-recipients.import');
        Route::get('/kipk-recipients/template', [ResidenceManagementController::class, 'kipkTemplate'])->name('kipk-recipients.template');
        Route::post('/registrations/{registration}/sponsor', [ResidenceManagementController::class, 'approveSponsor'])->name('registrations.sponsor');
        Route::post('/registrations/{registration}/assign-room', [ResidenceManagementController::class, 'assignKipkRoom'])->name('registrations.assign-room');
        Route::put('/invoices/{tagihan}/payment-settings', [InvoiceController::class, 'paymentSettings'])->name('invoices.settings');
        Route::post('/invoice-groups', [InvoiceController::class, 'store'])->name('invoice-groups.store');
        Route::get('/invoice-groups/{group}', [InvoiceController::class, 'download'])->name('invoice-groups.download');
        Route::post('/invoice-groups/{group}/payments', [InvoiceController::class, 'pay'])->name('invoice-groups.pay');
        Route::post('/pengajuan/bebas-asrama', [PengajuanController::class, 'storeBebas'])->name('pengajuan.bebas');
        Route::post('/perizinan', [PerizinanController::class, 'store'])->name('perizinan.store');
        Route::post('/perizinan/{perizinan}/review', [PerizinanController::class, 'review'])->name('perizinan.review');
        Route::post('/perizinan/{perizinan}/cancel', [PerizinanController::class, 'cancel'])->name('perizinan.cancel');
        Route::post('/perizinan/{perizinan}/bukti/{kind}', [PerizinanController::class, 'proof'])->name('perizinan.proof');
        Route::get('/perizinan/{perizinan}/bukti/{kind}', [PerizinanController::class, 'evidence'])->name('perizinan.evidence');
        Route::post('/pengajuan/bebas-asrama/{pengajuan}/approve', [PengajuanController::class, 'approveBebas'])->name('pengajuan.bebas.approve');
        Route::get('/pengajuan/bebas-asrama/{pengajuan}/evidence/{kind}', [PengajuanController::class, 'evidence'])->name('pengajuan.bebas.evidence');
        Route::get('/pengajuan/bebas-asrama/{pengajuan}/surat', [PengajuanController::class, 'downloadSuratBebas'])->name('pengajuan.bebas.surat');
    });
});
