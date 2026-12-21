import { Link } from '@inertiajs/react';
import { useState } from 'react';
import {
    AlertTriangle,
    ArrowRight,
    BedDouble,
    CalendarCheck2,
    LogOut,
    QrCode,
    Receipt,
    ShieldAlert,
    Sparkles,
    UserCheck,
    Wrench,
} from 'lucide-react';
import {
    absensi,
    checkout,
    detailKamar,
    perizinan,
    registration,
    tagihan,
} from '@/routes/mahasiswa';
import { index as damageReportIndex } from '@/actions/App/Http/Controllers/DamageReportController';
import { statusPillClass } from '../../components/AttendanceRecapPanel';
import { Card, Modal, PageHeader } from '../../components/ui';
import { formatBuildingLabel, formatDate, formatRupiah } from '../../lib/format';
import type { DashboardStats } from '../../lib/types';
import { useAuth } from '../../context/AppContext';

const RESIDENCE_STATUS_LABELS: Record<string, string> = {
    calon: 'Calon Penghuni',
    terdaftar: 'Terdaftar',
    aktif: 'Penghuni Aktif',
    keluar: 'Sudah Keluar',
};

type PembayaranRow = {
    status?: string;
    nominal?: number;
    jenis_pembayaran?: string;
};

type ResidentDashboardData = {
    active_room?: {
        gedung_nama: string;
        gedung_kode?: string;
        lantai_nama?: string;
        nomor_kamar: string;
        tipe_kamar?: string;
        tanggal_mulai?: string | null;
        tanggal_selesai?: string | null;
    } | null;
    pending_room_placement?: {
        gedung_nama: string;
        gedung_kode?: string;
        kamar_nomor: string;
        catatan?: string | null;
    } | null;
    housing_profile_ready?: boolean;
    housing_profile_url?: string;
    monthly_attendance?: {
        mode: 'muslim' | 'non_muslim';
        month_label: string;
        hadir: number;
        alfa: number;
        sakit: number;
        pulkam_izin: number;
        status_key: string;
        status_label: string;
    } | null;
    active_leave?: {
        id: string;
        jenis: string;
        status: string;
        tanggal_mulai: string;
        tanggal_kembali: string;
        tujuan_alamat?: string | null;
        needs_arrival_proof: boolean;
        needs_return_proof: boolean;
    } | null;
    open_damage_reports?: number;
    checkout_status?: string | null;
};

