import { Link } from '@inertiajs/react';
import {
    Building2,
    CalendarCheck2,
    ClipboardCheck,
    FileCheck2,
    LayoutGrid,
    LogOut,
    Plus,
    QrCode,
    UserPlus,
    Users,
    Wrench,
} from 'lucide-react';
import {
    checkoutApproval,
    jadwalKegiatan,
    mahasiswa as dataPenghuni,
    pemetaanKamar,
    penempatanPenghuni,
    perizinan,
} from '@/routes/fasilitator';
import { buat as buatKegiatan } from '@/routes/fasilitator/jadwal-kegiatan';
import { workflow as residenceWorkflow } from '@/routes/residence';
import { index as damageReportIndex } from '@/actions/App/Http/Controllers/DamageReportController';
import { ChartCard, OccupancyChart } from '../../components/charts';
import { PageHeader, Card } from '../../components/ui';
import { formatBuildingLabel } from '../../lib/format';
import type { DashboardStats } from '../../lib/types';

type RecentSession = {
    id: string;
    judul: string;
    lokasi?: string | null;
    opens_at: string;
    expires_at: string;
    active: boolean;
    present_count: number;
    participants_count: number;
};

type FasilitatorSummary = {
    binaan_aktif: number;
    kamar_rusak: number;
    sesi_hari_ini: number;
    sesi_aktif: { id: string; judul: string; expires_at: string } | null;
    izin_berjalan: number;
    izin_menunggu: number;
    checkout_menunggu: number;
    kerusakan_terbuka: number;
    recent_sessions: RecentSession[];
};

