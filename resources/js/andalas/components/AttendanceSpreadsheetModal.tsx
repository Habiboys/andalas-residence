import { useEffect, useMemo, useState } from 'react';
import {
    Check,
    Download,
    Eraser,
    FileSpreadsheet,
    Lock,
    Paintbrush,
    RotateCcw,
    Save,
    Search,
    X,
} from 'lucide-react';
import { spreadsheet as saveSpreadsheetRoute } from '@/routes/andalas/absensi/rekap';
import { formatBuildingLabel } from '../lib/format';
import {
    codeChipClass,
    statusPillClass,
    type BuildingRecapPayload,
} from './AttendanceRecapPanel';
import { Button } from './ui';

type Props = {
    open: boolean;
    mode: 'muslim' | 'non_muslim';
    recap: BuildingRecapPayload | null;
    canManage: boolean;
    exportUrl: string;
    onClose: () => void;
    onSaved: (nextRecap: BuildingRecapPayload) => void;
};

type BrushMode = 'select' | 'H' | 'A' | 'S' | 'P' | 'I' | '';

const MUSLIM_CODES = [
    { value: '', label: '— (Kosong)', short: '—' },
    { value: 'H', label: 'H — Hadir', short: 'H' },
    { value: 'A', label: 'A — Alfa', short: 'A' },
    { value: 'S', label: 'S — Sakit', short: 'S' },
    { value: 'P', label: 'P — Pulkam', short: 'P' },
    { value: 'I', label: 'I — Izin', short: 'I' },
];

const NON_MUSLIM_CODES = [
    { value: '', label: '— (Kosong)', short: '—' },
    { value: 'H', label: 'H — Hadir', short: 'H' },
    { value: 'A', label: 'A — Alfa', short: 'A' },
];

const STATUS_LABELS: Record<string, string> = {
    reward: 'Reward',
    bebas_iqob: 'Bebas Iqob',
    dapat_iqob: 'Menerima Iqob',
    belum_ada_sesi: 'Belum Ada Sesi',
};

function statusSelectToneClass(statusKey: string): string {
    if (statusKey === 'dapat_iqob') {
        return 'border-error/50 bg-error/15 text-error font-semibold';
    }
    if (statusKey === 'reward') {
        return 'border-success/50 bg-success/15 text-success font-semibold';
    }
    if (statusKey === 'bebas_iqob') {
        return 'border-info/50 bg-info/15 text-info font-semibold';
    }

    return 'border-base-300 bg-base-200/80 text-base-content/70 font-medium';
}

function getCookie(name: string): string {
    if (typeof document === 'undefined') {
        return '';
    }
    const prefix = `${name}=`;
    for (const part of document.cookie.split(';')) {
        const trimmed = part.trim();
        if (trimmed.startsWith(prefix)) {
            return decodeURIComponent(trimmed.slice(prefix.length));
        }
    }

    return '';
}

function getCsrfToken(): { headerName: string; value: string } {
    const xsrf = getCookie('XSRF-TOKEN');
    if (xsrf) {
        return { headerName: 'X-XSRF-TOKEN', value: xsrf };
    }
    const meta =
        typeof document !== 'undefined'
            ? (document
                  .querySelector('meta[name="csrf-token"]')
                  ?.getAttribute('content') ?? '')
            : '';

    return { headerName: 'X-CSRF-TOKEN', value: meta };
}

function cellKey(mahasiswaId: string, date: string): string {
    return `${mahasiswaId}|${date}`;
}

