import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import AdminDashboard from './AdminDashboard';
import type { ExecutiveDashboardData } from '../../components/ExecutiveDashboardView';

vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@inertiajs/react')>()),
    Link: ({
        href,
        children,
        ...props
    }: {
        href: string;
        children: ReactNode;
    }) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
    usePage: () => ({ props: { role: 'superadmin' } }),
}));

vi.mock('../../components/charts', () => ({
    ChartCard: ({
        title,
        children,
    }: {
        title: string;
        children: ReactNode;
    }) => (
        <section>
            <h3>{title}</h3>
            {children}
        </section>
    ),
    DonutChart: ({ data }: { data: unknown[] }) => (
        <pre data-chart="donut">{JSON.stringify(data)}</pre>
    ),
    HorizontalBarChart: ({ data }: { data: unknown[] }) => (
        <pre data-chart="hbar">{JSON.stringify(data)}</pre>
    ),
    StackedBarChart: ({ data }: { data: unknown[] }) => (
        <pre data-chart="stacked">{JSON.stringify(data)}</pre>
    ),
    TrendAreaChart: ({ data }: { data: unknown[] }) => (
        <pre data-chart="area">{JSON.stringify(data)}</pre>
    ),
    TrendBarChart: ({ data }: { data: unknown[] }) => (
        <pre data-chart="bar">{JSON.stringify(data)}</pre>
    ),
}));

const sampleExecutive: ExecutiveDashboardData = {
    generated_at: '2027-01-01T10:00:00Z',
    timezone: 'Asia/Jakarta',
    month_label: 'Januari 2027',
    pending_approvals: 4,
    pending_payments_count: 2,
    residents: {
        total_aktif: 150,
        mahasiswa_binaan: 80,
        mahasiswa_hunian: 45,
        penghuni_asn: 15,
        mahasiswa_internasional: 10,
    },
    rooms: {
        total_kamar: 100,
        kamar_rusak: 5,
        kamar_maintenance: 3,
        kamar_dengan_laporan_rusak: 2,
        kamar_kotor: 4,
        kamar_siap_huni: 31,
        kamar_sudah_diisi: 60,
        kamar_penuh: 45,
        kamar_terisi_sebagian: 15,
        persentase_terisi: 60,
    },
    damage_reports: {
        aktif: 7,
        menunggu: 4,
        dikerjakan: 3,
        selesai_bulan_ini: 12,
        total: 19,
    },
    finance: {
        pemasukan_bulan_ini: 25000000,
        pemasukan_total: 125000000,
        pengeluaran_bulan_ini: 3000000,
        menunggu_verifikasi_nominal: 5000000,
        menunggu_verifikasi_jumlah: 2,
    },
    monthly_activity: {
        pendaftar_bulan_ini: 18,
        checkout_bulan_ini: 6,
        checkout_selesai_bulan_ini: 4,
    },
    leaves: {
        sedang_izin: 9,
        menunggu_persetujuan: 1,
        total_bulan_ini: 14,
    },
    charts: {
        by_faculty: [{ label: 'Fakultas Teknologi Informasi', count: 40 }],
        by_cohort: [{ angkatan: '2026', count: 80 }],
        by_gender: { laki_laki: 60, perempuan: 90, lainnya: 0, total: 150 },
        weekly_revenue: [
            { minggu: '28 Des', range: '28 Des – 3 Jan', total: 25000000 },
        ],
        subuh_daily_ah: [
            {
                date: '2027-01-01',
                label: '1 Jan',
                hadir: 70,
                izin: 5,
                alfa: 5,
                total: 80,
                persen_hadir: 88,
            },
        ],
    },
};

it('renders plain-language KPIs, clickable cards, 5 analytics charts, live clock, and bottom room map for Super Admin', () => {
    const html = renderToStaticMarkup(
        <AdminDashboard
            executive_dashboard={sampleExecutive}
            gedung={[
                {
                    id: 'g-a',
                    kode_gedung: 'A',
                    nama_gedung: '(A) RPX',
                    lantai: [
                        {
                            id: 'f-1',
                            nomor_lantai: 1,
                            nama_lantai: 'Lantai 1',
                            kamar: [],
                        },
                    ],
                },
                {
                    id: 'g-b',
                    kode_gedung: 'B',
                    nama_gedung: '(B) Sani',
                    lantai: [],
                },
            ]}
        />,
    );

    // Plain-language KPIs (no old jargon)
    expect(html).not.toContain('Pengajuan Pending');
    expect(html).not.toContain('Tiket Aktif');
    expect(html).not.toContain('Tingkat Okupansi');

    for (const label of [
        'WIB',
        'Total Penghuni Aktif',
        'Persentase Kamar Terisi',
        'Laporan Kerusakan Aktif',
        'Pengajuan Menunggu Verifikasi',
        'Mahasiswa Binaan',
        'Mahasiswa Hunian',
        'Penghuni ASN',
        'Mahasiswa Internasional',
        'Kamar Siap Huni',
        'Kamar Sudah Diisi',
        'Kamar Kotor',
        'Kamar Rusak',
        'Pemasukan Bulan Ini',
        'Pendaftar Bulan Ini',
        'Check-out Bulan Ini',
        'Mahasiswa Sedang Izin',
        'Penghuni per Fakultas',
        'Perbandingan Penghuni Laki-Laki &amp; Perempuan',
        'Penghuni per Angkatan',
        'Perkembangan Pendapatan per Minggu',
        'Kehadiran Sholat Subuh Keseluruhan Asrama (A–H) per Hari',
        'Pemetaan Kamar',
        '(A) RPX',
        '(B) Sani',
    ]) {
        expect(html).toContain(label);
    }

    // Clickable card links
    expect(html).toContain('href="/pelaporan"');
    expect(html).toContain('href="/admin/mahasiswa"');
    expect(html).toContain('href="/admin/pemetaan-kamar"');
    expect(html).toContain('href="/admin/keuangan"');
    expect(html).toContain('href="/admin/perizinan"');
    expect(html).toContain('href="/admin/riwayat-penghuni"');
});

it('renders cleanly with fallback data when no executive payload is passed', () => {
    const html = renderToStaticMarkup(<AdminDashboard />);
    expect(html).toContain('Dashboard Administrasi');
    expect(html).toContain('Total Penghuni Aktif');
});
