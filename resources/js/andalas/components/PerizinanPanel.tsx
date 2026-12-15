import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Ban,
    Building2,
    Calendar,
    Camera,
    CheckCircle2,
    Clock,
    ExternalLink,
    Eye,
    Image as ImageIcon,
    Loader2,
    MapPin,
    Phone,
    Plus,
    Search,
    Upload,
    User as UserIcon,
} from 'lucide-react';
import {
    Badge,
    Button,
    Card,
    ConfirmDialog,
    DataTable,
    Drawer,
    FormField,
    inputClass,
    Modal,
    PageHeader,
    RowActions,
    StatusBadge,
} from './ui';
import { compressImageFile } from '../lib/compress-image';
import { formatBuildingLabel } from '../lib/format';
import {
    store,
    review,
    cancel,
    proof,
    evidence,
} from '@/routes/andalas/perizinan';

type Leave = {
    id: string;
    jenis: string;
    status: string;
    tanggal_mulai: string;
    tanggal_kembali: string;
    alasan: string;
    tujuan_alamat?: string | null;
    kontak_darurat?: string | null;
    catatan_verifikasi?: string | null;
    dokumen_path?: string | null;
    sampai_foto_path?: string | null;
    kembali_foto_path?: string | null;
    sampai_pada?: string | null;
    kembali_pada?: string | null;
    sampai_latitude?: string | null;
    sampai_longitude?: string | null;
    kembali_latitude?: string | null;
    kembali_longitude?: string | null;
    sampai_accuracy?: string | null;
    kembali_accuracy?: string | null;
    facilitator_name?: string | null;
    kuota_terpakai_bulan_ini?: number;
    kamar_nomor?: string | null;
    mahasiswa_nim?: string | null;
    mahasiswa_no_hp?: string | null;
    penyetuju?: { nama?: string } | null;
    mahasiswa?: {
        user?: {
            nama?: string;
            nim_nip?: string | null;
            no_hp?: string | null;
        };
    };
    gedung?: {
        kode_gedung?: string | null;
        nama_gedung?: string | null;
    };
};

const statuses: Record<string, string> = {
    diajukan: 'Menunggu verifikasi',
    disetujui: 'Disetujui',
    sedang_izin: 'Sedang izin',
    sudah_sampai: 'Sudah sampai',
    selesai_kembali: 'Selesai kembali',
    ditolak: 'Ditolak',
    dibatalkan: 'Dibatalkan',
};

const leaveTypeUpper = (jenis: string): string => {
    if (jenis === 'pulkam') return 'PULANG KAMPUNG';
    if (jenis === 'sakit') return 'SAKIT';
    return 'IZIN KEGIATAN';
};

const leaveTypeLabel = (jenis: string): string => {
    if (jenis === 'pulkam') return 'Pulang kampung';
    if (jenis === 'sakit') return 'Sakit';
    return 'Izin kegiatan';
};

const formatDateLong = (iso?: string | null): string => {
    if (!iso) return '—';
    const d = new Date(iso.length === 10 ? `${iso}T00:00:00+07:00` : iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
};

const formatDateTime = (value?: string | null): string =>
    value
        ? new Date(value).toLocaleString('id-ID', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
          })
        : '—';

