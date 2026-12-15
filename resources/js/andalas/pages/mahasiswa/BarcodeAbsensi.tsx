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
import { compressImageFile } from '../../lib/compress-image';
import { absensi as attendancePage } from '@/routes/mahasiswa';
import { show as recapShow } from '@/routes/andalas/absensi/rekap';
import { store as nonMuslimStore } from '@/routes/andalas/absensi/non-muslim';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    Calendar,
    Camera,
    CheckCircle2,
    Clock,
    Eye,
    Loader2,
    MapPin,
    MapPinOff,
    RefreshCw,
    ShieldAlert,
    Sparkles,
    XCircle,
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
    leave_jenis?: string | null;
    is_present: boolean;
    corrected_at?: string | null;
    correction_reason?: string | null;
    session?: { opens_at?: string; kegiatan?: { judul: string } };
};

type Attempt = {
    rejection_reason?: string | null;
    distance_meters?: number | null;
    radius_meters?: number | null;
    activity_title?: string | null;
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

type ScanResultView = {
    tone: 'success' | 'expired' | 'outside' | 'error';
    title: string;
    description: string;
};

function describeAttempt(attempt: Attempt): ScanResultView {
    const reason = attempt.rejection_reason ?? null;
    if (!reason) {
        return {
            tone: 'success',
            title: 'Kehadiran Berhasil Dicatat',
            description: attempt.activity_title
                ? `Anda telah tercatat hadir pada kegiatan ${attempt.activity_title}.`
                : 'Kehadiran Anda pada kegiatan ini telah berhasil dicatat.',
        };
    }

    if (reason === 'token_expired' || reason === 'session_not_open') {
        return {
            tone: 'expired',
            title: 'Absensi Sudah Selesai',
            description:
                'Durasi QR absensi untuk kegiatan ini telah berakhir sehingga tidak dapat lagi digunakan.',
        };
    }

    if (reason === 'outside_radius') {
        const dist =
            attempt.distance_meters !== null &&
            attempt.distance_meters !== undefined
                ? Math.round(Number(attempt.distance_meters))
                : null;
        const radius = attempt.radius_meters ?? null;
        const extra =
            dist !== null && radius !== null
                ? ` Jarak perangkat Anda sekitar ${dist} meter dari lokasi kegiatan (maksimal ${radius} meter).`
                : ' Pastikan Anda berada di dalam area kegiatan bersama fasilitator.';
        return {
            tone: 'outside',
            title: 'Anda tidak berada dalam lokasi absensi',
            description: `Lokasi Anda terdeteksi di luar radius geofencing kegiatan.${extra}`,
        };
    }

    const messages: Record<string, { title: string; description: string }> = {
        token_invalid: {
            title: 'QR Tidak Valid',
            description:
                'QR absensi tidak dikenali. Pastikan Anda memindai QR terbaru yang ditampilkan fasilitator.',
        },
        ineligible: {
            title: 'Tidak Termasuk Peserta Sesi',
            description:
                'Absensi ini hanya berlaku untuk mahasiswa binaan Muslim di gedung kegiatan terkait.',
        },
        location_inaccurate: {
            title: 'Sinyal GPS Kurang Akurat',
            description:
                'Akurasi lokasi perangkat masih rendah. Aktifkan GPS presisi tinggi lalu coba pindai kembali.',
        },
        wrong_building: {
            title: 'Gedung Kegiatan Tidak Sesuai',
            description:
                'QR kegiatan ini khusus penghuni gedung lain. Pindai QR kegiatan untuk gedung Anda.',
        },
        facilitator_unavailable: {
            title: 'Lokasi Fasilitator Belum Tersedia',
            description:
                'Lokasi fasilitator pembuat kegiatan belum diperbarui di area absensi. Coba pindai beberapa saat lagi.',
        },
        duplicate: {
            title: 'Kehadiran Sudah Tercatat',
            description:
                'Anda sudah melakukan absensi pada kegiatan ini sebelumnya.',
        },
    };

    const matched = messages[reason] ?? {
        title: 'Absensi Tidak Dapat Diterima',
        description:
            'Terjadi kendala saat mencatat kehadiran. Silakan coba pindai ulang.',
    };

    return {
        tone: 'error',
        ...matched,
    };
}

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

function statusMetaForHistory(row: Attendance): {
    label: string;
    badgeClass: string;
} {
    const raw = row.attendance_status ?? '';
    const effective =
        raw === 'izin' && row.leave_jenis === 'pulkam' ? 'pulkam' : raw;
    if (effective === 'hadir' || (!effective && row.is_present)) {
        return {
            label: 'Hadir',
            badgeClass:
                'border-emerald-200 bg-emerald-100 text-emerald-800 font-semibold',
        };
    }
    if (effective === 'pulkam') {
        return {
            label: 'Pulang Kampung',
            badgeClass: 'border-sky-200 bg-sky-100 text-sky-800 font-semibold',
        };
    }
    if (effective === 'izin') {
        return {
            label: 'Izin',
            badgeClass:
                'border-indigo-200 bg-indigo-100 text-indigo-800 font-semibold',
        };
    }
    if (effective === 'sakit') {
        return {
            label: 'Sakit',
            badgeClass:
                'border-amber-200 bg-amber-100 text-amber-800 font-semibold',
        };
    }
    if (effective === 'alfa') {
        return {
            label: 'Alfa',
            badgeClass:
                'border-rose-200 bg-rose-100 text-rose-800 font-semibold',
        };
    }
    return {
        label: 'Belum absen',
        badgeClass: 'border-slate-200 bg-slate-100 text-slate-600 font-medium',
    };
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

    // Muslim QR state (auto-submit immediately after QR scan)
    const [locationError, setLocationError] = useState('');
    const [locationBusy, setLocationBusy] = useState(false);
    const [dismissedAttempt, setDismissedAttempt] = useState(false);
    const qrForm = useForm({
        token: '',
        latitude: 0,
        longitude: 0,
        accuracy_meters: 0,
    });
    const [pendingScan, setPendingScan] = useState<{
        sessionId: string;
        token: string;
    } | null>(() =>
        typeof window === 'undefined'
            ? null
            : parseAttendanceQr(
                  window.location.href,
                  window.location.origin,
                  attendancePage.url(),
              ),
    );
    const autoSubmittedKeyRef = useRef<string | null>(null);

    const submitScannedQr = useCallback(
        (target: { sessionId: string; token: string }) => {
            if (!navigator.geolocation) {
                setLocationError(
                    'Perangkat tidak mendukung GPS. Gunakan ponsel dengan lokasi aktif.',
                );
                return;
            }
            setLocationBusy(true);
            setLocationError('');
            setDismissedAttempt(false);
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    qrForm.transform(() => ({
                        token: target.token,
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude,
                        accuracy_meters: position.coords.accuracy,
                    }));
                    qrForm.post(
                        recordActivity.url({ session: target.sessionId }),
                        {
                            preserveScroll: true,
                            onFinish: () => {
                                setLocationBusy(false);
                                setPendingScan(null);
                            },
                        },
                    );
                },
                () => {
                    setLocationBusy(false);
                    setLocationError(
                        'Lokasi perangkat belum dapat diambil. Izinkan akses lokasi dan aktifkan GPS lalu coba lagi.',
                    );
                },
                { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
            );
        },
        [qrForm],
    );

    // Auto-submit once if student arrived via native camera QR URL (?session_id=...&token=...)
    useEffect(() => {
        if (!pendingScan || attendance_attempt || isNonMuslim) {
            return;
        }
        const key = `${pendingScan.sessionId}:${pendingScan.token}`;
        if (autoSubmittedKeyRef.current === key) {
            return;
        }
        autoSubmittedKeyRef.current = key;
        submitScannedQr(pendingScan);
    }, [pendingScan, attendance_attempt, isNonMuslim, submitScannedQr]);

    function handleQrRead(parsed: { sessionId: string; token: string }) {
        const key = `${parsed.sessionId}:${parsed.token}`;
        autoSubmittedKeyRef.current = key;
        setPendingScan(parsed);
        submitScannedQr(parsed);
    }

    function resetForRescan() {
        setDismissedAttempt(true);
        setPendingScan(null);
        setLocationError('');
        autoSubmittedKeyRef.current = null;
        qrForm.clearErrors();
        if (
            typeof window !== 'undefined' &&
            window.location.search.includes('session_id=')
        ) {
            window.history.replaceState({}, '', attendancePage.url());
        }
    }

    // Non-Muslim selfie form state
    const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
    const [compressingSelfie, setCompressingSelfie] = useState(false);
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

    async function handleSelfiePicked(file: File | null) {
        if (!file) {
            nonMuslimForm.setData('selfie', null);
            if (selfiePreview) {
                URL.revokeObjectURL(selfiePreview);
            }
            setSelfiePreview(null);
            return;
        }
        setCompressingSelfie(true);
        try {
            const compressed = await compressImageFile(file);
            nonMuslimForm.setData('selfie', compressed);
            if (selfiePreview) {
                URL.revokeObjectURL(selfiePreview);
            }
            setSelfiePreview(URL.createObjectURL(compressed));
        } finally {
            setCompressingSelfie(false);
        }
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
                                            void handleSelfiePicked(
                                                e.target.files?.[0] ?? null,
                                            );
                                        }}
                                    />
                                    <p className="text-base-content/60 mt-1 text-xs">
                                        {compressingSelfie
                                            ? 'Mengoptimalkan ukuran foto…'
                                            : 'Ambil foto selfie langsung atau pilih foto dari galeri (otomatis dikompres agar cepat).'}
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
                                    disabled={
                                        nonMuslimForm.processing ||
                                        compressingSelfie
                                    }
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

                    <div className="grid grid-cols-2 gap-3">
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

                    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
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

    // ── MUSLIM STUDENT EXPERIENCE (Gambar 10 & 11) ───────────────────────────
    const muslimRecap = recap?.mode === 'muslim' ? recap : null;
    const muslimSummary = muslimRecap?.summary;
    const isProcessingScan = locationBusy || qrForm.processing;
    const visibleAttempt =
        attendance_attempt && !dismissedAttempt ? attendance_attempt : null;
    const attemptView = visibleAttempt ? describeAttempt(visibleAttempt) : null;

    return (
        <div className="space-y-5">
            <PageHeader
                title="Scan QR / Absensi Kegiatan"
                subtitle="Kehadiran mahasiswa binaan Muslim melalui QR kegiatan dengan validasi lokasi."
            />

            {/* Clean QR Scanner & Instant Auto-Submit Result Card (Gambar 10 & 11) */}
            <Card className="space-y-4 p-5 sm:p-6">
                {isProcessingScan ? (
                    <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
                        <Loader2 className="text-primary size-10 animate-spin" />
                        <div className="space-y-1">
                            <p className="text-sm font-semibold">
                                Memverifikasi Lokasi &amp; Mencatat Kehadiran…
                            </p>
                            <p className="text-base-content/60 text-xs">
                                Mohon tunggu sebentar dan pastikan GPS aktif.
                            </p>
                        </div>
                    </div>
                ) : attemptView ? (
                    <div
                        role="status"
                        className={`space-y-4 rounded-2xl border p-5 text-center ${
                            attemptView.tone === 'success'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                                : attemptView.tone === 'expired'
                                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                                  : 'border-rose-200 bg-rose-50 text-rose-950'
                        }`}
                    >
                        <div className="flex justify-center">
                            {attemptView.tone === 'success' ? (
                                <div className="flex size-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                                    <CheckCircle2 className="size-8" />
                                </div>
                            ) : attemptView.tone === 'expired' ? (
                                <div className="flex size-14 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                                    <Clock className="size-8" />
                                </div>
                            ) : attemptView.tone === 'outside' ? (
                                <div className="flex size-14 items-center justify-center rounded-full bg-rose-100 text-rose-700">
                                    <MapPinOff className="size-8" />
                                </div>
                            ) : (
                                <div className="flex size-14 items-center justify-center rounded-full bg-rose-100 text-rose-700">
                                    <XCircle className="size-8" />
                                </div>
                            )}
                        </div>
                        <div className="space-y-1">
                            <h2 className="text-base font-bold sm:text-lg">
                                {attemptView.title}
                            </h2>
                            <p className="mx-auto max-w-md text-xs leading-relaxed opacity-85 sm:text-sm">
                                {attemptView.description}
                            </p>
                        </div>
                        <div className="flex justify-center">
                            <Button
                                type="button"
                                variant={
                                    attemptView.tone === 'success'
                                        ? 'secondary'
                                        : 'primary'
                                }
                                onClick={resetForRescan}
                                className="gap-1.5"
                            >
                                <RefreshCw className="size-4" />
                                {attemptView.tone === 'success'
                                    ? 'Pindai QR Kegiatan Lain'
                                    : 'Coba Pindai Lagi'}
                            </Button>
                        </div>
                    </div>
                ) : locationError ? (
                    <div
                        role="alert"
                        className="space-y-4 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-center text-amber-950"
                    >
                        <div className="flex justify-center">
                            <div className="flex size-14 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                                <AlertTriangle className="size-8" />
                            </div>
                        </div>
                        <div className="space-y-1">
                            <h2 className="text-base font-bold">
                                Gagal Mengambil Lokasi GPS
                            </h2>
                            <p className="mx-auto max-w-md text-xs leading-relaxed opacity-85 sm:text-sm">
                                {locationError}
                            </p>
                        </div>
                        <div className="flex flex-wrap justify-center gap-2">
                            {pendingScan && (
                                <Button
                                    type="button"
                                    onClick={() => submitScannedQr(pendingScan)}
                                    className="gap-1.5"
                                >
                                    <MapPin className="size-4" />
                                    Coba Ambil Lokasi Lagi
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={resetForRescan}
                            >
                                Pindai QR Lain
                            </Button>
                        </div>
                    </div>
                ) : (
                    <>
                        <AttendanceQrScanner
                            onRead={handleQrRead}
                            disabled={isProcessingScan}
                        />
                        <p className="text-base-content/60 flex items-center justify-center gap-1.5 text-center text-xs">
                            <MapPin className="size-3.5 shrink-0" />
                            Pastikan GPS aktif dan Anda berada di lokasi
                            kegiatan.
                        </p>
                    </>
                )}

                {Object.entries(qrForm.errors).map(([key, error]) => (
                    <p
                        role="alert"
                        key={key}
                        className="border-error/30 bg-error/5 text-error rounded-xl border px-3.5 py-2.5 text-xs font-medium"
                    >
                        {error}
                    </p>
                ))}
            </Card>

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

            {/* Mobile-Friendly Attendance History */}
            <Card className="overflow-hidden">
                <div className="border-base-200 border-b px-4 py-3 text-sm font-semibold">
                    Riwayat Kehadiran Kegiatan
                </div>

                <div className="divide-base-200 divide-y md:hidden">
                    {absensi.length === 0 ? (
                        <p className="text-base-content/60 px-4 py-8 text-center text-sm">
                            Belum ada riwayat kehadiran kegiatan.
                        </p>
                    ) : (
                        absensi.map((row, idx) => {
                            const meta = statusMetaForHistory(row);
                            return (
                                <div
                                    key={idx}
                                    className="flex items-start justify-between gap-3 p-3.5"
                                >
                                    <div className="min-w-0 space-y-0.5">
                                        <p className="text-sm font-semibold">
                                            {row.session?.kegiatan?.judul ??
                                                'Kegiatan'}
                                        </p>
                                        <p className="text-base-content/60 text-xs">
                                            {row.session?.opens_at
                                                ? new Date(
                                                      row.session.opens_at,
                                                  ).toLocaleString('id-ID')
                                                : '—'}
                                        </p>
                                        <p className="text-base-content/55 text-[11px]">
                                            {row.corrected_at
                                                ? 'Diperbarui fasilitator'
                                                : row.status_source === 'leave'
                                                  ? 'Perizinan aktif'
                                                  : row.attended_at
                                                    ? `Scan QR · ${new Date(row.attended_at).toLocaleTimeString('id-ID')}`
                                                    : 'Tidak melakukan scan'}
                                        </p>
                                    </div>
                                    <span
                                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] ${meta.badgeClass}`}
                                    >
                                        {meta.label}
                                    </span>
                                </div>
                            );
                        })
                    )}
                </div>

                <div className="hidden overflow-x-auto md:block">
                    <table className="table-sm table w-full">
                        <thead>
                            <tr className="bg-base-200/70 text-xs">
                                <th className="w-10 text-center">No</th>
                                <th>Kegiatan</th>
                                <th>Waktu Kegiatan</th>
                                <th>Waktu Pencatatan</th>
                                <th>Kehadiran</th>
                                <th>Pencatatan</th>
                            </tr>
                        </thead>
                        <tbody>
                            {absensi.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={6}
                                        className="text-base-content/60 py-8 text-center text-sm"
                                    >
                                        Belum ada riwayat kehadiran kegiatan.
                                    </td>
                                </tr>
                            ) : (
                                absensi.map((row, idx) => {
                                    const meta = statusMetaForHistory(row);
                                    return (
                                        <tr key={idx}>
                                            <td className="text-base-content/60 text-center text-xs">
                                                {idx + 1}
                                            </td>
                                            <td className="font-medium">
                                                {row.session?.kegiatan?.judul ??
                                                    '-'}
                                            </td>
                                            <td className="text-xs whitespace-nowrap">
                                                {row.session?.opens_at
                                                    ? new Date(
                                                          row.session.opens_at,
                                                      ).toLocaleString('id-ID')
                                                    : '-'}
                                            </td>
                                            <td className="text-xs whitespace-nowrap">
                                                {row.attended_at
                                                    ? new Date(
                                                          row.attended_at,
                                                      ).toLocaleString('id-ID')
                                                    : 'Tidak melakukan scan'}
                                            </td>
                                            <td>
                                                <span
                                                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs ${meta.badgeClass}`}
                                                >
                                                    {meta.label}
                                                </span>
                                            </td>
                                            <td className="text-xs">
                                                {row.corrected_at
                                                    ? 'Diperbarui fasilitator'
                                                    : row.status_source ===
                                                        'leave'
                                                      ? 'Perizinan aktif'
                                                      : row.attended_at
                                                        ? 'Scan QR'
                                                        : 'Otomatis sesi'}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </Card>
        </div>
    );
}
