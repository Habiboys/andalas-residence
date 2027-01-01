import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    BedDouble,
    Building2,
    CalendarCheck2,
    CheckCircle2,
    ClipboardCheck,
    Clock,
    DoorOpen,
    FileCheck2,
    GraduationCap,
    Home,
    LayoutGrid,
    LogOut,
    Plus,
    QrCode,
    Sparkles,
    UserCheck,
    UserPlus,
    Users,
    Wallet,
    Wrench,
} from 'lucide-react';
import {
    checkoutApproval,
    jadwalKegiatan,
    mahasiswa as dataPenghuni,
    pemetaanKamar,
    penempatanPenghuni,
    perizinan,
    temporaryStays,
} from '@/routes/fasilitator';
import { buat as buatKegiatan } from '@/routes/fasilitator/jadwal-kegiatan';
import { workflow as residenceWorkflow } from '@/routes/residence';
import { index as damageReportIndex } from '@/actions/App/Http/Controllers/DamageReportController';
import {
    ChartCard,
    OccupancyChart,
    StackedBarChart,
    TrendBarChart,
} from '../../components/charts';
import { PageHeader, Card } from '../../components/ui';
import { formatBuildingLabel, formatRupiah } from '../../lib/format';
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

type SubuhDailyPoint = {
    date: string;
    label: string;
    hadir: number;
    izin: number;
    alfa: number;
    total: number;
    persen_hadir: number;
};

type IqobMonthlyPoint = {
    month: string;
    label: string;
    iqob: number;
    muslim_iqob: number;
    non_muslim_iqob: number;
};

