import { expect, it } from 'vite-plus/test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Badge, DataTable, Table, RowActions, StatusBadge } from './ui';
import { roleBadgeClass } from '../shellMeta';
import Sidebar from './Sidebar';

it('nests master pages beneath one expandable Data Master parent and opens the active submenu', () => {
    const html = renderToStaticMarkup(
        <Sidebar
            role="staff_admin"
            currentPage="master-data/fakultas"
            setPage={() => {}}
        />,
    );
    expect(html).toContain('<details open="">');
    expect(html).toContain('<summary');
    expect(html).toContain('Submenu Data Master');
    expect(html).toContain('aria-current="page"');
    expect(html.indexOf('<summary')).toBeLessThan(
        html.indexOf('Submenu Data Master'),
    );
    expect(html).toContain('Akun Internal');
    expect(html).not.toContain('Penugasan Fasilitator');
});

it.each(['staff_admin', 'superadmin', 'admin_layanan', 'fasilitator'] as const)(
    'puts the dashboard before residence management for %s',
    (role) => {
        const html = renderToStaticMarkup(
            <Sidebar role={role} currentPage="dashboard" setPage={() => {}} />,
        );
        const dashboard =
            role === 'admin_layanan'
                ? 'Dashboard Layanan'
                : role === 'fasilitator'
                  ? 'Beranda'
                  : 'Dashboard';
        expect(html.indexOf(dashboard)).toBeGreaterThan(-1);
        expect(html.indexOf(dashboard)).toBeLessThan(
            html.indexOf('Sewa Umum &amp; Summer Course'),
        );
    },
);

it('keeps table controls and hides pagination when there is one page', () => {
    const html = renderToStaticMarkup(
        <Table
            columns={[{ key: 'nama', label: 'Nama' }]}
            data={[{ nama: 'Penghuni' }]}
        />,
    );
    for (const label of [
        'type="search"',
        'Urutkan berdasarkan Nama',
        'Baris per halaman',
        'No.',
        'Penghuni',
    ]) {
        expect(html).toContain(label);
    }
    expect(html).not.toContain('Navigasi halaman');
});
it('paginates records and keeps allowed row actions visible', () => {
    const html = renderToStaticMarkup(
        <DataTable
            columns={[
                { key: 'nama', label: 'Nama' },
                {
                    key: 'aksi',
                    label: 'Aksi',
                    render: () => <RowActions onEdit={() => {}} />,
                },
            ]}
            data={Array.from({ length: 12 }, (_, index) => ({
                nama: 'Record-' + index + '-end',
            }))}
        />,
    );
    expect(html).toContain('Record-9-end');
    expect(html).toContain('Halaman berikutnya');
    expect(html).not.toContain('Record-10-end');
    expect(html).toContain('Ubah');
    expect(html).not.toContain('Hapus</button>');
    expect(html).not.toContain('Filter Aksi');
});
it('renders server-side page metadata and keeps sortable columns active', () => {
    const html = renderToStaticMarkup(
        <DataTable
            columns={[{ key: 'nama', label: 'Nama' }]}
            data={[{ id: 'eleven', nama: 'Record 11' }]}
            server={{
                search: '',
                page: 2,
                perPage: 10,
                sortBy: 'nama',
                sortDirection: 'asc',
                filters: {},
                total: 21,
                lastPage: 3,
                onChange: () => {},
            }}
        />,
    );

    expect(html).toContain('Record 11');
    expect(html).toContain('Menampilkan 11-11 dari 21 data');
    expect(html).toContain('aria-sort="ascending"');
});
it('shows the scan and permit menus for binaan residents', () => {
    const html = renderToStaticMarkup(
        <Sidebar
            role="mahasiswa"
            activeResident
            attendanceEligible
            currentPage="dashboard"
            setPage={() => {}}
        />,
    );
    expect(html).toContain('Scan QR / Absensi');
    expect(html).toContain('Perizinan');
});
it('hides binaan menus from residents outside the admission cohort', () => {
    const html = renderToStaticMarkup(
        <Sidebar
            role="mahasiswa"
            activeResident
            attendanceEligible={false}
            currentPage="dashboard"
            setPage={() => {}}
        />,
    );
    expect(html).not.toContain('Scan QR / Absensi');
    expect(html).not.toContain('Perizinan</button>');
});
it('keeps residence-only menus hidden for applicants', () => {
    const html = renderToStaticMarkup(
        <Sidebar
            role="mahasiswa"
            activeResident={false}
            attendanceEligible={false}
            currentPage="dashboard"
            setPage={() => {}}
        />,
    );
    expect(html).not.toContain('Scan QR / Absensi');
});

it('labels unnamed action columns and keeps categorical filters above the table', () => {
    const html = renderToStaticMarkup(
        <DataTable
            columns={[
                { key: 'nama', label: 'Nama' },
                {
                    key: 'status',
                    label: 'Status',
                    filter: { type: 'select', options: ['aktif', 'nonaktif'] },
                },
                {
                    key: 'aksi',
                    label: '',
                    render: () => (
                        <RowActions onEdit={() => {}} onDelete={() => {}} />
                    ),
                },
            ]}
            data={[{ nama: 'Andi', status: 'aktif' }]}
        />,
    );
    expect(html).toContain('>Aksi</span>');
    expect(html.indexOf('aria-label="Filter Status"')).toBeLessThan(
        html.indexOf('<table'),
    );
    expect(html).not.toContain('Filter Nama');
    expect(html).toContain('aria-label="Ubah data"');
    expect(html).toContain('aria-label="Hapus data"');
    expect(html).not.toContain('>Ubah</button>');
    expect(html).not.toContain('border-current');
    expect(html).toContain('text-warning');
    expect(html).toContain('text-error');
    expect(html).not.toContain('w-px');
    expect(html).not.toContain('sticky right-0');
});

it('renders neutral and unrecognised statuses with a light badge and preserves their labels', () => {
    const html = renderToStaticMarkup(
        <>
            <Badge>Campuran</Badge>
            <StatusBadge status="nonaktif" />
            <StatusBadge status="Status baru" />
        </>,
    );

    expect(html).toContain('Campuran');
    expect(html).toContain('Nonaktif');
    expect(html).toContain('Status baru');
    expect(html.match(/badge-ghost/g)).toHaveLength(3);
    expect(html).not.toContain('badge-neutral');
    expect(roleBadgeClass('mahasiswa')).toContain('badge-ghost');
    expect(roleBadgeClass('staff_admin')).toContain('badge-primary');
    expect(roleBadgeClass('staff_admin')).not.toContain('badge-ghost');
});

it.each([
    ['terisi_sebagian', 'Terisi sebagian', 'badge-warning'],
    ['maintenance', 'Dalam perawatan', 'badge-ghost'],
    ['menunggu_verifikasi', 'Menunggu verifikasi', 'badge-warning'],
    ['submitted', 'Diajukan', 'badge-info'],
    ['accepted', 'Diterima', 'badge-success'],
    ['sebagian', 'Dibayar sebagian', 'badge-warning'],
    [' status_baru ', 'Status baru', 'badge-ghost'],
    ['', 'Belum tersedia', 'badge-ghost'],
])('presents status %s as a readable label', (status, label, tone) => {
    const html = renderToStaticMarkup(<StatusBadge status={status} />);
    expect(html).toContain(`>${label}</span>`);
    expect(html).toContain(tone);
});
