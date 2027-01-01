import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import FasilitatorDashboard from './Dashboard';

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
    OccupancyChart: ({ total, empty }: { total: number; empty: number }) => (
        <pre data-chart="occupancy">{`${total - empty}/${total}`}</pre>
    ),
    StackedBarChart: ({ data }: { data: unknown[] }) => (
        <pre data-chart="stacked">{JSON.stringify(data)}</pre>
    ),
    TrendBarChart: ({ data }: { data: unknown[] }) => (
        <pre data-chart="bar">{JSON.stringify(data)}</pre>
    ),
}));

it('renders upgraded facilitator KPIs, room/slot/debt stats, iqob link to attendance recap, and both charts', () => {
    const html = renderToStaticMarkup(
        <FasilitatorDashboard
            assigned_building={{
                kode_gedung: 'A',
                nama_gedung: 'RPX',
                is_asn: false,
                supports_binaan: true,
                requires_go: true,
            }}
            absensi={[{ id: 'att-1' }, { id: 'att-2' }]}
            fasilitator_summary={{
                month: '2027-01',
                month_label: 'Januari 2027',
                penghuni_aktif: 45,
                mahasiswa_binaan: 30,
                mahasiswa_hunian: 12,
                umum_summer_course: 3,
                belum_checkin: 4,
                binaan_aktif: 30,
                total_kamar: 25,
                kamar_terisi: 18,
                kamar_ready_kosong: 4,
                kamar_rusak: 2,
                kamar_kotor: 1,
                slot_tersedia: 14,
                total_slot: 50,
                kamar_piutang: 5,
                total_piutang_nominal: 7500000,
                binaan_sedang_izin: 3,
                binaan_stay_asrama: 27,
                binaan_iqob_bulan_ini: 2,
                sesi_hari_ini: 1,
                sesi_aktif: null,
                izin_berjalan: 3,
                izin_menunggu: 1,
                checkout_menunggu: 2,
                kerusakan_terbuka: 1,
                recent_sessions: [],
                charts: {
                    subuh_daily: [
                        {
                            date: '2027-01-01',
                            label: '1 Jan',
                            hadir: 25,
                            izin: 3,
                            alfa: 2,
                            total: 30,
                            persen_hadir: 83,
                        },
                    ],
                    iqob_monthly: [
                        {
                            month: '2027-01',
                            label: 'Jan 2027',
                            iqob: 2,
                            muslim_iqob: 2,
                            non_muslim_iqob: 0,
                        },
                    ],
                },
            }}
        />,
    );

    for (const label of [
        '(A) RPX',
        'Penghuni Aktif',
        'Mahasiswa Binaan',
        'Mahasiswa Hunian',
        'Umum / Summer Course',
        'Belum Check-in',
        'Kamar Terisi',
        'Ready Kosong',
        'Kamar Rusak',
        'Kamar Kotor',
        'Slot Tersedia',
        'Kamar Piutang',
        'Binaan Sedang Izin',
        'Binaan Stay di Asrama',
        'Penerima Iqob Bulan Ini',
        'Kehadiran Subuh per Hari',
        'Penerima Iqob per Bulan',
    ]) {
        expect(html).toContain(label);
    }

    expect(html).toContain('href="/fasilitator/jadwal-kegiatan?tab=rekap"');
});
