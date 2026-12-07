import AttendanceQrScanner from '../../components/AttendanceQrScanner';
import {
    codeChipClass,
    statusPillClass,
    type MuslimRecapRow,
    type NonMuslimRecapRow,
    type NonMuslimSubmission,
    type NonMuslimWeekCell,
    type NonMuslimWeekendMeta,
} from '../../components/AttendanceRecapPanel';
import { parseAttendanceQr } from '../../lib/attendance-qr';
import { absensi as attendancePage } from '@/routes/mahasiswa';
import { show as recapShow } from '@/routes/andalas/absensi/rekap';
import { store as nonMuslimStore } from '@/routes/andalas/absensi/non-muslim';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useForm } from '@inertiajs/react';
import {
    Calendar,
    Camera,
    CheckCircle2,
    Clock,
    Eye,
    ShieldAlert,
    Sparkles,
} from 'lucide-react';
import { recordActivity } from '@/actions/App/Http/Controllers/AbsensiController';
import {
    Badge,
    Button,
    Card,
    FormField,
    inputClass,
    Modal,
    PageHeader,
    Table,
} from '../../components/ui';

type Attendance = {
    attended_at?: string | null;
    attendance_status?: string;
    status_source?: string;
    is_present: boolean;
    corrected_at?: string | null;
    correction_reason?: string | null;
    session?: { opens_at?: string; kegiatan?: { judul: string } };
};

type Attempt = {
    rejection_reason?: string | null;
    distance_meters?: number | null;
};

type StudentMuslimRecap = {
    mode: 'muslim';
    month: string;
    month_label: string;
    days_in_month: number;
    agama: string;
    agama_label: string;
    gedung?: { id: string; nama_gedung: string } | null;
    summary: MuslimRecapRow;
    day_details: Record<
        number,
        Array<{
            kegiatan: string;
            opens_at: string;
            code: string;
            attendance_status: string;
        }>
    >;
};

type StudentNonMuslimRecap = {
    mode: 'non_muslim';
    month: string;
    month_label: string;
    days_in_month: number;
    agama: string;
    agama_label: string;
    gedung?: { id: string; nama_gedung: string } | null;
    weekend_window: {
        is_open: boolean;
        today_date: string;
        current_saturday: string | null;
        current_sunday: string | null;
        next_saturday: string;
        next_sunday: string;
    };
    current_weekend_submission: NonMuslimSubmission | null;
    weekends: NonMuslimWeekendMeta[];
    summary: NonMuslimRecapRow;
    history: NonMuslimSubmission[];
};

type StudentMonthlyRecap = StudentMuslimRecap | StudentNonMuslimRecap;

type Props = {
    absensi?: Attendance[];
    attendance_attempt?: Attempt | null;
    monthly_recap?: StudentMonthlyRecap | null;
    initialUser?: {
        attendance_eligible?: boolean;
        is_non_muslim?: boolean;
        agama?: string;
        agama_label?: string;
    };
};

const rejectionMessages: Record<string, string> = {
    session_not_open: 'Sesi belum dibuka atau sudah ditutup.',
    token_expired: 'Masa berlaku QR sudah habis.',
    token_invalid: 'QR tidak valid. Pindai QR terbaru.',
    ineligible:
        'Absensi hanya untuk mahasiswa binaan (mahasiswa baru lokal) sesuai jalur agamanya.',
    location_inaccurate: 'Lokasi kurang akurat. Aktifkan GPS dan coba lagi.',
    outside_radius: 'Anda berada di luar radius kegiatan.',
    wrong_building:
        'Kegiatan ini khusus penghuni gedung lain. Gunakan QR kegiatan untuk gedung Anda.',
    facilitator_unavailable:
        'Fasilitator berada di luar radius atau lokasinya belum diperbarui.',
    duplicate:
        'Absensi Anda sudah memiliki catatan. Hubungi fasilitator jika perlu koreksi.',
};