export function AttendanceSpreadsheetModal({
    open,
    mode,
    recap,
    canManage,
    exportUrl,
    onClose,
    onSaved,
}: Props) {
    const [edits, setEdits] = useState<Record<string, string>>({});
    const [statusEdits, setStatusEdits] = useState<Record<string, string>>({});
    const [brush, setBrush] = useState<BrushMode>('select');
    const [search, setSearch] = useState('');
    const [saving, setSaving] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [savedMsg, setSavedMsg] = useState('');

    useEffect(() => {
        if (open) {
            setEdits({});
            setStatusEdits({});
            setErrorMsg('');
            setSavedMsg('');
        }
    }, [open, recap?.month, recap?.gedung?.id, mode]);

    const activeSessionDateSet = useMemo(() => {
        const dates = new Set<string>();
        if (!recap || mode !== 'muslim') {
            return dates;
        }
        for (const dayMeta of recap.muslim.days) {
            if (dayMeta.has_session) {
                dates.add(dayMeta.date);
            }
        }

        return dates;
    }, [recap, mode]);

    const originalValues = useMemo(() => {
        const map: Record<string, string> = {};
        if (!recap) {
            return map;
        }
        if (mode === 'muslim') {
            for (const row of recap.muslim.rows) {
                for (const dayMeta of recap.muslim.days) {
                    const raw = row.days[dayMeta.day] ?? '';
                    map[cellKey(row.mahasiswa_id, dayMeta.date)] =
                        raw === 'OPEN' ? '' : raw;
                }
            }
        } else {
            for (const row of recap.non_muslim.rows) {
                for (const wk of row.weeks) {
                    const raw = wk.code ?? '';
                    map[cellKey(row.mahasiswa_id, wk.weekend_sunday)] =
                        raw === 'OPEN' ? '' : raw;
                }
            }
        }

        return map;
    }, [recap, mode]);

    const originalStatusOverrides = useMemo(() => {
        const map: Record<string, string> = {};
        if (!recap) {
            return map;
        }
        const rows =
            mode === 'muslim' ? recap.muslim.rows : recap.non_muslim.rows;
        for (const row of rows) {
            map[row.mahasiswa_id] = row.manual_status_key ?? '';
        }

        return map;
    }, [recap, mode]);

    const getCellValue = (mahasiswaId: string, date: string): string => {
        const key = cellKey(mahasiswaId, date);
        if (Object.prototype.hasOwnProperty.call(edits, key)) {
            return edits[key];
        }

        return originalValues[key] ?? '';
    };

    const getStatusOverrideValue = (mahasiswaId: string): string => {
        if (Object.prototype.hasOwnProperty.call(statusEdits, mahasiswaId)) {
            return statusEdits[mahasiswaId];
        }

        return originalStatusOverrides[mahasiswaId] ?? '';
    };

    const setCellValue = (mahasiswaId: string, date: string, value: string) => {
        if (!canManage) {
            return;
        }
        if (mode === 'muslim' && !activeSessionDateSet.has(date)) {
            return;
        }
        const key = cellKey(mahasiswaId, date);
        const orig = originalValues[key] ?? '';
        setSavedMsg('');
        setErrorMsg('');
        setEdits((prev) => {
            const next = { ...prev };
            if (value === orig) {
                delete next[key];
            } else {
                next[key] = value;
            }

            return next;
        });
    };

    const setStudentStatusOverride = (mahasiswaId: string, value: string) => {
        if (!canManage) {
            return;
        }
        const orig = originalStatusOverrides[mahasiswaId] ?? '';
        setSavedMsg('');
        setErrorMsg('');
        setStatusEdits((prev) => {
            const next = { ...prev };
            if (value === orig) {
                delete next[mahasiswaId];
            } else {
                next[mahasiswaId] = value;
            }

            return next;
        });
    };

    const dirtyCount =
        Object.keys(edits).length + Object.keys(statusEdits).length;

    const computedMuslimRows = useMemo(() => {
        if (!recap || mode !== 'muslim') {
            return [];
        }
        const q = search.trim().toLowerCase();

        return recap.muslim.rows
            .filter(
                (row) =>
                    !q ||
                    row.nama.toLowerCase().includes(q) ||
                    row.nim.toLowerCase().includes(q) ||
                    row.room.toLowerCase().includes(q),
            )
            .map((row) => {
                let hadir = 0;
                let alfa = 0;
                let sakit = 0;
                let pulkam = 0;
                let izin = 0;
                const values: Record<string, string> = {};

                for (const dayMeta of recap.muslim.days) {
                    const val = getCellValue(row.mahasiswa_id, dayMeta.date);
                    values[dayMeta.date] = val;
                    if (val === 'H') hadir++;
                    else if (val === 'A') alfa++;
                    else if (val === 'S') sakit++;
                    else if (val === 'P') pulkam++;
                    else if (val === 'I') izin++;
                }

                const pulkamIzin = pulkam + izin;
                const total = hadir + alfa + sakit + pulkamIzin;
                let autoStatusKey:
                    | 'reward'
                    | 'bebas_iqob'
                    | 'dapat_iqob'
                    | 'belum_ada_sesi' = 'bebas_iqob';
                let autoStatusLabel = 'Bebas Iqob';

                if (total === 0) {
                    autoStatusKey = 'belum_ada_sesi';
                    autoStatusLabel = 'Belum Ada Sesi';
                } else if (alfa > 6) {
                    autoStatusKey = 'dapat_iqob';
                    autoStatusLabel = 'Menerima Iqob';
                } else if (
                    alfa === 0 &&
                    sakit === 0 &&
                    pulkamIzin === 0 &&
                    hadir === total
                ) {
                    autoStatusKey = 'reward';
                    autoStatusLabel = 'Reward';
                }

                const manualOverride = getStatusOverrideValue(row.mahasiswa_id);
                const statusKey = (manualOverride || autoStatusKey) as
                    | 'reward'
                    | 'bebas_iqob'
                    | 'dapat_iqob'
                    | 'belum_ada_sesi';
                const statusLabel = manualOverride
                    ? (STATUS_LABELS[manualOverride] ?? autoStatusLabel)
                    : autoStatusLabel;

                return {
                    ...row,
                    values,
                    hadir,
                    alfa,
                    sakit,
                    pulkamIzin,
                    auto_status_key: autoStatusKey,
                    auto_status_label: autoStatusLabel,
                    manual_override_value: manualOverride,
                    status_key: statusKey,
                    status_label: statusLabel,
                };
            });
    }, [
        recap,
        mode,
        search,
        edits,
        statusEdits,
        originalValues,
        originalStatusOverrides,
    ]);

    const computedNonMuslimRows = useMemo(() => {
        if (!recap || mode !== 'non_muslim') {
            return [];
        }
        const q = search.trim().toLowerCase();

        return recap.non_muslim.rows
            .filter(
                (row) =>
                    !q ||
                    row.nama.toLowerCase().includes(q) ||
                    row.nim.toLowerCase().includes(q) ||
                    row.room.toLowerCase().includes(q) ||
                    row.agama_label.toLowerCase().includes(q),
            )
            .map((row) => {
                let hadir = 0;
                let alfa = 0;
                const values: Record<string, string> = {};

                for (const wk of row.weeks) {
                    const val = getCellValue(
                        row.mahasiswa_id,
                        wk.weekend_sunday,
                    );
                    values[wk.weekend_sunday] = val;
                    if (val === 'H') hadir++;
                    else if (val === 'A') alfa++;
                }

                const total = hadir + alfa;
                let autoStatusKey:
                    | 'bebas_iqob'
                    | 'dapat_iqob'
                    | 'belum_ada_sesi' = 'bebas_iqob';
                let autoStatusLabel = 'Bebas Iqob';
                if (total === 0) {
                    autoStatusKey = 'belum_ada_sesi';
                    autoStatusLabel = 'Belum Ada Rekap';
                } else if (alfa > 1) {
                    autoStatusKey = 'dapat_iqob';
                    autoStatusLabel = 'Menerima Iqob';
                }

                const manualOverride = getStatusOverrideValue(row.mahasiswa_id);
                const statusKey = (manualOverride || autoStatusKey) as
                    | 'bebas_iqob'
                    | 'dapat_iqob'
                    | 'belum_ada_sesi';
                const statusLabel = manualOverride
                    ? (STATUS_LABELS[manualOverride] ?? autoStatusLabel)
                    : autoStatusLabel;

                return {
                    ...row,
                    values,
                    hadir,
                    alfa,
                    auto_status_key: autoStatusKey,
                    auto_status_label: autoStatusLabel,
                    manual_override_value: manualOverride,
                    status_key: statusKey,
                    status_label: statusLabel,
                };
            });
    }, [
        recap,
        mode,
        search,
        edits,
        statusEdits,
        originalValues,
        originalStatusOverrides,
    ]);

    const dailyPresentTotals = useMemo(() => {
        const totals: Record<string, number> = {};
        if (!recap || mode !== 'muslim') {
            return totals;
        }
        for (const dayMeta of recap.muslim.days) {
            let count = 0;
            for (const row of recap.muslim.rows) {
                if (getCellValue(row.mahasiswa_id, dayMeta.date) === 'H') {
                    count++;
                }
            }
            totals[dayMeta.date] = count;
        }

        return totals;
    }, [recap, mode, edits, originalValues]);

    async function handleSave() {
        if (!recap?.gedung || dirtyCount === 0) {
            return;
        }
        setSaving(true);
        setErrorMsg('');
        setSavedMsg('');

        const changes = Object.entries(edits)
            .filter(([key]) => {
                if (mode !== 'muslim') {
                    return true;
                }
                const [, date] = key.split('|');

                return activeSessionDateSet.has(date);
            })
            .map(([key, code]) => {
                const [mahasiswa_id, date] = key.split('|');

                return { mahasiswa_id, date, code: code || null };
            });

        const status_overrides = Object.entries(statusEdits).map(
            ([mahasiswa_id, status_key]) => ({
                mahasiswa_id,
                status_key: status_key || null,
            }),
        );

        if (changes.length === 0 && status_overrides.length === 0) {
            setSaving(false);
            setErrorMsg('Tidak ada perubahan valid untuk disimpan.');
            return;
        }

        try {
            const csrf = getCsrfToken();
            const response = await fetch(saveSpreadsheetRoute.url(), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    ...(csrf.value ? { [csrf.headerName]: csrf.value } : {}),
                },
                body: JSON.stringify({
                    gedung_id: recap.gedung.id,
                    month: recap.month,
                    mode,
                    changes,
                    status_overrides,
                }),
            });

            const body = await response.json().catch(() => null);
            if (!response.ok) {
                const rawValidation =
                    body && typeof body === 'object' && body.errors
                        ? String(Object.values(body.errors).flat()[0] ?? '')
                        : '';
                const rawMessage =
                    body &&
                    typeof body === 'object' &&
                    typeof body.message === 'string' &&
                    !body.message.includes('SQLSTATE') &&
                    !body.message.includes('Exception')
                        ? body.message
                        : '';
                const friendlyMsg =
                    rawValidation ||
                    rawMessage ||
                    'Perubahan rekap belum dapat disimpan. Silakan muat ulang halaman dan coba lagi.';
                setErrorMsg(friendlyMsg);
                return;
            }

            if (body?.recap) {
                onSaved(body.recap as BuildingRecapPayload);
            }
            setEdits({});
            setStatusEdits({});
            const parts: string[] = [];
            if (changes.length > 0) {
                parts.push(`${changes.length} sel kehadiran`);
            }
            if (status_overrides.length > 0) {
                parts.push(`${status_overrides.length} status mahasiswa`);
            }
            setSavedMsg(
                `${parts.join(' dan ')} berhasil disimpan dan disinkronkan ke akun mahasiswa.`,
            );
        } catch {
            setErrorMsg(
                'Koneksi terputus atau terjadi kendala saat menyimpan rekap. Silakan coba lagi.',
            );
        } finally {
            setSaving(false);
        }
    }

    function handleCellKeyDown(
        event: React.KeyboardEvent<HTMLElement>,
        mahasiswaId: string,
        date: string,
    ) {
        if (!canManage) {
            return;
        }
        if (mode === 'muslim' && !activeSessionDateSet.has(date)) {
            return;
        }
        const key = event.key.toUpperCase();
        const allowed =
            mode === 'muslim' ? ['H', 'A', 'S', 'P', 'I'] : ['H', 'A'];
        if (allowed.includes(key)) {
            event.preventDefault();
            setCellValue(mahasiswaId, date, key);
        } else if (
            event.key === 'Backspace' ||
            event.key === 'Delete' ||
            event.key === '0'
        ) {
            event.preventDefault();
            setCellValue(mahasiswaId, date, '');
        }
    }

    if (!open || !recap) {
        return null;
    }

    const codeOptions = mode === 'muslim' ? MUSLIM_CODES : NON_MUSLIM_CODES;
    const brushButtons: {
        value: BrushMode;
        label: string;
        chip?: string;
    }[] =
        mode === 'muslim'
            ? [
                  { value: 'select', label: 'Edit / Pilih' },
                  { value: 'H', label: 'H', chip: codeChipClass('H') },
                  { value: 'A', label: 'A', chip: codeChipClass('A') },
                  { value: 'S', label: 'S', chip: codeChipClass('S') },
                  { value: 'P', label: 'P', chip: codeChipClass('P') },
                  { value: 'I', label: 'I', chip: codeChipClass('I') },
                  { value: '', label: 'Kosongkan' },
              ]
            : [
                  { value: 'select', label: 'Edit / Pilih' },
                  { value: 'H', label: 'H', chip: codeChipClass('H') },
                  { value: 'A', label: 'A', chip: codeChipClass('A') },
                  { value: '', label: 'Kosongkan' },
              ];

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Kelola Rekap Bulanan"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-xs sm:p-4"
        >
            <div className="bg-base-100 border-base-300 flex h-[92vh] w-[96vw] max-w-[1480px] flex-col overflow-hidden rounded-2xl border shadow-2xl">
                {/* Modal Header */}
                <div className="border-base-300 bg-base-200/60 flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                        <div className="bg-primary/15 text-primary flex size-9 shrink-0 items-center justify-center rounded-xl">
                            <FileSpreadsheet className="size-5" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="truncate text-sm font-bold sm:text-base">
                                Kelola Rekap Absensi{' '}
                                {mode === 'muslim' ? 'Muslim' : 'Non-Muslim'} —{' '}
                                {formatBuildingLabel(recap.gedung)}
                            </h2>
                            <p className="text-base-content/65 text-xs">
                                Periode {recap.month_label}
                                {canManage
                                    ? ' · Hanya tanggal yang memiliki kegiatan yang dapat diedit. Perubahan otomatis diperbarui pada akun mahasiswa.'
                                    : ' · Mode lihat saja.'}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <a
                            href={exportUrl}
                            className="btn btn-outline btn-xs gap-1.5"
                            title="Unduh salinan Excel (.xlsx)"
                        >
                            <Download className="size-3.5" />
                            Unduh .xlsx
                        </a>
                        {canManage && dirtyCount > 0 && (
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={saving}
                                onClick={() => {
                                    setEdits({});
                                    setStatusEdits({});
                                    setErrorMsg('');
                                }}
                                className="gap-1"
                            >
                                <RotateCcw className="size-3.5" />
                                Reset ({dirtyCount})
                            </Button>
                        )}
                        {canManage && (
                            <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                disabled={saving || dirtyCount === 0}
                                onClick={handleSave}
                                className="gap-1.5"
                            >
                                <Save className="size-3.5" />
                                {saving
                                    ? 'Menyimpan...'
                                    : dirtyCount > 0
                                      ? `Simpan Perubahan (${dirtyCount})`
                                      : 'Tersimpan'}
                            </Button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={saving}
                            className="btn btn-ghost btn-sm btn-square"
                            aria-label="Tutup kelola rekap"
                        >
                            <X className="size-4" />
                        </button>
                    </div>
                </div>

                {/* Toolbar: Search + Quick Paint Brushes */}
                <div className="border-base-200 bg-base-100 flex flex-wrap items-center justify-between gap-2.5 border-b px-4 py-2.5">
                    <div className="relative w-full sm:w-64">
                        <Search className="text-base-content/50 pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                        <input
                            type="search"
                            placeholder="Cari nama, NIM, atau kamar..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="input input-bordered input-xs w-full pl-8 text-xs"
                        />
                    </div>

                    {canManage && (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="text-base-content/65 inline-flex items-center gap-1 font-medium">
                                <Paintbrush className="size-3.5" />
                                Kuas Cepat:
                            </span>
                            {brushButtons.map((item) => {
                                const active = brush === item.value;
                                return (
                                    <button
                                        key={item.value || 'clear'}
                                        type="button"
                                        onClick={() => setBrush(item.value)}
                                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition ${
                                            active
                                                ? 'border-primary bg-primary text-primary-content shadow-xs'
                                                : item.chip
                                                  ? item.chip
                                                  : 'border-base-300 bg-base-200/60 hover:bg-base-200'
                                        }`}
                                    >
                                        {item.value === '' && (
                                            <Eraser className="size-3" />
                                        )}
                                        {item.label}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                {(errorMsg || savedMsg) && (
                    <div className="px-4 pt-2.5">
                        {errorMsg && (
                            <div
                                role="alert"
                                className="alert alert-error py-2 text-xs"
                            >
                                <span>{errorMsg}</span>
                            </div>
                        )}
                        {savedMsg && (
                            <div
                                role="status"
                                className="alert alert-success py-2 text-xs"
                            >
                                <Check className="size-4 shrink-0" />
                                <span>{savedMsg}</span>
                            </div>
                        )}
                    </div>
                )}

                {/* Rekap Grid */}
                <div className="flex-1 overflow-auto p-3">
                    {mode === 'muslim' ? (
                        <table className="border-base-300 w-full border-collapse border text-xs">
                            <thead>
                                <tr className="bg-base-200 sticky top-0 z-20">
                                    <th className="border-base-300 bg-base-200 sticky left-0 z-30 w-9 border px-2 py-2 text-center font-bold">
                                        No
                                    </th>
                                    <th className="border-base-300 bg-base-200 sticky left-9 z-30 min-w-48 border px-2.5 py-2 text-left font-bold">
                                        Nama Lengkap &amp; Kamar
                                    </th>
                                    {recap.muslim.days.map((dayMeta) => (
                                        <th
                                            key={dayMeta.day}
                                            title={
                                                dayMeta.has_session
                                                    ? `${dayMeta.date} · ${dayMeta.session_titles.join(', ')}`
                                                    : `${dayMeta.date} · Tidak ada kegiatan (terkunci)`
                                            }
                                            className={`border-base-300 min-w-10 border px-1 py-2 text-center ${
                                                dayMeta.has_session
                                                    ? 'bg-base-200 text-base-content font-bold'
                                                    : 'bg-base-200/70 text-base-content/35 font-normal'
                                            }`}
                                        >
                                            <div className="flex flex-col items-center justify-center gap-0.5">
                                                <span>{dayMeta.day}</span>
                                                {!dayMeta.has_session && (
                                                    <Lock
                                                        className="size-2.5 opacity-55"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </div>
                                        </th>
                                    ))}
                                    <th className="border-base-300 bg-success/10 text-success border px-2 py-2 text-center font-bold">
                                        H
                                    </th>
                                    <th className="border-base-300 bg-error/10 text-error border px-2 py-2 text-center font-bold">
                                        A
                                    </th>
                                    <th className="border-base-300 bg-warning/15 border px-2 py-2 text-center font-bold">
                                        S
                                    </th>
                                    <th className="border-base-300 bg-info/10 text-info border px-2 py-2 text-center font-bold">
                                        P/I
                                    </th>
                                    <th className="border-base-300 min-w-36 border px-2 py-2 text-center font-bold">
                                        Status
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {computedMuslimRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={recap.days_in_month + 7}
                                            className="text-base-content/60 py-10 text-center"
                                        >
                                            Tidak ada mahasiswa binaan Muslim
                                            untuk ditampilkan.
                                        </td>
                                    </tr>
                                ) : (
                                    computedMuslimRows.map((row) => {
                                        const isStatusDirty =
                                            Object.prototype.hasOwnProperty.call(
                                                statusEdits,
                                                row.mahasiswa_id,
                                            );
                                        return (
                                            <tr
                                                key={row.mahasiswa_id}
                                                className="hover:bg-base-200/35"
                                            >
                                                <td className="border-base-300 bg-base-100 sticky left-0 z-10 border px-2 py-1.5 text-center font-medium">
                                                    {row.no}
                                                </td>
                                                <td className="border-base-300 bg-base-100 sticky left-9 z-10 border px-2.5 py-1.5">
                                                    <div className="font-semibold whitespace-nowrap">
                                                        {row.nama}
                                                    </div>
                                                    <div className="text-base-content/60 text-[10px] whitespace-nowrap">
                                                        {row.nim} · Kamar{' '}
                                                        {row.room}
                                                    </div>
                                                </td>
                                                {recap.muslim.days.map(
                                                    (dayMeta) => {
                                                        if (
                                                            !dayMeta.has_session
                                                        ) {
                                                            return (
                                                                <td
                                                                    key={
                                                                        dayMeta.day
                                                                    }
                                                                    title={`Tidak ada kegiatan pada ${dayMeta.date}`}
                                                                    className="border-base-300 bg-base-200/45 text-base-content/25 cursor-not-allowed border p-0.5 text-center select-none"
                                                                >
                                                                    <span className="inline-flex h-7 w-8 items-center justify-center text-xs">
                                                                        ·
                                                                    </span>
                                                                </td>
                                                            );
                                                        }

                                                        const val =
                                                            row.values[
                                                                dayMeta.date
                                                            ] ?? '';
                                                        const key = cellKey(
                                                            row.mahasiswa_id,
                                                            dayMeta.date,
                                                        );
                                                        const isDirty =
                                                            Object.prototype.hasOwnProperty.call(
                                                                edits,
                                                                key,
                                                            );

                                                        return (
                                                            <td
                                                                key={
                                                                    dayMeta.day
                                                                }
                                                                className={`border-base-300 border p-0.5 text-center ${
                                                                    isDirty
                                                                        ? 'bg-primary/10 ring-primary/50 ring-1 ring-inset'
                                                                        : ''
                                                                }`}
                                                            >
                                                                {!canManage ? (
                                                                    <span
                                                                        className={`inline-flex h-7 w-8 items-center justify-center rounded text-xs ${codeChipClass(val)}`}
                                                                    >
                                                                        {val ||
                                                                            '·'}
                                                                    </span>
                                                                ) : brush !==
                                                                  'select' ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setCellValue(
                                                                                row.mahasiswa_id,
                                                                                dayMeta.date,
                                                                                brush,
                                                                            )
                                                                        }
                                                                        onKeyDown={(
                                                                            e,
                                                                        ) =>
                                                                            handleCellKeyDown(
                                                                                e,
                                                                                row.mahasiswa_id,
                                                                                dayMeta.date,
                                                                            )
                                                                        }
                                                                        title={`${row.nama} · ${dayMeta.date} (klik untuk isi ${brush || 'kosong'})`}
                                                                        className={`hover:border-primary inline-flex h-7 w-8 cursor-pointer items-center justify-center rounded text-xs transition ${
                                                                            val
                                                                                ? codeChipClass(
                                                                                      val,
                                                                                  )
                                                                                : 'text-base-content/35 hover:bg-base-200'
                                                                        }`}
                                                                    >
                                                                        {val ||
                                                                            '·'}
                                                                    </button>
                                                                ) : (
                                                                    <select
                                                                        aria-label={`${row.nama} tanggal ${dayMeta.day}`}
                                                                        value={
                                                                            val
                                                                        }
                                                                        onChange={(
                                                                            e,
                                                                        ) =>
                                                                            setCellValue(
                                                                                row.mahasiswa_id,
                                                                                dayMeta.date,
                                                                                e
                                                                                    .target
                                                                                    .value,
                                                                            )
                                                                        }
                                                                        onKeyDown={(
                                                                            e,
                                                                        ) =>
                                                                            handleCellKeyDown(
                                                                                e,
                                                                                row.mahasiswa_id,
                                                                                dayMeta.date,
                                                                            )
                                                                        }
                                                                        className={`h-7 w-9 cursor-pointer appearance-none rounded px-0.5 text-center text-xs focus:outline-2 focus:outline-offset-0 ${
                                                                            val
                                                                                ? codeChipClass(
                                                                                      val,
                                                                                  )
                                                                                : 'text-base-content/35 hover:bg-base-200 bg-transparent'
                                                                        }`}
                                                                    >
                                                                        {codeOptions.map(
                                                                            (
                                                                                opt,
                                                                            ) => (
                                                                                <option
                                                                                    key={
                                                                                        opt.value ||
                                                                                        'empty'
                                                                                    }
                                                                                    value={
                                                                                        opt.value
                                                                                    }
                                                                                    className="bg-base-100 text-base-content"
                                                                                >
                                                                                    {
                                                                                        opt.short
                                                                                    }
                                                                                </option>
                                                                            ),
                                                                        )}
                                                                    </select>
                                                                )}
                                                            </td>
                                                        );
                                                    },
                                                )}
                                                <td className="border-base-300 text-success border px-2 py-1 text-center font-bold">
                                                    {row.hadir}
                                                </td>
                                                <td className="border-base-300 text-error border px-2 py-1 text-center font-bold">
                                                    {row.alfa}
                                                </td>
                                                <td className="border-base-300 border px-2 py-1 text-center font-medium">
                                                    {row.sakit}
                                                </td>
                                                <td className="border-base-300 text-info border px-2 py-1 text-center font-medium">
                                                    {row.pulkamIzin}
                                                </td>
                                                <td
                                                    className={`border-base-300 border px-1.5 py-1 text-center ${
                                                        isStatusDirty
                                                            ? 'bg-primary/10 ring-primary/50 ring-1 ring-inset'
                                                            : ''
                                                    }`}
                                                >
                                                    {canManage ? (
                                                        <select
                                                            aria-label={`Status ${row.nama}`}
                                                            value={
                                                                row.manual_override_value
                                                            }
                                                            onChange={(e) =>
                                                                setStudentStatusOverride(
                                                                    row.mahasiswa_id,
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            className={`h-7 w-full min-w-32 cursor-pointer rounded-full border px-2 text-center text-[11px] focus:outline-2 focus:outline-offset-0 ${statusSelectToneClass(row.status_key)}`}
                                                        >
                                                            <option
                                                                value=""
                                                                className="bg-base-100 text-base-content"
                                                            >
                                                                Otomatis (
                                                                {
                                                                    row.auto_status_label
                                                                }
                                                                )
                                                            </option>
                                                            <option
                                                                value="reward"
                                                                className="bg-base-100 text-base-content"
                                                            >
                                                                Reward
                                                            </option>
                                                            <option
                                                                value="bebas_iqob"
                                                                className="bg-base-100 text-base-content"
                                                            >
                                                                Bebas Iqob
                                                            </option>
                                                            <option
                                                                value="dapat_iqob"
                                                                className="bg-base-100 text-base-content"
                                                            >
                                                                Menerima Iqob
                                                            </option>
                                                        </select>
                                                    ) : (
                                                        <span
                                                            className={statusPillClass(
                                                                row.status_key,
                                                            )}
                                                        >
                                                            {row.status_label}
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                            {computedMuslimRows.length > 0 && (
                                <tfoot>
                                    <tr className="bg-base-200/70 font-semibold">
                                        <td
                                            colSpan={2}
                                            className="border-base-300 bg-base-200 sticky left-0 z-10 border px-2.5 py-2"
                                        >
                                            Jumlah Hadir Per Hari
                                        </td>
                                        {recap.muslim.days.map((dayMeta) => (
                                            <td
                                                key={dayMeta.day}
                                                className={`border-base-300 border px-1 py-2 text-center ${
                                                    dayMeta.has_session
                                                        ? ''
                                                        : 'bg-base-200/45 text-base-content/25'
                                                }`}
                                            >
                                                {dayMeta.has_session &&
                                                dailyPresentTotals[
                                                    dayMeta.date
                                                ] > 0
                                                    ? dailyPresentTotals[
                                                          dayMeta.date
                                                      ]
                                                    : ''}
                                            </td>
                                        ))}
                                        <td
                                            colSpan={5}
                                            className="border-base-300 border px-2 py-2 text-right text-[11px] font-normal opacity-70"
                                        >
                                            H=Hadir · A=Alfa · S=Sakit ·
                                            P=Pulkam · I=Izin
                                        </td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    ) : (
                        <table className="border-base-300 w-full border-collapse border text-xs">
                            <thead>
                                <tr className="bg-base-200 sticky top-0 z-20">
                                    <th className="border-base-300 bg-base-200 sticky left-0 z-30 w-9 border px-2 py-2 text-center font-bold">
                                        No
                                    </th>
                                    <th className="border-base-300 bg-base-200 sticky left-9 z-30 min-w-52 border px-2.5 py-2 text-left font-bold">
                                        Nama Lengkap &amp; Agama
                                    </th>
                                    {recap.non_muslim.weekends.map((wk) => (
                                        <th
                                            key={wk.sunday}
                                            className="border-base-300 min-w-24 border px-2 py-2 text-center font-bold"
                                        >
                                            <div>Pekan {wk.week_number}</div>
                                            <div className="text-[10px] font-normal opacity-65">
                                                {wk.label}
                                            </div>
                                        </th>
                                    ))}
                                    <th className="border-base-300 bg-success/10 text-success border px-2 py-2 text-center font-bold">
                                        Hadir
                                    </th>
                                    <th className="border-base-300 bg-error/10 text-error border px-2 py-2 text-center font-bold">
                                        Alfa
                                    </th>
                                    <th className="border-base-300 min-w-36 border px-2 py-2 text-center font-bold">
                                        Status
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {computedNonMuslimRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={
                                                recap.non_muslim.weekends
                                                    .length + 5
                                            }
                                            className="text-base-content/60 py-10 text-center"
                                        >
                                            Tidak ada mahasiswa binaan
                                            Non-Muslim untuk ditampilkan.
                                        </td>
                                    </tr>
                                ) : (
                                    computedNonMuslimRows.map((row) => {
                                        const isStatusDirty =
                                            Object.prototype.hasOwnProperty.call(
                                                statusEdits,
                                                row.mahasiswa_id,
                                            );
                                        return (
                                            <tr
                                                key={row.mahasiswa_id}
                                                className="hover:bg-base-200/35"
                                            >
                                                <td className="border-base-300 bg-base-100 sticky left-0 z-10 border px-2 py-1.5 text-center font-medium">
                                                    {row.no}
                                                </td>
                                                <td className="border-base-300 bg-base-100 sticky left-9 z-10 border px-2.5 py-1.5">
                                                    <div className="font-semibold whitespace-nowrap">
                                                        {row.nama}
                                                    </div>
                                                    <div className="text-base-content/60 text-[10px] whitespace-nowrap">
                                                        {row.agama_label} ·
                                                        Kamar {row.room}
                                                    </div>
                                                </td>
                                                {row.weeks.map((wk) => {
                                                    const val =
                                                        row.values[
                                                            wk.weekend_sunday
                                                        ] ?? '';
                                                    const key = cellKey(
                                                        row.mahasiswa_id,
                                                        wk.weekend_sunday,
                                                    );
                                                    const isDirty =
                                                        Object.prototype.hasOwnProperty.call(
                                                            edits,
                                                            key,
                                                        );
                                                    return (
                                                        <td
                                                            key={
                                                                wk.weekend_sunday
                                                            }
                                                            className={`border-base-300 border p-1 text-center ${
                                                                isDirty
                                                                    ? 'bg-primary/10 ring-primary/50 ring-1 ring-inset'
                                                                    : ''
                                                            }`}
                                                        >
                                                            {!canManage ? (
                                                                <span
                                                                    className={`inline-flex h-7 w-12 items-center justify-center rounded text-xs ${codeChipClass(val)}`}
                                                                >
                                                                    {val || '—'}
                                                                </span>
                                                            ) : brush !==
                                                              'select' ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setCellValue(
                                                                            row.mahasiswa_id,
                                                                            wk.weekend_sunday,
                                                                            brush ===
                                                                                'H' ||
                                                                                brush ===
                                                                                    'A'
                                                                                ? brush
                                                                                : '',
                                                                        )
                                                                    }
                                                                    className={`hover:border-primary inline-flex h-7 w-12 cursor-pointer items-center justify-center rounded text-xs transition ${
                                                                        val
                                                                            ? codeChipClass(
                                                                                  val,
                                                                              )
                                                                            : 'text-base-content/35 hover:bg-base-200'
                                                                    }`}
                                                                >
                                                                    {val || '—'}
                                                                </button>
                                                            ) : (
                                                                <select
                                                                    aria-label={`${row.nama} Pekan ${wk.week_number}`}
                                                                    value={val}
                                                                    onChange={(
                                                                        e,
                                                                    ) =>
                                                                        setCellValue(
                                                                            row.mahasiswa_id,
                                                                            wk.weekend_sunday,
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        )
                                                                    }
                                                                    className={`h-7 w-16 cursor-pointer rounded px-1 text-center text-xs ${
                                                                        val
                                                                            ? codeChipClass(
                                                                                  val,
                                                                              )
                                                                            : 'text-base-content/40 hover:bg-base-200 bg-transparent'
                                                                    }`}
                                                                >
                                                                    {codeOptions.map(
                                                                        (
                                                                            opt,
                                                                        ) => (
                                                                            <option
                                                                                key={
                                                                                    opt.value ||
                                                                                    'empty'
                                                                                }
                                                                                value={
                                                                                    opt.value
                                                                                }
                                                                                className="bg-base-100 text-base-content"
                                                                            >
                                                                                {
                                                                                    opt.short
                                                                                }
                                                                            </option>
                                                                        ),
                                                                    )}
                                                                </select>
                                                            )}
                                                        </td>
                                                    );
                                                })}
                                                <td className="border-base-300 text-success border px-2 py-1 text-center font-bold">
                                                    {row.hadir}
                                                </td>
                                                <td className="border-base-300 text-error border px-2 py-1 text-center font-bold">
                                                    {row.alfa}
                                                </td>
                                                <td
                                                    className={`border-base-300 border px-1.5 py-1 text-center ${
                                                        isStatusDirty
                                                            ? 'bg-primary/10 ring-primary/50 ring-1 ring-inset'
                                                            : ''
                                                    }`}
                                                >
                                                    {canManage ? (
                                                        <select
                                                            aria-label={`Status ${row.nama}`}
                                                            value={
                                                                row.manual_override_value
                                                            }
                                                            onChange={(e) =>
                                                                setStudentStatusOverride(
                                                                    row.mahasiswa_id,
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            className={`h-7 w-full min-w-32 cursor-pointer rounded-full border px-2 text-center text-[11px] focus:outline-2 focus:outline-offset-0 ${statusSelectToneClass(row.status_key)}`}
                                                        >
                                                            <option
                                                                value=""
                                                                className="bg-base-100 text-base-content"
                                                            >
                                                                Otomatis (
                                                                {
                                                                    row.auto_status_label
                                                                }
                                                                )
                                                            </option>
                                                            <option
                                                                value="bebas_iqob"
                                                                className="bg-base-100 text-base-content"
                                                            >
                                                                Bebas Iqob
                                                            </option>
                                                            <option
                                                                value="dapat_iqob"
                                                                className="bg-base-100 text-base-content"
                                                            >
                                                                Menerima Iqob
                                                            </option>
                                                        </select>
                                                    ) : (
                                                        <span
                                                            className={statusPillClass(
                                                                row.status_key,
                                                            )}
                                                        >
                                                            {row.status_label}
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </div>
    );
}