function countDaysInclusive(startIso: string, endIso: string): number {
    const s = new Date(`${startIso.slice(0, 10)}T00:00:00`);
    const e = new Date(`${endIso.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) {
        return 1;
    }
    return Math.floor((e.getTime() - s.getTime()) / 86400000) + 1;
}

function statusPillSoft(status: string): string {
    switch (status) {
        case 'disetujui':
        case 'selesai_kembali':
            return 'border-emerald-200 bg-emerald-50 text-emerald-700';
        case 'sudah_sampai':
            return 'border-sky-200 bg-sky-50 text-sky-700';
        case 'sedang_izin':
        case 'diajukan':
            return 'border-amber-200 bg-amber-50 text-amber-700';
        case 'ditolak':
            return 'border-rose-200 bg-rose-50 text-rose-700';
        case 'dibatalkan':
            return 'border-slate-200 bg-slate-100 text-slate-600';
        default:
            return 'border-slate-200 bg-slate-100 text-slate-700';
    }
}

function quotaPillClass(days: number): string {
    if (days >= 6) {
        return 'border-rose-200 bg-rose-50 text-rose-700';
    }
    if (days >= 4) {
        return 'border-amber-200 bg-amber-50 text-amber-700';
    }
    return 'border-sky-200 bg-sky-50 text-sky-700';
}

export default function PerizinanPanel({
    perizinan = [],
    student_used_days,
    reviewer = false,
    monitor = false,
    canSubmit = false,
}: {
    perizinan?: Leave[];
    student_used_days?: number;
    reviewer?: boolean;
    monitor?: boolean;
    canSubmit?: boolean;
}) {
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [createOpen, setCreateOpen] = useState(false);
    const [createFormKey, setCreateFormKey] = useState(0);
    const [locating, setLocating] = useState(false);
    const [compressingProof, setCompressingProof] = useState(false);
    const [locationError, setLocationError] = useState('');
    const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
    const [dragActive, setDragActive] = useState<'sampai' | 'kembali' | null>(
        null,
    );

    // Search/filter state (mobile + quick KPI filter)
    const [mobileSearch, setMobileSearch] = useState('');
    const [mobileStatus, setMobileStatus] = useState('');

    const galleryInputRef = useRef<HTMLInputElement>(null);
    const cameraInputRef = useRef<HTMLInputElement>(null);

    const selected = useMemo(
        () => perizinan.find((item) => item.id === selectedId) ?? null,
        [perizinan, selectedId],
    );

    const form = useForm({
        jenis: 'pulkam',
        tanggal_mulai: '',
        tanggal_kembali: '',
        alasan: '',
        tujuan_alamat: '',
        kontak_darurat: '',
        dokumen: null as File | null,
    });
    const approval = useForm({ status: 'disetujui', catatan_verifikasi: '' });
    const cancelForm = useForm({});
    const [approveConfirm, setApproveConfirm] = useState(false);
    const [rejectConfirm, setRejectConfirm] = useState(false);
    const [cancelConfirm, setCancelConfirm] = useState(false);
    const evidenceForm = useForm({ foto: null as File | null });

    useEffect(() => {
        return () => {
            if (proofPreviewUrl) {
                URL.revokeObjectURL(proofPreviewUrl);
            }
        };
    }, [proofPreviewUrl]);

    const todayIso = new Date().toISOString().slice(0, 10);
    const currentMonthKey = todayIso.slice(0, 7);
    const computedUsedMonthDays = perizinan.reduce((total, leave) => {
        if (
            leave.jenis === 'sakit' ||
            leave.status === 'ditolak' ||
            leave.status === 'dibatalkan'
        ) {
            return total;
        }
        const monthStart = new Date(`${currentMonthKey}-01T00:00:00`);
        const monthEnd = new Date(
            monthStart.getFullYear(),
            monthStart.getMonth() + 1,
            0,
        );
        const start = new Date(`${leave.tanggal_mulai.slice(0, 10)}T00:00:00`);
        const end = new Date(`${leave.tanggal_kembali.slice(0, 10)}T00:00:00`);
        const overlapStart = start > monthStart ? start : monthStart;
        const overlapEnd = end < monthEnd ? end : monthEnd;
        if (overlapEnd < overlapStart) {
            return total;
        }
        return (
            total +
            Math.floor(
                (overlapEnd.getTime() - overlapStart.getTime()) / 86400000,
            ) +
            1
        );
    }, 0);

    const usedMonthDays =
        typeof student_used_days === 'number'
            ? student_used_days
            : computedUsedMonthDays;
    const remainingMonthDays = Math.max(0, 6 - usedMonthDays);

    const activeLeave = useMemo(
        () =>
            perizinan.find(
                (leave) =>
                    !['selesai_kembali', 'ditolak', 'dibatalkan'].includes(
                        leave.status,
                    ) &&
                    (leave.status === 'diajukan' ||
                        new Date(
                            leave.tanggal_kembali.slice(0, 10) +
                                'T23:59:59+07:00',
                        ) >= new Date()),
            ) ?? null,
        [perizinan],
    );

    const pending = activeLeave !== null;

    const facilitatorStats = useMemo(() => {
        let sedangIzin = 0;
        let sudahSampai = 0;
        let selesaiKembali = 0;
        for (const row of perizinan) {
            if (row.status === 'sedang_izin') sedangIzin += 1;
            else if (row.status === 'sudah_sampai') sudahSampai += 1;
            else if (row.status === 'selesai_kembali') selesaiKembali += 1;
        }
        return {
            sedangIzin,
            sudahSampai,
            selesaiKembali,
            total: perizinan.length,
        };
    }, [perizinan]);

    const filteredLeaves = useMemo(() => {
        const q = mobileSearch.trim().toLowerCase();
        return perizinan.filter((row) => {
            const matchQ =
                !q ||
                (row.alasan ?? '').toLowerCase().includes(q) ||
                (row.tujuan_alamat ?? '').toLowerCase().includes(q) ||
                (row.mahasiswa?.user?.nama ?? '').toLowerCase().includes(q) ||
                (row.kamar_nomor ?? '').toLowerCase().includes(q) ||
                (row.mahasiswa_nim ?? '').toLowerCase().includes(q) ||
                leaveTypeLabel(row.jenis).toLowerCase().includes(q);
            const matchStatus = !mobileStatus || row.status === mobileStatus;
            return matchQ && matchStatus;
        });
    }, [perizinan, mobileSearch, mobileStatus]);

    const clearSelectedProof = () => {
        evidenceForm.resetAndClearErrors();
        if (proofPreviewUrl) {
            URL.revokeObjectURL(proofPreviewUrl);
            setProofPreviewUrl(null);
        }
    };

    const open = (leave: Leave) => {
        setSelectedId(leave.id);
        clearSelectedProof();
        approval.resetAndClearErrors();
        cancelForm.resetAndClearErrors();
        setApproveConfirm(false);
        setRejectConfirm(false);
        setCancelConfirm(false);
        setLocationError('');
    };

    const close = () => {
        if (
            !locating &&
            !evidenceForm.processing &&
            !approval.processing &&
            !cancelForm.processing
        ) {
            setApproveConfirm(false);
            setRejectConfirm(false);
            setCancelConfirm(false);
            clearSelectedProof();
            setSelectedId(null);
        }
    };

    function submit(event: FormEvent) {
        event.preventDefault();
        form.post(store.url(), {
            forceFormData: true,
            onSuccess: () => {
                form.reset();
                setCreateFormKey((prev) => prev + 1);
                setCreateOpen(false);
            },
            preserveScroll: true,
        });
    }

    function decide(status: string) {
        if (!selected) return;
        approval.transform((values) => ({ ...values, status }));
        approval.post(review.url(selected.id), {
            onSuccess: () => {
                setApproveConfirm(false);
                setRejectConfirm(false);
                setSelectedId(null);
            },
            preserveScroll: true,
        });
    }

    function handleCancelLeave() {
        if (!selected) return;
        cancelForm.post(cancel.url(selected.id), {
            preserveScroll: true,
            onSuccess: () => {
                setCancelConfirm(false);
                setSelectedId(null);
            },
        });
    }

    async function handlePickProofFile(file: File | null) {
        if (!file) {
            return;
        }
        setLocationError('');
        setCompressingProof(true);
        try {
            const compressed = await compressImageFile(file);
            evidenceForm.setData('foto', compressed);
            if (proofPreviewUrl) {
                URL.revokeObjectURL(proofPreviewUrl);
            }
            setProofPreviewUrl(URL.createObjectURL(compressed));
        } finally {
            setCompressingProof(false);
        }
    }

    function handleDropProof(
        event: DragEvent<HTMLDivElement>,
        kind: 'sampai' | 'kembali',
    ) {
        event.preventDefault();
        setDragActive(null);
        if (!selected) return;
        const allowedKind =
            selected.status === 'sudah_sampai' ? 'kembali' : 'sampai';
        if (kind !== allowedKind) return;
        const droppedFile = event.dataTransfer.files?.[0] ?? null;
        if (droppedFile && droppedFile.type.startsWith('image/')) {
            void handlePickProofFile(droppedFile);
        }
    }

    function sendProof(kind: 'sampai' | 'kembali') {
        if (!selected || !evidenceForm.data.foto) return;
        if (!navigator.geolocation) {
            setLocationError(
                'Perangkat tidak mendukung lokasi. Gunakan perangkat yang menyediakan GPS.',
            );
            return;
        }
        setLocating(true);
        setLocationError('');
        navigator.geolocation.getCurrentPosition(
            (position) => {
                setLocating(false);
                evidenceForm.transform((values) => ({
                    ...values,
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    accuracy: position.coords.accuracy,
                }));
                evidenceForm.post(proof.url({ perizinan: selected.id, kind }), {
                    forceFormData: true,
                    preserveScroll: true,
                    onSuccess: () => {
                        clearSelectedProof();
                        if (kind === 'kembali') {
                            setSelectedId(null);
                        }
                    },
                });
            },
            () => {
                setLocating(false);
                setLocationError(
                    'Lokasi belum diperoleh. Aktifkan GPS dan izinkan akses lokasi, lalu coba lagi.',
                );
            },
            { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
        );
    }

    const canUploadArrival =
        Boolean(selected) &&
        !reviewer &&
        !monitor &&
        selected!.jenis !== 'sakit' &&
        selected!.status === 'sedang_izin' &&
        !selected!.sampai_foto_path;

    const canUploadReturn =
        Boolean(selected) &&
        !reviewer &&
        !monitor &&
        selected!.jenis !== 'sakit' &&
        selected!.status === 'sudah_sampai' &&
        !selected!.kembali_foto_path;

    const canCancelSelected =
        Boolean(selected) &&
        !reviewer &&
        !monitor &&
        selected!.status === 'sedang_izin' &&
        !selected!.sampai_foto_path;

    const desktopLeaves = useMemo(() => {
        if (!mobileStatus) {
            return perizinan;
        }
        return perizinan.filter((row) => row.status === mobileStatus);
    }, [perizinan, mobileStatus]);

    return (
        <div className="space-y-5">
            <PageHeader
                title={
                    reviewer || monitor
                        ? 'Monitoring Perizinan'
                        : 'Perizinan Mahasiswa'
                }
                subtitle={
                    reviewer
                        ? 'Pantau dan kelola izin mahasiswa binaan di gedung penugasan Anda. Perizinan aktif otomatis terintegrasi ke rekap absensi.'
                        : monitor
                          ? 'Pantau seluruh pengajuan izin mahasiswa (mode baca).'
                          : 'Ajukan izin pulang kampung atau kegiatan. Izin yang aktif otomatis tercatat di rekap absensi bulanan.'
                }
            />

            {/* Facilitator / Monitor KPI Summary Strip (Gambar 2: Mobile 2x2 & Desktop 4-col) */}
            {(reviewer || monitor) && (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {[
                        {
                            key: 'sedang_izin',
                            label: 'Sedang Izin',
                            count: facilitatorStats.sedangIzin,
                            tone: 'border-amber-200 bg-amber-50/70 text-amber-800',
                            activeRing: 'ring-2 ring-amber-400',
                        },
                        {
                            key: 'sudah_sampai',
                            label: 'Sudah Sampai',
                            count: facilitatorStats.sudahSampai,
                            tone: 'border-sky-200 bg-sky-50/70 text-sky-800',
                            activeRing: 'ring-2 ring-sky-400',
                        },
                        {
                            key: 'selesai_kembali',
                            label: 'Selesai Kembali',
                            count: facilitatorStats.selesaiKembali,
                            tone: 'border-emerald-200 bg-emerald-50/70 text-emerald-800',
                            activeRing: 'ring-2 ring-emerald-400',
                        },
                        {
                            key: '',
                            label: 'Total Pengajuan',
                            count: facilitatorStats.total,
                            tone: 'border-base-300 bg-base-100 text-base-content',
                            activeRing: 'ring-2 ring-primary/40',
                        },
                    ].map((item) => {
                        const isActive = mobileStatus === item.key;
                        return (
                            <button
                                key={item.label}
                                type="button"
                                onClick={() =>
                                    setMobileStatus(
                                        isActive && item.key !== ''
                                            ? ''
                                            : item.key,
                                    )
                                }
                                className={`rounded-2xl border p-3.5 text-left transition ${item.tone} ${
                                    isActive ? item.activeRing : 'hover:shadow-xs'
                                }`}
                            >
                                <p className="text-[11px] font-semibold tracking-wide uppercase opacity-80">
                                    {item.label}
                                </p>
                                <p className="mt-1 text-2xl font-bold tabular-nums">
                                    {item.count}
                                </p>
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Student Always-Visible Monthly Leave Quota Card (Gambar 5) */}
            {!reviewer && !monitor && (
                <Card className="p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <p className="text-base-content/60 text-[11px] font-semibold tracking-wider uppercase">
                                Kuota Izin Bulan Ini
                            </p>
                            <p className="mt-0.5 text-sm font-bold">
                                Terpakai {usedMonthDays} / 6 hari{' '}
                                <span className="text-base-content/60 font-normal">
                                    · Sisa {remainingMonthDays} hari
                                </span>
                            </p>
                        </div>
                        <span
                            className={`rounded-full border px-3 py-1 text-xs font-semibold ${quotaPillClass(usedMonthDays)}`}
                        >
                            {usedMonthDays >= 6
                                ? 'Kuota Penuh (6/6)'
                                : `${usedMonthDays} / 6 hari terpakai`}
                        </span>
                    </div>
                    <div className="bg-base-200 mt-2.5 h-2 w-full overflow-hidden rounded-full">
                        <div
                            className={`h-full rounded-full transition-all ${
                                usedMonthDays >= 6
                                    ? 'bg-rose-500'
                                    : usedMonthDays >= 4
                                      ? 'bg-amber-500'
                                      : 'bg-primary'
                            }`}
                            style={{
                                width: `${Math.min(100, Math.round((usedMonthDays / 6) * 100))}%`,
                            }}
                        />
                    </div>
                </Card>
            )}

            {/* Student Top Action / Create Section (Gambar 15) */}
            {!reviewer && !monitor && (
                <>
                    {!canSubmit ? (
                        <Card className="p-5">
                            <p className="text-muted text-sm">
                                Perizinan hanya tersedia bagi mahasiswa binaan
                                yang berstatus penghuni aktif.
                            </p>
                        </Card>
                    ) : pending && activeLeave ? (
                        <Card
                            className={`space-y-4 border-2 p-4 sm:p-5 ${
                                activeLeave.status === 'sedang_izin'
                                    ? 'border-amber-300 bg-amber-50/40'
                                    : activeLeave.status === 'sudah_sampai'
                                      ? 'border-sky-300 bg-sky-50/40'
                                      : 'border-base-300'
                            }`}
                        >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-amber-800 uppercase">
                                            Izin Sedang Berjalan
                                        </span>
                                        <Badge
                                            color={
                                                usedMonthDays >= 6
                                                    ? 'red'
                                                    : 'blue'
                                            }
                                        >
                                            Kuota bulan ini: {usedMonthDays} / 6
                                            hari
                                        </Badge>
                                    </div>
                                    <h2 className="text-base font-bold sm:text-lg">
                                        {leaveTypeUpper(activeLeave.jenis)}
                                    </h2>
                                    <p className="text-base-content/70 text-xs">
                                        {formatDateLong(
                                            activeLeave.tanggal_mulai,
                                        )}{' '}
                                        –{' '}
                                        {formatDateLong(
                                            activeLeave.tanggal_kembali,
                                        )}{' '}
                                        (
                                        {countDaysInclusive(
                                            activeLeave.tanggal_mulai,
                                            activeLeave.tanggal_kembali,
                                        )}{' '}
                                        hari)
                                        {activeLeave.tujuan_alamat
                                            ? ` · Tujuan: ${activeLeave.tujuan_alamat}`
                                            : ''}
                                    </p>
                                </div>
                                <span
                                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusPillSoft(activeLeave.status)}`}
                                >
                                    {statuses[activeLeave.status] ??
                                        activeLeave.status}
                                </span>
                            </div>

                            {/* Clear 3-step Flow Indicator */}
                            {activeLeave.jenis !== 'sakit' && (
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                    <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs">
                                        <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                                        <div>
                                            <p className="font-semibold text-emerald-900">
                                                1. Pengajuan Aktif
                                            </p>
                                            <p className="text-[11px] text-emerald-800/80">
                                                Otomatis masuk rekap absensi
                                            </p>
                                        </div>
                                    </div>

                                    <div
                                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                                            activeLeave.sampai_foto_path
                                                ? 'border-emerald-200 bg-emerald-50/70'
                                                : 'border-amber-300 bg-amber-100/70'
                                        }`}
                                    >
                                        {activeLeave.sampai_foto_path ? (
                                            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                                        ) : (
                                            <Clock className="size-4 shrink-0 text-amber-700" />
                                        )}
                                        <div>
                                            <p className="font-semibold">
                                                2. Bukti Sampai Tujuan
                                            </p>
                                            <p className="text-[11px] opacity-80">
                                                {activeLeave.sampai_foto_path
                                                    ? 'Sudah diunggah'
                                                    : 'Wajib diunggah saat tiba'}
                                            </p>
                                        </div>
                                    </div>

                                    <div
                                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                                            activeLeave.kembali_foto_path
                                                ? 'border-emerald-200 bg-emerald-50/70'
                                                : activeLeave.status ===
                                                    'sudah_sampai'
                                                  ? 'border-sky-300 bg-sky-100/70'
                                                  : 'border-base-300 bg-base-200/50 opacity-70'
                                        }`}
                                    >
                                        {activeLeave.kembali_foto_path ? (
                                            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                                        ) : (
                                            <Clock className="size-4 shrink-0" />
                                        )}
                                        <div>
                                            <p className="font-semibold">
                                                3. Bukti Sudah di Asrama
                                            </p>
                                            <p className="text-[11px] opacity-80">
                                                {activeLeave.kembali_foto_path
                                                    ? 'Selesai'
                                                    : activeLeave.status ===
                                                        'sudah_sampai'
                                                      ? 'Unggah saat tiba di asrama'
                                                      : 'Menunggu langkah 2'}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Actionable Prompt CTA (Gambar 15) */}
                            {activeLeave.jenis !== 'sakit' &&
                                (activeLeave.status === 'sedang_izin' ||
                                    activeLeave.status === 'sudah_sampai') && (
                                    <div className="bg-base-100 border-base-200 flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="flex items-start gap-2.5 text-xs">
                                            <AlertTriangle
                                                className={`mt-0.5 size-4 shrink-0 ${
                                                    activeLeave.status ===
                                                    'sedang_izin'
                                                        ? 'text-amber-600'
                                                        : 'text-sky-600'
                                                }`}
                                            />
                                            <div className="space-y-0.5">
                                                <p className="font-semibold">
                                                    {activeLeave.status ===
                                                    'sedang_izin'
                                                        ? 'Tindakan Diperlukan: Upload Foto Bukti Sampai di Tujuan'
                                                        : 'Langkah Terakhir: Upload Foto Bukti Sudah di Asrama'}
                                                </p>
                                                <p className="text-base-content/65">
                                                    {activeLeave.status ===
                                                    'sedang_izin'
                                                        ? 'Setelah sampai di tempat tujuan, segera unggah foto bukti kedatangan agar perizinan tercatat lengkap.'
                                                        : 'Saat sudah kembali ke asrama, unggah foto bukti kembali untuk menyelesaikan perizinan ini.'}
                                                </p>
                                            </div>
                                        </div>
                                        <Button
                                            type="button"
                                            onClick={() => open(activeLeave)}
                                            className="w-full shrink-0 gap-1.5 sm:w-auto"
                                        >
                                            <Camera className="size-4" />
                                            {activeLeave.status ===
                                            'sedang_izin'
                                                ? 'Upload Bukti Sampai'
                                                : 'Upload Bukti Kembali'}
                                            <ArrowRight className="size-4" />
                                        </Button>
                                    </div>
                                )}
                        </Card>
                    ) : (
                        <Card className="p-4 sm:p-5">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0 space-y-1.5">
                                    <h2 className="text-base-content text-sm font-semibold sm:text-base">
                                        Pengajuan Izin Keluar / Pulang
                                    </h2>
                                    <p className="text-base-content/65 text-xs">
                                        Ajukan izin pulang kampung atau
                                        kegiatan. Izin aktif otomatis tercatat
                                        di rekap absensi sehingga tidak dianggap
                                        Alfa.
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2 text-xs">
                                        <Badge
                                            color={
                                                usedMonthDays >= 6
                                                    ? 'red'
                                                    : 'blue'
                                            }
                                        >
                                            Kuota bulan ini terpakai:{' '}
                                            {usedMonthDays} / 6 hari
                                        </Badge>
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    onClick={() => setCreateOpen(true)}
                                    className="w-full shrink-0 gap-1.5 sm:w-auto"
                                >
                                    <Plus
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                    Ajukan izin baru
                                </Button>
                            </div>

                            {/* Create Leave Modal — ONLY Pulang Kampung & Kegiatan (Gambar 12: NO Sakit!) */}
                            <Modal
                                open={createOpen}
                                onClose={() => {
                                    if (!form.processing) {
                                        setCreateOpen(false);
                                        form.clearErrors();
                                    }
                                }}
                                title="Ajukan Izin Baru"
                                width="max-w-2xl"
                            >
                                <div className="space-y-4">
                                    <div className="border-base-300 bg-base-200/50 space-y-2 rounded-xl border p-3.5">
                                        <p className="text-muted text-xs leading-relaxed">
                                            Izin pulang kampung dan kegiatan
                                            maksimal 6 hari per bulan. Tanggal
                                            mulai dan kembali ikut dihitung.
                                            Izin lintas bulan memakai kuota
                                            masing-masing bulan. Setelah izin
                                            dikirim, jangan lupa unggah foto{' '}
                                            <strong>
                                                Bukti Sampai di Tujuan
                                            </strong>{' '}
                                            dan{' '}
                                            <strong>
                                                Bukti Sudah di Asrama
                                            </strong>
                                            .
                                        </p>
                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            <Badge
                                                color={
                                                    usedMonthDays >= 6
                                                        ? 'red'
                                                        : 'blue'
                                                }
                                            >
                                                Kuota bulan ini terpakai:{' '}
                                                {usedMonthDays} / 6 hari
                                            </Badge>
                                        </div>
                                    </div>

                                    <form
                                        key={createFormKey}
                                        onSubmit={submit}
                                        className="grid gap-4 md:grid-cols-2"
                                    >
                                        <FormField label="Jenis izin">
                                            <select
                                                className={inputClass}
                                                value={form.data.jenis}
                                                onChange={(event) =>
                                                    form.setData(
                                                        'jenis',
                                                        event.target.value,
                                                    )
                                                }
                                            >
                                                <option value="pulkam">
                                                    Pulang kampung
                                                </option>
                                                <option value="kegiatan">
                                                    Kegiatan
                                                </option>
                                            </select>
                                        </FormField>
                                        <FormField label="Tujuan / alamat (opsional)">
                                            <input
                                                maxLength={255}
                                                placeholder="Contoh: Bukittinggi / Rumah orang tua"
                                                className={inputClass}
                                                value={form.data.tujuan_alamat}
                                                onChange={(event) =>
                                                    form.setData(
                                                        'tujuan_alamat',
                                                        event.target.value,
                                                    )
                                                }
                                            />
                                        </FormField>
                                        <FormField label="Tanggal mulai izin (H+1 meninggalkan asrama)">
                                            <input
                                                required
                                                type="date"
                                                min={todayIso}
                                                className={inputClass}
                                                value={form.data.tanggal_mulai}
                                                onChange={(event) =>
                                                    form.setData(
                                                        'tanggal_mulai',
                                                        event.target.value,
                                                    )
                                                }
                                            />
                                        </FormField>
                                        <FormField label="Tanggal kembali (Hari H balik ke asrama)">
                                            <input
                                                required
                                                type="date"
                                                min={
                                                    form.data.tanggal_mulai ||
                                                    todayIso
                                                }
                                                className={inputClass}
                                                value={
                                                    form.data.tanggal_kembali
                                                }
                                                onChange={(event) =>
                                                    form.setData(
                                                        'tanggal_kembali',
                                                        event.target.value,
                                                    )
                                                }
                                            />
                                        </FormField>
                                        <FormField label="Alasan">
                                            <textarea
                                                required
                                                rows={3}
                                                maxLength={2000}
                                                placeholder="Tuliskan alasan pulang kampung atau detail kegiatan..."
                                                className={inputClass}
                                                value={form.data.alasan}
                                                onChange={(event) =>
                                                    form.setData(
                                                        'alasan',
                                                        event.target.value,
                                                    )
                                                }
                                            />
                                        </FormField>
                                        <div className="space-y-4">
                                            <FormField label="Dokumen pendukung (opsional)">
                                                <input
                                                    type="file"
                                                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                                                    className={inputClass}
                                                    onChange={(event) =>
                                                        form.setData(
                                                            'dokumen',
                                                            event.target
                                                                .files?.[0] ??
                                                                null,
                                                        )
                                                    }
                                                />
                                                <p className="text-muted mt-1 text-xs">
                                                    PDF atau foto, maksimal 5
                                                    MB.
                                                </p>
                                            </FormField>
                                            <FormField label="Kontak darurat (opsional)">
                                                <input
                                                    maxLength={50}
                                                    placeholder="No. HP orang tua / keluarga"
                                                    className={inputClass}
                                                    value={
                                                        form.data.kontak_darurat
                                                    }
                                                    onChange={(event) =>
                                                        form.setData(
                                                            'kontak_darurat',
                                                            event.target.value,
                                                        )
                                                    }
                                                />
                                            </FormField>
                                        </div>
                                        <div className="space-y-3 md:col-span-2">
                                            {Object.values(form.errors).map(
                                                (message) => (
                                                    <p
                                                        key={message}
                                                        role="alert"
                                                        className="text-error text-sm"
                                                    >
                                                        {message}
                                                    </p>
                                                ),
                                            )}
                                            <div className="border-base-200 flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    disabled={form.processing}
                                                    onClick={() => {
                                                        setCreateOpen(false);
                                                        form.clearErrors();
                                                    }}
                                                >
                                                    Batal
                                                </Button>
                                                <Button
                                                    type="submit"
                                                    disabled={form.processing}
                                                >
                                                    {form.processing
                                                        ? 'Mengirim…'
                                                        : 'Kirim pengajuan'}
                                                </Button>
                                            </div>
                                        </div>
                                    </form>
                                </div>
                            </Modal>
                        </Card>
                    )}
                </>
            )}

            {/* Mobile-Friendly Perizinan Card List (Gambar 2, 5, 15) */}
            <div className="space-y-3 md:hidden">
                <Card className="p-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="relative">
                            <Search className="text-base-content/40 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                            <input
                                type="search"
                                placeholder={
                                    reviewer || monitor
                                        ? 'Cari nama, kamar, tujuan...'
                                        : 'Cari tujuan, alasan...'
                                }
                                className={`${inputClass} pl-9`}
                                value={mobileSearch}
                                onChange={(e) =>
                                    setMobileSearch(e.target.value)
                                }
                            />
                        </div>
                        <select
                            className={inputClass}
                            value={mobileStatus}
                            onChange={(e) => setMobileStatus(e.target.value)}
                        >
                            <option value="">Semua Status</option>
                            {Object.entries(statuses).map(([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </div>
                </Card>

                {filteredLeaves.length === 0 ? (
                    <Card className="text-base-content/60 p-6 text-center text-sm">
                        Belum ada data perizinan.
                    </Card>
                ) : (
                    filteredLeaves.map((row) => {
                        const days = countDaysInclusive(
                            row.tanggal_mulai,
                            row.tanggal_kembali,
                        );
                        const rowQuota =
                            typeof row.kuota_terpakai_bulan_ini === 'number'
                                ? row.kuota_terpakai_bulan_ini
                                : usedMonthDays;
                        const needsProof =
                            !reviewer &&
                            !monitor &&
                            row.jenis !== 'sakit' &&
                            (row.status === 'sedang_izin' ||
                                row.status === 'sudah_sampai');
                        return (
                            <Card key={row.id} className="space-y-3 p-4">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        {(reviewer || monitor) && (
                                            <div className="mb-1 flex flex-wrap items-center gap-1.5">
                                                <p className="text-sm font-bold">
                                                    {row.mahasiswa?.user
                                                        ?.nama ?? '—'}
                                                </p>
                                                {row.kamar_nomor && (
                                                    <span className="border-base-300 bg-base-200/70 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold">
                                                        Kamar {row.kamar_nomor}
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                        <p
                                            className={
                                                reviewer || monitor
                                                    ? 'text-base-content/75 text-xs font-semibold'
                                                    : 'text-sm font-bold'
                                            }
                                        >
                                            {leaveTypeUpper(row.jenis)}
                                            {(reviewer || monitor) &&
                                            row.gedung?.nama_gedung
                                                ? ` · ${formatBuildingLabel(row.gedung)}`
                                                : ''}
                                        </p>
                                        <p className="text-base-content/65 mt-0.5 flex items-center gap-1 text-xs">
                                            <Calendar className="size-3.5 shrink-0" />
                                            {formatDateLong(row.tanggal_mulai)}{' '}
                                            –{' '}
                                            {formatDateLong(
                                                row.tanggal_kembali,
                                            )}{' '}
                                            ({days} hari)
                                        </p>
                                    </div>
                                    <span
                                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusPillSoft(row.status)}`}
                                    >
                                        {statuses[row.status] ?? row.status}
                                    </span>
                                </div>

                                {(row.tujuan_alamat || row.alasan) && (
                                    <div className="text-base-content/75 space-y-0.5 text-xs">
                                        {row.tujuan_alamat && (
                                            <p className="flex items-center gap-1">
                                                <MapPin className="size-3.5 shrink-0 opacity-60" />
                                                <span className="truncate">
                                                    {row.tujuan_alamat}
                                                </span>
                                            </p>
                                        )}
                                        <p className="line-clamp-2 opacity-80">
                                            {row.alasan}
                                        </p>
                                    </div>
                                )}

                                <div className="flex flex-wrap gap-1.5 text-[11px]">
                                    <span
                                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${quotaPillClass(rowQuota)}`}
                                    >
                                        Kuota bulan ini: {rowQuota} / 6 hari
                                    </span>
                                    {row.jenis !== 'sakit' &&
                                        row.status !== 'dibatalkan' && (
                                            <>
                                                <span
                                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${
                                                        row.sampai_foto_path
                                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                                            : 'border-amber-200 bg-amber-50 text-amber-700'
                                                    }`}
                                                >
                                                    {row.sampai_foto_path
                                                        ? '✓ Bukti Sampai'
                                                        : '• Belum Bukti Sampai'}
                                                </span>
                                                <span
                                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${
                                                        row.kembali_foto_path
                                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                                            : 'border-slate-200 bg-slate-100 text-slate-600'
                                                    }`}
                                                >
                                                    {row.kembali_foto_path
                                                        ? '✓ Bukti Kembali'
                                                        : '• Belum Bukti Kembali'}
                                                </span>
                                            </>
                                        )}
                                </div>

                                <button
                                    type="button"
                                    onClick={() => open(row)}
                                    className={`btn btn-sm w-full gap-1.5 ${
                                        needsProof
                                            ? 'btn-primary'
                                            : 'btn-outline'
                                    }`}
                                >
                                    {needsProof ? (
                                        <>
                                            <Camera className="size-4" />
                                            {row.status === 'sedang_izin'
                                                ? 'Upload Bukti Sampai'
                                                : 'Upload Bukti Kembali'}
                                        </>
                                    ) : (
                                        <>
                                            <Eye className="size-4" />
                                            Lihat Detail Perizinan
                                        </>
                                    )}
                                </button>
                            </Card>
                        );
                    })
                )}
            </div>

            {/* Desktop DataTable */}
            <Card className="hidden md:block">
                <DataTable
                    data={desktopLeaves}
                    searchKeys={[
                        'alasan',
                        'tujuan_alamat',
                        'kamar_nomor',
                        'mahasiswa_nim',
                        'mahasiswa.user.nama',
                    ]}
                    columns={[
                        ...(reviewer || monitor
                            ? [
                                  {
                                      key: 'nama',
                                      label: 'Mahasiswa',
                                      render: (row: Leave) => (
                                          <div>
                                              <p className="font-semibold">
                                                  {row.mahasiswa?.user?.nama ??
                                                      '—'}
                                              </p>
                                              <p className="text-muted text-xs">
                                                  {[
                                                      row.kamar_nomor
                                                          ? `Kamar ${row.kamar_nomor}`
                                                          : null,
                                                      row.gedung?.nama_gedung
                                                          ? formatBuildingLabel(
                                                                row.gedung,
                                                            )
                                                          : null,
                                                  ]
                                                      .filter(Boolean)
                                                      .join(' · ') || '—'}
                                              </p>
                                          </div>
                                      ),
                                  },
                              ]
                            : []),
                        {
                            key: 'jenis',
                            label: 'Jenis',
                            filter: {
                                type: 'select',
                                options: [
                                    {
                                        value: 'pulkam',
                                        label: 'Pulang kampung',
                                    },
                                    { value: 'kegiatan', label: 'Kegiatan' },
                                    ...(reviewer || monitor
                                        ? [{ value: 'sakit', label: 'Sakit' }]
                                        : []),
                                ],
                            },
                            render: (row) => (
                                <div>
                                    <p className="font-medium">
                                        {leaveTypeLabel(row.jenis)}
                                    </p>
                                    {row.tujuan_alamat && (
                                        <p className="text-muted max-w-[180px] truncate text-xs">
                                            {row.tujuan_alamat}
                                        </p>
                                    )}
                                </div>
                            ),
                        },
                        {
                            key: 'tanggal_mulai',
                            label: 'Periode Izin',
                            render: (row) => (
                                <div className="text-xs">
                                    <p className="font-medium">
                                        {row.tanggal_mulai.slice(0, 10)} s.d.{' '}
                                        {row.tanggal_kembali.slice(0, 10)}
                                    </p>
                                    <p className="text-muted">
                                        {countDaysInclusive(
                                            row.tanggal_mulai,
                                            row.tanggal_kembali,
                                        )}{' '}
                                        hari
                                    </p>
                                </div>
                            ),
                        },
                        {
                            key: 'kuota_terpakai_bulan_ini',
                            label: 'Kuota Bulan Ini',
                            value: (row) =>
                                typeof row.kuota_terpakai_bulan_ini === 'number'
                                    ? row.kuota_terpakai_bulan_ini
                                    : usedMonthDays,
                            render: (row) => {
                                const q =
                                    typeof row.kuota_terpakai_bulan_ini ===
                                    'number'
                                        ? row.kuota_terpakai_bulan_ini
                                        : usedMonthDays;
                                return (
                                    <span
                                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${quotaPillClass(q)}`}
                                    >
                                        {q} / 6 hari
                                    </span>
                                );
                            },
                        },
                        ...(reviewer || monitor
                            ? [
                                  {
                                      key: 'bukti',
                                      label: 'Bukti Foto',
                                      render: (row: Leave) =>
                                          row.jenis === 'sakit' ||
                                          row.status === 'dibatalkan' ? (
                                              <span className="text-muted text-xs">
                                                  —
                                              </span>
                                          ) : (
                                              <div className="flex flex-wrap gap-1 text-[11px]">
                                                  <span
                                                      className={`rounded-full border px-2 py-0.5 font-medium ${
                                                          row.sampai_foto_path
                                                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                                              : 'border-amber-200 bg-amber-50 text-amber-700'
                                                      }`}
                                                  >
                                                      {row.sampai_foto_path
                                                          ? '✓ Sampai'
                                                          : '• Sampai'}
                                                  </span>
                                                  <span
                                                      className={`rounded-full border px-2 py-0.5 font-medium ${
                                                          row.kembali_foto_path
                                                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                                              : 'border-slate-200 bg-slate-100 text-slate-600'
                                                      }`}
                                                  >
                                                      {row.kembali_foto_path
                                                          ? '✓ Kembali'
                                                          : '• Kembali'}
                                                  </span>
                                              </div>
                                          ),
                                  },
                              ]
                            : []),
                        {
                            key: 'status',
                            label: 'Status',
                            filter: {
                                type: 'select',
                                options: Object.entries(statuses).map(
                                    ([value, label]) => ({ value, label }),
                                ),
                            },
                            render: (row) => (
                                <StatusBadge
                                    status={row.status}
                                    label={statuses[row.status]}
                                />
                            ),
                        },
                        {
                            key: 'actions',
                            label: 'Aksi',
                            action: true,
                            render: (row) => (
                                <RowActions onDetail={() => open(row)} />
                            ),
                        },
                    ]}
                />
            </Card>

            {/* SIMBIMA-Style Detail Perizinan Drawer (Gambar 13 & 14) */}
            <Drawer
                open={!!selected}
                onClose={close}
                title="Detail Perizinan"
                width="w-full max-w-xl"
            >
                {selected && (
                    <div className="space-y-4 pb-6">
                        {/* Hidden File Inputs shared for Gallery & Camera */}
                        <input
                            ref={galleryInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                                void handlePickProofFile(
                                    e.target.files?.[0] ?? null,
                                );
                                e.target.value = '';
                            }}
                        />
                        <input
                            ref={cameraInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                                void handlePickProofFile(
                                    e.target.files?.[0] ?? null,
                                );
                                e.target.value = '';
                            }}
                        />

                        {/* Facilitator / Monitor Student Summary Card (Gambar 2) */}
                        {(reviewer || monitor) && (
                            <div className="border-base-200 bg-base-100 rounded-2xl border p-4 shadow-xs">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="flex items-start gap-2.5">
                                        <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-xl">
                                            <UserIcon className="size-4" />
                                        </span>
                                        <div>
                                            <p className="text-base-content/50 text-[11px] font-semibold tracking-wider uppercase">
                                                DATA MAHASISWA
                                            </p>
                                            <h3 className="text-sm font-bold">
                                                {selected.mahasiswa?.user
                                                    ?.nama ?? '—'}
                                            </h3>
                                            <p className="text-base-content/65 text-xs">
                                                {[
                                                    selected.mahasiswa_nim ??
                                                        selected.mahasiswa?.user
                                                            ?.nim_nip,
                                                    selected.kamar_nomor
                                                        ? `Kamar ${selected.kamar_nomor}`
                                                        : null,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ') || '—'}
                                            </p>
                                        </div>
                                    </div>
                                    <span
                                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${quotaPillClass(
                                            typeof selected.kuota_terpakai_bulan_ini ===
                                                'number'
                                                ? selected.kuota_terpakai_bulan_ini
                                                : 0,
                                        )}`}
                                    >
                                        Kuota bulan ini:{' '}
                                        {selected.kuota_terpakai_bulan_ini ?? 0}{' '}
                                        / 6 hari
                                    </span>
                                </div>

                                <div className="border-base-200 mt-3 grid grid-cols-1 gap-2 border-t pt-3 text-xs sm:grid-cols-2">
                                    <div className="flex items-center gap-1.5">
                                        <Building2 className="text-base-content/50 size-3.5 shrink-0" />
                                        <span className="truncate font-medium">
                                            {selected.gedung?.nama_gedung
                                                ? formatBuildingLabel(
                                                      selected.gedung,
                                                  )
                                                : '—'}
                                        </span>
                                    </div>
                                    {(selected.mahasiswa_no_hp ||
                                        selected.mahasiswa?.user?.no_hp) && (
                                        <a
                                            href={`tel:${selected.mahasiswa_no_hp || selected.mahasiswa?.user?.no_hp}`}
                                            className="text-primary inline-flex items-center gap-1.5 font-medium underline"
                                        >
                                            <Phone className="size-3.5 shrink-0" />
                                            {selected.mahasiswa_no_hp ||
                                                selected.mahasiswa?.user?.no_hp}
                                        </a>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* CARD 1: INFO PENGAJUAN (Gambar 14 exact structure) */}
                        <div className="border-base-200 bg-base-100 divide-base-200/80 divide-y rounded-2xl border shadow-xs">
                            <div className="p-4">
                                <p className="text-base-content/50 text-[11px] font-semibold tracking-wider uppercase">
                                    INFO PENGAJUAN
                                </p>
                                <div className="mt-1.5 flex items-center justify-between gap-2">
                                    <h3 className="text-base font-bold tracking-tight">
                                        {leaveTypeUpper(selected.jenis)}
                                    </h3>
                                    <span
                                        className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${statusPillSoft(selected.status)}`}
                                    >
                                        {statuses[selected.status] ??
                                            selected.status}
                                    </span>
                                </div>
                            </div>

                            <div className="p-4">
                                <p className="text-base-content/50 text-[11px] font-semibold tracking-wider uppercase">
                                    PERIODE
                                </p>
                                <p className="mt-1 text-sm font-semibold">
                                    {formatDateLong(selected.tanggal_mulai)} -{' '}
                                    {formatDateLong(selected.tanggal_kembali)}{' '}
                                    <span className="text-base-content/55 font-normal">
                                        (
                                        {countDaysInclusive(
                                            selected.tanggal_mulai,
                                            selected.tanggal_kembali,
                                        )}{' '}
                                        hari)
                                    </span>
                                </p>
                            </div>

                            {selected.tujuan_alamat && (
                                <div className="p-4">
                                    <p className="text-base-content/50 text-[11px] font-semibold tracking-wider uppercase">
                                        TUJUAN
                                    </p>
                                    <p className="mt-1 text-sm">
                                        {selected.tujuan_alamat}
                                    </p>
                                </div>
                            )}

                            <div className="p-4">
                                <p className="text-base-content/50 text-[11px] font-semibold tracking-wider uppercase">
                                    ALASAN
                                </p>
                                <p className="mt-1 text-sm whitespace-pre-line">
                                    {selected.alasan}
                                </p>
                                {selected.kontak_darurat && (
                                    <p className="text-base-content/65 mt-2 text-xs">
                                        Kontak darurat:{' '}
                                        <strong>
                                            {selected.kontak_darurat}
                                        </strong>
                                    </p>
                                )}
                                {selected.dokumen_path && (
                                    <a
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-primary mt-2 inline-flex items-center gap-1 text-xs font-semibold underline"
                                        href={evidence.url({
                                            perizinan: selected.id,
                                            kind: 'dokumen',
                                        })}
                                    >
                                        <ExternalLink className="size-3.5" />
                                        Buka dokumen pendukung
                                    </a>
                                )}
                            </div>
                        </div>

                        {/* CARD 2: PESAN FASILITATOR (Gambar 14 exact structure) */}
                        <div className="border-base-200 bg-base-100 rounded-2xl border p-4 shadow-xs">
                            <p className="text-base-content/50 text-[11px] font-semibold tracking-wider uppercase">
                                PESAN FASILITATOR
                            </p>
                            <div className="border-base-200 mt-2.5 border-t pt-3 text-sm">
                                {selected.catatan_verifikasi ? (
                                    <p className="whitespace-pre-line">
                                        {selected.catatan_verifikasi}
                                    </p>
                                ) : (
                                    <p className="text-base-content/45 italic">
                                        Belum ada pesan dari fasilitator.
                                    </p>
                                )}
                                <p className="text-base-content/55 mt-2 text-xs">
                                    -{' '}
                                    {selected.facilitator_name ||
                                        selected.penyetuju?.nama ||
                                        'Fasilitator Gedung'}
                                </p>
                            </div>
                        </div>

                        {/* SECTION 3: BUKTI FOTO (Gambar 14 exact structure) */}
                        {selected.jenis !== 'sakit' && (
                            <div className="space-y-3.5">
                                <p className="text-base-content/55 px-1 text-[11px] font-semibold tracking-wider uppercase">
                                    BUKTI FOTO
                                </p>

                                {/* Sub-card A: Bukti Sampai di Tujuan */}
                                <div className="border-base-200 bg-base-100 overflow-hidden rounded-2xl border shadow-xs">
                                    <div className="border-base-200 flex items-center justify-between gap-2 border-b px-4 py-3">
                                        <div className="flex items-center gap-2.5">
                                            <span className="flex size-7 items-center justify-center rounded-lg bg-sky-500 text-white">
                                                <ArrowRight className="size-4" />
                                            </span>
                                            <span className="text-sm font-bold">
                                                Bukti Sampai di Tujuan
                                            </span>
                                        </div>
                                        {selected.sampai_foto_path && (
                                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                                Sudah Diunggah
                                            </span>
                                        )}
                                    </div>

                                    <div className="p-4">
                                        {selected.sampai_foto_path ? (
                                            <div className="space-y-2.5">
                                                <a
                                                    href={evidence.url({
                                                        perizinan: selected.id,
                                                        kind: 'sampai',
                                                    })}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="block overflow-hidden rounded-xl border"
                                                >
                                                    <img
                                                        className="bg-base-200/40 max-h-64 w-full object-contain"
                                                        src={evidence.url({
                                                            perizinan:
                                                                selected.id,
                                                            kind: 'sampai',
                                                        })}
                                                        alt="Bukti sampai di tujuan"
                                                    />
                                                </a>
                                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                                    <span className="text-base-content/65">
                                                        Diunggah:{' '}
                                                        {formatDateTime(
                                                            selected.sampai_pada,
                                                        )}
                                                    </span>
                                                    {selected.sampai_latitude &&
                                                        selected.sampai_longitude && (
                                                            <a
                                                                className="text-primary inline-flex items-center gap-1 font-semibold underline"
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                href={`https://www.google.com/maps/search/?api=1&query=${selected.sampai_latitude},${selected.sampai_longitude}`}
                                                            >
                                                                <MapPin className="size-3.5" />
                                                                Lihat lokasi
                                                            </a>
                                                        )}
                                                </div>
                                            </div>
                                        ) : canUploadArrival ? (
                                            <div className="space-y-3">
                                                <div
                                                    onDragOver={(e) => {
                                                        e.preventDefault();
                                                        setDragActive('sampai');
                                                    }}
                                                    onDragLeave={() =>
                                                        setDragActive(null)
                                                    }
                                                    onDrop={(e) =>
                                                        handleDropProof(
                                                            e,
                                                            'sampai',
                                                        )
                                                    }
                                                    className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${
                                                        dragActive === 'sampai'
                                                            ? 'border-primary bg-primary/5'
                                                            : 'border-base-300 bg-base-200/20'
                                                    }`}
                                                >
                                                    {proofPreviewUrl ? (
                                                        <div className="space-y-3">
                                                            <img
                                                                src={
                                                                    proofPreviewUrl
                                                                }
                                                                alt="Pratinjau bukti sampai"
                                                                className="mx-auto max-h-52 rounded-xl border object-contain"
                                                            />
                                                            <div className="flex flex-wrap justify-center gap-2">
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-outline btn-xs"
                                                                    onClick={() =>
                                                                        galleryInputRef.current?.click()
                                                                    }
                                                                >
                                                                    Ganti dari
                                                                    Galeri
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-outline btn-xs"
                                                                    onClick={() =>
                                                                        cameraInputRef.current?.click()
                                                                    }
                                                                >
                                                                    Ambil Ulang
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="flex flex-col items-center gap-3 py-2">
                                                            <div className="border-base-200 bg-base-100 text-base-content/50 flex size-11 items-center justify-center rounded-full border shadow-2xs">
                                                                <Upload className="size-5" />
                                                            </div>
                                                            <p className="text-base-content/75 text-xs font-semibold">
                                                                Klik tombol di
                                                                bawah atau seret
                                                                foto ke sini
                                                            </p>
                                                            <div className="flex flex-wrap justify-center gap-2">
                                                                <button
                                                                    type="button"
                                                                    disabled={
                                                                        compressingProof
                                                                    }
                                                                    onClick={() =>
                                                                        galleryInputRef.current?.click()
                                                                    }
                                                                    className="btn btn-outline btn-sm border-base-300 bg-base-100 gap-1.5 font-medium"
                                                                >
                                                                    <ImageIcon className="size-3.5" />
                                                                    Dari Galeri
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={
                                                                        compressingProof
                                                                    }
                                                                    onClick={() =>
                                                                        cameraInputRef.current?.click()
                                                                    }
                                                                    className="btn btn-outline btn-sm border-base-300 bg-base-100 gap-1.5 font-medium"
                                                                >
                                                                    <Camera className="size-3.5" />
                                                                    Ambil Foto
                                                                </button>
                                                            </div>
                                                            <p className="text-base-content/50 text-[11px]">
                                                                {compressingProof
                                                                    ? 'Mengoptimalkan foto…'
                                                                    : 'JPG, PNG, WebP — maks. 5 MB (otomatis dikompres)'}
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>

                                                {locationError && (
                                                    <p
                                                        role="alert"
                                                        className="text-error text-xs font-medium"
                                                    >
                                                        {locationError}
                                                    </p>
                                                )}
                                                {Object.values(
                                                    evidenceForm.errors,
                                                ).map((error) => (
                                                    <p
                                                        key={error}
                                                        className="text-error text-xs font-medium"
                                                    >
                                                        {error}
                                                    </p>
                                                ))}

                                                {evidenceForm.data.foto && (
                                                    <Button
                                                        type="button"
                                                        disabled={
                                                            locating ||
                                                            compressingProof ||
                                                            evidenceForm.processing
                                                        }
                                                        onClick={() =>
                                                            sendProof('sampai')
                                                        }
                                                        className="w-full gap-2"
                                                    >
                                                        {locating ||
                                                        evidenceForm.processing ? (
                                                            <Loader2 className="size-4 animate-spin" />
                                                        ) : (
                                                            <Upload className="size-4" />
                                                        )}
                                                        {locating
                                                            ? 'Mengambil Lokasi GPS…'
                                                            : evidenceForm.processing
                                                              ? 'Mengunggah Bukti…'
                                                              : 'Unggah Bukti Sampai & Lokasi'}
                                                    </Button>
                                                )}
                                            </div>
                                        ) : (
                                            <p className="text-base-content/55 text-xs">
                                                Belum ada bukti sampai di tujuan
                                                yang diunggah.
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {/* Sub-card B: Bukti Sudah di Asrama (Gambar 14 locked/unlocked card) */}
                                <div className="border-base-200 bg-base-100 overflow-hidden rounded-2xl border shadow-xs">
                                    <div className="border-base-200 flex items-start justify-between gap-2 border-b px-4 py-3">
                                        <div className="flex items-start gap-2.5">
                                            <span
                                                className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg text-white ${
                                                    selected.sampai_foto_path
                                                        ? 'bg-sky-500'
                                                        : 'bg-sky-300'
                                                }`}
                                            >
                                                <ArrowLeft className="size-4" />
                                            </span>
                                            <div>
                                                <p
                                                    className={`text-sm font-bold ${
                                                        selected.sampai_foto_path
                                                            ? ''
                                                            : 'text-base-content/60'
                                                    }`}
                                                >
                                                    Bukti Sudah di Asrama
                                                </p>
                                                {!selected.sampai_foto_path &&
                                                    !reviewer &&
                                                    !monitor && (
                                                        <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-amber-600">
                                                            <AlertTriangle className="size-3.5 shrink-0" />
                                                            Upload foto bukti
                                                            tiba di tujuan
                                                            terlebih dahulu.
                                                        </p>
                                                    )}
                                            </div>
                                        </div>
                                        {selected.kembali_foto_path && (
                                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                                Selesai
                                            </span>
                                        )}
                                    </div>

                                    <div className="p-4">
                                        {selected.kembali_foto_path ? (
                                            <div className="space-y-2.5">
                                                <a
                                                    href={evidence.url({
                                                        perizinan: selected.id,
                                                        kind: 'kembali',
                                                    })}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="block overflow-hidden rounded-xl border"
                                                >
                                                    <img
                                                        className="bg-base-200/40 max-h-64 w-full object-contain"
                                                        src={evidence.url({
                                                            perizinan:
                                                                selected.id,
                                                            kind: 'kembali',
                                                        })}
                                                        alt="Bukti sudah kembali di asrama"
                                                    />
                                                </a>
                                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                                    <span className="text-base-content/65">
                                                        Diunggah:{' '}
                                                        {formatDateTime(
                                                            selected.kembali_pada,
                                                        )}
                                                    </span>
                                                    {selected.kembali_latitude &&
                                                        selected.kembali_longitude && (
                                                            <a
                                                                className="text-primary inline-flex items-center gap-1 font-semibold underline"
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                href={`https://www.google.com/maps/search/?api=1&query=${selected.kembali_latitude},${selected.kembali_longitude}`}
                                                            >
                                                                <MapPin className="size-3.5" />
                                                                Lihat lokasi
                                                            </a>
                                                        )}
                                                </div>
                                            </div>
                                        ) : canUploadReturn ? (
                                            <div className="space-y-3">
                                                <div
                                                    onDragOver={(e) => {
                                                        e.preventDefault();
                                                        setDragActive(
                                                            'kembali',
                                                        );
                                                    }}
                                                    onDragLeave={() =>
                                                        setDragActive(null)
                                                    }
                                                    onDrop={(e) =>
                                                        handleDropProof(
                                                            e,
                                                            'kembali',
                                                        )
                                                    }
                                                    className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${
                                                        dragActive === 'kembali'
                                                            ? 'border-primary bg-primary/5'
                                                            : 'border-base-300 bg-base-200/20'
                                                    }`}
                                                >
                                                    {proofPreviewUrl ? (
                                                        <div className="space-y-3">
                                                            <img
                                                                src={
                                                                    proofPreviewUrl
                                                                }
                                                                alt="Pratinjau bukti kembali"
                                                                className="mx-auto max-h-52 rounded-xl border object-contain"
                                                            />
                                                            <div className="flex flex-wrap justify-center gap-2">
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-outline btn-xs"
                                                                    onClick={() =>
                                                                        galleryInputRef.current?.click()
                                                                    }
                                                                >
                                                                    Ganti dari
                                                                    Galeri
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-outline btn-xs"
                                                                    onClick={() =>
                                                                        cameraInputRef.current?.click()
                                                                    }
                                                                >
                                                                    Ambil Ulang
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="flex flex-col items-center gap-3 py-2">
                                                            <div className="border-base-200 bg-base-100 text-base-content/50 flex size-11 items-center justify-center rounded-full border shadow-2xs">
                                                                <Upload className="size-5" />
                                                            </div>
                                                            <p className="text-base-content/75 text-xs font-semibold">
                                                                Klik tombol di
                                                                bawah atau seret
                                                                foto ke sini
                                                            </p>
                                                            <div className="flex flex-wrap justify-center gap-2">
                                                                <button
                                                                    type="button"
                                                                    disabled={
                                                                        compressingProof
                                                                    }
                                                                    onClick={() =>
                                                                        galleryInputRef.current?.click()
                                                                    }
                                                                    className="btn btn-outline btn-sm border-base-300 bg-base-100 gap-1.5 font-medium"
                                                                >
                                                                    <ImageIcon className="size-3.5" />
                                                                    Dari Galeri
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={
                                                                        compressingProof
                                                                    }
                                                                    onClick={() =>
                                                                        cameraInputRef.current?.click()
                                                                    }
                                                                    className="btn btn-outline btn-sm border-base-300 bg-base-100 gap-1.5 font-medium"
                                                                >
                                                                    <Camera className="size-3.5" />
                                                                    Ambil Foto
                                                                </button>
                                                            </div>
                                                            <p className="text-base-content/50 text-[11px]">
                                                                {compressingProof
                                                                    ? 'Mengoptimalkan foto…'
                                                                    : 'JPG, PNG, WebP — maks. 5 MB (otomatis dikompres)'}
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>

                                                {locationError && (
                                                    <p
                                                        role="alert"
                                                        className="text-error text-xs font-medium"
                                                    >
                                                        {locationError}
                                                    </p>
                                                )}
                                                {Object.values(
                                                    evidenceForm.errors,
                                                ).map((error) => (
                                                    <p
                                                        key={error}
                                                        className="text-error text-xs font-medium"
                                                    >
                                                        {error}
                                                    </p>
                                                ))}

                                                {evidenceForm.data.foto && (
                                                    <Button
                                                        type="button"
                                                        disabled={
                                                            locating ||
                                                            compressingProof ||
                                                            evidenceForm.processing
                                                        }
                                                        onClick={() =>
                                                            sendProof('kembali')
                                                        }
                                                        className="w-full gap-2"
                                                    >
                                                        {locating ||
                                                        evidenceForm.processing ? (
                                                            <Loader2 className="size-4 animate-spin" />
                                                        ) : (
                                                            <Upload className="size-4" />
                                                        )}
                                                        {locating
                                                            ? 'Mengambil Lokasi GPS…'
                                                            : evidenceForm.processing
                                                              ? 'Mengunggah Bukti…'
                                                              : 'Unggah Bukti Sudah di Asrama'}
                                                    </Button>
                                                )}
                                            </div>
                                        ) : !reviewer &&
                                          !monitor &&
                                          selected.status === 'sedang_izin' ? (
                                            /* Locked Dropzone matching Gambar 14 */
                                            <div className="border-base-200 bg-base-200/20 pointer-events-none rounded-2xl border-2 border-dashed p-5 text-center opacity-50 select-none">
                                                <div className="flex flex-col items-center gap-3 py-2">
                                                    <div className="border-base-200 bg-base-100 text-base-content/40 flex size-11 items-center justify-center rounded-full border">
                                                        <Upload className="size-5" />
                                                    </div>
                                                    <p className="text-base-content/60 text-xs font-semibold">
                                                        Klik tombol di bawah
                                                        atau seret foto ke sini
                                                    </p>
                                                    <div className="flex flex-wrap justify-center gap-2">
                                                        <span className="btn btn-outline btn-sm border-base-300 bg-base-100 pointer-events-none">
                                                            Dari Galeri
                                                        </span>
                                                        <span className="btn btn-outline btn-sm border-base-300 bg-base-100 pointer-events-none">
                                                            Ambil Foto
                                                        </span>
                                                    </div>
                                                    <p className="text-base-content/45 text-[11px]">
                                                        JPG, PNG, WebP — maks. 5
                                                        MB
                                                    </p>
                                                </div>
                                            </div>
                                        ) : (
                                            <p className="text-base-content/55 text-xs">
                                                Belum ada bukti kembali ke
                                                asrama yang diunggah.
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Student Cancel Leave Action (Gambar 1: allowed while status is sedang_izin & before arrival proof) */}
                        {canCancelSelected && (
                            <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="space-y-0.5">
                                        <p className="text-xs font-bold text-rose-800">
                                            Batalkan Pengajuan Izin
                                        </p>
                                        <p className="text-xs text-rose-700/85">
                                            Jika batal berangkat, batalkan izin
                                            ini agar kuota izin bulan ini
                                            kembali utuh.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={
                                            cancelForm.processing ||
                                            locating ||
                                            evidenceForm.processing
                                        }
                                        onClick={() => setCancelConfirm(true)}
                                        className="btn btn-outline btn-error btn-sm w-full shrink-0 gap-1.5 sm:w-auto"
                                    >
                                        <Ban className="size-3.5" />
                                        Batalkan Pengajuan Izin
                                    </button>
                                </div>
                                {Object.entries(cancelForm.errors).map(
                                    ([key, error]) => (
                                        <p
                                            key={key}
                                            role="alert"
                                            className="text-error mt-2 text-xs font-medium"
                                        >
                                            {String(error)}
                                        </p>
                                    ),
                                )}
                            </div>
                        )}

                        {/* Facilitator Decision Actions (for any pending verification items) */}
                        {reviewer && selected.status === 'diajukan' && (
                            <div className="border-base-200 bg-base-100 space-y-3 rounded-2xl border p-4">
                                <FormField label="Pesan / Catatan Fasilitator (wajib jika ditolak)">
                                    <textarea
                                        rows={3}
                                        className={inputClass}
                                        value={approval.data.catatan_verifikasi}
                                        onChange={(event) =>
                                            approval.setData(
                                                'catatan_verifikasi',
                                                event.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                                {Object.values(approval.errors).map((error) => (
                                    <p
                                        key={error}
                                        className="text-error text-sm"
                                    >
                                        {error}
                                    </p>
                                ))}
                                <div className="flex gap-2">
                                    <Button
                                        type="button"
                                        disabled={approval.processing}
                                        onClick={() => setApproveConfirm(true)}
                                    >
                                        Setujui
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        disabled={approval.processing}
                                        onClick={() => setRejectConfirm(true)}
                                    >
                                        Tolak
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </Drawer>

            {cancelConfirm && (
                <ConfirmDialog
                    open={cancelConfirm}
                    title="Batalkan Pengajuan Izin"
                    message="Yakin ingin membatalkan pengajuan izin ini? Status akan berubah menjadi Dibatalkan dan kuota izin bulan ini akan dikembalikan."
                    confirmLabel={
                        cancelForm.processing
                            ? 'Membatalkan...'
                            : 'Ya, Batalkan Izin'
                    }
                    loading={cancelForm.processing}
                    onConfirm={handleCancelLeave}
                    onClose={() =>
                        !cancelForm.processing && setCancelConfirm(false)
                    }
                />
            )}
            {approveConfirm && (
                <ConfirmDialog
                    open={approveConfirm}
                    title="Setujui Pengajuan Izin"
                    message={`Setujui pengajuan izin ${selected?.mahasiswa?.user?.nama ?? 'mahasiswa ini'}?`}
                    confirmLabel={
                        approval.processing ? 'Memproses...' : 'Ya, Setujui'
                    }
                    loading={approval.processing}
                    onConfirm={() => decide('disetujui')}
                    onClose={() =>
                        !approval.processing && setApproveConfirm(false)
                    }
                />
            )}
            {rejectConfirm && (
                <ConfirmDialog
                    open={rejectConfirm}
                    title="Tolak Pengajuan Izin"
                    message={`Tolak pengajuan izin ${selected?.mahasiswa?.user?.nama ?? 'mahasiswa ini'}? Pastikan alasan penolakan sudah diisi.`}
                    confirmLabel={
                        approval.processing ? 'Memproses...' : 'Ya, Tolak'
                    }
                    loading={approval.processing}
                    onConfirm={() => decide('ditolak')}
                    onClose={() =>
                        !approval.processing && setRejectConfirm(false)
                    }
                />
            )}
        </div>
    );
}