export default function FasilitatorDashboard({
    stats,
    absensi = [],
    assigned_building,
    fasilitator_summary,
}: {
    stats?: DashboardStats;
    absensi?: unknown[];
    assigned_building?: {
        nama_gedung: string;
        kode_gedung: string;
        is_asn?: boolean;
        supports_binaan?: boolean;
        requires_go?: boolean;
    } | null;
    fasilitator_summary?: FasilitatorSummary;
}) {
    const buildingLabel = assigned_building
        ? formatBuildingLabel(assigned_building)
        : null;
    const isAsnBuilding = Boolean(
        assigned_building?.is_asn ||
            assigned_building?.kode_gedung?.toUpperCase() === 'ASN',
    );
    const supportsBinaan = assigned_building?.supports_binaan ?? !isAsnBuilding;
    const requiresGo = assigned_building?.requires_go ?? supportsBinaan;
    const unitNoun = isAsnBuilding ? 'unit' : 'kamar';
    const unitNounTitle = isAsnBuilding ? 'Unit' : 'Kamar';
    const totalRooms = stats?.okupansi.total_kamar ?? 0;
    const emptyRooms = stats?.okupansi.kosong ?? 0;
    const occupiedRooms = Math.max(0, totalRooms - emptyRooms);
    const occupancyPct =
        totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0;

    const summary = fasilitator_summary;
    const quickLinks = [
        ...(supportsBinaan
            ? [
                  {
                      title: 'Kegiatan & Absensi',
                      desc: 'Pantau QR, kehadiran & rekap bulanan',
                      href: jadwalKegiatan.url(),
                      icon: QrCode,
                      tone: 'bg-emerald-50 text-emerald-700',
                  },
                  {
                      title: 'Monitoring Perizinan',
                      desc:
                          (summary?.izin_berjalan ?? 0) > 0
                              ? `${summary?.izin_berjalan} mahasiswa sedang izin`
                              : 'Pantau izin pulang & kegiatan',
                      href: perizinan.url(),
                      icon: CalendarCheck2,
                      tone: 'bg-sky-50 text-sky-700',
                  },
              ]
            : [
                  {
                      title: 'Data Penghuni',
                      desc: isAsnBuilding
                          ? 'Lihat data penghuni ASN / Dosen & ekspor Excel'
                          : 'Lihat data penghuni gedung & ekspor Excel',
                      href: dataPenghuni.url(),
                      icon: Users,
                      tone: 'bg-emerald-50 text-emerald-700',
                  },
                  {
                      title: 'Penempatan Penghuni',
                      desc: isAsnBuilding
                          ? 'Catat penempatan unit penghuni pra-sistem'
                          : 'Catat penempatan kamar penghuni pra-sistem',
                      href: penempatanPenghuni.url(),
                      icon: UserPlus,
                      tone: 'bg-sky-50 text-sky-700',
                  },
              ]),
        {
            title: isAsnBuilding ? 'Monitoring Unit' : 'Monitoring Kamar',
            desc: `Lihat penghuni & ubah status ${unitNoun}`,
            href: pemetaanKamar.url(),
            icon: LayoutGrid,
            tone: 'bg-indigo-50 text-indigo-700',
        },
        {
            title: 'Daftar Pengajuan',
            desc: 'Periksa berkas & check-in penghuni',
            href: residenceWorkflow.url(),
            icon: FileCheck2,
            tone: 'bg-amber-50 text-amber-700',
        },
        {
            title: 'Finalisasi Check-out',
            desc:
                (summary?.checkout_menunggu ?? 0) > 0
                    ? `${summary?.checkout_menunggu} pengajuan berjalan`
                    : requiresGo
                      ? 'Selesaikan check-out setelah GO'
                      : 'Proses finalisasi check-out langsung',
            href: checkoutApproval.url(),
            icon: LogOut,
            tone: 'bg-rose-50 text-rose-700',
        },
        {
            title: 'Pelaporan Kerusakan',
            desc:
                (summary?.kerusakan_terbuka ?? 0) > 0
                    ? `${summary?.kerusakan_terbuka} tiket belum selesai`
                    : 'Pantau kondisi fasilitas gedung',
            href: damageReportIndex.url(),
            icon: Wrench,
            tone: 'bg-slate-100 text-slate-700',
        },
    ];

    return (
        <div className="space-y-5">
            <PageHeader
                title={
                    isAsnBuilding
                        ? 'Dashboard Fasilitator Rusun ASN'
                        : 'Dashboard Fasilitator'
                }
                subtitle={
                    isAsnBuilding
                        ? 'Ringkasan operasional, hunian unit, check-out, dan pemeliharaan Rusun ASN'
                        : supportsBinaan
                          ? 'Ringkasan operasional, hunian, perizinan, dan absensi gedung penugasan Anda'
                          : 'Ringkasan operasional, hunian kamar, check-out, dan pemeliharaan gedung penugasan Anda'
                }
            />

            {/* Assigned Building Hero Card (Clean format: (A) RPX) */}
            <section
                className="border-base-300 bg-base-100 rounded-2xl border p-4 shadow-xs sm:p-5"
                aria-label="Gedung penugasan"
            >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3.5">
                        <div className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-xl">
                            <Building2 className="size-6" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-base-content/60 text-xs font-medium tracking-wide uppercase">
                                Gedung Penugasan Anda
                            </p>
                            <h2 className="mt-0.5 text-xl font-bold tracking-tight sm:text-2xl">
                                {buildingLabel ?? 'Belum ada penugasan gedung'}
                            </h2>
                            <p className="text-base-content/65 mt-1 text-xs leading-relaxed sm:text-sm">
                                {buildingLabel
                                    ? isAsnBuilding
                                        ? 'Seluruh data penghuni ASN / Dosen, unit hunian, check-out, dan pemeliharaan di halaman ini mengikuti Rusun ASN.'
                                        : supportsBinaan
                                          ? 'Seluruh data penghuni, kamar, perizinan, dan absensi binaan di halaman ini mengikuti gedung penugasan Anda.'
                                          : 'Seluruh data penghuni, kamar, check-out, dan pemeliharaan di halaman ini mengikuti gedung penugasan Anda.'
                                    : 'Hubungi admin untuk menetapkan gedung penugasan melalui Akun Internal.'}
                            </p>
                        </div>
                    </div>

                    {assigned_building && (
                        <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row">
                            {supportsBinaan ? (
                                <Link
                                    href={buatKegiatan.url()}
                                    className="btn btn-primary btn-sm sm:btn-md gap-1.5"
                                >
                                    <Plus className="size-4" />
                                    Buat Kegiatan &amp; QR
                                </Link>
                            ) : (
                                <Link
                                    href={pemetaanKamar.url()}
                                    className="btn btn-primary btn-sm sm:btn-md gap-1.5"
                                >
                                    <LayoutGrid className="size-4" />
                                    Monitoring {unitNounTitle}
                                </Link>
                            )}
                        </div>
                    )}
                </div>

                {supportsBinaan && summary?.sesi_aktif && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                        <div className="flex items-center gap-2 font-medium">
                            <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
                            <span>
                                Sesi QR sedang berlangsung:{' '}
                                <strong>{summary.sesi_aktif.judul}</strong>
                            </span>
                        </div>
                        <Link
                            href={jadwalKegiatan.url()}
                            className="font-semibold text-emerald-700 underline hover:text-emerald-900"
                        >
                            Buka QR &amp; Pantau →
                        </Link>
                    </div>
                )}
            </section>

            {/* Primary 4-KPI Strip (2x2 on Mobile, 4-col on Desktop) */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Card className="p-4">
                    <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                        <span>Penghuni Aktif</span>
                        <Users className="text-primary size-4" />
                    </div>
                    <p className="mt-2 text-2xl font-bold">
                        {stats?.penghuni_aktif ?? 0}
                    </p>
                    <p className="text-base-content/60 mt-0.5 text-xs">
                        {isAsnBuilding
                            ? 'Penghuni ASN / Dosen aktif'
                            : supportsBinaan
                              ? `${summary?.binaan_aktif ?? 0} Mahasiswa Binaan`
                              : 'Penghuni aktif gedung ini'}
                    </p>
                </Card>

                <Card className="p-4">
                    <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                        <span>Okupansi {unitNounTitle}</span>
                        <LayoutGrid className="text-success size-4" />
                    </div>
                    <p className="text-success mt-2 text-2xl font-bold">
                        {totalRooms > 0
                            ? `${occupiedRooms}/${totalRooms}`
                            : '0/0'}
                    </p>
                    <p className="text-base-content/60 mt-0.5 text-xs">
                        {occupancyPct}% terisi · {emptyRooms} kosong
                    </p>
                </Card>

                {supportsBinaan ? (
                    <>
                        <Card className="p-4">
                            <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                                <span>Hadir Hari Ini</span>
                                <QrCode className="text-emerald-600 size-4" />
                            </div>
                            <p className="mt-2 text-2xl font-bold text-emerald-700">
                                {absensi?.length ?? 0}
                            </p>
                            <p className="text-base-content/60 mt-0.5 text-xs">
                                {summary?.sesi_hari_ini ?? 0} sesi dibuka hari
                                ini
                            </p>
                        </Card>

                        <Card className="p-4">
                            <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                                <span>Sedang Izin</span>
                                <CalendarCheck2 className="text-sky-600 size-4" />
                            </div>
                            <p className="mt-2 text-2xl font-bold text-sky-700">
                                {summary?.izin_berjalan ?? 0}
                            </p>
                            <p className="text-base-content/60 mt-0.5 text-xs">
                                {(summary?.izin_menunggu ?? 0) > 0
                                    ? `${summary?.izin_menunggu} menunggu verifikasi`
                                    : 'Izin aktif gedung ini'}
                            </p>
                        </Card>
                    </>
                ) : (
                    <>
                        <Card className="p-4">
                            <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                                <span>Check-out Aktif</span>
                                <LogOut className="text-rose-600 size-4" />
                            </div>
                            <p className="mt-2 text-2xl font-bold text-rose-700">
                                {summary?.checkout_menunggu ?? 0}
                            </p>
                            <p className="text-base-content/60 mt-0.5 text-xs">
                                Menunggu finalisasi fasilitator
                            </p>
                        </Card>

                        <Card className="p-4">
                            <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                                <span>Laporan Kerusakan</span>
                                <Wrench className="text-amber-600 size-4" />
                            </div>
                            <p className="mt-2 text-2xl font-bold text-amber-700">
                                {summary?.kerusakan_terbuka ?? 0}
                            </p>
                            <p className="text-base-content/60 mt-0.5 text-xs">
                                {summary?.kamar_rusak ?? 0} {unitNoun} perbaikan
                            </p>
                        </Card>
                    </>
                )}
            </div>

            {/* Operational Counters Row (only for binaan buildings where top KPIs show Absensi/Izin) */}
            {supportsBinaan && (
                <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                    <Link
                        href={checkoutApproval.url()}
                        className="border-base-300 bg-base-100 hover:border-primary/50 rounded-xl border p-3 transition"
                    >
                        <p className="text-base-content/60 text-[11px] font-medium">
                            Check-out Aktif
                        </p>
                        <p className="mt-1 text-lg font-bold">
                            {summary?.checkout_menunggu ?? 0}
                        </p>
                    </Link>
                    <Link
                        href={damageReportIndex.url()}
                        className="border-base-300 bg-base-100 hover:border-primary/50 rounded-xl border p-3 transition"
                    >
                        <p className="text-base-content/60 text-[11px] font-medium">
                            Laporan Kerusakan
                        </p>
                        <p className="mt-1 text-lg font-bold">
                            {summary?.kerusakan_terbuka ?? 0}
                        </p>
                    </Link>
                    <Link
                        href={pemetaanKamar.url()}
                        className="border-base-300 bg-base-100 hover:border-primary/50 rounded-xl border p-3 transition"
                    >
                        <p className="text-base-content/60 text-[11px] font-medium">
                            Kamar Perbaikan
                        </p>
                        <p className="mt-1 text-lg font-bold">
                            {summary?.kamar_rusak ?? 0}
                        </p>
                    </Link>
                </div>
            )}

            {/* Middle Row: Occupancy Chart + Recent Attendance Sessions (or Building Operations Summary) */}
            <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard
                    title="Keterisian Hunian"
                    subtitle={
                        isAsnBuilding
                            ? 'Unit terisi dibandingkan total unit di Rusun ASN'
                            : 'Kamar terisi dibandingkan total kamar di gedung penugasan'
                    }
                >
                    <OccupancyChart total={totalRooms} empty={emptyRooms} />
                </ChartCard>

                {supportsBinaan ? (
                    <Card className="flex flex-col justify-between gap-4 p-5">
                        <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <ClipboardCheck className="text-primary size-5" />
                                    <h2 className="text-base font-semibold">
                                        Sesi Absensi Terbaru
                                    </h2>
                                </div>
                                <Link
                                    href={jadwalKegiatan.url()}
                                    className="text-primary text-xs font-semibold hover:underline"
                                >
                                    Lihat semua →
                                </Link>
                            </div>

                            {(summary?.recent_sessions ?? []).length === 0 ? (
                                <div className="border-base-200 bg-base-200/30 rounded-xl border border-dashed p-5 text-center text-xs">
                                    <p className="text-base-content/70">
                                        Belum ada sesi absensi dibuat di gedung
                                        ini.
                                    </p>
                                    {assigned_building && (
                                        <Link
                                            href={buatKegiatan.url()}
                                            className="btn btn-primary btn-xs mt-3 gap-1"
                                        >
                                            <Plus className="size-3.5" />
                                            Buat Kegiatan Pertama
                                        </Link>
                                    )}
                                </div>
                            ) : (
                                <div className="divide-base-200 divide-y">
                                    {(summary?.recent_sessions ?? []).map(
                                        (session) => (
                                            <div
                                                key={session.id}
                                                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                                            >
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-medium">
                                                        {session.judul}
                                                    </p>
                                                    <p className="text-base-content/60 text-xs">
                                                        {new Date(
                                                            session.opens_at,
                                                        ).toLocaleString(
                                                            'id-ID',
                                                            {
                                                                day: 'numeric',
                                                                month: 'short',
                                                                hour: '2-digit',
                                                                minute: '2-digit',
                                                            },
                                                        )}
                                                        {session.lokasi
                                                            ? ` · ${session.lokasi}`
                                                            : ''}
                                                    </p>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-2">
                                                    <span className="text-xs font-semibold">
                                                        {session.present_count}/
                                                        {
                                                            session.participants_count
                                                        }
                                                    </span>
                                                    <span
                                                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                                            session.active
                                                                ? 'border-emerald-200 bg-emerald-100 text-emerald-800'
                                                                : 'border-slate-200 bg-slate-100 text-slate-600'
                                                        }`}
                                                    >
                                                        {session.active
                                                            ? 'Aktif'
                                                            : 'Selesai'}
                                                    </span>
                                                </div>
                                            </div>
                                        ),
                                    )}
                                </div>
                            )}
                        </div>
                    </Card>
                ) : (
                    <Card className="flex flex-col justify-between gap-4 p-5">
                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <ClipboardCheck className="text-primary size-5" />
                                <h2 className="text-base font-semibold">
                                    Ringkasan Operasional{' '}
                                    {isAsnBuilding ? 'Rusun ASN' : 'Gedung'}
                                </h2>
                            </div>
                            <div className="divide-base-200 divide-y text-sm">
                                <Link
                                    href={checkoutApproval.url()}
                                    className="hover:bg-base-200/40 -mx-2 flex items-center justify-between rounded-lg px-2 py-2.5 transition"
                                >
                                    <div>
                                        <p className="font-medium">
                                            Pengajuan Check-out Menunggu
                                        </p>
                                        <p className="text-base-content/60 text-xs">
                                            Finalisasi langsung oleh fasilitator
                                            tanpa inspeksi GO
                                        </p>
                                    </div>
                                    <span className="badge badge-outline font-semibold">
                                        {summary?.checkout_menunggu ?? 0}
                                    </span>
                                </Link>
                                <Link
                                    href={damageReportIndex.url()}
                                    className="hover:bg-base-200/40 -mx-2 flex items-center justify-between rounded-lg px-2 py-2.5 transition"
                                >
                                    <div>
                                        <p className="font-medium">
                                            Laporan Kerusakan Terbuka
                                        </p>
                                        <p className="text-base-content/60 text-xs">
                                            Tiket perbaikan {unitNoun} &amp;
                                            fasilitas yang belum selesai
                                        </p>
                                    </div>
                                    <span className="badge badge-outline font-semibold">
                                        {summary?.kerusakan_terbuka ?? 0}
                                    </span>
                                </Link>
                                <Link
                                    href={pemetaanKamar.url()}
                                    className="hover:bg-base-200/40 -mx-2 flex items-center justify-between rounded-lg px-2 py-2.5 transition"
                                >
                                    <div>
                                        <p className="font-medium">
                                            {unitNounTitle} Dalam Perbaikan
                                        </p>
                                        <p className="text-base-content/60 text-xs">
                                            Kelola status siap huni &amp;
                                            maintenance {unitNoun}
                                        </p>
                                    </div>
                                    <span className="badge badge-outline font-semibold">
                                        {summary?.kamar_rusak ?? 0}
                                    </span>
                                </Link>
                            </div>
                        </div>
                    </Card>
                )}
            </div>

            {/* Quick Actions Grid */}
            <div className="space-y-2.5">
                <h3 className="text-base-content/70 text-xs font-semibold tracking-wide uppercase">
                    Menu Cepat Fasilitator
                </h3>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                    {quickLinks.map((item) => (
                        <Link
                            key={item.title}
                            href={item.href}
                            className="group border-base-300 bg-base-100 hover:border-primary/50 flex flex-col gap-2.5 rounded-2xl border p-4 transition hover:shadow-sm"
                        >
                            <div
                                className={`flex size-9 items-center justify-center rounded-xl ${item.tone}`}
                            >
                                <item.icon className="size-4.5" />
                            </div>
                            <div>
                                <p className="group-hover:text-primary text-sm font-semibold">
                                    {item.title}
                                </p>
                                <p className="text-base-content/60 mt-0.5 text-xs leading-snug">
                                    {item.desc}
                                </p>
                            </div>
                        </Link>
                    ))}
                </div>
            </div>
        </div>
    );
}
