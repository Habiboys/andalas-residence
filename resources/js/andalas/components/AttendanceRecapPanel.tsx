import { useCallback, useEffect, useState } from 'react';
import { router, useForm } from '@inertiajs/react';
import {
    Calendar,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Eye,
    FileSpreadsheet,
    Pencil,
    ShieldAlert,
    Sparkles,
    Users,
} from 'lucide-react';
import { Badge, Button, Card, FormField, inputClass, Modal } from './ui';
import { formatBuildingLabel } from '../lib/format';
import { AttendanceSpreadsheetModal } from './AttendanceSpreadsheetModal';
import {
    show as recapShow,
    exportMethod as recapExport,
} from '@/routes/andalas/absensi/rekap';
import { correct as nonMuslimCorrect } from '@/routes/andalas/absensi/non-muslim';
import { agama as updateBinaanAgama } from '@/routes/andalas/absensi/binaan';

export type ReligionOption = { value: string; label: string };

export const RELIGION_OPTIONS: ReligionOption[] = [
    { value: 'islam', label: 'Islam' },
    { value: 'kristen', label: 'Kristen Protestan' },
    { value: 'katolik', label: 'Katolik' },
    { value: 'hindu', label: 'Hindu' },
    { value: 'buddha', label: 'Buddha' },
    { value: 'konghucu', label: 'Konghucu' },
];

export type MuslimDayMeta = {
    day: number;
    date: string;
    has_session: boolean;
    session_titles: string[];
    present_count: number;
};

export type MuslimRecapRow = {
    no: number;
    mahasiswa_id: string;
    nim: string;
    nama: string;
    agama: string;
    agama_label: string;
    floor: string;
    room: string;
    days: Record<number, string>;
    hadir: number;
    alfa: number;
    sakit: number;
    pulkam: number;
    izin: number;
    pulkam_izin: number;
    total_session_days: number;
    status_key: 'reward' | 'bebas_iqob' | 'dapat_iqob' | 'belum_ada_sesi';
    status_label: string;
    badge_color: 'green' | 'blue' | 'red' | 'gray';
    manual_status_key?: string | null;
    auto_status_key?: string;
    auto_status_label?: string;
};

export type NonMuslimWeekendMeta = {
    week_number: number;
    saturday: string;
    sunday: string;
    label: string;
    is_open_now: boolean;
    is_elapsed: boolean;
};

export type NonMuslimWeekCell = {
    week_number: number;
    weekend_saturday: string;
    weekend_sunday: string;
    label: string;
    code: string;
    attendance_id: string | null;
    worship_date: string | null;
    worship_time: string | null;
    ringkasan_ibadah: string | null;
    selfie_url: string | null;
    submitted_at: string | null;
    corrected_at: string | null;
    correction_reason: string | null;
};

export type NonMuslimRecapRow = {
    no: number;
    mahasiswa_id: string;
    nim: string;
    nama: string;
    agama: string;
    agama_label: string;
    floor: string;
    room: string;
    weeks: NonMuslimWeekCell[];
    hadir: number;
    alfa: number;
    total_evaluated_weeks: number;
    status_key: 'bebas_iqob' | 'dapat_iqob' | 'belum_ada_sesi';
    status_label: string;
    badge_color: 'blue' | 'red' | 'gray';
    manual_status_key?: string | null;
    auto_status_key?: string;
    auto_status_label?: string;
};

export type NonMuslimSubmission = {
    id: string;
    mahasiswa_id: string;
    nama: string;
    nim: string;
    agama_label: string;
    room: string;
    weekend_saturday: string;
    weekend_sunday: string;
    worship_date: string;
    worship_time: string | null;
    ringkasan_ibadah: string | null;
    selfie_url: string | null;
    submitted_at: string | null;
    is_present: boolean;
    corrected_at: string | null;
    correction_reason: string | null;
};

export type BinaanRosterRow = {
    mahasiswa_id: string;
    nim: string;
    nama: string;
    floor: string;
    room: string;
    agama: string;
    agama_label: string;
    is_non_muslim: boolean;
};

export type BuildingRecapPayload = {
    month: string;
    year: number;
    month_number: number;
    month_label: string;
    days_in_month: number;
    gedung: { id: string; kode_gedung: string; nama_gedung: string } | null;
    muslim: {
        days: MuslimDayMeta[];
        total_session_days: number;
        summary: {
            total_students: number;
            reward_count: number;
            bebas_iqob_count: number;
            dapat_iqob_count: number;
            belum_ada_sesi_count: number;
        };
        rows: MuslimRecapRow[];
    };
    non_muslim: {
        weekend_window: {
            is_open: boolean;
            today_date: string;
            current_week_start?: string | null;
            current_saturday: string | null;
            current_sunday: string | null;
            next_saturday: string;
            next_sunday: string;
        } | null;
        weekends: NonMuslimWeekendMeta[];
        summary: {
            total_students: number;
            bebas_iqob_count: number;
            dapat_iqob_count: number;
            belum_ada_sesi_count: number;
        };
        rows: NonMuslimRecapRow[];
        submissions: NonMuslimSubmission[];
    };
    binaan_roster: BinaanRosterRow[];
};

export function codeChipClass(code: string): string {
    switch (code) {
        case 'H':
            return 'bg-success/15 text-success border border-success/30 font-semibold';
        case 'A':
            return 'bg-error/15 text-error border border-error/30 font-semibold';
        case 'S':
            return 'bg-warning/20 text-warning-content border border-warning/40 font-semibold';
        case 'P':
            return 'bg-info/15 text-info border border-info/30 font-semibold';
        case 'I':
            return 'bg-primary/15 text-primary border border-primary/30 font-semibold';
        case 'OPEN':
            return 'bg-base-200 text-base-content/60 border border-dashed border-base-300';
        default:
            return 'text-base-content/30';
    }
}