export default function MahasiswaDashboard({
    pembayaran = [],
    billing = [],
    resident_dashboard,
}: {
    stats?: DashboardStats;
    pembayaran?: PembayaranRow[];
    billing?: Array<{ total: string; total_dibayar: string }>;
    resident_dashboard?: ResidentDashboardData;
}) {
    const { currentUser } = useAuth();
    const [welcomeOpen, setWelcomeOpen] = useState(true);
    const isAsn = currentUser?.client_profile_category === 'asn';
    const hasLeft = currentUser?.status_huni === 'keluar';
    const isActive = currentUser?.status_huni === 'aktif';
    const pendingRoomPlacement =
        resident_dashboard?.pending_room_placement ?? null;
    const housingProfileReady =
        resident_dashboard?.housing_profile_ready ?? true;
    const housingProfileUrl =
        resident_dashboard?.housing_profile_url ?? '/mahasiswa/data-hunian';
    const activeRoom = resident_dashboard?.active_room;
    const needsDataCompletionForAssignedRoom =
        Boolean(pendingRoomPlacement) ||
        (isActive && Boolean(activeRoom) && !housingProfileReady);
    const showServices =
        !needsDataCompletionForAssignedRoom &&
        (currentUser?.needs_service_selection || hasLeft);

    const services = (
        <div className="grid gap-3 sm:grid-cols-2">
            <Link
                className="border-base-300 hover:border-primary rounded-xl border p-4 transition"
                href={registration.url()}
            >
                <h3 className="font-semibold">
                    {isAsn
                        ? hasLeft
                            ? 'Daftar unit Rusun ASN kembali'
                            : 'Pilih unit / daftar Rusun ASN'
                        : hasLeft
                          ? 'Daftar hunian kembali'
                          : 'Pilih kamar / daftar asrama'}
                </h3>
                <p className="text-muted mt-1 text-sm">
                    {isAsn
                        ? 'Ajukan hunian unit Rusun ASN, pantau proses pendaftaran, dan lanjutkan pembayaran.'
                        : 'Ajukan hunian, pantau pendaftaran, dan lanjutkan pembayaran. Kamar peserta KIP-K dialokasikan otomatis sesuai prioritas dan kapasitas.'}
                </p>
            </Link>
            <Link
                className="border-base-300 hover:border-primary rounded-xl border p-4 transition"
                href={tagihan.url()}
            >
                <h3 className="font-semibold">
                    {isAsn
                        ? 'Tagihan & Pembayaran Rusun ASN'
                        : 'Tagihan & Status Lunas'}
                </h3>
                <p className="text-muted mt-1 text-sm">
                    {isAsn
                        ? 'Pantau seluruh tagihan sewa Rusun ASN dan bukti pembayaran Anda yang diverifikasi oleh Bagian Keuangan.'
                        : 'Pantau seluruh tagihan asrama dan bukti pembayaran Anda. Status lunas untuk clearing UKT diverifikasi langsung oleh Bagian Keuangan.'}
                </p>
            </Link>
        </div>
    );

    const pending = (pembayaran ?? []).filter(
        (p) => p.status === 'menunggu_verifikasi',
    ).length;
    const totalTagihan = billing.reduce(
        (sum, invoice) =>
            sum +
            Math.max(0, Number(invoice.total) - Number(invoice.total_dibayar)),
        0,
    );

    const statusLabel =
        RESIDENCE_STATUS_LABELS[currentUser?.status_huni ?? 'calon'] ??
        currentUser?.status_huni ??
        'Calon Penghuni';
    const monthlyAttendance = resident_dashboard?.monthly_attendance;
    const activeLeave = resident_dashboard?.active_leave;
    const openDamageReports = resident_dashboard?.open_damage_reports ?? 0;

    const quickActions = [
        {
            title: 'Scan QR / Absensi',
            description: currentUser?.is_non_muslim
                ? 'Absensi ibadah mingguan & rekap'
                : 'Pindai QR kegiatan & lihat rekap',
            href: absensi.url(),
            icon: QrCode,
            tone: 'bg-emerald-50 text-emerald-700',
            visible: Boolean(currentUser?.attendance_eligible),
        },
        {
            title: 'Perizinan',
            description: 'Ajukan izin pulang/kegiatan & bukti',
            href: perizinan.url(),
            icon: CalendarCheck2,
            tone: 'bg-sky-50 text-sky-700',
            visible: Boolean(currentUser?.attendance_eligible),
        },
        {
            title: isAsn ? 'Unit saya' : 'Kamar saya',
            description: isAsn
                ? 'Detail penempatan unit Rusun ASN'
                : 'Detail penempatan & teman sekamar',
            href: detailKamar.url(),
            icon: BedDouble,
            tone: 'bg-indigo-50 text-indigo-700',
            visible: isActive,
        },
        {
            title: 'Tagihan & pembayaran',
            description: 'Lihat invoice & status pembayaran',
            href: tagihan.url(),
            icon: Receipt,
            tone: 'bg-amber-50 text-amber-700',
            visible: true,
        },
        {
            title: 'Laporkan kerusakan',
            description:
                openDamageReports > 0
                    ? `${openDamageReports} laporan sedang diproses`
                    : isAsn
                      ? 'Laporkan kerusakan unit & fasilitas'
                      : 'Laporkan kerusakan kamar & fasilitas',
            href: damageReportIndex.url(),
            icon: Wrench,
            tone: 'bg-rose-50 text-rose-700',
            visible: isActive,
        },
        {
            title: 'Check-out',
            description: resident_dashboard?.checkout_status
                ? 'Pantau proses check-out Anda'
                : 'Ajukan check-out & pengembalian kunci',
            href: checkout.url(),
            icon: LogOut,
            tone: 'bg-slate-100 text-slate-700',
            visible: isActive,
        },
    ].filter((item) => item.visible);

    return (
        <div className="space-y-5">
            <PageHeader
                title={`Halo, ${currentUser?.nama?.split(' ')[0] ?? 'Penghuni'}`}
                subtitle={
                    isAsn
                        ? 'Ringkasan hunian Rusun ASN, tagihan, dan layanan Anda'
                        : 'Ringkasan hunian, tagihan, absensi, dan layanan asrama Anda'
                }
            />

            {/* Pre-Placed / Already-Assigned Resident — Direct to Complete Data Diri */}
            {needsDataCompletionForAssignedRoom && (
                <Card className="border-emerald-300 bg-emerald-50/70 p-4 sm:p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-700">
                                <BedDouble className="size-6" />
                            </div>
                            <div className="min-w-0 space-y-1">
                                <span className="inline-flex rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                                    Sudah Ditempatkan oleh Fasilitator
                                </span>
                                <h2 className="text-base font-bold text-emerald-950 sm:text-lg">
                                    {pendingRoomPlacement
                                        ? `${formatBuildingLabel({
                                              nama_gedung:
                                                  pendingRoomPlacement.gedung_nama,
                                              kode_gedung:
                                                  pendingRoomPlacement.gedung_kode,
                                          })} · Kamar ${pendingRoomPlacement.kamar_nomor}`
                                        : activeRoom
                                          ? `${formatBuildingLabel({
                                                nama_gedung:
                                                    activeRoom.gedung_nama,
                                                kode_gedung:
                                                    activeRoom.gedung_kode,
                                            })} · Kamar ${activeRoom.nomor_kamar}`
                                          : 'Kamar Asrama Anda'}
                                </h2>
                                <p className="text-xs leading-relaxed text-emerald-900/85 sm:text-sm">
                                    Anda sudah terdaftar dan ditempatkan di
                                    kamar ini. Anda tidak perlu memilih kamar
                                    lagi — silakan lengkapi data diri Anda
                                    sekarang agar status hunian langsung aktif.
                                </p>
                            </div>
                        </div>
                        <Link
                            href={housingProfileUrl}
                            className="btn btn-primary btn-sm gap-1.5 sm:shrink-0"
                        >
                            Lengkapi Data Diri Sekarang
                            <ArrowRight className="size-3.5" />
                        </Link>
                    </div>
                </Card>
            )}

            {/* Active Resident Room Summary Banner */}
            {isActive && activeRoom && (
                <Card className="border-primary/25 p-4 sm:p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                            <div className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-xl">
                                <BedDouble className="size-6" />
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                                        {statusLabel}
                                    </span>
                                    {currentUser?.student_stage && (
                                        <span className="border-base-300 bg-base-200/70 text-base-content/75 rounded-full border px-2.5 py-0.5 text-[11px] font-medium">
                                            {currentUser.student_stage}
                                        </span>
                                    )}
                                </div>
                                <h2 className="mt-1.5 text-lg font-bold tracking-tight sm:text-xl">
                                    {formatBuildingLabel({
                                        nama_gedung: activeRoom.gedung_nama,
                                        kode_gedung: activeRoom.gedung_kode,
                                    })}{' '}
                                    · {isAsn ? 'Unit' : 'Kamar'}{' '}
                                    {activeRoom.nomor_kamar}
                                </h2>
                                <p className="text-base-content/65 mt-0.5 text-xs">
                                    {activeRoom.lantai_nama}
                                    {activeRoom.tanggal_mulai
                                        ? ` · Masuk ${formatDate(activeRoom.tanggal_mulai)}`
                                        : ''}
                                    {activeRoom.tanggal_selesai
                                        ? ` s.d. ${formatDate(activeRoom.tanggal_selesai)}`
                                        : ''}
                                </p>
                            </div>
                        </div>
                        <Link
                            href={detailKamar.url()}
                            className="btn btn-outline btn-sm gap-1 sm:shrink-0"
                        >
                            {isAsn ? 'Detail Unit' : 'Detail Kamar'}
                            <ArrowRight className="size-3.5" />
                        </Link>
                    </div>
                </Card>
            )}

            {/* Active Leave Proof Upload Reminder Banner */}
            {activeLeave &&
                (activeLeave.needs_arrival_proof ||
                    activeLeave.needs_return_proof) && (
                    <div
                        className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                            activeLeave.needs_arrival_proof
                                ? 'border-amber-300 bg-amber-50 text-amber-950'
                                : 'border-sky-300 bg-sky-50 text-sky-950'
                        }`}
                    >
                        <div className="flex items-start gap-3">
                            <AlertTriangle
                                className={`mt-0.5 size-5 shrink-0 ${
                                    activeLeave.needs_arrival_proof
                                        ? 'text-amber-600'
                                        : 'text-sky-600'
                                }`}
                            />
                            <div className="space-y-0.5 text-sm">
                                <p className="font-semibold">
                                    {activeLeave.needs_arrival_proof
                                        ? 'Perizinan Aktif — Belum Upload Bukti Sampai di Tujuan'
                                        : 'Perizinan Aktif — Jangan Lupa Upload Bukti Sudah di Asrama'}
                                </p>
                                <p className="text-xs opacity-80">
                                    {activeLeave.jenis === 'pulkam'
                                        ? 'Pulang Kampung'
                                        : 'Izin Kegiatan'}{' '}
                                    ({formatDate(activeLeave.tanggal_mulai)} s.d.{' '}
                                    {formatDate(activeLeave.tanggal_kembali)})
                                    {activeLeave.tujuan_alamat
                                        ? ` · Tujuan: ${activeLeave.tujuan_alamat}`
                                        : ''}
                                </p>
                            </div>
                        </div>
                        <Link
                            href={perizinan.url()}
                            className="btn btn-primary btn-sm shrink-0 gap-1.5"
                        >
                            {activeLeave.needs_arrival_proof
                                ? 'Upload Bukti Sampai'
                                : 'Upload Bukti Kembali'}
                            <ArrowRight className="size-3.5" />
                        </Link>
                    </div>
                )}

            {/* Compact 2x2 Mobile / 4-col Desktop Key Stats */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Card className="p-3.5 sm:p-4">
                    <p className="text-base-content/60 text-[11px] font-semibold tracking-wide uppercase">
                        Status Huni
                    </p>
                    <p
                        className={`mt-1.5 text-lg font-bold sm:text-xl ${
                            isActive ? 'text-emerald-700' : 'text-base-content'
                        }`}
                    >
                        {statusLabel}
                    </p>
                </Card>
                <Card className="p-3.5 sm:p-4">
                    <p className="text-base-content/60 text-[11px] font-semibold tracking-wide uppercase">
                        Sisa Tagihan
                    </p>
                    <p
                        className={`mt-1.5 text-lg font-bold sm:text-xl ${
                            totalTagihan > 0
                                ? 'text-rose-600'
                                : 'text-emerald-700'
                        }`}
                    >
                        {formatRupiah(totalTagihan)}
                    </p>
                </Card>
                <Card className="p-3.5 sm:p-4">
                    <p className="text-base-content/60 text-[11px] font-semibold tracking-wide uppercase">
                        Menunggu Verifikasi
                    </p>
                    <p className="mt-1.5 text-lg font-bold text-amber-600 sm:text-xl">
                        {pending}
                    </p>
                </Card>
                <Card className="p-3.5 sm:p-4">
                    <p className="text-base-content/60 text-[11px] font-semibold tracking-wide uppercase">
                        Laporan Kerusakan
                    </p>
                    <p className="mt-1.5 text-lg font-bold sm:text-xl">
                        {openDamageReports}{' '}
                        <span className="text-base-content/60 text-xs font-normal">
                            aktif
                        </span>
                    </p>
                </Card>
            </div>

            {showServices && (
                <>
                    <section aria-label="Pilihan layanan">{services}</section>
                    <Modal
                        open={
                            welcomeOpen &&
                            Boolean(currentUser?.needs_service_selection)
                        }
                        onClose={() => setWelcomeOpen(false)}
                        title={
                            isAsn
                                ? 'Selamat datang di Rusun ASN Andalas Residence'
                                : 'Selamat datang di Andalas Residence'
                        }
                    >
                        <p className="text-muted mb-4 text-sm">
                            {isAsn
                                ? 'Akun Anda sudah siap. Silakan lanjutkan pendaftaran unit Rusun ASN atau pantau tagihan pembayaran Anda.'
                                : 'Akun Anda sudah siap. Silakan lanjutkan pendaftaran hunian asrama atau pantau tagihan pembayaran Anda.'}
                        </p>
                        {services}
                    </Modal>
                </>
            )}

            {/* Monthly Attendance Snapshot for Mahasiswa Binaan */}
            {currentUser?.attendance_eligible && monthlyAttendance && (
                <Card className="space-y-3.5 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-sm font-semibold sm:text-base">
                                Ringkasan Absensi —{' '}
                                {monthlyAttendance.month_label}
                            </h2>
                            <p className="text-base-content/60 text-xs">
                                {monthlyAttendance.mode === 'non_muslim'
                                    ? 'Absensi ibadah mingguan (buka setiap hari · 1x/minggu)'
                                    : 'Absensi kegiatan harian mahasiswa binaan'}
                            </p>
                        </div>
                        <span
                            className={statusPillClass(
                                monthlyAttendance.status_key,
                            )}
                        >
                            {monthlyAttendance.status_key === 'reward' && (
                                <Sparkles className="size-3.5" />
                            )}
                            {monthlyAttendance.status_key === 'dapat_iqob' && (
                                <ShieldAlert className="size-3.5" />
                            )}
                            {monthlyAttendance.status_label}
                        </span>
                    </div>

                    <div
                        className={`grid gap-2.5 ${
                            monthlyAttendance.mode === 'non_muslim'
                                ? 'grid-cols-2'
                                : 'grid-cols-2 sm:grid-cols-4'
                        }`}
                    >
                        <div className="border-success/30 bg-success/5 rounded-xl border p-3">
                            <p className="text-base-content/60 text-xs">
                                Hadir
                            </p>
                            <p className="text-success mt-0.5 text-xl font-bold">
                                {monthlyAttendance.hadir}
                            </p>
                        </div>
                        <div className="border-error/30 bg-error/5 rounded-xl border p-3">
                            <p className="text-base-content/60 text-xs">Alfa</p>
                            <p className="text-error mt-0.5 text-xl font-bold">
                                {monthlyAttendance.alfa}
                            </p>
                        </div>
                        {monthlyAttendance.mode === 'muslim' && (
                            <>
                                <div className="border-warning/30 bg-warning/5 rounded-xl border p-3">
                                    <p className="text-base-content/60 text-xs">
                                        Sakit
                                    </p>
                                    <p className="mt-0.5 text-xl font-bold">
                                        {monthlyAttendance.sakit}
                                    </p>
                                </div>
                                <div className="border-info/30 bg-info/5 rounded-xl border p-3">
                                    <p className="text-base-content/60 text-xs">
                                        Pulkam &amp; Izin
                                    </p>
                                    <p className="text-info mt-0.5 text-xl font-bold">
                                        {monthlyAttendance.pulkam_izin}
                                    </p>
                                </div>
                            </>
                        )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <Link
                            href={absensi.url()}
                            className="btn btn-primary btn-sm flex-1 gap-1.5 sm:flex-none"
                        >
                            <QrCode className="size-4" />
                            {monthlyAttendance.mode === 'non_muslim'
                                ? 'Buka Absensi Ibadah'
                                : 'Scan QR / Absensi'}
                        </Link>
                        <Link
                            href={perizinan.url()}
                            className="btn btn-outline btn-sm flex-1 gap-1.5 sm:flex-none"
                        >
                            <CalendarCheck2 className="size-4" />
                            Ajukan / Lihat Izin
                        </Link>
                    </div>
                </Card>
            )}

            {/* Quick Action Grid (2-col on mobile, 3-col on desktop) */}
            <div className="space-y-2.5">
                <h3 className="text-base-content/70 text-xs font-semibold tracking-wide uppercase">
                    Layanan Cepat
                </h3>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                    {quickActions.map((item) => (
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
                                <h2 className="group-hover:text-primary text-sm font-semibold">
                                    {item.title}
                                </h2>
                                <p className="text-base-content/60 mt-0.5 text-xs leading-snug">
                                    {item.description}
                                </p>
                            </div>
                        </Link>
                    ))}
                </div>
            </div>

            {/* Compact Account Info Card */}
            <Card className="p-4 sm:p-5">
                <div className="mb-3 flex items-center gap-2">
                    <UserCheck className="text-primary size-4.5" />
                    <h3 className="text-sm font-semibold">Info Akun</h3>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div>
                        <p className="text-base-content/55">
                            {isAsn ? 'NIP' : 'NIM / NIP'}
                        </p>
                        <p className="mt-0.5 font-semibold">
                            {currentUser?.nim ?? '-'}
                        </p>
                    </div>
                    <div>
                        <p className="text-base-content/55">
                            {isAsn ? 'Unit Kerja' : 'Program Studi'}
                        </p>
                        <p className="mt-0.5 font-semibold">
                            {isAsn
                                ? (currentUser?.unit_kerja ?? '-')
                                : (currentUser?.prodi ?? '-')}
                        </p>
                    </div>
                    <div>
                        <p className="text-base-content/55">
                            {isAsn ? 'Jalur Hunian' : 'Angkatan'}
                        </p>
                        <p className="mt-0.5 font-semibold">
                            {isAsn
                                ? 'Rusun ASN (1 Keluarga)'
                                : (currentUser?.angkatan ?? '-')}
                        </p>
                    </div>
                    <div>
                        <p className="text-base-content/55">Kategori</p>
                        <p className="mt-0.5 font-semibold">
                            {currentUser?.student_stage ?? statusLabel}
                        </p>
                    </div>
                </div>
            </Card>
        </div>
    );
}
