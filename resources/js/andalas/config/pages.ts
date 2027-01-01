type RoleKey =
    | 'mahasiswa'
    | 'fasilitator'
    | 'staff_admin'
    | 'admin_layanan'
    | 'admin_aset'
    | 'orang_tua'
    | 'go'
    | 'superadmin'
    | 'teknisi'
    | 'pimpinan';

const ADMIN_PAGES: Record<string, string> = {
    'landing-page/beranda': 'Beranda & Hero',
    'landing-page/sejarah': 'Sejarah',
    'landing-page/visi-misi': 'Visi & Misi',
    'landing-page/struktur-organisasi': 'Struktur Organisasi',
    'landing-page/kontak': 'Kontak & Identitas Situs',
    'landing-page/media': 'Pustaka Media',
    'landing-page/galeri': 'Galeri & Kehidupan Asrama',
    'landing-page/berita': 'Berita',
    'landing-page/pengumuman': 'Pengumuman',
    'landing-page/regulasi': 'Regulasi',
    'landing-page/sop': 'SOP',
    'landing-page/panduan': 'Panduan',
    'landing-page/program': 'Program',
    'landing-page/testimoni': 'Testimoni',
    'temporary-stays': 'Sewa Umum & Summer Course',
    'residence-management': 'Pengaturan Layanan',
    'residence-workflow': 'Daftar Pengajuan',
    'residence-workflow/opening': 'Kelola Pendaftaran',
    'residence-workflow/applications': 'Permohonan Institusi & Kegiatan',
    'residence-workflow/public': 'Sewa Umum & Summer Course',
    'residence-workflow/contracts': 'Tagihan Kamar Bersama',
    'residence-workflow/finance': 'Rekening Koran & Invoice',
    invoices: 'Invoice',
    perizinan: 'Monitoring Perizinan',
    'stok-aset': 'Stok Aset Keseluruhan',
    'registration-review': 'Review Pendaftaran',
    dashboard: 'Dashboard',
    'data-mahasiswa': 'Data Penghuni',
    'riwayat-penghuni': 'Riwayat Penghuni',
    'verifikasi-pembayaran': 'Verifikasi Pembayaran',
    'penempatan-kamar': 'Penempatan Kamar',
    'kelola-bangunan': 'Kelola Gedung',
    'kelola-kamar': 'Kelola Kamar',
    'kelola-aset': 'Kelola Aset',
    'rekap-tagihan': 'Rekap Tagihan (Clearing UKT)',
    'kelola-penandatangan': 'Kelola Penandatangan',
    'pengaturan-harga': 'Harga Gedung',
    'pemetaan-kamar': 'Pemetaan Kamar',
    keuangan: 'Keuangan',
    'jadwal-kegiatan': 'Jadwal Kegiatan',
    'penilaian-teknisi': 'Penilaian Teknisi',
    'akun-internal': 'Akun & Role',
    'audit-log': 'Audit Log',
    'dev-tools': 'Dev Tools & Seeder',
    'kelola-informasi': 'Kelola Informasi',
    'kelola-program': 'Kelola Program',
    'kelola-testimoni': 'Kelola Testimoni',
    'master-data': 'Data Master',
    'master-data/rekening-pembayaran': 'Rekening Pembayaran',
};

const MAHASISWA_PAGES: Record<string, string> = {
    dashboard: 'Dashboard',
    layanan: 'Pilih Layanan Asrama',
    registration: 'Pendaftaran Asrama',
    'data-hunian': 'Data Pendaftaran Hunian',
    tagihan: 'Tagihan & Pembayaran',
    'detail-kamar': 'Detail Kamar',
    absensi: 'Absensi Kegiatan',
    perizinan: 'Perizinan',
    'lapor-kerusakan': 'Laporkan Kerusakan',
    jadwal: 'Jadwal Kegiatan',
    checkout: 'Pengajuan Check-out',
};

const FASILITATOR_PAGES: Record<string, string> = {
    'temporary-stays': 'Sewa Umum & Summer Course',
    'data-mahasiswa': 'Data Penghuni',
    'penempatan-penghuni': 'Penempatan Penghuni',
    perizinan: 'Monitoring Perizinan',
    'kelola-aset': 'Aset per Kamar',
    'jadwal-kegiatan': 'Kegiatan & Absensi',
    dashboard: 'Dashboard',
    'kelola-kamar': 'Kelola Kamar',
    'pemetaan-kamar': 'Monitoring Kamar',
    'monitoring-kamar': 'Monitoring Kamar',
    'checkout-approval': 'Finalisasi Check-out',
};

const TEKNISI_PAGES: Record<string, string> = {
    dashboard: 'Beranda Teknisi',
    'tiket-masuk': 'Permohonan Masuk',
    'update-tiket': 'Update Perbaikan',
    'riwayat-penilaian': 'Riwayat & Penilaian',
};

