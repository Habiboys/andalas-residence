import {
    AlertTriangle,
    CheckCircle2,
    ClipboardCheck,
    HelpCircle,
    Sparkles,
    Wrench,
} from 'lucide-react';
import { Badge, StatusBadge } from '../ui';
import { formatDateTime } from '../../lib/format';

export type ChecklistItemTemplate = {
    key: string;
    label: string;
};

export type BuildingChecklistTemplate = {
    code: string;
    label: string;
    items: ChecklistItemTemplate[];
    cleanliness: ChecklistItemTemplate[];
};

export type ChecklistItemCondition =
    | 'lengkap'
    | 'kurang'
    | 'rusak'
    | 'tidak_punya';

export type CleanlinessStatus = 'bersih' | 'tidak_bersih';

export type ChecklistItemAnswer = {
    key: string;
    label?: string;
    condition: ChecklistItemCondition;
    missing_qty?: number | null;
    note?: string | null;
};

export type CleanlinessAnswer = {
    key: string;
    label?: string;
    status: CleanlinessStatus;
    note?: string | null;
};

export type InspectionChecklistData = {
    building_code?: string;
    building_label?: string;
    items?: ChecklistItemAnswer[];
    cleanliness?: CleanlinessAnswer[];
};

export type InspectionRecord = {
    id?: string;
    status: string;
    ready_for_checkin?: boolean | null;
    catatan?: string | null;
    inspected_at?: string | null;
    inspector?: { id?: string; nama?: string } | null;
    checklist_data?: InspectionChecklistData | null;
    asset_checks?: Array<{
        aset_id: string;
        actual_quantity: number;
        expected_quantity?: number;
        condition: string;
        name?: string;
        note?: string;
    }> | null;
    findings?: Array<{
        id: string;
        aset_id?: string | null;
        description: string;
        severity: string;
    }>;
};

const CONDITION_META: Record<
    ChecklistItemCondition,
    { label: string; color: 'green' | 'yellow' | 'red' | 'gray' }
> = {
    lengkap: { label: 'Lengkap', color: 'green' },
    kurang: { label: 'Kurang', color: 'yellow' },
    rusak: { label: 'Rusak', color: 'red' },
    tidak_punya: { label: 'Memang Tidak Punya', color: 'gray' },
};

