import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import DashboardEksekutif from './DashboardEksekutif';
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
    DonutChart: () => null,
    HorizontalBarChart: () => null,
    StackedBarChart: () => null,
    TrendAreaChart: () => null,
    TrendBarChart: () => null,
}));

const sampleExecutive: ExecutiveDashboardData = {
    generated_at: '2027-01-01T10:00:00Z',
    timezone: 'Asia/Jakarta',
    month_label: 'Januari 2027',
    pending_approvals: 2,
    pending_payments_count: 1,
    residents: {
        total_aktif: 90,
        mahasiswa_binaan: 50,
        mahasiswa_hunian: 25,
        penghuni_asn: 10,
        mahasiswa_internasional: 5,
    },
    rooms: {
        total_kamar: 80,
        kamar_rusak: 2,
        kamar_maintenance: 1,
        kamar_dengan_laporan_rusak: 1,
        kamar_kotor: 3,
        kamar_siap_huni: 25,
        kamar_sudah_diisi: 50,
        kamar_penuh: 40,
        kamar_terisi_sebagian: 10,
        persentase_terisi: 63,
    },
    damage_reports: {
        aktif: 3,
        menunggu: 2,
        dikerjakan: 1,
        selesai_bulan_ini: 5,
        total: 8,
    },
    finance: {
        pemasukan_bulan_ini: 12000000,
        pemasukan_total: 90000000,
        pengeluaran_bulan_ini: 1000000,
        menunggu_verifikasi_nominal: 2500000,
        menunggu_verifikasi_jumlah: 1,
    },
    monthly_activity: {
        pendaftar_bulan_ini: 8,
        checkout_bulan_ini: 3,
        checkout_selesai_bulan_ini: 2,
    },
    leaves: {
        sedang_izin: 4,
        menunggu_persetujuan: 0,
        total_bulan_ini: 7,
    },
    charts: {
        by_faculty: [{ label: 'Fakultas Teknik', count: 35 }],
        by_cohort: [{ angkatan: '2026', count: 50 }],
        by_gender: { laki_laki: 40, perempuan: 50, lainnya: 0, total: 90 },
        weekly_revenue: [
            { minggu: '28 Des', range: '28 Des – 3 Jan', total: 12000000 },
        ],
        subuh_daily_ah: [],
    },
};

it('renders the same executive dashboard data for Pimpinan with Pimpinan navigation links', () => {
    const html = renderToStaticMarkup(
        <DashboardEksekutif
            executive_dashboard={sampleExecutive}
            gedung={[
                {
                    id: 'g-a',
                    kode_gedung: 'A',
                    nama_gedung: '(A) RPX',
                    lantai: [],
                },
            ]}
        />,
    );

    expect(html).toContain('Dashboard Eksekutif');
    expect(html).toContain('Mahasiswa Binaan');
    expect(html).toContain('Mahasiswa Hunian');
    expect(html).toContain('Penghuni ASN');
    expect(html).toContain('Mahasiswa Internasional');
    expect(html).toContain('Kamar Kotor');
    expect(html).toContain('Kamar Rusak');
    expect(html).toContain('Penghuni per Fakultas');
    expect(html).toContain('Perkembangan Pendapatan per Minggu');
    expect(html).toContain('Pemetaan Kamar');

    expect(html).toContain('href="/pelaporan"');
    expect(html).toContain('href="/pimpinan/mahasiswa"');
    expect(html).toContain('href="/pimpinan/pemetaan-kamar"');
    expect(html).toContain('href="/pimpinan/laporan-keuangan"');
    expect(html).toContain('href="/pimpinan/perizinan"');
    expect(html).toContain('href="/pimpinan/riwayat-penghuni"');
});