const ADMIN_LAYANAN_PAGES: Record<string, string> = {
    'temporary-stays': 'Sewa Umum & Summer Course',
    'residence-management': 'Pengaturan Layanan',
    'residence-workflow': 'Daftar Pengajuan',
    'residence-workflow/opening': 'Kelola Pendaftaran',
    'residence-workflow/applications': 'Permohonan Institusi & Kegiatan',
    'residence-workflow/public': 'Sewa Umum & Summer Course',
    'residence-workflow/contracts': 'Tagihan Kamar Bersama',
    'residence-workflow/finance': 'Rekening Koran & Invoice',
    invoices: 'Invoice',
    dashboard: 'Dashboard Layanan',
    'data-mahasiswa': 'Data Penghuni',
    'riwayat-penghuni': 'Riwayat Penghuni',
    'verifikasi-pembayaran': 'Verifikasi Pembayaran',
    'penempatan-kamar': 'Penempatan Kamar',
    'rekap-tagihan': 'Rekap Tagihan (Clearing UKT)',
    'kelola-penandatangan': 'Kelola Penandatangan',
    'pengaturan-harga': 'Harga Gedung',
    keuangan: 'Keuangan',
    'jadwal-kegiatan': 'Jadwal Kegiatan',
    'registration-review': 'Review Pendaftaran',
};

const ADMIN_ASET_PAGES: Record<string, string> = {
    'stok-aset': 'Stok Aset Keseluruhan',
    dashboard: 'Dashboard Aset',
    'pemetaan-kamar': 'Pemetaan Kamar',
    'kelola-bangunan': 'Kelola Gedung',
    'kelola-kamar': 'Kelola Kamar',
    'pengaturan-harga': 'Harga Gedung',
    'kelola-aset': 'Kelola Aset',
};

const ORANG_TUA_PAGES: Record<string, string> = {
    dashboard: 'Dashboard Orang Tua',
};

const GO_PAGES: Record<string, string> = {
    dashboard: 'Dashboard GO',
    'pemetaan-kamar': 'Monitoring Kamar',
    'monitoring-kamar': 'Monitoring Kamar',
    'checkout-inspection': 'Inspeksi Check-out',
};

const PIMPINAN_PAGES: Record<string, string> = {
    dashboard: 'Dashboard Eksekutif',
    'data-mahasiswa': 'Data Penghuni',
    'riwayat-penghuni': 'Riwayat Penghuni',
    'pemetaan-kamar': 'Pemetaan Kamar',
    perizinan: 'Monitoring Perizinan',
    'rekap-tagihan': 'Rekap Tagihan (Clearing UKT)',
    'laporan-keuangan': 'Laporan Keuangan',
    'laporan-aset': 'Laporan Aset',
};

const SETTINGS_PAGES: Record<string, string> = {
    'settings-profile': 'Profil Saya',
    'settings-security': 'Keamanan & Password',
    'settings-appearance': 'Tampilan',
};

const ROLE_PAGES: Record<RoleKey, Record<string, string>> = {
    mahasiswa: { ...MAHASISWA_PAGES, ...SETTINGS_PAGES },
    fasilitator: { ...FASILITATOR_PAGES, ...SETTINGS_PAGES },
    staff_admin: { ...ADMIN_PAGES, ...SETTINGS_PAGES },
    admin_layanan: { ...ADMIN_LAYANAN_PAGES, ...SETTINGS_PAGES },
    admin_aset: { ...ADMIN_ASET_PAGES, ...SETTINGS_PAGES },
    orang_tua: { ...ORANG_TUA_PAGES, ...SETTINGS_PAGES },
    go: { ...GO_PAGES, ...SETTINGS_PAGES },
    superadmin: { ...ADMIN_PAGES, ...SETTINGS_PAGES },
    teknisi: { ...TEKNISI_PAGES, ...SETTINGS_PAGES },
    pimpinan: { ...PIMPINAN_PAGES, ...SETTINGS_PAGES },
};

export function pageTitle(
    role: string,
    slug: string,
    options: { isAsn?: boolean; isAsnBuilding?: boolean } = {},
): string {
    if (slug === 'pelaporan') {
        return options.isAsn || options.isAsnBuilding
            ? 'Permohonan Perbaikan Unit'
            : 'Permohonan Perbaikan';
    }
    if (role === 'mahasiswa' && options.isAsn) {
        if (slug === 'registration') return 'Pendaftaran Rusun ASN';
        if (slug === 'detail-kamar') return 'Detail Unit Hunian';
        if (slug === 'layanan') return 'Pilih Layanan Rusun ASN';
    }
    if (role === 'fasilitator' && options.isAsnBuilding) {
        if (slug === 'kelola-kamar') {
            return 'Kelola Unit';
        }
        if (slug === 'pemetaan-kamar' || slug === 'monitoring-kamar') {
            return 'Monitoring Unit';
        }
        if (slug === 'kelola-aset') return 'Aset per Unit';
    }
    const map = ROLE_PAGES[role as RoleKey] ?? ADMIN_PAGES;

    return map[slug] ?? map.dashboard ?? 'Dashboard';
}