export function statusPillClass(statusKey: string): string {
    if (statusKey === 'dapat_iqob') {
        return 'inline-flex items-center gap-1 rounded-full border border-error/40 bg-error/15 px-2.5 py-0.5 text-xs font-semibold text-error whitespace-nowrap';
    }
    if (statusKey === 'reward') {
        return 'inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/15 px-2.5 py-0.5 text-xs font-semibold text-success whitespace-nowrap';
    }
    if (statusKey === 'bebas_iqob') {
        return 'inline-flex items-center gap-1 rounded-full border border-info/40 bg-info/15 px-2.5 py-0.5 text-xs font-semibold text-info whitespace-nowrap';
    }

    return 'inline-flex items-center gap-1 rounded-full border border-base-300 bg-base-200 px-2.5 py-0.5 text-xs font-medium text-base-content/60 whitespace-nowrap';
}

function formatDateId(iso?: string | null): string {
    if (!iso) return '—';
    const d = new Date(iso.length === 10 ? `${iso}T00:00:00+07:00` : iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('id-ID', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

type Props = {
    mode: 'muslim' | 'non_muslim';
    initialRecap?: BuildingRecapPayload | null;
    gedung?: { id: string; nama_gedung: string }[];
    assignedBuilding?: { id: string; nama_gedung: string } | null;
    role?: string;
    canManage?: boolean;
};

export default function AttendanceRecapPanel({
    mode,
    initialRecap = null,
    gedung = [],
    assignedBuilding = null,
    role,
    canManage = false,
}: Props) {
    const isFacilitator = role === 'fasilitator';
    const defaultMonth =
        initialRecap?.month ?? new Date().toISOString().slice(0, 7);
    const defaultBuildingId =
        assignedBuilding?.id ??
        initialRecap?.gedung?.id ??
        gedung[0]?.id ??
        '';

    const [month, setMonth] = useState(defaultMonth);
    const [buildingId, setBuildingId] = useState(defaultBuildingId);
    const [recap, setRecap] = useState<BuildingRecapPayload | null>(
        initialRecap,
    );
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [rosterModalOpen, setRosterModalOpen] = useState(false);
    const [spreadsheetOpen, setSpreadsheetOpen] = useState(false);
    const [religionBusyId, setReligionBusyId] = useState<string | null>(null);
    const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
    const [detailCell, setDetailCell] = useState<{
        student: NonMuslimRecapRow;
        week: NonMuslimWeekCell;
    } | null>(null);
    const [correcting, setCorrecting] = useState<{
        student: NonMuslimRecapRow;
        week: NonMuslimWeekCell;
    } | null>(null);

    const correctionForm = useForm({
        mahasiswa_id: '',
        weekend_sunday: '',
        is_present: true,
        reason: '',
    });

    const loadRecap = useCallback(
        async (targetMonth: string, targetBuilding: string) => {
            setLoading(true);
            setError('');
            try {
                const query: Record<string, string> = { month: targetMonth };
                if (targetBuilding) {
                    query.gedung_id = targetBuilding;
                }
                const response = await fetch(recapShow.url({ query }), {
                    headers: { Accept: 'application/json' },
                });
                if (!response.ok) {
                    throw new Error('Gagal memuat rekap absensi bulanan.');
                }
                const data = (await response.json()) as BuildingRecapPayload;
                setRecap(data);
            } catch (err) {
                setError(
                    err instanceof Error
                        ? err.message
                        : 'Gagal memuat rekap bulanan.',
                );
            } finally {
                setLoading(false);
            }
        },
        [],
    );

    useEffect(() => {
        if (
            !initialRecap ||
            month !== initialRecap.month ||
            (buildingId && buildingId !== initialRecap.gedung?.id)
        ) {
            void loadRecap(month, buildingId);
        }
    }, [month, buildingId, initialRecap, loadRecap]);

    function handleReligionChange(studentId: string, nextAgama: string) {
        setReligionBusyId(studentId);
        router.patch(
            updateBinaanAgama.url({ student: studentId }),
            { agama: nextAgama },
            {
                preserveScroll: true,
                onSuccess: () => {
                    void loadRecap(month, buildingId);
                },
                onFinish: () => setReligionBusyId(null),
            },
        );
    }

    function openCorrection(
        student: NonMuslimRecapRow,
        week: NonMuslimWeekCell,
    ) {
        setCorrecting({ student, week });
        correctionForm.setData({
            mahasiswa_id: student.mahasiswa_id,
            weekend_sunday: week.weekend_sunday,
            is_present: week.code !== 'H',
            reason: '',
        });
        correctionForm.clearErrors();
    }

    const exportUrl = buildingId
        ? recapExport.url({ query: { month, gedung_id: buildingId } })
        : recapExport.url({ query: { month } });

    const muslimRows = (recap?.muslim.rows ?? []).filter((row) => {
        const matchQuery =
            !search.trim() ||
            row.nama.toLowerCase().includes(search.toLowerCase()) ||
            row.nim.toLowerCase().includes(search.toLowerCase()) ||
            row.room.toLowerCase().includes(search.toLowerCase());
        const matchStatus = !statusFilter || row.status_key === statusFilter;
        return matchQuery && matchStatus;
    });

    const nonMuslimRows = (recap?.non_muslim.rows ?? []).filter((row) => {
        const matchQuery =
            !search.trim() ||
            row.nama.toLowerCase().includes(search.toLowerCase()) ||
            row.nim.toLowerCase().includes(search.toLowerCase()) ||
            row.agama_label.toLowerCase().includes(search.toLowerCase());
        const matchStatus = !statusFilter || row.status_key === statusFilter;
        return matchQuery && matchStatus;
    });

    const weekendWindow = recap?.non_muslim.weekend_window;

    return (
        <div className="space-y-4">
            <Card className="p-3.5 sm:p-4">
                <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        <FormField label="Bulan Rekap">
                            <input
                                type="month"
                                className={inputClass}
                                value={month}
                                onChange={(e) => setMonth(e.target.value)}
                            />
                        </FormField>
                        {!isFacilitator && gedung.length > 0 && (
                            <FormField label="Gedung Asrama">
                                <select
                                    className={inputClass}
                                    value={buildingId}
                                    onChange={(e) =>
                                        setBuildingId(e.target.value)
                                    }
                                >
                                    {gedung.map((item) => (
                                        <option key={item.id} value={item.id}>
                                            {formatBuildingLabel(item)}
                                        </option>
                                    ))}
                                </select>
                            </FormField>
                        )}
                        <FormField label="Cari Mahasiswa">
                            <input
                                type="search"
                                placeholder="Nama atau kamar..."
                                className={inputClass}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </FormField>
                        <FormField label="Filter Status">
                            <select
                                className={inputClass}
                                value={statusFilter}
                                onChange={(e) =>
                                    setStatusFilter(e.target.value)
                                }
                            >
                                <option value="">Semua Status</option>
                                {mode === 'muslim' && (
                                    <option value="reward">
                                        Reward (Full Hadir)
                                    </option>
                                )}
                                <option value="bebas_iqob">Bebas Iqob</option>
                                <option value="dapat_iqob">
                                    Menerima Iqob
                                </option>
                                <option value="belum_ada_sesi">
                                    Belum Ada Rekap
                                </option>
                            </select>
                        </FormField>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                        {canManage && (
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setRosterModalOpen(true)}
                                className="flex-1 gap-1.5 sm:flex-none"
                            >
                                <Users className="size-4" />
                                Atur Agama ({recap?.binaan_roster.length ?? 0})
                            </Button>
                        )}
                        {recap?.gedung && (
                            <Button
                                type="button"
                                variant="primary"
                                onClick={() => setSpreadsheetOpen(true)}
                                className="flex-1 gap-1.5 sm:flex-none"
                            >
                                <FileSpreadsheet className="size-4" />
                                Kelola Rekap
                            </Button>
                        )}
                    </div>
                </div>
                {loading && (
                    <p className="text-base-content/60 mt-3 text-xs">
                        Memuat data rekap {month}…
                    </p>
                )}
                {error && (
                    <p role="alert" className="text-error mt-3 text-sm">
                        {error}
                    </p>
                )}
            </Card>

            {mode === 'muslim' && recap && (
                <>
                    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
                        <Card className="p-3.5 sm:p-4">
                            <p className="text-base-content/60 text-xs font-medium">
                                Total Binaan Muslim
                            </p>
                            <p className="mt-1 text-2xl font-bold">
                                {recap.muslim.summary.total_students}
                            </p>
                            <p className="text-base-content/60 mt-0.5 text-[11px]">
                                {recap.muslim.total_session_days} hari sesi
                            </p>
                        </Card>
                        <Card className="border-success/30 bg-success/5 p-3.5 sm:p-4">
                            <div className="text-success flex items-center gap-1.5 text-xs font-semibold">
                                <Sparkles className="size-3.5 shrink-0" />
                                <span>Reward (Full)</span>
                            </div>
                            <p className="text-success mt-1 text-2xl font-bold">
                                {recap.muslim.summary.reward_count}
                            </p>
                            <p className="text-base-content/60 mt-0.5 text-[11px]">
                                Hadir penuh sebulan
                            </p>
                        </Card>
                        <Card className="border-info/30 bg-info/5 p-3.5 sm:p-4">
                            <div className="text-info flex items-center gap-1.5 text-xs font-semibold">
                                <CheckCircle2 className="size-3.5 shrink-0" />
                                <span>Bebas Iqob</span>
                            </div>
                            <p className="text-info mt-1 text-2xl font-bold">
                                {recap.muslim.summary.bebas_iqob_count}
                            </p>
                            <p className="text-base-content/60 mt-0.5 text-[11px]">
                                Alfa 0–6 hari
                            </p>
                        </Card>
                        <Card className="border-error/40 bg-error/5 p-3.5 sm:p-4">
                            <div className="text-error flex items-center gap-1.5 text-xs font-semibold">
                                <ShieldAlert className="size-3.5 shrink-0" />
                                <span>Menerima Iqob</span>
                            </div>
                            <p className="text-error mt-1 text-2xl font-bold">
                                {recap.muslim.summary.dapat_iqob_count}
                            </p>
                            <p className="text-base-content/60 mt-0.5 text-[11px]">
                                Alfa &gt; 6 hari
                            </p>
                        </Card>
                    </div>

                    <Card className="overflow-hidden">
                        <div className="border-base-200 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-xs">
                            <p className="font-semibold">
                                Rekap Harian Muslim —{' '}
                                {formatBuildingLabel(recap.gedung)} (
                                {recap.month_label})
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="bg-success/15 text-success rounded px-1.5 py-0.5 font-semibold">
                                    H = Hadir
                                </span>
                                <span className="bg-error/15 text-error rounded px-1.5 py-0.5 font-semibold">
                                    A = Alfa
                                </span>
                                <span className="bg-warning/20 text-warning-content rounded px-1.5 py-0.5 font-semibold">
                                    S = Sakit
                                </span>
                                <span className="bg-info/15 text-info rounded px-1.5 py-0.5 font-semibold">
                                    P = Pulkam
                                </span>
                                <span className="bg-primary/15 text-primary rounded px-1.5 py-0.5 font-semibold">
                                    I = Izin
                                </span>
                            </div>
                        </div>

                        {/* Mobile-Friendly Resident Recap Cards (Gambar 6) */}
                        <div className="divide-base-200 divide-y md:hidden">
                            {muslimRows.length === 0 ? (
                                <p className="text-base-content/60 px-4 py-8 text-center text-sm">
                                    Belum ada data mahasiswa binaan Muslim untuk
                                    filter ini.
                                </p>
                            ) : (
                                muslimRows.map((row) => {
                                    const expanded = Boolean(
                                        expandedIds[row.mahasiswa_id],
                                    );
                                    const activeDays = recap.muslim.days.filter(
                                        (d) =>
                                            d.has_session ||
                                            Boolean(row.days[d.day]),
                                    );
                                    return (
                                        <div
                                            key={row.mahasiswa_id}
                                            className={`space-y-3 p-3.5 ${
                                                row.status_key === 'dapat_iqob'
                                                    ? 'bg-error/5'
                                                    : row.status_key ===
                                                        'reward'
                                                      ? 'bg-success/5'
                                                      : ''
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="text-sm font-semibold">
                                                        {row.no}. {row.nama}
                                                    </p>
                                                    <p className="text-base-content/60 text-xs">
                                                        Kamar {row.room}
                                                    </p>
                                                </div>
                                                <span
                                                    className={statusPillClass(
                                                        row.status_key,
                                                    )}
                                                >
                                                    {row.status_label}
                                                </span>
                                            </div>

                                            <div className="grid grid-cols-4 gap-1.5 text-center">
                                                <div className="border-success/30 bg-success/10 rounded-lg border px-2 py-1.5">
                                                    <p className="text-success text-[10px] font-medium">
                                                        Hadir
                                                    </p>
                                                    <p className="text-success text-sm font-bold">
                                                        {row.hadir}
                                                    </p>
                                                </div>
                                                <div className="border-error/30 bg-error/10 rounded-lg border px-2 py-1.5">
                                                    <p className="text-error text-[10px] font-medium">
                                                        Alfa
                                                    </p>
                                                    <p className="text-error text-sm font-bold">
                                                        {row.alfa}
                                                    </p>
                                                </div>
                                                <div className="border-warning/30 bg-warning/10 rounded-lg border px-2 py-1.5">
                                                    <p className="text-warning-content text-[10px] font-medium">
                                                        Sakit
                                                    </p>
                                                    <p className="text-sm font-bold">
                                                        {row.sakit}
                                                    </p>
                                                </div>
                                                <div className="border-info/30 bg-info/10 rounded-lg border px-2 py-1.5">
                                                    <p className="text-info text-[10px] font-medium">
                                                        P / I
                                                    </p>
                                                    <p className="text-info text-sm font-bold">
                                                        {row.pulkam_izin}
                                                    </p>
                                                </div>
                                            </div>

                                            {activeDays.length > 0 && (
                                                <div>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setExpandedIds(
                                                                (prev) => ({
                                                                    ...prev,
                                                                    [row.mahasiswa_id]:
                                                                        !prev[
                                                                            row
                                                                                .mahasiswa_id
                                                                        ],
                                                                }),
                                                            )
                                                        }
                                                        className="text-primary inline-flex items-center gap-1 text-xs font-medium"
                                                    >
                                                        {expanded ? (
                                                            <>
                                                                <ChevronUp className="size-3.5" />
                                                                Sembunyikan
                                                                rincian harian
                                                            </>
                                                        ) : (
                                                            <>
                                                                <ChevronDown className="size-3.5" />
                                                                Lihat rincian
                                                                harian (
                                                                {
                                                                    activeDays.length
                                                                }{' '}
                                                                tgl)
                                                            </>
                                                        )}
                                                    </button>
                                                    {expanded && (
                                                        <div className="mt-2 grid grid-cols-6 gap-1.5">
                                                            {activeDays.map(
                                                                (dayMeta) => {
                                                                    const code =
                                                                        row
                                                                            .days[
                                                                            dayMeta
                                                                                .day
                                                                        ] ?? '';
                                                                    return (
                                                                        <div
                                                                            key={
                                                                                dayMeta.day
                                                                            }
                                                                            className={`flex flex-col items-center rounded-lg px-1 py-1 text-center ${
                                                                                code
                                                                                    ? codeChipClass(
                                                                                          code,
                                                                                      )
                                                                                    : 'border-base-200 bg-base-200/40 text-base-content/40 border'
                                                                            }`}
                                                                        >
                                                                            <span className="text-[10px] opacity-75">
                                                                                Tgl{' '}
                                                                                {
                                                                                    dayMeta.day
                                                                                }
                                                                            </span>
                                                                            <span className="text-xs font-bold">
                                                                                {code ===
                                                                                'OPEN'
                                                                                    ? '•'
                                                                                    : code ||
                                                                                      '—'}
                                                                            </span>
                                                                        </div>
                                                                    );
                                                                },
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Desktop Full 1-31 Spreadsheet Matrix */}
                        <div className="hidden overflow-x-auto md:block">
                            <table className="table-xs table w-full">
                                <thead>
                                    <tr className="bg-base-200/70">
                                        <th className="bg-base-200 sticky left-0 z-10 w-10 text-center">
                                            No
                                        </th>
                                        <th className="bg-base-200 sticky left-10 z-10 min-w-44">
                                            Nama Lengkap
                                        </th>
                                        {recap.muslim.days.map((dayMeta) => (
                                            <th
                                                key={dayMeta.day}
                                                title={
                                                    dayMeta.session_titles
                                                        .length > 0
                                                        ? `${dayMeta.date}: ${dayMeta.session_titles.join(', ')}`
                                                        : dayMeta.date
                                                }
                                                className={`w-8 text-center ${
                                                    dayMeta.has_session
                                                        ? 'text-base-content font-bold'
                                                        : 'text-base-content/40 font-normal'
                                                }`}
                                            >
                                                {dayMeta.day}
                                            </th>
                                        ))}
                                        <th className="text-center">Hadir</th>
                                        <th className="text-center">Alfa</th>
                                        <th className="text-center">Sakit</th>
                                        <th className="text-center">
                                            Pulkam &amp; Izin
                                        </th>
                                        <th className="min-w-32 text-center">
                                            Status
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {muslimRows.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={
                                                    recap.days_in_month + 7
                                                }
                                                className="text-base-content/60 py-8 text-center text-sm"
                                            >
                                                Belum ada data mahasiswa binaan
                                                Muslim untuk filter ini.
                                            </td>
                                        </tr>
                                    ) : (
                                        muslimRows.map((row) => (
                                            <tr
                                                key={row.mahasiswa_id}
                                                className={
                                                    row.status_key ===
                                                    'dapat_iqob'
                                                        ? 'bg-error/5'
                                                        : row.status_key ===
                                                            'reward'
                                                          ? 'bg-success/5'
                                                          : ''
                                                }
                                            >
                                                <td className="bg-base-100 sticky left-0 text-center font-medium">
                                                    {row.no}
                                                </td>
                                                <td className="bg-base-100 sticky left-10">
                                                    <div className="font-medium whitespace-nowrap">
                                                        {row.nama}
                                                    </div>
                                                    <div className="text-base-content/60 text-[11px] whitespace-nowrap">
                                                        {row.nim} · Kamar{' '}
                                                        {row.room}
                                                    </div>
                                                </td>
                                                {recap.muslim.days.map(
                                                    (dayMeta) => {
                                                        const code =
                                                            row.days[
                                                                dayMeta.day
                                                            ] ?? '';
                                                        return (
                                                            <td
                                                                key={
                                                                    dayMeta.day
                                                                }
                                                                className="p-1 text-center"
                                                            >
                                                                {code ? (
                                                                    <span
                                                                        className={`inline-flex size-6 items-center justify-center rounded text-[11px] ${codeChipClass(code)}`}
                                                                        title={`${dayMeta.date}: ${code}`}
                                                                    >
                                                                        {code ===
                                                                        'OPEN'
                                                                            ? '•'
                                                                            : code}
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-base-content/20">
                                                                        ·
                                                                    </span>
                                                                )}
                                                            </td>
                                                        );
                                                    },
                                                )}
                                                <td className="text-success text-center font-semibold">
                                                    {row.hadir}
                                                </td>
                                                <td className="text-error text-center font-semibold">
                                                    {row.alfa}
                                                </td>
                                                <td className="text-center font-medium">
                                                    {row.sakit}
                                                </td>
                                                <td className="text-info text-center font-medium">
                                                    {row.pulkam_izin}
                                                </td>
                                                <td className="text-center">
                                                    <span
                                                        className={statusPillClass(
                                                            row.status_key,
                                                        )}
                                                    >
                                                        {row.status_label}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                                {muslimRows.length > 0 && (
                                    <tfoot>
                                        <tr className="bg-base-200/80 font-semibold">
                                            <td
                                                colSpan={2}
                                                className="bg-base-200 sticky left-0"
                                            >
                                                Jumlah Hadir Perhari
                                            </td>
                                            {recap.muslim.days.map(
                                                (dayMeta) => (
                                                    <td
                                                        key={dayMeta.day}
                                                        className="text-center"
                                                    >
                                                        {dayMeta.has_session
                                                            ? dayMeta.present_count
                                                            : ''}
                                                    </td>
                                                ),
                                            )}
                                            <td colSpan={5} />
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    </Card>
                </>
            )}

            {mode === 'non_muslim' && recap && (
                <>
                    {weekendWindow && (
                        <div
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm ${
                                weekendWindow.is_open
                                    ? 'border-success/40 bg-success/10'
                                    : 'border-info/30 bg-info/5'
                            }`}
                        >
                            <div className="flex items-start gap-2.5">
                                <Calendar
                                    className={`mt-0.5 size-5 shrink-0 ${
                                        weekendWindow.is_open
                                            ? 'text-success'
                                            : 'text-info'
                                    }`}
                                />
                                <div>
                                    <p className="font-semibold">
                                        Absensi Ibadah Non-Muslim Terbuka Setiap
                                        Hari (Rekap 1x per Minggu)
                                    </p>
                                    <p className="text-base-content/70 mt-0.5 text-xs">
                                        Periode minggu aktif:{' '}
                                        {formatDateId(
                                            weekendWindow.current_week_start ??
                                                weekendWindow.current_saturday,
                                        )}{' '}
                                        s.d.{' '}
                                        {formatDateId(
                                            weekendWindow.current_sunday,
                                        )}
                                        . Mahasiswa dapat mengirim bukti selfie
                                        &amp; ringkasan ibadah pada hari apa
                                        saja dalam minggu berjalan (1x per
                                        minggu); jika tidak mengirim hingga
                                        Minggu 23:59 WIB otomatis tercatat Alfa.
                                    </p>
                                </div>
                            </div>
                            <Badge color="green">
                                Terbuka Setiap Hari (1x/Minggu)
                            </Badge>
                        </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-3">
                        <Card className="p-4">
                            <p className="text-base-content/60 text-xs font-medium">
                                Total Binaan Non-Muslim
                            </p>
                            <p className="mt-1 text-2xl font-bold">
                                {recap.non_muslim.summary.total_students}
                            </p>
                            <p className="text-base-content/60 mt-0.5 text-xs">
                                {recap.non_muslim.weekends.length} minggu pada{' '}
                                {recap.month_label}
                            </p>
                        </Card>
                        <Card className="border-info/30 bg-info/5 p-4">
                            <div className="text-info flex items-center gap-1.5 text-xs font-semibold">
                                <CheckCircle2 className="size-4" />
                                Bebas Iqob (Alfa ≤ 1)
                            </div>
                            <p className="text-info mt-1 text-2xl font-bold">
                                {recap.non_muslim.summary.bebas_iqob_count}
                            </p>
                        </Card>
                        <Card className="border-error/40 bg-error/5 p-4">
                            <div className="text-error flex items-center gap-1.5 text-xs font-semibold">
                                <ShieldAlert className="size-4" />
                                Menerima Iqob (Alfa &gt; 1)
                            </div>
                            <p className="text-error mt-1 text-2xl font-bold">
                                {recap.non_muslim.summary.dapat_iqob_count}
                            </p>
                        </Card>
                    </div>

                    <Card className="overflow-hidden">
                        <div className="border-base-200 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-xs">
                            <p className="font-semibold">
                                Rekap Bulanan Non-Muslim —{' '}
                                {formatBuildingLabel(recap.gedung)} (
                                {recap.month_label})
                            </p>
                            <p className="text-base-content/60">
                                Ketuk minggu untuk melihat bukti selfie,
                                ringkasan ibadah, atau koreksi manual.
                            </p>
                        </div>

                        {/* Mobile Non-Muslim Recap Cards */}
                        <div className="divide-base-200 divide-y md:hidden">
                            {nonMuslimRows.length === 0 ? (
                                <p className="text-base-content/60 px-4 py-8 text-center text-sm">
                                    Belum ada mahasiswa binaan Non-Muslim
                                    terdata di gedung ini.
                                </p>
                            ) : (
                                nonMuslimRows.map((row) => (
                                    <div
                                        key={row.mahasiswa_id}
                                        className={`space-y-2.5 p-3.5 ${
                                            row.status_key === 'dapat_iqob'
                                                ? 'bg-error/5'
                                                : ''
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold">
                                                    {row.no}. {row.nama}
                                                </p>
                                                <p className="text-base-content/60 text-xs">
                                                    {row.agama_label} · Kamar{' '}
                                                    {row.room}
                                                </p>
                                            </div>
                                            <span
                                                className={statusPillClass(
                                                    row.status_key,
                                                )}
                                            >
                                                {row.status_label}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {row.weeks.map((week) => (
                                                <button
                                                    key={week.weekend_sunday}
                                                    type="button"
                                                    onClick={() =>
                                                        setDetailCell({
                                                            student: row,
                                                            week,
                                                        })
                                                    }
                                                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs transition hover:opacity-80 ${codeChipClass(week.code)}`}
                                                >
                                                    <span>
                                                        M{week.week_number}:
                                                    </span>
                                                    <strong>
                                                        {week.code === 'OPEN'
                                                            ? 'Dibuka'
                                                            : week.code || '—'}
                                                    </strong>
                                                </button>
                                            ))}
                                        </div>
                                        <div className="flex items-center gap-3 text-xs">
                                            <span className="text-success font-semibold">
                                                Hadir: {row.hadir}
                                            </span>
                                            <span className="text-error font-semibold">
                                                Alfa: {row.alfa}
                                            </span>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        <div className="hidden overflow-x-auto md:block">
                            <table className="table-sm table w-full">
                                <thead>
                                    <tr className="bg-base-200/70">
                                        <th className="w-10 text-center">No</th>
                                        <th>Nama Lengkap</th>
                                        <th>Agama</th>
                                        <th>Kamar</th>
                                        {recap.non_muslim.weekends.map((w) => (
                                            <th
                                                key={w.sunday}
                                                className="text-center whitespace-nowrap"
                                            >
                                                <div>
                                                    Minggu {w.week_number}
                                                </div>
                                                <div className="text-base-content/60 text-[10px] font-normal">
                                                    {w.saturday.slice(8, 10)}–
                                                    {w.sunday.slice(8, 10)}/
                                                    {w.sunday.slice(5, 7)}
                                                </div>
                                            </th>
                                        ))}
                                        <th className="text-center">
                                            Jumlah Hadir
                                        </th>
                                        <th className="text-center">
                                            Jumlah Alfa
                                        </th>
                                        <th className="text-center">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {nonMuslimRows.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={
                                                    recap.non_muslim.weekends
                                                        .length + 7
                                                }
                                                className="text-base-content/60 py-8 text-center text-sm"
                                            >
                                                Belum ada mahasiswa binaan
                                                Non-Muslim terdata di gedung
                                                ini. Gunakan tombol{' '}
                                                <strong>
                                                    Atur Agama Binaan
                                                </strong>{' '}
                                                bila ada mahasiswa Non-Muslim
                                                yang belum melengkapi data
                                                agamanya.
                                            </td>
                                        </tr>
                                    ) : (
                                        nonMuslimRows.map((row) => (
                                            <tr
                                                key={row.mahasiswa_id}
                                                className={
                                                    row.status_key ===
                                                    'dapat_iqob'
                                                        ? 'bg-error/5'
                                                        : ''
                                                }
                                            >
                                                <td className="text-center font-medium">
                                                    {row.no}
                                                </td>
                                                <td>
                                                    <div className="font-medium">
                                                        {row.nama}
                                                    </div>
                                                    <div className="text-base-content/60 text-xs">
                                                        {row.nim}
                                                    </div>
                                                </td>
                                                <td className="text-xs">
                                                    {row.agama_label}
                                                </td>
                                                <td className="text-xs">
                                                    {row.room}
                                                </td>
                                                {row.weeks.map((week) => (
                                                    <td
                                                        key={
                                                            week.weekend_sunday
                                                        }
                                                        className="text-center"
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setDetailCell({
                                                                    student:
                                                                        row,
                                                                    week,
                                                                })
                                                            }
                                                            className={`inline-flex min-w-8 cursor-pointer items-center justify-center rounded px-2 py-1 text-xs transition hover:opacity-80 ${codeChipClass(week.code)}`}
                                                            title={`Lihat detail ${week.label}`}
                                                        >
                                                            {week.code ===
                                                            'OPEN'
                                                                ? 'Dibuka'
                                                                : week.code ||
                                                                  '—'}
                                                        </button>
                                                    </td>
                                                ))}
                                                <td className="text-success text-center font-semibold">
                                                    {row.hadir}
                                                </td>
                                                <td className="text-error text-center font-semibold">
                                                    {row.alfa}
                                                </td>
                                                <td className="text-center">
                                                    <span
                                                        className={statusPillClass(
                                                            row.status_key,
                                                        )}
                                                    >
                                                        {row.status_label}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>

                    <Card className="overflow-hidden">
                        <div className="border-base-200 border-b px-4 py-3 text-xs font-semibold">
                            Riwayat Kiriman Selfie &amp; Ringkasan Ibadah (
                            {recap.month_label})
                        </div>
                        <div className="overflow-x-auto">
                            <table className="table-sm table w-full">
                                <thead>
                                    <tr className="bg-base-200/70">
                                        <th>Mahasiswa</th>
                                        <th>Tanggal &amp; Jam</th>
                                        <th>Ringkasan Kegiatan Ibadah</th>
                                        <th>Bukti Selfie</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {recap.non_muslim.submissions.length ===
                                    0 ? (
                                        <tr>
                                            <td
                                                colSpan={5}
                                                className="text-base-content/60 py-6 text-center text-sm"
                                            >
                                                Belum ada kiriman absensi ibadah
                                                Non-Muslim pada{' '}
                                                {recap.month_label}.
                                            </td>
                                        </tr>
                                    ) : (
                                        recap.non_muslim.submissions.map(
                                            (sub) => (
                                                <tr key={sub.id}>
                                                    <td>
                                                        <div className="font-medium">
                                                            {sub.nama}
                                                        </div>
                                                        <div className="text-base-content/60 text-xs">
                                                            {sub.nim} ·{' '}
                                                            {sub.agama_label} ·
                                                            Kamar {sub.room}
                                                        </div>
                                                    </td>
                                                    <td className="text-xs whitespace-nowrap">
                                                        <div>
                                                            {formatDateId(
                                                                sub.worship_date,
                                                            )}
                                                        </div>
                                                        <div className="text-base-content/60">
                                                            Jam:{' '}
                                                            {sub.worship_time ||
                                                                '—'}
                                                        </div>
                                                    </td>
                                                    <td className="max-w-md text-xs whitespace-pre-line">
                                                        {sub.ringkasan_ibadah ||
                                                            '—'}
                                                    </td>
                                                    <td>
                                                        {sub.selfie_url ? (
                                                            <a
                                                                href={
                                                                    sub.selfie_url
                                                                }
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="btn btn-ghost btn-xs gap-1"
                                                            >
                                                                <Eye className="size-3.5" />
                                                                Lihat Foto
                                                            </a>
                                                        ) : (
                                                            <span className="text-base-content/50 text-xs">
                                                                Koreksi manual
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td>
                                                        <Badge
                                                            color={
                                                                sub.is_present
                                                                    ? 'green'
                                                                    : 'red'
                                                            }
                                                        >
                                                            {sub.is_present
                                                                ? 'Hadir'
                                                                : 'Alfa'}
                                                        </Badge>
                                                    </td>
                                                </tr>
                                            ),
                                        )
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                </>
            )}

            {/* Non-Muslim Week Detail Modal */}
            <Modal
                open={!!detailCell}
                onClose={() => setDetailCell(null)}
                title={
                    detailCell
                        ? `${detailCell.student.nama} — ${detailCell.week.label}`
                        : 'Detail Ibadah'
                }
                width="max-w-xl"
            >
                {detailCell && (
                    <div className="space-y-4 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <p className="font-semibold">
                                    {detailCell.student.nama}
                                </p>
                                <p className="text-base-content/60 text-xs">
                                    {detailCell.student.nim} ·{' '}
                                    {detailCell.student.agama_label} · Kamar{' '}
                                    {detailCell.student.room}
                                </p>
                            </div>
                            <span
                                className={`rounded px-2.5 py-1 text-xs ${codeChipClass(detailCell.week.code)}`}
                            >
                                {detailCell.week.code === 'H'
                                    ? 'Hadir'
                                    : detailCell.week.code === 'A'
                                      ? 'Alfa'
                                      : detailCell.week.code === 'OPEN'
                                        ? 'Sedang Dibuka'
                                        : 'Belum Berlangsung'}
                            </span>
                        </div>

                        {detailCell.week.selfie_url && (
                            <div className="space-y-1.5">
                                <p className="text-base-content/60 text-xs font-medium">
                                    Foto Selfie di Tempat Ibadah
                                </p>
                                <a
                                    href={detailCell.week.selfie_url}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    <img
                                        src={detailCell.week.selfie_url}
                                        alt="Bukti selfie ibadah"
                                        className="border-base-300 max-h-80 w-full rounded-lg border object-contain"
                                    />
                                </a>
                            </div>
                        )}

                        {detailCell.week.ringkasan_ibadah && (
                            <div className="bg-base-200/60 space-y-1 rounded-lg p-3">
                                <p className="text-base-content/60 text-xs font-semibold">
                                    Ringkasan Kegiatan Ibadah
                                </p>
                                <p className="whitespace-pre-line">
                                    {detailCell.week.ringkasan_ibadah}
                                </p>
                                <p className="text-base-content/60 pt-1 text-xs">
                                    Tanggal:{' '}
                                    {formatDateId(detailCell.week.worship_date)}{' '}
                                    · Jam: {detailCell.week.worship_time || '—'}
                                </p>
                            </div>
                        )}

                        {!detailCell.week.attendance_id && (
                            <p className="text-base-content/70 text-xs">
                                Belum ada kiriman bukti selfie dan ringkasan
                                ibadah untuk minggu ini.
                            </p>
                        )}

                        {detailCell.week.correction_reason && (
                            <div className="border-warning/40 bg-warning/10 rounded-lg border p-3 text-xs">
                                <p className="font-semibold">
                                    Catatan Koreksi Manual:
                                </p>
                                <p>{detailCell.week.correction_reason}</p>
                            </div>
                        )}

                        {canManage && (
                            <div className="border-base-200 flex justify-end border-t pt-3">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    className="gap-1.5"
                                    onClick={() => {
                                        const target = detailCell;
                                        setDetailCell(null);
                                        openCorrection(
                                            target.student,
                                            target.week,
                                        );
                                    }}
                                >
                                    <Pencil className="size-3.5" />
                                    Koreksi Status Manual
                                </Button>
                            </div>
                        )}
                    </div>
                )}
            </Modal>

            {/* Non-Muslim Manual Correction Modal */}
            <Modal
                open={!!correcting}
                onClose={() => setCorrecting(null)}
                title="Koreksi Absensi Ibadah Non-Muslim"
            >
                {correcting && (
                    <form
                        className="space-y-4"
                        onSubmit={(e) => {
                            e.preventDefault();
                            correctionForm.put(nonMuslimCorrect.url(), {
                                preserveScroll: true,
                                onSuccess: () => {
                                    setCorrecting(null);
                                    void loadRecap(month, buildingId);
                                },
                            });
                        }}
                    >
                        <p className="text-sm">
                            <strong>{correcting.student.nama}</strong> ·{' '}
                            {correcting.week.label}
                        </p>
                        <FormField label="Status Kehadiran">
                            <select
                                className={inputClass}
                                value={
                                    correctionForm.data.is_present
                                        ? 'yes'
                                        : 'no'
                                }
                                onChange={(e) =>
                                    correctionForm.setData(
                                        'is_present',
                                        e.target.value === 'yes',
                                    )
                                }
                            >
                                <option value="yes">Hadir (H)</option>
                                <option value="no">Alfa (A)</option>
                            </select>
                        </FormField>
                        <FormField label="Alasan Koreksi">
                            <textarea
                                required
                                minLength={5}
                                maxLength={2000}
                                rows={3}
                                className={inputClass}
                                value={correctionForm.data.reason}
                                onChange={(e) =>
                                    correctionForm.setData(
                                        'reason',
                                        e.target.value,
                                    )
                                }
                            />
                        </FormField>
                        {Object.values(correctionForm.errors).map((msg, i) => (
                            <p key={i} className="text-error text-sm">
                                {msg}
                            </p>
                        ))}
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setCorrecting(null)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                disabled={correctionForm.processing}
                            >
                                Simpan Koreksi
                            </Button>
                        </div>
                    </form>
                )}
            </Modal>

            {/* Quick Religion Roster Management Modal */}
            <Modal
                open={rosterModalOpen}
                onClose={() => setRosterModalOpen(false)}
                title="Atur Agama Mahasiswa Binaan"
                width="max-w-3xl"
            >
                <div className="space-y-3">
                    <p className="text-base-content/70 text-xs">
                        Hanya mahasiswa binaan (mahasiswa baru lokal aktif) di
                        gedung ini yang tampil. Mahasiswa beragama Islam
                        mengikuti absensi QR harian; mahasiswa Non-Muslim
                        mengikuti absensi ibadah mingguan (terbuka setiap hari,
                        rekap 1x per minggu).
                    </p>
                    <div className="max-h-96 overflow-y-auto">
                        <table className="table-sm table w-full">
                            <thead>
                                <tr>
                                    <th>Nama &amp; NIM</th>
                                    <th>Kamar</th>
                                    <th>Jalur Absensi</th>
                                    <th>Agama</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(recap?.binaan_roster ?? []).length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={4}
                                            className="text-base-content/60 py-6 text-center text-sm"
                                        >
                                            Belum ada mahasiswa binaan aktif di
                                            gedung ini.
                                        </td>
                                    </tr>
                                ) : (
                                    (recap?.binaan_roster ?? []).map(
                                        (student) => (
                                            <tr key={student.mahasiswa_id}>
                                                <td>
                                                    <div className="font-medium">
                                                        {student.nama}
                                                    </div>
                                                    <div className="text-base-content/60 text-xs">
                                                        {student.nim}
                                                    </div>
                                                </td>
                                                <td className="text-xs">
                                                    {student.floor} /{' '}
                                                    {student.room}
                                                </td>
                                                <td>
                                                    <Badge
                                                        color={
                                                            student.is_non_muslim
                                                                ? 'blue'
                                                                : 'green'
                                                        }
                                                    >
                                                        {student.is_non_muslim
                                                            ? 'Non-Muslim (Mingguan)'
                                                            : 'Muslim (QR Harian)'}
                                                    </Badge>
                                                </td>
                                                <td>
                                                    <select
                                                        className="select select-bordered select-xs w-40"
                                                        disabled={
                                                            religionBusyId ===
                                                            student.mahasiswa_id
                                                        }
                                                        value={student.agama}
                                                        onChange={(e) =>
                                                            handleReligionChange(
                                                                student.mahasiswa_id,
                                                                e.target.value,
                                                            )
                                                        }
                                                    >
                                                        {RELIGION_OPTIONS.map(
                                                            (opt) => (
                                                                <option
                                                                    key={
                                                                        opt.value
                                                                    }
                                                                    value={
                                                                        opt.value
                                                                    }
                                                                >
                                                                    {opt.label}
                                                                </option>
                                                            ),
                                                        )}
                                                    </select>
                                                </td>
                                            </tr>
                                        ),
                                    )
                                )}
                            </tbody>
                        </table>
                    </div>
                    <div className="flex justify-end">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setRosterModalOpen(false)}
                        >
                            Selesai
                        </Button>
                    </div>
                </div>
            </Modal>

            <AttendanceSpreadsheetModal
                open={spreadsheetOpen}
                mode={mode}
                recap={recap}
                canManage={canManage}
                exportUrl={exportUrl}
                onClose={() => setSpreadsheetOpen(false)}
                onSaved={(nextRecap) => setRecap(nextRecap)}
            />
        </div>
    );
}
