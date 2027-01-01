import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import Sidebar, { NAV_MAP, type UserRole } from './Sidebar';

it('puts the dashboard first for every role with a sidebar', () => {
    for (const groups of Object.values(NAV_MAP)) {
        expect(groups[0]?.items[0]?.page).toBe('dashboard');
    }
});

it.each(['staff_admin', 'superadmin'] as UserRole[])(
    'shows the Data Master navigation as active for %s',
    (role) => {
        const html = renderToStaticMarkup(
            <Sidebar
                role={role}
                currentPage="master-data/fakultas"
                setPage={() => {}}
            />,
        );
        expect(html).toMatch(/aria-current="page"[^>]*>[\s\S]*?Fakultas/);
        expect(html.indexOf('Data Master')).toBeLessThan(
            html.indexOf('Operasional'),
        );
    },
);

it.each([
    'mahasiswa',
    'fasilitator',
    'admin_layanan',
    'admin_aset',
] as UserRole[])(
    'does not advertise an inaccessible Data Master page to %s',
    (role) => {
        const html = renderToStaticMarkup(
            <Sidebar role={role} currentPage="dashboard" setPage={() => {}} />,
        );
        expect(html).not.toContain('Data Master');
    },
);

it.each(['staff_admin', 'admin_layanan', 'superadmin'] as UserRole[])(
    'renders Pengelolaan Pendaftaran as a collapsible submenu for %s',
    (role) => {
        const html = renderToStaticMarkup(
            <Sidebar
                role={role}
                currentPage="residence-workflow/opening"
                setPage={() => {}}
            />,
        );
        expect(html).toContain('Submenu Pengelolaan Pendaftaran');
        expect(html).toMatch(
            /aria-current="page"[^>]*>[\s\S]*?Kelola Pendaftaran/,
        );
        expect(html).toContain('Sewa Umum &amp; Summer Course');
        expect(html).not.toContain('Pengaturan Layanan');
        expect(html).not.toContain('Rekening Koran &amp; Invoice');
        expect(html).not.toContain('Permohonan Institusi');
    },
);

it('groups Kelola Gedung, Kelola Kamar, and Harga Gedung under Gedung & Kamar and places Rekening Pembayaran in Data Master', () => {
    const html = renderToStaticMarkup(
        <Sidebar role="superadmin" currentPage="kelola-kamar" setPage={() => {}} />,
    );
    expect(html).toContain('Submenu Gedung &amp; Kamar');
    expect(html).toContain('Kelola Gedung');
    expect(html).toMatch(/aria-current="page"[^>]*>[\s\S]*?Kelola Kamar/);
    expect(html).toContain('Harga Gedung');
    expect(html).toContain('Rekening Pembayaran');
});

it('always displays Tagihan & Pembayaran in mahasiswa sidebar even while initial onboarding or waiting verification', () => {
    const html = renderToStaticMarkup(
        <Sidebar
            role="mahasiswa"
            currentPage="registration"
            setPage={() => {}}
            attendanceEligible={false}
            activeResident={false}
        />,
    );
    expect(html).toContain('Tagihan &amp; Pembayaran');
});

it('places Akun Internal under Data Master for both superadmin and staff_admin while keeping Audit Log superadmin-only', () => {
    const superadminHtml = renderToStaticMarkup(
        <Sidebar
            role="superadmin"
            currentPage="akun-internal"
            setPage={() => {}}
        />,
    );
    expect(superadminHtml).toContain('Akun Internal');
    expect(superadminHtml).toContain('Audit Log');
    expect(superadminHtml.indexOf('Data Master')).toBeLessThan(
        superadminHtml.indexOf('Akun Internal'),
    );
    expect(superadminHtml.indexOf('Akun Internal')).toBeLessThan(
        superadminHtml.indexOf('Operasional'),
    );

    const staffHtml = renderToStaticMarkup(
        <Sidebar
            role="staff_admin"
            currentPage="dashboard"
            setPage={() => {}}
        />,
    );
    expect(staffHtml).toContain('Akun Internal');
    expect(staffHtml).not.toContain('Audit Log');
});

it('removes obsolete admin menus and renames Data Mahasiswa to Data Penghuni', () => {
    const html = renderToStaticMarkup(
        <Sidebar role="superadmin" currentPage="dashboard" setPage={() => {}} />,
    );
    expect(html).toContain('Data Penghuni');
    expect(html).not.toContain('Data Mahasiswa');
    expect(html).not.toContain('Hunian Sementara');
    expect(html).not.toContain('Penugasan Fasilitator');
    expect(html).not.toContain('Penempatan Kamar');
    expect(html).not.toContain('Penandatangan Surat');
    expect(html).not.toContain('>Invoice<');
});