export function InspectionResultView({
    inspection,
    compact = false,
}: {
    inspection?: InspectionRecord | null;
    compact?: boolean;
}) {
    if (!inspection) {
        return (
            <div className="border-base-300 bg-base-200/40 rounded-xl border border-dashed p-4 text-center text-xs opacity-75">
                Belum ada data inspeksi GO.
            </div>
        );
    }

    const items = inspection.checklist_data?.items ?? [];
    const cleanliness = inspection.checklist_data?.cleanliness ?? [];
    const hasChecklist = items.length > 0 || cleanliness.length > 0;
    const legacyChecks = inspection.asset_checks ?? [];
    const findings = inspection.findings ?? [];

    const itemStats = {
        lengkap: items.filter((i) => i.condition === 'lengkap').length,
        kurang: items.filter((i) => i.condition === 'kurang').length,
        rusak: items.filter((i) => i.condition === 'rusak').length,
        tidak_punya: items.filter((i) => i.condition === 'tidak_punya').length,
    };
    const cleanCount = cleanliness.filter((c) => c.status === 'bersih').length;
    const dirtyCount = cleanliness.filter(
        (c) => c.status === 'tidak_bersih',
    ).length;

    const readinessBanner =
        inspection.ready_for_checkin === true ? (
            <div className="flex items-start gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-3 text-emerald-900">
                <CheckCircle2
                    className="mt-0.5 size-5 shrink-0 text-emerald-600"
                    aria-hidden="true"
                />
                <div className="min-w-0">
                    <p className="text-sm font-bold">Ready untuk Check-in</p>
                    <p className="text-xs text-emerald-800/80">
                        Berdasarkan pemeriksaan GO, kamar ini siap digunakan
                        oleh penghuni berikutnya.
                    </p>
                </div>
            </div>
        ) : inspection.ready_for_checkin === false ? (
            <div className="flex items-start gap-3 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-3 text-rose-900">
                <AlertTriangle
                    className="mt-0.5 size-5 shrink-0 text-rose-600"
                    aria-hidden="true"
                />
                <div className="min-w-0">
                    <p className="text-sm font-bold">
                        Tidak Ready untuk Check-in
                    </p>
                    <p className="text-xs text-rose-800/80">
                        Kamar memerlukan perbaikan, pembersihan, atau tindak
                        lanjut sebelum dihuni kembali.
                    </p>
                </div>
            </div>
        ) : (
            <div className="border-base-300 bg-base-200/50 flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs">
                <HelpCircle
                    className="text-base-content/50 size-4 shrink-0"
                    aria-hidden="true"
                />
                <span className="font-medium">
                    Status kesiapan check-in belum ditentukan.
                </span>
            </div>
        );

    return (
        <div className={compact ? 'space-y-3' : 'space-y-4'}>
            {readinessBanner}

            {(inspection.inspector?.nama || inspection.inspected_at) && (
                <div className="text-muted flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    {inspection.inspector?.nama && (
                        <span>
                            Petugas GO:{' '}
                            <strong className="text-base-content font-medium">
                                {inspection.inspector.nama}
                            </strong>
                        </span>
                    )}
                    {inspection.inspected_at && (
                        <span>
                            Waktu: {formatDateTime(inspection.inspected_at)}
                        </span>
                    )}
                </div>
            )}

            {hasChecklist && (
                <div className="flex flex-wrap items-center gap-1.5">
                    {itemStats.lengkap > 0 && (
                        <Badge color="green">
                            {itemStats.lengkap} Lengkap
                        </Badge>
                    )}
                    {itemStats.kurang > 0 && (
                        <Badge color="yellow">{itemStats.kurang} Kurang</Badge>
                    )}
                    {itemStats.rusak > 0 && (
                        <Badge color="red">{itemStats.rusak} Rusak</Badge>
                    )}
                    {itemStats.tidak_punya > 0 && (
                        <Badge color="gray">
                            {itemStats.tidak_punya} Tidak Punya
                        </Badge>
                    )}
                    {cleanliness.length > 0 && (
                        <Badge color={dirtyCount > 0 ? 'yellow' : 'green'}>
                            Kebersihan {cleanCount}/{cleanliness.length} Bersih
                        </Badge>
                    )}
                </div>
            )}

            {items.length > 0 && (
                <section className="border-base-300 bg-base-100 overflow-hidden rounded-xl border">
                    <div className="border-base-200 bg-base-200/50 flex items-center justify-between border-b px-3.5 py-2">
                        <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                            <ClipboardCheck
                                className="text-primary size-3.5"
                                aria-hidden="true"
                            />
                            Pengecekan Barang
                        </h4>
                        <span className="text-muted text-[11px]">
                            {items.length} item
                        </span>
                    </div>
                    <ul className="divide-base-200 divide-y">
                        {items.map((item) => {
                            const meta =
                                CONDITION_META[item.condition] ??
                                CONDITION_META.tidak_punya;
                            return (
                                <li
                                    key={item.key}
                                    className="space-y-1 px-3.5 py-2.5 text-xs sm:text-sm"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium">
                                            {item.label ?? item.key}
                                        </span>
                                        <Badge color={meta.color}>
                                            {item.condition === 'kurang' &&
                                            item.missing_qty
                                                ? `Kurang ${item.missing_qty}`
                                                : meta.label}
                                        </Badge>
                                    </div>
                                    {item.note && (
                                        <p className="text-muted text-xs">
                                            Catatan: {item.note}
                                        </p>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}

            {cleanliness.length > 0 && (
                <section className="border-base-300 bg-base-100 overflow-hidden rounded-xl border">
                    <div className="border-base-200 bg-base-200/50 flex items-center justify-between border-b px-3.5 py-2">
                        <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                            <Sparkles
                                className="text-primary size-3.5"
                                aria-hidden="true"
                            />
                            Pengecekan Kebersihan
                        </h4>
                        <span className="text-muted text-[11px]">
                            {cleanCount}/{cleanliness.length} bersih
                        </span>
                    </div>
                    <ul className="divide-base-200 divide-y sm:grid sm:grid-cols-2 sm:divide-y-0">
                        {cleanliness.map((entry) => (
                            <li
                                key={entry.key}
                                className="border-base-200 flex items-center justify-between gap-2 px-3.5 py-2 text-xs sm:border-b"
                            >
                                <span className="font-medium">
                                    {entry.label ?? entry.key}
                                </span>
                                <Badge
                                    color={
                                        entry.status === 'bersih'
                                            ? 'green'
                                            : 'red'
                                    }
                                >
                                    {entry.status === 'bersih'
                                        ? 'Bersih'
                                        : 'Tidak Bersih'}
                                </Badge>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {!hasChecklist && legacyChecks.length > 0 && (
                <section className="border-base-300 bg-base-100 overflow-hidden rounded-xl border">
                    <div className="border-base-200 bg-base-200/50 border-b px-3.5 py-2">
                        <h4 className="text-xs font-bold uppercase tracking-wide">
                            Daftar Aset (Format Sebelumnya)
                        </h4>
                    </div>
                    <ul className="divide-base-200 divide-y">
                        {legacyChecks.map((check) => (
                            <li
                                key={check.aset_id}
                                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:text-sm"
                            >
                                <span className="font-medium">
                                    {check.name ?? 'Aset'}
                                </span>
                                <span className="text-muted text-xs">
                                    Fisik {check.actual_quantity} / tercatat{' '}
                                    {check.expected_quantity ?? '-'} &middot;{' '}
                                    {check.condition}
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {inspection.catatan && (
                <section className="border-base-300 bg-base-200/40 rounded-xl border p-3.5 text-xs sm:text-sm">
                    <p className="text-muted mb-1 text-[11px] font-bold uppercase tracking-wide">
                        Catatan untuk Fasilitator
                    </p>
                    <p className="whitespace-pre-line">{inspection.catatan}</p>
                </section>
            )}

            {findings.length > 0 && (
                <section className="border-error/30 bg-error/5 space-y-2 rounded-xl border p-3.5">
                    <h4 className="text-error flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                        <Wrench className="size-3.5" aria-hidden="true" />
                        Laporan Kerusakan ke Teknisi ({findings.length})
                    </h4>
                    <div className="space-y-1.5">
                        {findings.map((finding) => (
                            <div
                                key={finding.id}
                                className="bg-base-100 border-base-200 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs sm:text-sm"
                            >
                                <span>{finding.description}</span>
                                <StatusBadge status={finding.severity} />
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
}