type FasilitatorSummary = {
    month?: string;
    month_label?: string;
    penghuni_aktif?: number;
    mahasiswa_binaan?: number;
    mahasiswa_hunian?: number;
    umum_summer_course?: number;
    belum_checkin?: number;
    binaan_aktif: number;
    total_kamar?: number;
    kamar_terisi?: number;
    kamar_ready_kosong?: number;
    kamar_rusak: number;
    kamar_kotor?: number;
    slot_tersedia?: number;
    total_slot?: number;
    kamar_piutang?: number;
    total_piutang_nominal?: number;
    binaan_sedang_izin?: number;
    binaan_stay_asrama?: number;
    binaan_iqob_bulan_ini?: number;
    sesi_hari_ini: number;
    sesi_aktif: { id: string; judul: string; expires_at: string } | null;
    izin_berjalan: number;
    izin_menunggu: number;
    checkout_menunggu: number;
    kerusakan_terbuka: number;
    recent_sessions: RecentSession[];
    charts?: {
        subuh_daily: SubuhDailyPoint[];
        iqob_monthly: IqobMonthlyPoint[];
    };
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

    const summary = fasilitator_summary;
    const totalRooms = summary?.total_kamar ?? stats?.okupansi.total_kamar ?? 0;
    const readyEmptyRooms =
        summary?.kamar_ready_kosong ?? stats?.okupansi.kosong ?? 0;
    const occupiedRooms =
        summary?.kamar_terisi ?? Math.max(0, totalRooms - readyEmptyRooms);
    const dirtyRooms = summary?.kamar_kotor ?? 0;
    const damagedRooms = summary?.kamar_rusak ?? 0;
    const availableSlots = summary?.slot_tersedia ?? 0;
    const totalSlots = summary?.total_slot ?? 0;
    const kamarPiutang = summary?.kamar_piutang ?? 0;
    const totalPiutangNominal = summary?.total_piutang_nominal ?? 0;

    const penghuniAktif =
        summary?.penghuni_aktif ?? stats?.penghuni_aktif ?? 0;
    const mahasiswaBinaan =
        summary?.mahasiswa_binaan ?? summary?.binaan_aktif ?? 0;
    const mahasiswaHunian = summary?.mahasiswa_hunian ?? 0;
    const umumSummerCourse = summary?.umum_summer_course ?? 0;
    const belumCheckin = summary?.belum_checkin ?? 0;

    const binaanSedangIzin =
        summary?.binaan_sedang_izin ?? summary?.izin_berjalan ?? 0;
    const binaanStayAsrama =
        summary?.binaan_stay_asrama ??
        Math.max(0, mahasiswaBinaan - binaanSedangIzin);
    const binaanIqobBulanIni = summary?.binaan_iqob_bulan_ini ?? 0;
    const monthLabel =
        summary?.month_label ??
        new Date().toLocaleDateString('id-ID', {
            month: 'long',
            year: 'numeric',
        });

    const subuhDaily = summary?.charts?.subuh_daily ?? [];
    const iqobMonthly = summary?.charts?.iqob_monthly ?? [];
    const recapHref = jadwalKegiatan.url({ query: { tab: 'rekap' } });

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
                          binaanSedangIzin > 0
                              ? `${binaanSedangIzin} mahasiswa sedang izin`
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
        <div className="space-y-6">
            <PageHeader
                title={
                    isAsnBuilding
                        ? 'Dashboard Fasilitator Rusun ASN'
                        : 'Dashboard Fasilitator'
                }
                subtitle={
                    isAsnBuilding
                        ? 'Ringkasan operasional, hunian unit, piutang, check-out, dan pemeliharaan Rusun ASN'
                        : supportsBinaan
                          ? 'Ringkasan operasional, penghuni, kondisi kamar, piutang, perizinan, dan pembinaan gedung penugasan Anda'
                          : 'Ringkasan operasional, penghuni, kondisi kamar, piutang, dan pemeliharaan gedung penugasan Anda'
                }
            />

            {/* Assigned Building Hero Card (Format: (A) RPX) */}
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
                                        ? 'Seluruh data penghuni ASN / Dosen, unit hunian, piutang, check-out, dan pemeliharaan mengikuti Rusun ASN.'
                                        : supportsBinaan
                                          ? 'Seluruh data penghuni, kamar, slot hunian, piutang, perizinan, dan absensi binaan mengikuti gedung penugasan Anda.'
                                          : 'Seluruh data penghuni, kamar, slot hunian, piutang, check-out, dan pemeliharaan mengikuti gedung penugasan Anda.'
                                    : 'Hubungi admin untuk menetapkan gedung penugasan melalui Akun Internal.'}
                            </p>
                        </div>
                    </div>

                    {assigned_building && (
                        <div className="flex flex-wrap gap-2 sm:shrink-0">
                            {supportsBinaan ? (
                                <>
                                    <Link
                                        href={recapHref}
                                        className="btn btn-outline btn-sm sm:btn-md gap-1.5"
                                    >
                                        <ClipboardCheck className="size-4" />
                                        Rekap Absensi
                                    </Link>
                                    <Link
                                        href={buatKegiatan.url()}
                                        className="btn btn-primary btn-sm sm:btn-md gap-1.5"
                                    >
                                        <Plus className="size-4" />
                                        Buat Kegiatan &amp; QR
                                    </Link>
                                </>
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

            {/* Section 1: Data Penghuni */}
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base-content/70 text-xs font-semibold tracking-wide uppercase">
                        Ringkasan Penghuni
                    </h3>
                    <Link
                        href={dataPenghuni.url()}
                        className="text-primary inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                    >
                        Buka Data Penghuni
                        <ArrowUpRight className="size-3.5" />
                    </Link>
                </div>

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                    <Link
                        href={dataPenghuni.url()}
                        className="border-base-300 bg-base-100 hover:border-primary/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>Penghuni Aktif</span>
                            <Users className="text-primary size-4" />
                        </div>
                        <p className="mt-2 text-2xl font-bold">
                            {penghuniAktif.toLocaleString('id-ID')}
                        </p>
                        <p className="text-base-content/55 mt-0.5 text-[11px]">
                            Total menghuni aktif saat ini
                        </p>
                    </Link>

                    <Link
                        href={dataPenghuni.url()}
                        className="border-base-300 bg-base-100 hover:border-emerald-500/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>Mahasiswa Binaan</span>
                            <GraduationCap className="size-4 text-emerald-600" />
                        </div>
                        <p className="mt-2 text-2xl font-bold text-emerald-700">
                            {mahasiswaBinaan.toLocaleString('id-ID')}
                        </p>
                        <p className="text-base-content/55 mt-0.5 text-[11px]">
                            Wajib absensi pembinaan
                        </p>
                    </Link>

                    <Link
                        href={dataPenghuni.url()}
                        className="border-base-300 bg-base-100 hover:border-sky-500/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>
                                {isAsnBuilding
                                    ? 'Penghuni ASN'
                                    : 'Mahasiswa Hunian'}
                            </span>
                            <UserCheck className="size-4 text-sky-600" />
                        </div>
                        <p className="mt-2 text-2xl font-bold text-sky-700">
                            {mahasiswaHunian.toLocaleString('id-ID')}
                        </p>
                        <p className="text-base-content/55 mt-0.5 text-[11px]">
                            {isAsnBuilding
                                ? 'Dosen / Tenaga Kependidikan'
                                : 'Non-binaan / reguler'}
                        </p>
                    </Link>

                    <Link
                        href={
                            isAsnBuilding
                                ? dataPenghuni.url()
                                : temporaryStays.url()
                        }
                        className="border-base-300 bg-base-100 hover:border-violet-500/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>Umum / Summer Course</span>
                            <BedDouble className="size-4 text-violet-600" />
                        </div>
                        <p className="mt-2 text-2xl font-bold text-violet-700">
                            {umumSummerCourse.toLocaleString('id-ID')}
                        </p>
                        <p className="text-base-content/55 mt-0.5 text-[11px]">
                            Penyewa umum &amp; tamu program
                        </p>
                    </Link>

                    <Link
                        href={residenceWorkflow.url()}
                        className="border-base-300 bg-base-100 hover:border-amber-500/50 col-span-2 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm lg:col-span-1"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>Belum Check-in</span>
                            <Clock className="size-4 text-amber-600" />
                        </div>
                        <p className="mt-2 text-2xl font-bold text-amber-700">
                            {belumCheckin.toLocaleString('id-ID')}
                        </p>
                        <p className="text-base-content/55 mt-0.5 text-[11px]">
                            Sudah dialokasikan, menunggu masuk
                        </p>
                    </Link>
                </div>
            </section>

            {/* Section 2: Kondisi Kamar, Slot Tersedia & Kamar Piutang */}
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base-content/70 text-xs font-semibold tracking-wide uppercase">
                        Status {unitNounTitle}, Slot Tersedia &amp; Piutang
                    </h3>
                    <Link
                        href={pemetaanKamar.url()}
                        className="text-primary inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                    >
                        Buka Monitoring {unitNounTitle}
                        <ArrowUpRight className="size-3.5" />
                    </Link>
                </div>

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
                    <Link
                        href={pemetaanKamar.url()}
                        className="border-base-300 bg-base-100 hover:border-primary/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>{unitNounTitle} Terisi</span>
                            <CheckCircle2 className="text-primary size-4" />
                        </div>
                        <p className="mt-2 text-2xl font-bold">
                            {occupiedRooms}
                            <span className="text-base-content/45 text-sm font-medium">
                                /{totalRooms}
                            </span>
                        </p>
                        <p className="text-base-content/55 mt-0.5 text-[11px]">
                            Sedang ditempati / dibooking
                        </p>
                    </Link>

                    <Link
                        href={pemetaanKamar.url()}
                        className="border-base-300 bg-base-100 hover:border-success/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>Ready Kosong</span>
                            <DoorOpen className="text-success size-4" />
                        </div>
                        <p className="text-success mt-2 text-2xl font-bold">
                            {readyEmptyRooms}
                        </p>
                        <p className="text-base-content/55 mt-0.5 text-[11px]">
                            Bersih &amp; siap dihuni
                        </p>
                    </Link>

                    <Link
                        href={pemetaanKamar.url()}
                        className="border-base-300 bg-base-100 hover:border-error/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>{unitNounTitle} Rusak</span>
                            <Wrench className="text-error size-4" />
                        </div>
                        <p className="text-error mt-2 text-2xl font-bold">
                            {damagedRooms}
                        </p>
                        <p className="text-base-content/55 mt-0.5 text-[11px]">
                            Maintenance / laporan aktif
                        </p>
                    </Link>

                    <Link
                        href={pemetaanKamar.url()}
                        className="border-base-300 bg-base-100 rounded-2xl border p-4 shadow-xs transition hover:border-orange-500/50 hover:shadow-sm"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>{unitNounTitle} Kotor</span>
                            <Sparkles className="size-4 text-orange-600" />
                        </div>
                        <p className="mt-2 text-2xl font-bold text-orange-600">
                            {dirtyRooms}
                        </p>
                        <p className="text-base-content/55 mt-0.5 text-[11px]">
                            Perlu dibersihkan
                        </p>
                    </Link>

                    <Link
                        href={pemetaanKamar.url()}
                        className="border-base-300 bg-base-100 hover:border-info/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>Slot Tersedia</span>
                            <BedDouble className="text-info size-4" />
                        </div>
                        <p className="text-info mt-2 text-2xl font-bold">
                            {availableSlots.toLocaleString('id-ID')}
                        </p>
                        <p className="text-base-content/55 mt-0.5 text-[11px]">
                            Dari {totalSlots} slot (sewa per kamar = 0 sisa)
                        </p>
                    </Link>

                    <Link
                        href={dataPenghuni.url()}
                        className="border-base-300 bg-base-100 hover:border-warning/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                    >
                        <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                            <span>{unitNounTitle} Piutang</span>
                            <Wallet className="text-warning size-4" />
                        </div>
                        <p className="text-warning mt-2 text-2xl font-bold">
                            {kamarPiutang}
                        </p>
                        <p className="text-base-content/55 mt-0.5 truncate text-[11px]">
                            {totalPiutangNominal > 0
                                ? formatRupiah(totalPiutangNominal)
                                : 'Tidak ada tunggakan aktif'}
                        </p>
                    </Link>
                </div>
            </section>

            {/* Section 3: Pembinaan Mahasiswa Binaan (Izin, Stay, Iqob Bulan Ini -> Link ke Rekap Absensi) */}
            {supportsBinaan && (
                <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base-content/70 text-xs font-semibold tracking-wide uppercase">
                            Pembinaan &amp; Kehadiran Mahasiswa Binaan ({monthLabel})
                        </h3>
                        <Link
                            href={recapHref}
                            className="text-primary inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                        >
                            Buka Rekap Absensi
                            <ArrowUpRight className="size-3.5" />
                        </Link>
                    </div>

                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <Link
                            href={perizinan.url()}
                            className="border-base-300 bg-base-100 hover:border-sky-500/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                        >
                            <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                                <span>Binaan Sedang Izin</span>
                                <CalendarCheck2 className="size-4 text-sky-600" />
                            </div>
                            <p className="mt-2 text-2xl font-bold text-sky-700">
                                {binaanSedangIzin}
                            </p>
                            <p className="text-base-content/55 mt-0.5 text-[11px]">
                                {(summary?.izin_menunggu ?? 0) > 0
                                    ? `${summary?.izin_menunggu} izin menunggu verifikasi`
                                    : 'Sedang izin / pulang kampung'}
                            </p>
                        </Link>

                        <Link
                            href={dataPenghuni.url()}
                            className="border-base-300 bg-base-100 hover:border-emerald-500/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                        >
                            <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                                <span>Binaan Stay di Asrama</span>
                                <Home className="size-4 text-emerald-600" />
                            </div>
                            <p className="mt-2 text-2xl font-bold text-emerald-700">
                                {binaanStayAsrama}
                            </p>
                            <p className="text-base-content/55 mt-0.5 text-[11px]">
                                Berada di asrama hari ini
                            </p>
                        </Link>

                        <Link
                            href={recapHref}
                            className="border-error/35 bg-error/5 hover:border-error/70 group rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                        >
                            <div className="text-error flex items-center justify-between text-xs font-semibold">
                                <span>Penerima Iqob Bulan Ini</span>
                                <AlertTriangle className="size-4" />
                            </div>
                            <p className="text-error mt-2 text-2xl font-bold">
                                {binaanIqobBulanIni}
                            </p>
                            <p className="text-error/80 mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium group-hover:underline">
                                Lihat rincian di Rekap Absensi
                                <ArrowUpRight className="size-3" />
                            </p>
                        </Link>

                        <Link
                            href={jadwalKegiatan.url()}
                            className="border-base-300 bg-base-100 hover:border-primary/50 rounded-2xl border p-4 shadow-xs transition hover:shadow-sm"
                        >
                            <div className="text-base-content/60 flex items-center justify-between text-xs font-medium">
                                <span>Hadir Subuh Hari Ini</span>
                                <QrCode className="text-primary size-4" />
                            </div>
                            <p className="text-primary mt-2 text-2xl font-bold">
                                {absensi?.length ?? 0}
                            </p>
                            <p className="text-base-content/55 mt-0.5 text-[11px]">
                                {summary?.sesi_hari_ini ?? 0} sesi dibuka hari
                                ini
                            </p>
                        </Link>
                    </div>
                </section>
            )}

            {/* Section 4: Diagrams — Subuh Harian & Penerima Iqob Per Bulan */}
            {supportsBinaan && (
                <div className="grid gap-4 lg:grid-cols-2">
                    <ChartCard
                        title="Kehadiran Subuh per Hari"
                        subtitle="Distribusi Hadir, Izin/Pulkam/Sakit, dan Alfa kegiatan Shalat Subuh gedung penugasan (14 hari kegiatan terakhir)"
                    >
                        <StackedBarChart
                            data={subuhDaily}
                            xKey="label"
                            series={[
                                {
                                    key: 'hadir',
                                    name: 'Hadir',
                                    color: '#16a34a',
                                },
                                {
                                    key: 'izin',
                                    name: 'Izin / Pulkam / Sakit',
                                    color: '#0284c7',
                                },
                                {
                                    key: 'alfa',
                                    name: 'Alfa',
                                    color: '#dc2626',
                                },
                            ]}
                            valueFormatter={(v) =>
                                `${Math.round(v)} mahasiswa`
                            }
                        />
                    </ChartCard>

                    <ChartCard
                        title="Penerima Iqob per Bulan"
                        subtitle="Jumlah mahasiswa binaan yang menerima status Iqob dalam 6 bulan terakhir"
                    >
                        {iqobMonthly.length === 0 ? (
                            <div className="text-base-content/60 flex h-70 items-center justify-center text-sm">
                                Belum ada data penerima Iqob.
                            </div>
                        ) : (
                            <TrendBarChart
                                data={iqobMonthly}
                                xKey="label"
                                series={[
                                    {
                                        key: 'iqob',
                                        name: 'Penerima Iqob',
                                        color: '#dc2626',
                                    },
                                ]}
                                valueFormatter={(v) =>
                                    `${Math.round(v)} mahasiswa`
                                }
                            />
                        )}
                    </ChartCard>
                </div>
            )}

            {/* Operational Counters & Occupancy Row */}
            <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard
                    title="Keterisian Hunian"
                    subtitle={
                        isAsnBuilding
                            ? 'Unit terisi dibandingkan total unit di Rusun ASN'
                            : 'Kamar terisi dibandingkan total kamar di gedung penugasan'
                    }
                >
                    <OccupancyChart
                        total={totalRooms}
                        empty={Math.max(0, totalRooms - occupiedRooms)}
                    />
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
                                            {unitNounTitle} Rusak &amp; Kotor
                                        </p>
                                        <p className="text-base-content/60 text-xs">
                                            Kelola status siap huni, kotor,
                                            &amp; maintenance {unitNoun}
                                        </p>
                                    </div>
                                    <span className="badge badge-outline font-semibold">
                                        {damagedRooms + dirtyRooms}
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
