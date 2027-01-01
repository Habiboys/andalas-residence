import * as pimpinan from '@/routes/pimpinan';
import { index as damageReportsIndex } from '@/routes/damage-reports';
import { workflow as residenceWorkflow } from '@/routes/residence';
import {
    ExecutiveDashboardView,
    type DashboardBuilding,
    type DashboardPeriodMaps,
    type ExecutiveDashboardData,
} from '../../components/ExecutiveDashboardView';
import { Table } from '../../components/ui';
import type { DashboardStats } from '../../lib/types';

type TeknisiRow = {
    teknisi_id: string;
    nama: string;
    nim_nip: string;
    rata_skor: number | null;
    total_tiket: number;
    total_penilaian: number;
};

type GedungReportRow = {
    kode_gedung: string;
    nama_gedung: string;
    penghuni_aktif: number;
    kamar_total: number;
    kamar_terisi: number;
    aset_rusak: number;
};

function buildFallbackData(stats?: DashboardStats): ExecutiveDashboardData {
    const totalRooms = stats?.okupansi.total_kamar ?? 0;
    const emptyRooms = stats?.okupansi.kosong ?? 0;
    const occupiedRooms = Math.max(0, totalRooms - emptyRooms);

    return {
        generated_at: new Date().toISOString(),
        timezone: 'Asia/Jakarta',
        month_label: new Date().toLocaleDateString('id-ID', {
            month: 'long',
            year: 'numeric',
        }),
        pending_approvals: stats?.pengajuan_pending ?? 0,
        pending_payments_count: stats?.pembayaran_pending ?? 0,
        residents: {
            total_aktif: stats?.penghuni_aktif ?? 0,
            mahasiswa_binaan: 0,
            mahasiswa_hunian: 0,
            penghuni_asn: 0,
            mahasiswa_internasional: 0,
        },
        rooms: {
            total_kamar: totalRooms,
            kamar_rusak: 0,
            kamar_maintenance: 0,
            kamar_dengan_laporan_rusak: 0,
            kamar_kotor: 0,
            kamar_siap_huni: emptyRooms,
            kamar_sudah_diisi: occupiedRooms,
            kamar_penuh: stats?.okupansi.penuh ?? 0,
            kamar_terisi_sebagian: Math.max(
                0,
                occupiedRooms - (stats?.okupansi.penuh ?? 0),
            ),
            persentase_terisi:
                totalRooms > 0
                    ? Math.round((occupiedRooms / totalRooms) * 100)
                    : 0,
        },
        damage_reports: {
            aktif: stats?.tiket_aktif ?? 0,
            menunggu: 0,
            dikerjakan: 0,
            selesai_bulan_ini: 0,
            total: stats?.tiket_aktif ?? 0,
        },
        finance: {
            pemasukan_bulan_ini: 0,
            pemasukan_total: 0,
            pengeluaran_bulan_ini: 0,
            menunggu_verifikasi_nominal: 0,
            menunggu_verifikasi_jumlah: 0,
        },
        monthly_activity: {
            pendaftar_bulan_ini: 0,
            checkout_bulan_ini: 0,
            checkout_selesai_bulan_ini: 0,
        },
        leaves: {
            sedang_izin: 0,
            menunggu_persetujuan: 0,
            total_bulan_ini: 0,
        },
        charts: {
            by_faculty: [],
            by_cohort: [],
            by_gender: { laki_laki: 0, perempuan: 0, lainnya: 0, total: 0 },
            weekly_revenue: [],
            subuh_daily_ah: [],
        },
    };
}

export default function DashboardEksekutif({
    stats,
    executive_dashboard,
    gedung = [],
    upcoming_gedung = null,
    period_maps = null,
    performance = [],
    gedungReport = [],
    gedung_report = [],
}: {
    stats?: DashboardStats;
    executive_dashboard?: ExecutiveDashboardData;
    gedung?: DashboardBuilding[];
    upcoming_gedung?: DashboardBuilding[] | null;
    period_maps?: DashboardPeriodMaps | null;
    performance?: TeknisiRow[];
    gedungReport?: GedungReportRow[];
    gedung_report?: GedungReportRow[];
}) {
    const buildingRows =
        gedung_report.length > 0 ? gedung_report : gedungReport;
    const data = executive_dashboard ?? buildFallbackData(stats);

    const links = {
        damageReports: damageReportsIndex.url(),
        residents: pimpinan.mahasiswa.url(),
        residentHistory: pimpinan.riwayatPenghuni.url(),
        roomMap: pimpinan.pemetaanKamar.url(),
        finance: pimpinan.laporanKeuangan.url(),
        workflow: residenceWorkflow.url(),
        leaves: pimpinan.perizinan.url(),
    };

    return (
        <ExecutiveDashboardView
            title="Dashboard Eksekutif"
            subtitle="Ringkasan strategis hunian, keuangan, pemeliharaan, dan pembinaan Andalas Residence"
            data={data}
            links={links}
            gedung={gedung}
            upcomingGedung={upcoming_gedung}
            periodMaps={period_maps}
            canUpdateRoomStatus={false}
            extraBottomContent={
                buildingRows.length > 0 || performance.length > 0 ? (
                    <div className="grid gap-6 xl:grid-cols-2">
                        <section className="space-y-3">
                            <h2 className="font-display text-base font-bold">
                                Ringkasan per Gedung
                            </h2>
                            <Table
                                columns={[
                                    { key: 'kode_gedung', label: 'Kode' },
                                    { key: 'nama_gedung', label: 'Gedung' },
                                    {
                                        key: 'penghuni_aktif',
                                        label: 'Penghuni Aktif',
                                        render: (row: GedungReportRow) =>
                                            String(row.penghuni_aktif),
                                    },
                                    {
                                        key: 'kamar_terisi',
                                        label: 'Kamar Terisi',
                                        render: (row: GedungReportRow) =>
                                            `${row.kamar_terisi}/${row.kamar_total}`,
                                    },
                                    {
                                        key: 'aset_rusak',
                                        label: 'Aset Rusak/Hilang',
                                        render: (row: GedungReportRow) =>
                                            String(row.aset_rusak),
                                    },
                                ]}
                                data={buildingRows}
                                emptyMessage="Belum ada data gedung."
                            />
                        </section>
                        <section className="space-y-3">
                            <h2 className="font-display text-base font-bold">
                                Kinerja Teknisi
                            </h2>
                            <Table
                                columns={[
                                    { key: 'nama', label: 'Teknisi' },
                                    { key: 'nim_nip', label: 'NIP' },
                                    {
                                        key: 'rata_skor',
                                        label: 'Rata-rata Skor',
                                        render: (row: TeknisiRow) =>
                                            row.rata_skor === null
                                                ? '-'
                                                : Number(row.rata_skor).toFixed(
                                                      2,
                                                  ),
                                    },
                                    {
                                        key: 'total_tiket',
                                        label: 'Selesai',
                                        render: (row: TeknisiRow) =>
                                            String(row.total_tiket),
                                    },
                                    {
                                        key: 'total_penilaian',
                                        label: 'Penilaian',
                                        render: (row: TeknisiRow) =>
                                            String(row.total_penilaian),
                                    },
                                ]}
                                data={performance}
                                emptyMessage="Belum ada data teknisi."
                            />
                        </section>
                    </div>
                ) : null
            }
        />
    );
}
