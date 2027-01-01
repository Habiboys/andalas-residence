import { Link, usePage } from '@inertiajs/react';
import { ArrowUpRight } from 'lucide-react';
import * as admin from '@/routes/admin';
import * as layanan from '@/routes/admin_layanan';
import { index as damageReportsIndex } from '@/routes/damage-reports';
import { workflow as residenceWorkflow } from '@/routes/residence';
import {
    ExecutiveDashboardView,
    type DashboardBuilding,
    type DashboardPeriodMaps,
    type ExecutiveDashboardData,
} from '../../components/ExecutiveDashboardView';
import { StatusBadge, Table } from '../../components/ui';
import { formatRupiah } from '../../lib/format';
import type { DashboardStats } from '../../lib/types';

type PembayaranRow = {
    id: string;
    kode_transaksi?: string;
    jenis_pembayaran?: string;
    nominal?: number;
    status?: string;
    created_at?: string;
    mahasiswa?: { user?: { nim_nip?: string; nama?: string } };
};

function buildFallbackData(
    stats?: DashboardStats,
    pembayaran: PembayaranRow[] = [],
): ExecutiveDashboardData {
    const totalRooms = stats?.okupansi.total_kamar ?? 0;
    const emptyRooms = stats?.okupansi.kosong ?? 0;
    const occupiedRooms = Math.max(0, totalRooms - emptyRooms);
    const pendingPayments = pembayaran.filter(
        (p) => p.status === 'menunggu_verifikasi',
    );

    return {
        generated_at: new Date().toISOString(),
        timezone: 'Asia/Jakarta',
        month_label: new Date().toLocaleDateString('id-ID', {
            month: 'long',
            year: 'numeric',
        }),
        pending_approvals: stats?.pengajuan_pending ?? 0,
        pending_payments_count:
            stats?.pembayaran_pending ?? pendingPayments.length,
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
            menunggu_verifikasi_nominal: pendingPayments.reduce(
                (sum, p) => sum + Number(p.nominal ?? 0),
                0,
            ),
            menunggu_verifikasi_jumlah: pendingPayments.length,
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

export default function AdminDashboard({
    stats,
    pembayaran = [],
    executive_dashboard,
    gedung = [],
    upcoming_gedung = null,
    period_maps = null,
    can_update_room_status = false,
}: {
    stats?: DashboardStats;
    pembayaran?: PembayaranRow[];
    executive_dashboard?: ExecutiveDashboardData;
    gedung?: DashboardBuilding[];
    upcoming_gedung?: DashboardBuilding[] | null;
    period_maps?: DashboardPeriodMaps | null;
    can_update_room_status?: boolean;
}) {
    const role = String(usePage().props.role ?? 'staff_admin');
    const isLayanan = role === 'admin_layanan';

    const paymentVerifyUrl = isLayanan
        ? layanan.verifikasiPembayaran.url()
        : admin.verifikasiPembayaran.url();

    const links = {
        damageReports: damageReportsIndex.url(),
        residents: isLayanan
            ? layanan.mahasiswa.url()
            : admin.mahasiswa.url(),
        residentHistory: isLayanan
            ? layanan.riwayatPenghuni.url()
            : admin.riwayatPenghuni.url(),
        roomMap: isLayanan
            ? layanan.pemetaanKamar.url()
            : admin.pemetaanKamar.url(),
        finance: isLayanan ? layanan.keuangan.url() : admin.keuangan.url(),
        workflow: residenceWorkflow.url(),
        leaves: isLayanan ? residenceWorkflow.url() : admin.perizinan.url(),
    };

    const data =
        executive_dashboard ?? buildFallbackData(stats, pembayaran);

    const pendingPembayaran = (pembayaran ?? []).filter(
        (p) => p.status === 'menunggu_verifikasi',
    );

    const formatPaymentKind = (jenis?: string) => {
        const labels: Record<string, string> = {
            sewa_asrama: 'Sewa Asrama',
            sewa: 'Sewa Asrama',
            tagihan_registrasi: 'Tagihan Registrasi',
            registrasi: 'Registrasi Asrama',
            deposit: 'Deposit',
            denda: 'Denda',
            perpanjangan: 'Perpanjangan',
            listrik_air: 'Listrik & Air',
        };
        if (!jenis) {
            return 'Belum dikategorikan';
        }
        return labels[jenis] ?? jenis;
    };

    const tableColumns = [
        {
            key: 'nim',
            label: 'NIM / Identitas',
            render: (row: Record<string, unknown>) =>
                String(
                    (row.mahasiswa as PembayaranRow['mahasiswa'])?.user
                        ?.nim_nip ?? '-',
                ),
        },
        {
            key: 'nama',
            label: 'Nama',
            render: (row: Record<string, unknown>) =>
                String(
                    (row.mahasiswa as PembayaranRow['mahasiswa'])?.user?.nama ??
                        '-',
                ),
        },
        {
            key: 'jenis_pembayaran',
            label: 'Jenis',
            render: (row: Record<string, unknown>) =>
                formatPaymentKind(
                    typeof row.jenis_pembayaran === 'string'
                        ? row.jenis_pembayaran
                        : undefined,
                ),
        },
        {
            key: 'nominal',
            label: 'Jumlah',
            render: (row: Record<string, unknown>) =>
                formatRupiah(Number(row.nominal ?? 0)),
        },
        {
            key: 'created_at',
            label: 'Tanggal',
            render: (row: Record<string, unknown>) =>
                typeof row.created_at === 'string'
                    ? row.created_at.slice(0, 10)
                    : '-',
        },
        {
            key: 'status',
            label: 'Status',
            render: (row: Record<string, unknown>) => (
                <StatusBadge status={String(row.status)} />
            ),
        },
        {
            key: 'aksi',
            label: 'Aksi',
            render: () => (
                <Link
                    className="btn btn-xs btn-primary"
                    href={paymentVerifyUrl}
                >
                    Verifikasi
                </Link>
            ),
        },
    ];

    return (
        <ExecutiveDashboardView
            title="Dashboard Administrasi"
            subtitle="Ringkasan operasional, hunian, keuangan, dan pembinaan Andalas Residence"
            data={data}
            links={links}
            gedung={gedung}
            upcomingGedung={upcoming_gedung}
            periodMaps={period_maps}
            canUpdateRoomStatus={can_update_room_status}
            extraBottomContent={
                <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="font-display text-base font-bold">
                                Pembayaran Menunggu Verifikasi (
                                {pendingPembayaran.length})
                            </h2>
                            <p className="text-base-content/60 text-xs">
                                Daftar bukti pembayaran terbaru yang perlu
                                dikonfirmasi oleh bagian keuangan.
                            </p>
                        </div>
                        <Link
                            href={paymentVerifyUrl}
                            className="btn btn-outline btn-sm gap-1.5"
                        >
                            Buka Verifikasi Pembayaran
                            <ArrowUpRight className="size-3.5" />
                        </Link>
                    </div>
                    <Table
                        columns={tableColumns}
                        data={
                            pendingPembayaran as unknown as Record<
                                string,
                                unknown
                            >[]
                        }
                        emptyMessage="Tidak ada pembayaran yang menunggu verifikasi."
                    />
                </section>
            }
        />
    );
}