it('removes Pelaporan Kerusakan from GO role navigation', () => {
    const html = renderToStaticMarkup(
        <Sidebar role="go" currentPage="dashboard" setPage={() => {}} />,
    );
    expect(html).toContain('Inspeksi Check-out');
    expect(html).toContain('Pemetaan Kamar');
    expect(html).not.toContain('Pelaporan Kerusakan');
});

it('merges facilitator Pemetaan Kamar into a single Monitoring Kamar item and removes Jadwal from mahasiswa sidebar', () => {
    const fasHtml = renderToStaticMarkup(
        <Sidebar
            role="fasilitator"
            currentPage="pemetaan-kamar"
            setPage={() => {}}
        />,
    );
    expect(fasHtml).toContain('Monitoring Kamar');
    expect(fasHtml).not.toContain('Pemetaan Kamar');
    expect(fasHtml.match(/Monitoring Kamar/g)?.length).toBe(1);

    const mhsHtml = renderToStaticMarkup(
        <Sidebar
            role="mahasiswa"
            currentPage="absensi"
            setPage={() => {}}
            attendanceEligible
            activeResident
        />,
    );
    expect(mhsHtml).toContain('Scan QR / Absensi');
    expect(mhsHtml).not.toContain('>Jadwal<');
});

it('exposes Data Penghuni, Penempatan Penghuni, and Kelola Kamar for fasilitator and Riwayat Penghuni for admin and pimpinan', () => {
    const fasHtml = renderToStaticMarkup(
        <Sidebar role="fasilitator" currentPage="kelola-kamar" setPage={() => {}} />,
    );
    expect(fasHtml).toContain('Data Penghuni');
    expect(fasHtml).toContain('Penempatan Penghuni');
    expect(fasHtml).toMatch(/aria-current="page"[^>]*>[\s\S]*?Kelola Kamar/);

    const adminHtml = renderToStaticMarkup(
        <Sidebar role="superadmin" currentPage="dashboard" setPage={() => {}} />,
    );
    expect(adminHtml).toContain('Riwayat Penghuni');

    const pimpinanHtml = renderToStaticMarkup(
        <Sidebar role="pimpinan" currentPage="dashboard" setPage={() => {}} />,
    );
    expect(pimpinanHtml).toContain('Riwayat Penghuni');
});

it('tailors sidebar menus and labels for ASN residents and ASN building facilitators', () => {
    const asnResidentHtml = renderToStaticMarkup(
        <Sidebar
            role="mahasiswa"
            currentPage="registration"
            setPage={() => {}}
            isAsn
            activeResident
        />,
    );
    expect(asnResidentHtml).toContain('Pendaftaran Rusun ASN');
    expect(asnResidentHtml).toContain('Unit Saya');
    expect(asnResidentHtml).not.toContain('Pendaftaran Asrama');
    expect(asnResidentHtml).not.toContain('Kamar Saya');
    expect(asnResidentHtml).not.toContain('Scan QR / Absensi');

    const asnFasHtml = renderToStaticMarkup(
        <Sidebar
            role="fasilitator"
            currentPage="dashboard"
            setPage={() => {}}
            isAsnBuilding
            supportsBinaan={false}
        />,
    );
    expect(asnFasHtml).toContain('Kelola Unit');
    expect(asnFasHtml).toContain('Monitoring Unit');
    expect(asnFasHtml).toContain('Aset per Unit');
    expect(asnFasHtml).toContain('Data Penghuni');
    expect(asnFasHtml).toContain('Penempatan Penghuni');
    expect(asnFasHtml).not.toContain('Kegiatan &amp; Absensi');
    expect(asnFasHtml).not.toContain('Monitoring Perizinan');
    expect(asnFasHtml).not.toContain('Sewa Umum &amp; Summer Course');
});

it('grants Gedung & Kamar, Pemetaan Kamar, Aset & Fasilitas, and Landing Page to admin_layanan while removing Review Pendaftaran', () => {
    const html = renderToStaticMarkup(
        <Sidebar
            role="admin_layanan"
            currentPage="pemetaan-kamar"
            setPage={() => {}}
        />,
    );

    expect(html).toContain('Submenu Gedung &amp; Kamar');
    expect(html).toContain('Kelola Gedung');
    expect(html).toContain('Kelola Kamar');
    expect(html).toContain('Harga Gedung');
    expect(html).toMatch(/aria-current="page"[^>]*>[\s\S]*?Pemetaan Kamar/);
    expect(html).toContain('Aset &amp; Fasilitas');
    expect(html).toContain('Stok Keseluruhan');
    expect(html).toContain('Kelola Aset');
    expect(html).toContain('Submenu Landing Page');
    expect(html).toContain('Beranda &amp; Hero');
    expect(html).toContain('Pustaka Media');
    expect(html).not.toContain('Review Pendaftaran');
});