function formatDateId(iso?: string | null): string {
    if (!iso) return '—';
    const d = new Date(iso.length === 10 ? `${iso}T00:00:00+07:00` : iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
}

export default function BarcodeAbsensi({
    absensi = [],
    attendance_attempt,
    monthly_recap = null,
    initialUser,
}: Props) {
    const isNonMuslim =
        monthly_recap?.mode === 'non_muslim' ||
        Boolean(initialUser?.is_non_muslim);

    const [recap, setRecap] = useState<StudentMonthlyRecap | null>(
        monthly_recap,
    );
    const [selectedMonth, setSelectedMonth] = useState(
        monthly_recap?.month ?? new Date().toISOString().slice(0, 7),
    );
    const [recapLoading, setRecapLoading] = useState(false);

    useEffect(() => {
        setRecap(monthly_recap);
        if (monthly_recap?.month) {
            setSelectedMonth(monthly_recap.month);
        }
    }, [monthly_recap]);

    const loadMonthRecap = useCallback(async (month: string) => {
        setRecapLoading(true);
        try {
            const response = await fetch(recapShow.url({ query: { month } }), {
                headers: { Accept: 'application/json' },
            });
            if (response.ok) {
                const payload = (await response.json()) as StudentMonthlyRecap;
                setRecap(payload);
            }
        } finally {
            setRecapLoading(false);
        }
    }, []);

    // Muslim QR state
    const [locationError, setLocationError] = useState('');
    const [locationBusy, setLocationBusy] = useState(false);
    const qrForm = useForm({
        token: '',
        latitude: 0,
        longitude: 0,
        accuracy_meters: 0,
    });
    const [scanned, setScanned] = useState(() =>
        typeof window === 'undefined'
            ? null
            : parseAttendanceQr(
                  window.location.href,
                  window.location.origin,
                  attendancePage.url(),
              ),
    );
    const sessionId = scanned?.sessionId;
    const token = scanned?.token;

    // Non-Muslim selfie form state
    const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
    const [viewingWeek, setViewingWeek] = useState<NonMuslimWeekCell | null>(
        null,
    );
    const nonMuslimForm = useForm({
        selfie: null as File | null,
        worship_time: '',
        ringkasan_ibadah: '',
    });

    useEffect(() => {
        return () => {
            if (selfiePreview) {
                URL.revokeObjectURL(selfiePreview);
            }
        };
    }, [selfiePreview]);

    function submitQr() {
        if (!sessionId || !token || !navigator.geolocation) {
            setLocationError(
                'Pindai QR fasilitator dan izinkan akses lokasi pada perangkat Anda.',
            );
            return;
        }
        setLocationBusy(true);
        setLocationError('');
        navigator.geolocation.getCurrentPosition(
            (position) => {
                qrForm.transform(() => ({
                    token,
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    accuracy_meters: position.coords.accuracy,
                }));
                qrForm.post(recordActivity.url({ session: sessionId }), {
                    onFinish: () => setLocationBusy(false),
                });
            },
            () => {
                setLocationBusy(false);
                setLocationError(
                    'Lokasi tidak dapat diambil. Izinkan akses lokasi dan aktifkan GPS.',
                );
            },
            { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
        );
    }

    function submitNonMuslim(event: FormEvent) {
        event.preventDefault();
        nonMuslimForm.post(nonMuslimStore.url(), {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                nonMuslimForm.reset();
                setSelfiePreview(null);
            },
        });
    }

    if (!initialUser?.attendance_eligible) {
        return (
            <div className="space-y-4">
                <PageHeader
                    title="Absensi Mahasiswa Binaan"
                    subtitle="Khusus mahasiswa binaan (mahasiswa baru lokal aktif)."
                />
                <Card className="p-6">
                    <p className="text-sm">
                        Absensi hanya tersedia bagi mahasiswa binaan (mahasiswa
                        baru lokal) selama tahun pertama hunian aktif. Penghuni
                        non-binaan, mahasiswa lanjutan, atau yang sudah
                        check-out tidak mengikuti absensi binaan.
                    </p>
                </Card>
            </div>
        );
    }

    // ── NON-MUSLIM STUDENT EXPERIENCE ────────────────────────────────────────
    if (isNonMuslim && recap?.mode === 'non_muslim') {
        const win = recap.weekend_window;
        const currentSub = recap.current_weekend_submission;
        const summary = recap.summary;

        return (
            <div className="space-y-5">
                <PageHeader
                    title="Absensi Ibadah Akhir Pekan (Non-Muslim)"
                    subtitle={`Mahasiswa Binaan · Agama: ${recap.agama_label}${recap.gedung ? ` · ${recap.gedung.nama_gedung}` : ''}`}
                />

                {/* Weekend Submission Card */}
                <Card className="space-y-4 p-5 md:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Calendar className="text-primary size-5" />
                            <h2 className="font-semibold">
                                Absensi Ibadah Sabtu &amp; Minggu
                            </h2>
                        </div>
                        <Badge color={win.is_open ? 'green' : 'blue'}>
                            {win.is_open
                                ? 'Sedang Dibuka (Sabtu–Minggu WIB)'
                                : 'Dibuka Otomatis Setiap Sabtu & Minggu'}
                        </Badge>
                    </div>

                    {!win.is_open ? (
                        <div className="border-info/30 bg-info/5 space-y-1.5 rounded-xl border p-4 text-sm">
                            <p className="font-medium">
                                Absensi ibadah akhir pekan belum dibuka hari
                                ini.
                            </p>
                            <p className="text-base-content/70 text-xs leading-relaxed">
                                Sistem selalu membuka absensi secara otomatis
                                setiap hari <strong>Sabtu dan Minggu</strong>{' '}
                                (WIB). Jadwal buka berikutnya:{' '}
                                <strong>
                                    {formatDateId(win.next_saturday)}
                                </strong>{' '}
                                s.d.{' '}
                                <strong>{formatDateId(win.next_sunday)}</strong>
                                .
                            </p>
                        </div>
                    ) : currentSub ? (
                        <div className="border-success/40 bg-success/10 space-y-3 rounded-xl border p-4">
                            <div className="text-success flex items-center gap-2 text-sm font-semibold">
                                <CheckCircle2 className="size-5" />
                                Absensi ibadah akhir pekan ini sudah tercatat
                                Hadir!
                            </div>
                            <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
                                {currentSub.selfie_url && (
                                    <a
                                        href={currentSub.selfie_url}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        <img
                                            src={currentSub.selfie_url}
                                            alt="Foto selfie ibadah akhir pekan"
                                            className="border-base-300 h-44 w-full rounded-lg border object-cover"
                                        />
                                    </a>
                                )}
                                <div className="space-y-2 text-sm">
                                    <p className="text-base-content/70 text-xs">
                                        Dikirim pada{' '}
                                        {formatDateId(currentSub.worship_date)}{' '}
                                        · Jam ibadah:{' '}
                                        <strong>
                                            {currentSub.worship_time || '—'}
                                        </strong>
                                    </p>
                                    <div>
                                        <p className="text-base-content/60 text-xs font-medium">
                                            Ringkasan Kegiatan Ibadah:
                                        </p>
                                        <p className="mt-0.5 whitespace-pre-line">
                                            {currentSub.ringkasan_ibadah}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <form onSubmit={submitNonMuslim} className="space-y-4">
                            <div className="border-success/30 bg-success/5 rounded-lg border p-3 text-xs leading-relaxed">
                                Periode akhir pekan aktif:{' '}
                                <strong>
                                    {formatDateId(win.current_saturday)}
                                </strong>{' '}
                                s.d.{' '}
                                <strong>
                                    {formatDateId(win.current_sunday)}
                                </strong>
                                . Unggah foto selfie bukti sedang di tempat
                                ibadah beserta ringkasan kegiatan ibadah hari
                                ini. Mahasiswa yang tidak mengirim hingga Minggu
                                23:59 WIB otomatis tercatat{' '}
                                <strong>Alfa</strong>.
                            </div>

                            <div className="grid gap-4 md:grid-cols-2">
                                <FormField label="Foto Selfie di Tempat Ibadah (Wajib)">
                                    <input
                                        type="file"
                                        required
                                        accept="image/jpeg,image/png,image/webp"
                                        capture="user"
                                        className={inputClass}
                                        onChange={(e) => {
                                            const file =
                                                e.target.files?.[0] ?? null;
                                            nonMuslimForm.setData(
                                                'selfie',
                                                file,
                                            );
                                            if (selfiePreview) {
                                                URL.revokeObjectURL(
                                                    selfiePreview,
                                                );
                                            }
                                            setSelfiePreview(
                                                file
                                                    ? URL.createObjectURL(file)
                                                    : null,
                                            );
                                        }}
                                    />
                                    <p className="text-base-content/60 mt-1 text-xs">
                                        Ambil foto selfie langsung atau pilih
                                        foto dari galeri (JPG/PNG/WebP, maks. 5
                                        MB).
                                    </p>
                                </FormField>

                                <FormField label="Jam Melaksanakan Ibadah (Opsional)">
                                    <input
                                        type="time"
                                        className={inputClass}
                                        value={nonMuslimForm.data.worship_time}
                                        onChange={(e) =>
                                            nonMuslimForm.setData(
                                                'worship_time',
                                                e.target.value,
                                            )
                                        }
                                    />
                                    <p className="text-base-content/60 mt-1 text-xs">
                                        Bila dikosongkan, sistem mencatat waktu
                                        pengiriman saat ini (WIB).
                                    </p>
                                </FormField>
                            </div>

                            {selfiePreview && (
                                <div className="space-y-1">
                                    <p className="text-base-content/60 text-xs font-medium">
                                        Pratinjau Foto Selfie
                                    </p>
                                    <img
                                        src={selfiePreview}
                                        alt="Pratinjau selfie"
                                        className="border-base-300 max-h-56 rounded-lg border object-contain"
                                    />
                                </div>
                            )}

                            <FormField label="Ringkasan Kegiatan Ibadah Hari Ini (Wajib)">
                                <textarea
                                    required
                                    minLength={10}
                                    maxLength={3000}
                                    rows={4}
                                    placeholder="Tuliskan tempat ibadah dan ringkasan materi/kegiatan ibadah yang diikuti hari ini..."
                                    className={inputClass}
                                    value={nonMuslimForm.data.ringkasan_ibadah}
                                    onChange={(e) =>
                                        nonMuslimForm.setData(
                                            'ringkasan_ibadah',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>

                            {Object.values(nonMuslimForm.errors).map(
                                (err, idx) => (
                                    <p
                                        key={idx}
                                        role="alert"
                                        className="text-error text-sm"
                                    >
                                        {err}
                                    </p>
                                ),
                            )}

                            <div className="flex justify-end">
                                <Button
                                    type="submit"
                                    disabled={nonMuslimForm.processing}
                                    className="gap-2"
                                >
                                    <Camera className="size-4" />
                                    {nonMuslimForm.processing
                                        ? 'Mengirim…'
                                        : 'Kirim Absensi Ibadah'}
                                </Button>
                            </div>
                        </form>
                    )}
                </Card>

                {/* Personal Non-Muslim Monthly Recap Card */}
                <Card className="space-y-4 p-5 md:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="font-semibold">
                                Rekap Bulanan Saya — {recap.month_label}
                            </h2>
                            <p className="text-base-content/60 text-xs">
                                Alfa lebih dari 1 kali dalam satu bulan mendapat
                                status <strong>Menerima Iqob</strong> (merah).
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <input
                                type="month"
                                className="input input-bordered input-sm"
                                value={selectedMonth}
                                onChange={(e) => {
                                    setSelectedMonth(e.target.value);
                                    void loadMonthRecap(e.target.value);
                                }}
                            />
                            <span
                                className={statusPillClass(summary.status_key)}
                            >
                                {summary.status_key === 'dapat_iqob' && (
                                    <ShieldAlert className="size-3.5" />
                                )}
                                {summary.status_label}
                            </span>
                        </div>
                    </div>

                    {recapLoading && (
                        <p className="text-base-content/60 text-xs">
                            Memuat rekap bulan {selectedMonth}…
                        </p>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                        <div className="border-success/30 bg-success/5 rounded-xl border p-3.5">
                            <p className="text-base-content/60 text-xs">
                                Jumlah Hadir ({recap.month_label})
                            </p>
                            <p className="text-success mt-1 text-2xl font-bold">
                                {summary.hadir} minggu
                            </p>
                        </div>
                        <div
                            className={`rounded-xl border p-3.5 ${
                                summary.alfa > 1
                                    ? 'border-error/40 bg-error/10'
                                    : 'border-base-300 bg-base-200/40'
                            }`}
                        >
                            <p className="text-base-content/60 text-xs">
                                Jumlah Alfa ({recap.month_label})
                            </p>
                            <p
                                className={`mt-1 text-2xl font-bold ${
                                    summary.alfa > 1 ? 'text-error' : ''
                                }`}
                            >
                                {summary.alfa} minggu
                            </p>
                        </div>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                        {summary.weeks.map((week) => (
                            <button
                                key={week.weekend_sunday}
                                type="button"
                                onClick={() => setViewingWeek(week)}
                                className="border-base-300 hover:border-primary/50 bg-base-100 flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition"
                            >
                                <div className="flex w-full items-center justify-between gap-2">
                                    <span className="text-xs font-semibold">
                                        Minggu {week.week_number}
                                    </span>
                                    <span
                                        className={`rounded px-2 py-0.5 text-[11px] ${codeChipClass(week.code)}`}
                                    >
                                        {week.code === 'H'
                                            ? 'Hadir'
                                            : week.code === 'A'
                                              ? 'Alfa'
                                              : week.code === 'OPEN'
                                                ? 'Dibuka'
                                                : 'Mendatang'}
                                    </span>
                                </div>
                                <span className="text-base-content/60 text-[11px]">
                                    {week.weekend_saturday.slice(8, 10)}–
                                    {week.weekend_sunday.slice(8, 10)}/
                                    {week.weekend_sunday.slice(5, 7)}
                                </span>
                            </button>
                        ))}
                    </div>
                </Card>

                {/* Non-Muslim History Table */}
                <Table
                    columns={[
                        {
                            key: 'worship_date',
                            label: 'Tanggal Ibadah',
                            render: (row: NonMuslimSubmission) =>
                                formatDateId(row.worship_date),
                        },
                        {
                            key: 'worship_time',
                            label: 'Jam',
                            render: (row: NonMuslimSubmission) =>
                                row.worship_time || '—',
                        },
                        {
                            key: 'ringkasan_ibadah',
                            label: 'Ringkasan Kegiatan Ibadah',
                            render: (row: NonMuslimSubmission) => (
                                <span className="line-clamp-2 max-w-md text-xs">
                                    {row.ringkasan_ibadah || '—'}
                                </span>
                            ),
                        },
                        {
                            key: 'selfie_url',
                            label: 'Bukti Selfie',
                            render: (row: NonMuslimSubmission) =>
                                row.selfie_url ? (
                                    <a
                                        href={row.selfie_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn btn-ghost btn-xs gap-1"
                                    >
                                        <Eye className="size-3.5" />
                                        Lihat Foto
                                    </a>
                                ) : (
                                    '—'
                                ),
                        },
                        {
                            key: 'is_present',
                            label: 'Status',
                            render: (row: NonMuslimSubmission) => (
                                <Badge color={row.is_present ? 'green' : 'red'}>
                                    {row.is_present ? 'Hadir' : 'Alfa'}
                                </Badge>
                            ),
                        },
                    ]}
                    data={recap.history}
                    emptyMessage="Belum ada riwayat absensi ibadah akhir pekan."
                />

                <Modal
                    open={!!viewingWeek}
                    onClose={() => setViewingWeek(null)}
                    title={viewingWeek?.label ?? 'Detail Minggu'}
                    width="max-w-lg"
                >
                    {viewingWeek && (
                        <div className="space-y-3 text-sm">
                            <div className="flex items-center justify-between">
                                <span className="text-base-content/70 text-xs">
                                    {formatDateId(viewingWeek.weekend_saturday)}{' '}
                                    – {formatDateId(viewingWeek.weekend_sunday)}
                                </span>
                                <span
                                    className={`rounded px-2.5 py-0.5 text-xs ${codeChipClass(viewingWeek.code)}`}
                                >
                                    {viewingWeek.code === 'H'
                                        ? 'Hadir'
                                        : viewingWeek.code === 'A'
                                          ? 'Alfa'
                                          : viewingWeek.code === 'OPEN'
                                            ? 'Sedang Dibuka'
                                            : 'Mendatang'}
                                </span>
                            </div>
                            {viewingWeek.selfie_url && (
                                <img
                                    src={viewingWeek.selfie_url}
                                    alt="Selfie ibadah"
                                    className="border-base-300 max-h-72 w-full rounded-lg border object-contain"
                                />
                            )}
                            {viewingWeek.ringkasan_ibadah ? (
                                <div className="bg-base-200/60 rounded-lg p-3">
                                    <p className="text-base-content/60 text-xs font-semibold">
                                        Ringkasan Ibadah
                                    </p>
                                    <p className="mt-1 whitespace-pre-line">
                                        {viewingWeek.ringkasan_ibadah}
                                    </p>
                                </div>
                            ) : (
                                <p className="text-base-content/60 text-xs">
                                    Belum ada kiriman absensi pada akhir pekan
                                    ini.
                                </p>
                            )}
                            {viewingWeek.correction_reason && (
                                <p className="text-warning text-xs">
                                    Koreksi fasilitator:{' '}
                                    {viewingWeek.correction_reason}
                                </p>
                            )}
                        </div>
                    )}
                </Modal>
            </div>
        );
    }

    // ── MUSLIM STUDENT EXPERIENCE ────────────────────────────────────────────
    const muslimRecap = recap?.mode === 'muslim' ? recap : null;
    const muslimSummary = muslimRecap?.summary;

    return (
        <div className="space-y-5">
            <PageHeader
                title="Scan QR / Absensi Kegiatan"
                subtitle="Kehadiran mahasiswa binaan Muslim melalui QR kegiatan dengan validasi lokasi."
            />

            <Card className="space-y-4 p-6">
                {!scanned && <AttendanceQrScanner onRead={setScanned} />}
                <p>
                    {sessionId && token
                        ? 'QR berhasil dibaca. Konfirmasi kehadiran dengan lokasi perangkat Anda.'
                        : 'Pastikan GPS aktif dan Anda berada di lokasi kegiatan bersama fasilitator.'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        disabled={
                            !sessionId ||
                            !token ||
                            locationBusy ||
                            qrForm.processing
                        }
                        onClick={submitQr}
                    >
                        {locationBusy || qrForm.processing
                            ? 'Memeriksa lokasi...'
                            : 'Konfirmasi Kehadiran'}
                    </Button>
                    {scanned && (
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={locationBusy || qrForm.processing}
                            onClick={() => {
                                setScanned(null);
                                qrForm.clearErrors();
                            }}
                        >
                            Pindai QR lain
                        </button>
                    )}
                </div>
                {locationError && (
                    <p role="alert" className="text-error text-sm">
                        {locationError}
                    </p>
                )}
                {Object.entries(qrForm.errors).map(([key, error]) => (
                    <p role="alert" key={key} className="text-error text-sm">
                        {error}
                    </p>
                ))}
            </Card>

            {attendance_attempt && (
                <Card className="p-5">
                    <p>
                        {attendance_attempt.rejection_reason
                            ? (rejectionMessages[
                                  attendance_attempt.rejection_reason
                              ] ?? 'Absensi tidak dapat diterima.')
                            : 'Kehadiran berhasil dicatat.'}
                    </p>
                </Card>
            )}

            {/* Personal Monthly Recap Card (Muslim) */}
            {muslimRecap && muslimSummary && (
                <Card className="space-y-4 p-5 md:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="font-semibold">
                                Rekap Absensi Bulanan Saya —{' '}
                                {muslimRecap.month_label}
                            </h2>
                            <p className="text-base-content/60 text-xs">
                                Alfa &gt; 6 hari ={' '}
                                <strong className="text-error">
                                    Menerima Iqob (Merah)
                                </strong>{' '}
                                · Full Hadir ={' '}
                                <strong className="text-success">
                                    Reward (Hijau)
                                </strong>
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <input
                                type="month"
                                className="input input-bordered input-sm"
                                value={selectedMonth}
                                onChange={(e) => {
                                    setSelectedMonth(e.target.value);
                                    void loadMonthRecap(e.target.value);
                                }}
                            />
                            <span
                                className={statusPillClass(
                                    muslimSummary.status_key,
                                )}
                            >
                                {muslimSummary.status_key === 'reward' && (
                                    <Sparkles className="size-3.5" />
                                )}
                                {muslimSummary.status_key === 'dapat_iqob' && (
                                    <ShieldAlert className="size-3.5" />
                                )}
                                {muslimSummary.status_label}
                            </span>
                        </div>
                    </div>

                    {recapLoading && (
                        <p className="text-base-content/60 text-xs">
                            Memuat rekap bulan {selectedMonth}…
                        </p>
                    )}

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="border-success/30 bg-success/5 rounded-xl border p-3">
                            <p className="text-base-content/60 text-xs">
                                Hadir (H)
                            </p>
                            <p className="text-success mt-0.5 text-xl font-bold">
                                {muslimSummary.hadir}
                            </p>
                        </div>
                        <div
                            className={`rounded-xl border p-3 ${
                                muslimSummary.alfa > 6
                                    ? 'border-error/40 bg-error/10'
                                    : 'border-base-300 bg-base-200/40'
                            }`}
                        >
                            <p className="text-base-content/60 text-xs">
                                Alfa (A)
                            </p>
                            <p
                                className={`mt-0.5 text-xl font-bold ${
                                    muslimSummary.alfa > 6 ? 'text-error' : ''
                                }`}
                            >
                                {muslimSummary.alfa}
                            </p>
                        </div>
                        <div className="border-warning/30 bg-warning/5 rounded-xl border p-3">
                            <p className="text-base-content/60 text-xs">
                                Sakit (S)
                            </p>
                            <p className="mt-0.5 text-xl font-bold">
                                {muslimSummary.sakit}
                            </p>
                        </div>
                        <div className="border-info/30 bg-info/5 rounded-xl border p-3">
                            <p className="text-base-content/60 text-xs">
                                Pulkam &amp; Izin (P/I)
                            </p>
                            <p className="text-info mt-0.5 text-xl font-bold">
                                {muslimSummary.pulkam_izin}
                            </p>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-base-content/70 flex items-center gap-1 font-medium">
                                <Clock className="size-3.5" />
                                Rincian Harian (Tanggal 1–
                                {muslimRecap.days_in_month})
                            </span>
                            <div className="flex flex-wrap gap-1.5 text-[11px]">
                                <span className="bg-success/15 text-success rounded px-1.5 py-0.5 font-medium">
                                    H: Hadir
                                </span>
                                <span className="bg-error/15 text-error rounded px-1.5 py-0.5 font-medium">
                                    A: Alfa
                                </span>
                                <span className="bg-warning/20 text-warning-content rounded px-1.5 py-0.5 font-medium">
                                    S: Sakit
                                </span>
                                <span className="bg-info/15 text-info rounded px-1.5 py-0.5 font-medium">
                                    P: Pulkam
                                </span>
                                <span className="bg-primary/15 text-primary rounded px-1.5 py-0.5 font-medium">
                                    I: Izin
                                </span>
                            </div>
                        </div>
                        <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-11 md:grid-cols-16">
                            {Array.from(
                                { length: muslimRecap.days_in_month },
                                (_, index) => {
                                    const day = index + 1;
                                    const code = muslimSummary.days[day] ?? '';
                                    const details =
                                        muslimRecap.day_details[day] ?? [];
                                    const tooltip =
                                        details.length > 0
                                            ? details
                                                  .map(
                                                      (d) =>
                                                          `${d.kegiatan} (${d.code || d.attendance_status})`,
                                                  )
                                                  .join(', ')
                                            : `Tanggal ${day}: Tidak ada sesi`;
                                    return (
                                        <div
                                            key={day}
                                            title={tooltip}
                                            className={`flex flex-col items-center justify-center rounded-lg p-1.5 text-center ${
                                                code
                                                    ? codeChipClass(code)
                                                    : 'border-base-200 bg-base-200/30 text-base-content/40 border'
                                            }`}
                                        >
                                            <span className="text-[10px] opacity-75">
                                                {day}
                                            </span>
                                            <span className="text-xs font-bold">
                                                {code === 'OPEN'
                                                    ? '•'
                                                    : code || '—'}
                                            </span>
                                        </div>
                                    );
                                },
                            )}
                        </div>
                    </div>
                </Card>
            )}

            <Table
                columns={[
                    {
                        key: 'session.kegiatan.judul',
                        label: 'Kegiatan',
                        render: (row: Attendance) =>
                            row.session?.kegiatan?.judul ?? '-',
                    },
                    {
                        key: 'session.opens_at',
                        label: 'Waktu kegiatan',
                        render: (row: Attendance) =>
                            row.session?.opens_at
                                ? new Date(row.session.opens_at).toLocaleString(
                                      'id-ID',
                                  )
                                : '-',
                    },
                    {
                        key: 'attended_at',
                        label: 'Waktu pencatatan',
                        render: (row: Attendance) =>
                            row.attended_at
                                ? new Date(row.attended_at).toLocaleString(
                                      'id-ID',
                                  )
                                : 'Tidak melakukan scan',
                    },
                    {
                        key: 'is_present',
                        label: 'Kehadiran',
                        render: (row: Attendance) => {
                            const status = row.attendance_status ?? '';
                            const label =
                                ({
                                    hadir: 'Hadir',
                                    izin: 'Izin',
                                    sakit: 'Sakit',
                                    alfa: 'Alfa',
                                    belum_absen: 'Belum absen',
                                })[status] ??
                                (row.is_present ? 'Hadir' : 'Tidak hadir');
                            const color =
                                status === 'hadir' ||
                                (!status && row.is_present)
                                    ? 'green'
                                    : status === 'izin' || status === 'sakit'
                                      ? 'blue'
                                      : status === 'alfa'
                                        ? 'red'
                                        : 'gray';
                            return <Badge color={color}>{label}</Badge>;
                        },
                    },
                    {
                        key: 'corrected_at',
                        label: 'Pencatatan',
                        render: (row: Attendance) =>
                            row.corrected_at
                                ? 'Koreksi manual'
                                : row.status_source === 'leave'
                                  ? 'Izin/sakit disetujui'
                                  : row.attended_at
                                    ? 'Scan QR'
                                    : 'Status sesi',
                    },
                    {
                        key: 'correction_reason',
                        label: 'Alasan koreksi',
                        render: (row: Attendance) =>
                            row.correction_reason ?? '—',
                    },
                ]}
                data={absensi}
                emptyMessage="Belum ada riwayat kehadiran kegiatan."
            />
        </div>
    );
}
