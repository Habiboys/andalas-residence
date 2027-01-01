import type { ReactNode } from 'react';
import { processTableRows, type TableColumn } from '../lib/table-data';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import {
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    Eye,
    Inbox,
    Pencil,
    Search,
    Star,
    Trash2,
    X,
    type LucideIcon,
} from 'lucide-react';

/*
 * Andalas Residen primitives.
 *
 * Rule of thumb used throughout this file: daisyUI's component class is used
 * wherever it maps one-to-one onto a real control (button, modal, table, badge,
 * tabs, input, select, textarea, skeleton). Where the app has a bespoke
 * composite that daisyUI has no counterpart for (stat card, page header), the
 * composite is built from daisyUI colour and radius tokens instead of a new
 * palette. Either way the colour comes from the two themes in app.css.
 *
 * Identifiers (NIM, barcode, room number) use the `.text-identifier` utility so
 * they line up in columns. Labels use the body face: a fixed-width font on a
 * label reads as costume, not information.
 */

// ─── BADGE ──────────────────────────────────────────────────────────────────

type BadgeColor = 'green' | 'yellow' | 'red' | 'gray' | 'blue' | 'orange';

interface BadgeProps {
    color?: BadgeColor;
    children: ReactNode;
}

const badgeTone: Record<BadgeColor, string> = {
    green: 'badge-success',
    yellow: 'badge-warning',
    red: 'badge-error',
    gray: 'badge-ghost',
    blue: 'badge-info',
    orange: 'badge-warning',
};

export function Badge({ color = 'gray', children }: BadgeProps) {
    return (
        <span
            className={`badge badge-sm h-auto shrink-0 px-2.5 py-0.5 leading-snug font-medium whitespace-nowrap ${badgeTone[color]}`}
        >
            {children}
        </span>
    );
}

// ─── STATUS BADGE ───────────────────────────────────────────────────────────

const statusMap: Record<string, { label: string; color: BadgeColor }> = {
    pending: { label: 'Menunggu', color: 'yellow' },
    terverifikasi: { label: 'Terverifikasi', color: 'green' },
    ditolak: { label: 'Ditolak', color: 'red' },
    disetujui: { label: 'Disetujui', color: 'green' },
    baru: { label: 'Baru', color: 'blue' },
    diproses: { label: 'Diproses', color: 'yellow' },
    selesai: { label: 'Selesai', color: 'green' },
    baik: { label: 'Baik', color: 'green' },
    rusak_ringan: { label: 'Rusak Ringan', color: 'yellow' },
    rusak_berat: { label: 'Rusak Berat', color: 'red' },
    hilang: { label: 'Hilang', color: 'gray' },
    kosong: { label: 'Kosong', color: 'green' },
    terisi_sebagian: { label: 'Terisi sebagian', color: 'yellow' },
    terisi: { label: 'Terisi', color: 'yellow' },
    penuh: { label: 'Penuh', color: 'red' },
    maintenance: { label: 'Dalam perawatan', color: 'gray' },
    kotor: { label: 'Kotor', color: 'orange' },
    aktif: { label: 'Aktif', color: 'green' },
    terdaftar_ta_baru: { label: 'Terdaftar TA Baru', color: 'blue' },
    nonaktif: { label: 'Nonaktif', color: 'gray' },
    calon: { label: 'Calon Penghuni', color: 'blue' },
    keluar: { label: 'Sudah Keluar', color: 'gray' },
    draft: { label: 'Draf', color: 'gray' },
    submitted: { label: 'Diajukan', color: 'blue' },
    verified: { label: 'Terverifikasi', color: 'green' },
    accepted: { label: 'Diterima', color: 'green' },
    rejected: { label: 'Ditolak', color: 'red' },
    cancelled: { label: 'Dibatalkan', color: 'gray' },
    menunggu_verifikasi: { label: 'Menunggu verifikasi', color: 'yellow' },
    menunggu_triage: { label: 'Menunggu pemeriksaan', color: 'yellow' },
    didisposisikan: { label: 'Ditugaskan', color: 'blue' },
    sedang_dikerjakan: { label: 'Sedang dikerjakan', color: 'yellow' },
    dibatalkan: { label: 'Dibatalkan', color: 'gray' },
    diajukan: { label: 'Diajukan', color: 'blue' },
    diverifikasi: { label: 'Terverifikasi', color: 'green' },
    sedang_izin: { label: 'Sedang izin', color: 'yellow' },
    sudah_sampai: { label: 'Sudah sampai', color: 'blue' },
    selesai_kembali: { label: 'Selesai kembali', color: 'green' },
    siap_checkout: { label: 'Siap check-out', color: 'blue' },
    menunggu: { label: 'Menunggu', color: 'yellow' },
    berlangsung: { label: 'Berlangsung', color: 'blue' },
    terbit: { label: 'Menunggu pembayaran', color: 'blue' },
    sebagian: { label: 'Dibayar sebagian', color: 'yellow' },
    belum_lunas: { label: 'Belum lunas', color: 'yellow' },
    lunas: { label: 'Lunas', color: 'green' },
    batal: { label: 'Dibatalkan', color: 'gray' },
    kadaluarsa: { label: 'Kedaluwarsa', color: 'gray' },
    pemasukan: { label: 'Pemasukan', color: 'green' },
    pengeluaran: { label: 'Pengeluaran', color: 'red' },
    valid: { label: 'Valid', color: 'green' },
    revisi: { label: 'Perlu Revisi', color: 'red' },
    revision: { label: 'Perlu Revisi', color: 'red' },
    alokasi_kamar: { label: 'Kamar Dialokasikan', color: 'blue' },
    menunggu_validasi: { label: 'Menunggu Validasi', color: 'yellow' },
    siap_checkin: { label: 'Siap Check-in', color: 'green' },
    checkin_fisik: { label: 'Menghuni', color: 'green' },
    kunci_dikembalikan: { label: 'Kunci Kembali', color: 'gray' },
    checkout_selesai: { label: 'Selesai', color: 'gray' },
};

export function StatusBadge({
    status,
    label,
}: {
    status: string;
    label?: string;
}) {
    const value = status.trim();
    const s = statusMap[value.toLowerCase()] ?? {
        label:
            value
                .replace(/[_-]+/g, ' ')
                .replace(/^./, (letter) => letter.toUpperCase()) ||
            'Belum tersedia',
        color: 'gray' as BadgeColor,
    };
    return <Badge color={s.color}>{label ?? s.label}</Badge>;
}

// ─── CARD ───────────────────────────────────────────────────────────────────

export function Card({
    children,
    className = '',
}: {
    children: ReactNode;
    className?: string;
}) {
    return (
        <div
            className={`card rounded-box bg-base-100 max-w-full min-w-0 shadow-xs ${className}`}
        >
            {children}
        </div>
    );
}

// ─── PAGE HEADER ────────────────────────────────────────────────────────────

interface PageHeaderProps {
    title: string;
    subtitle?: string;
    actions?: ReactNode;
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
    return (
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
                {/* Titles are bold DM Sans, matching MyUNAND's page headers. */}
                <h1 className="text-base-content text-xl font-bold tracking-tight md:text-2xl">
                    {title}
                </h1>
                {subtitle && (
                    <p className="text-base-content/70 mt-0.5 text-xs md:text-sm">
                        {subtitle}
                    </p>
                )}
            </div>
            {actions && (
                <div className="flex max-w-full flex-wrap items-center gap-2">
                    {actions}
                </div>
            )}
        </div>
    );
}

// ─── STAT CARD ──────────────────────────────────────────────────────────────

interface StatCardProps {
    label: string;
    value: string | number;
    icon?: ReactNode;
    color?: 'green' | 'gold' | 'red' | 'gray';
}

/*
 * A previous `trend` prop rendered a ▲/▼ delta. Nothing ever passed it, and a
 * delta with no comparison period behind it is a claim the app cannot support,
 * so the prop is gone rather than left as an invitation to invent one.
 */
export function StatCard({
    label,
    value,
    icon,
    color = 'green',
}: StatCardProps) {
    const tone = {
        green: 'text-success',
        gold: 'text-warning',
        red: 'text-error',
        gray: 'text-base-content',
    }[color];

    return (
        <Card className="shadow-xs">
            <div className="card-body flex-row items-center gap-4 p-4 md:p-5">
                {icon && (
                    <div className="bg-base-200 text-base-content/60 flex size-10 shrink-0 items-center justify-center rounded-full">
                        {icon}
                    </div>
                )}
                <div className="min-w-0">
                    <p className="text-base-content/60 text-xs font-medium tracking-wider uppercase">
                        {label}
                    </p>
                    <p
                        className={`text-base-content mt-0.5 text-2xl font-semibold tracking-tight break-words md:text-3xl ${tone}`}
                    >
                        {value}
                    </p>
                </div>
            </div>
        </Card>
    );
}

// ─── TABLE ──────────────────────────────────────────────────────────────────

export interface DataColumn<T> extends TableColumn<T> {
    render?: (row: T) => ReactNode;
}

export function Table<T extends Record<string, unknown>>(
    props: DataTableProps<T>,
) {
    return <DataTable {...props} />;
}

interface DataTableProps<T extends Record<string, unknown>> {
    columns: DataColumn<T>[];
    data: T[];
    searchKeys?: string[];
    searchPlaceholder?: string;
    filters?: ReactNode;
    /** Aksi toolbar (mis. tombol "Tambah"), ditampilkan di kanan. */
    actions?: ReactNode;
    onRowClick?: (row: T) => void;
    defaultPerPage?: number;
    emptyMessage?: string;
    server?: DataTableServerState;
}

export type DataTableQuery = {
    search: string;
    page: number;
    perPage: number;
    sortBy: string | null;
    sortDirection: 'asc' | 'desc';
    filters: Record<string, string>;
};

export type DataTableServerState = DataTableQuery & {
    total: number;
    lastPage: number;
    loading?: boolean;
    error?: string | null;
    onChange: (query: DataTableQuery) => void;
};

function ToolbarFilter<T extends Record<string, unknown>>({
    col,
    value,
    onChange,
}: {
    col: DataColumn<T>;
    value: string;
    onChange: (value: string) => void;
}) {
    if (!col.filter || col.filter.type !== 'select') {
        return null;
    }

    return (
        <select
            className="select select-sm w-auto shrink-0"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-label={`Filter ${col.label}`}
        >
            <option value="">Semua {col.label}</option>
            {(col.filter.options ?? []).map((option) => {
                const optionValue =
                    typeof option === 'string' ? option : option.value;
                const optionLabel =
                    typeof option === 'string' ? option : option.label;

                return (
                    <option key={optionValue} value={optionValue}>
                        {optionLabel}
                    </option>
                );
            })}
        </select>
    );
}

function SortIcon({ active, dir }: { active: boolean; dir: 'asc' | 'desc' }) {
    if (!active) {
        return <ArrowUpDown className="size-3 opacity-40" aria-hidden="true" />;
    }
    return dir === 'asc' ? (
        <ArrowUp className="size-3" aria-hidden="true" />
    ) : (
        <ArrowDown className="size-3" aria-hidden="true" />
    );
}

function PageButton({
    onClick,
    disabled,
    active,
    children,
    label,
}: {
    onClick: () => void;
    disabled?: boolean;
    active?: boolean;
    children: ReactNode;
    label: string;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            className={`btn btn-sm join-item ${active ? 'btn-primary' : 'btn-ghost'}`}
        >
            {children}
        </button>
    );
}

export function DataTable<T extends Record<string, unknown>>({
    columns: inputColumns,
    data,
    searchKeys = [],
    searchPlaceholder = 'Cari…',
    filters,
    actions,
    onRowClick,
    defaultPerPage = 10,
    emptyMessage = 'Belum ada data di sini',
    server,
}: DataTableProps<T>) {
    const visibleColumns: DataColumn<T>[] =
        onRowClick &&
        !inputColumns.some(
            (column) =>
                column.action || /^(aksi|action|actions)$/i.test(column.key),
        )
            ? [
                  ...inputColumns,
                  {
                      key: 'actions',
                      label: 'Aksi',
                      action: true,
                      render: (row: T) => (
                          <IconButton
                              label="Lihat detail"
                              icon={Eye}
                              tone="text-info hover:bg-info/10"
                              onClick={() => onRowClick(row)}
                          />
                      ),
                  },
              ]
            : inputColumns;
    const columns = visibleColumns.map((column) => {
        const action =
            column.action ?? /^(aksi|action|actions)$/i.test(column.key);
        return {
            ...column,
            label: action ? column.label.trim() || 'Aksi' : column.label,
            action,
            sortable: action ? false : (column.sortable ?? true),
            filter: action ? undefined : column.filter,
        };
    });
    const [search, setSearch] = useState(server?.search ?? '');
    const [sortKey, setSortKey] = useState<string | null>(
        server?.sortBy ?? null,
    );
    const [sortDir, setSortDir] = useState<'asc' | 'desc'>(
        server?.sortDirection ?? 'asc',
    );
    const [page, setPage] = useState(server?.page ?? 1);
    const [perPage, setPerPage] = useState(server?.perPage ?? defaultPerPage);
    const [columnFilters, setColumnFilters] = useState<Record<string, string>>(
        server?.filters ?? {},
    );
    const serverQueryRef = useRef(server);
    const serverSearchRef = useRef(server?.search ?? '');
    const localQueryRef = useRef<DataTableQuery>({
        search,
        page,
        perPage,
        sortBy: sortKey,
        sortDirection: sortDir,
        filters: columnFilters,
    });
    localQueryRef.current = {
        search,
        page,
        perPage,
        sortBy: sortKey,
        sortDirection: sortDir,
        filters: columnFilters,
    };

    useEffect(() => {
        serverQueryRef.current = server;
    }, [server]);

    const serverFiltersKey = JSON.stringify(server?.filters ?? {});
    useEffect(() => {
        const current = serverQueryRef.current;
        if (!current) {
            return;
        }

        setSearch(current.search);
        setSortKey(current.sortBy);
        setSortDir(current.sortDirection);
        setPage(current.page);
        setPerPage(current.perPage);
        setColumnFilters(current.filters);
        serverSearchRef.current = current.search;
    }, [
        server?.search,
        server?.sortBy,
        server?.sortDirection,
        server?.page,
        server?.perPage,
        serverFiltersKey,
    ]);

    useEffect(() => {
        if (!serverQueryRef.current || search === serverSearchRef.current) {
            return;
        }

        const timeout = window.setTimeout(() => {
            serverSearchRef.current = search;
            const current = serverQueryRef.current;
            const query = localQueryRef.current;
            current?.onChange({
                ...query,
                search,
                page: 1,
            });
        }, 350);

        return () => window.clearTimeout(timeout);
    }, [search]);

    const filterable = columns.filter((c) => c.filter?.type === 'select');
    const activeFilterCount =
        Object.values(columnFilters).filter(Boolean).length;

    useEffect(() => {
        if (!server) {
            setPage(1);
        }
    }, [data.length, search, columnFilters]);

    const setFilter = (key: string, value: string) => {
        const filters = { ...columnFilters, [key]: value };
        setColumnFilters(filters);
        setPage(1);
        server?.onChange({
            search,
            page: 1,
            perPage,
            sortBy: sortKey,
            sortDirection: sortDir,
            filters,
        });
    };

    const clearFilters = () => {
        setColumnFilters({});
        setSearch('');
        setPage(1);
        if (server) {
            serverSearchRef.current = '';
            server.onChange({
                search: '',
                page: 1,
                perPage,
                sortBy: sortKey,
                sortDirection: sortDir,
                filters: {},
            });
        }
    };

    const processed = useMemo(
        () =>
            processTableRows(data, columns, {
                search,
                searchKeys,
                sortKey,
                sortDir,
                columnFilters,
            }),
        [data, columns, search, searchKeys, sortKey, sortDir, columnFilters],
    );

    const totalRows = server?.total ?? processed.length;
    const totalPages = Math.max(
        1,
        server?.lastPage ?? Math.ceil(totalRows / perPage),
    );
    const safePage = server?.page ?? Math.min(page, totalPages);
    const paginated = server
        ? data
        : processed.slice((safePage - 1) * perPage, safePage * perPage);
    const from = totalRows === 0 ? 0 : (safePage - 1) * perPage + 1;
    const to = Math.min(from + paginated.length - 1, totalRows);

    const changePage = (nextPage: number) => {
        setPage(nextPage);
        server?.onChange({
            search,
            page: nextPage,
            perPage,
            sortBy: sortKey,
            sortDirection: sortDir,
            filters: columnFilters,
        });
    };

    const toggleSort = (key: string) => {
        let nextSortKey: string | null = key;
        let nextSortDirection: 'asc' | 'desc' = 'asc';
        if (sortKey !== key) {
            setSortKey(key);
            setSortDir('asc');
        } else if (sortDir === 'asc') {
            setSortDir('desc');
            nextSortDirection = 'desc';
        } else {
            setSortKey(null);
            nextSortKey = null;
        }
        setPage(1);
        server?.onChange({
            search,
            page: 1,
            perPage,
            sortBy: nextSortKey,
            sortDirection: nextSortDirection,
            filters: columnFilters,
        });
    };

    const pageNumbers = (): (number | 'gap')[] => {
        if (totalPages <= 7) {
            return Array.from({ length: totalPages }, (_, i) => i + 1);
        }

        const nums: (number | 'gap')[] = [1];

        if (safePage > 3) {
            nums.push('gap');
        }

        for (
            let i = Math.max(2, safePage - 1);
            i <= Math.min(totalPages - 1, safePage + 1);
            i++
        ) {
            nums.push(i);
        }

        if (safePage < totalPages - 2) {
            nums.push('gap');
        }

        nums.push(totalPages);

        return nums;
    };

    const isFiltered = search.trim().length > 0 || activeFilterCount > 0;

    return (
        <div className="rounded-box border-base-200 bg-base-100 min-w-0 overflow-hidden border">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3">
                <div className="w-full sm:w-64">
                    <label className="input input-sm w-full">
                        <Search
                            className="size-3.5 opacity-50"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={searchPlaceholder}
                            aria-label={searchPlaceholder}
                        />
                        {search && (
                            <button
                                type="button"
                                onClick={() => setSearch('')}
                                className="btn btn-circle btn-ghost btn-xs"
                                aria-label="Hapus pencarian"
                            >
                                <X className="size-3.5" aria-hidden="true" />
                            </button>
                        )}
                    </label>
                </div>

                <div className="flex max-w-full flex-wrap items-center gap-2 sm:ml-auto">
                    {filterable.map((col) => (
                        <ToolbarFilter
                            key={col.key}
                            col={col}
                            value={columnFilters[col.key] ?? ''}
                            onChange={(value) => setFilter(col.key, value)}
                        />
                    ))}
                    {filters}
                    {actions && (
                        <div className="flex max-w-full flex-wrap items-center gap-2 sm:ml-auto">
                            {actions}
                        </div>
                    )}
                </div>
            </div>

            <div className="overflow-x-auto px-4">
                <table
                    className="table-sm table-zebra table w-full table-auto"
                    aria-busy={server?.loading ?? false}
                >
                    <thead>
                        <tr className="text-base-content/60 text-xs uppercase">
                            <th className="text-center">No.</th>
                            {columns.map((col) => (
                                <th
                                    key={col.key}
                                    className={
                                        col.action
                                            ? 'text-right whitespace-nowrap'
                                            : undefined
                                    }
                                    aria-sort={
                                        sortKey === col.key
                                            ? sortDir === 'asc'
                                                ? 'ascending'
                                                : 'descending'
                                            : undefined
                                    }
                                >
                                    {col.sortable ? (
                                        <button
                                            type="button"
                                            onClick={() => toggleSort(col.key)}
                                            className="hover:text-base-content inline-flex items-center gap-1 uppercase"
                                            aria-label={`Urutkan berdasarkan ${col.label}`}
                                        >
                                            {col.label}
                                            <SortIcon
                                                active={sortKey === col.key}
                                                dir={sortDir}
                                            />
                                        </button>
                                    ) : (
                                        <span>{col.label}</span>
                                    )}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="text-base-content text-sm">
                        {server?.loading ? (
                            <tr>
                                <td colSpan={columns.length + 1}>
                                    <p className="text-muted py-10 text-center text-sm">
                                        Memuat data...
                                    </p>
                                </td>
                            </tr>
                        ) : paginated.length === 0 ? (
                            <tr>
                                <td colSpan={columns.length + 1}>
                                    <div className="flex flex-col items-center gap-2 py-12 text-center">
                                        <Inbox
                                            className="text-base-content/30 size-7"
                                            aria-hidden="true"
                                        />
                                        <p className="text-muted text-sm">
                                            {isFiltered
                                                ? `Tidak ada data yang cocok dengan pencarian atau filter saat ini.`
                                                : emptyMessage}
                                        </p>
                                        {isFiltered && (
                                            <button
                                                type="button"
                                                onClick={clearFilters}
                                                className="btn btn-ghost btn-xs text-base-content/60 gap-1.5"
                                            >
                                                <X
                                                    className="size-3.5"
                                                    aria-hidden="true"
                                                />
                                                Bersihkan pencarian &amp; filter
                                            </button>
                                        )}
                                    </div>
                                </td>
                            </tr>
                        ) : (
                            paginated.map((row, i) => (
                                <tr
                                    key={
                                        typeof row.id === 'string' ||
                                        typeof row.id === 'number'
                                            ? row.id
                                            : i
                                    }
                                    onClick={
                                        onRowClick
                                            ? () => onRowClick(row)
                                            : undefined
                                    }
                                    onKeyDown={
                                        onRowClick
                                            ? (e) => {
                                                  if (
                                                      e.target ===
                                                          e.currentTarget &&
                                                      (e.key === 'Enter' ||
                                                          e.key === ' ')
                                                  ) {
                                                      e.preventDefault();
                                                      onRowClick(row);
                                                  }
                                              }
                                            : undefined
                                    }
                                    tabIndex={onRowClick ? 0 : undefined}
                                    className={
                                        'hover:bg-primary/15 ' +
                                        (onRowClick ? 'cursor-pointer' : '')
                                    }
                                >
                                    <td className="text-base-content/50 text-center text-xs font-medium">
                                        {from + i}
                                    </td>
                                    {columns.map((col) => (
                                        <td
                                            key={col.key}
                                            className={
                                                col.action
                                                    ? 'text-right whitespace-nowrap'
                                                    : ''
                                            }
                                            onClick={
                                                col.action
                                                    ? (event) =>
                                                          event.stopPropagation()
                                                    : undefined
                                            }
                                        >
                                            {col.render
                                                ? col.render(row)
                                                : typeof row[col.key] ===
                                                        'string' ||
                                                    typeof row[col.key] ===
                                                        'number'
                                                  ? String(row[col.key])
                                                  : ''}
                                        </td>
                                    ))}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {server?.error && (
                <p role="alert" className="text-error px-4 pb-2 text-sm">
                    {server.error}
                </p>
            )}

            <div className="border-base-200 mt-0 flex flex-col gap-2 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-base-content/60 text-xs">
                    {totalRows === 0
                        ? 'Tidak ada baris untuk ditampilkan'
                        : `Menampilkan ${from}-${to} dari ${totalRows} data`}
                </span>

                <div className="flex max-w-full flex-wrap items-center gap-3">
                    <label className="text-base-content/60 flex items-center gap-1.5 text-xs">
                        Tampil
                        <select
                            value={perPage}
                            disabled={server?.loading}
                            onChange={(e) => {
                                const nextPerPage = Number(e.target.value);
                                setPerPage(nextPerPage);
                                setPage(1);
                                server?.onChange({
                                    search,
                                    page: 1,
                                    perPage: nextPerPage,
                                    sortBy: sortKey,
                                    sortDirection: sortDir,
                                    filters: columnFilters,
                                });
                            }}
                            className="select select-xs w-18"
                            aria-label="Baris per halaman"
                        >
                            {[...new Set([defaultPerPage, 10, 25, 50, 100])]
                                .sort((a, b) => a - b)
                                .map((n) => (
                                    <option key={n}>{n}</option>
                                ))}
                        </select>
                    </label>

                    {totalPages > 1 && (
                        <div
                            className="join max-w-full overflow-x-auto"
                            aria-label="Navigasi halaman"
                        >
                            <PageButton
                                onClick={() => changePage(1)}
                                disabled={safePage === 1 || server?.loading}
                                label="Halaman pertama"
                            >
                                <ChevronsLeft
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                            </PageButton>
                            <PageButton
                                onClick={() =>
                                    changePage(Math.max(1, safePage - 1))
                                }
                                disabled={safePage === 1 || server?.loading}
                                label="Halaman sebelumnya"
                            >
                                <ChevronLeft
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                            </PageButton>

                            {pageNumbers().map((n, i) =>
                                n === 'gap' ? (
                                    <span
                                        key={`gap-${i}`}
                                        className="join-item px-1 text-xs"
                                        aria-hidden="true"
                                    >
                                        …
                                    </span>
                                ) : (
                                    <PageButton
                                        key={n}
                                        active={n === safePage}
                                        onClick={() => changePage(n)}
                                        disabled={server?.loading}
                                        label={`Halaman ${n}`}
                                    >
                                        {n}
                                    </PageButton>
                                ),
                            )}

                            <PageButton
                                onClick={() =>
                                    changePage(
                                        Math.min(totalPages, safePage + 1),
                                    )
                                }
                                disabled={
                                    safePage === totalPages || server?.loading
                                }
                                label="Halaman berikutnya"
                            >
                                <ChevronRight
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                            </PageButton>
                            <PageButton
                                onClick={() => changePage(totalPages)}
                                disabled={
                                    safePage === totalPages || server?.loading
                                }
                                label="Halaman terakhir"
                            >
                                <ChevronsRight
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                            </PageButton>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// ─── EMPTY STATE ────────────────────────────────────────────────────────────

export function EmptyState({
    title,
    desc,
    action,
}: {
    title: string;
    desc?: string;
    action?: ReactNode;
}) {
    return (
        <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
            <p className="text-base-content text-sm font-medium">{title}</p>
            {desc && <p className="text-muted max-w-sm text-sm">{desc}</p>}
            {action && <div className="mt-2">{action}</div>}
        </div>
    );
}

// ─── MODAL ──────────────────────────────────────────────────────────────────

interface ModalProps {
    open: boolean;
    onClose: () => void;
    title?: string;
    children: ReactNode;
    width?: string;
}

/*
 * Built on the native <dialog> element, which gives Escape-to-close, a focus
 * trap and inert background content from the platform instead of from
 * hand-rolled key handlers. daisyUI styles it through `modal` / `modal-box`.
 */
export function Modal({
    open,
    onClose,
    title,
    children,
    width = 'max-w-lg',
}: ModalProps) {
    const ref = useRef<HTMLDialogElement>(null);
    const prevOpenRef = useRef(open);
    const [sessionKey, setSessionKey] = useState(0);

    useEffect(() => {
        const dialog = ref.current;

        if (open && !prevOpenRef.current) {
            setSessionKey((k) => k + 1);
        }
        prevOpenRef.current = open;

        if (!dialog) {
            return;
        }

        if (open && !dialog.open) {
            dialog.showModal();
        } else if (!open && dialog.open) {
            dialog.close();
        }
    }, [open]);

    return (
        <dialog
            ref={ref}
            className="modal modal-bottom sm:modal-middle"
            onClose={onClose}
        >
            <div
                className={`modal-box flex max-h-[calc(100vh-5em)] flex-col overflow-hidden p-0 ${width}`}
            >
                {title && (
                    <div className="border-base-200 flex shrink-0 items-start justify-between gap-3 border-b px-5 py-3">
                        <h2 className="text-base-content text-base font-semibold">
                            {title}
                        </h2>
                        <button
                            type="button"
                            onClick={onClose}
                            className="btn btn-ghost btn-xs btn-square"
                            aria-label="Tutup"
                        >
                            <X className="size-4" aria-hidden="true" />
                        </button>
                    </div>
                )}
                <div
                    key={sessionKey}
                    className="flex-1 overflow-y-auto px-5 py-4"
                >
                    {children}
                </div>
            </div>
            <form method="dialog" className="modal-backdrop">
                <button aria-label="Tutup dialog" onClick={onClose} />
            </form>
        </dialog>
    );
}

// ─── CONFIRM DIALOG ─────────────────────────────────────────────────────────

interface ConfirmDialogProps {
    open: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title?: string;
    message?: ReactNode;
    confirmLabel?: string;
    cancelLabel?: string;
    loading?: boolean;
}

export function ConfirmDialog({
    open,
    onClose,
    onConfirm,
    title = 'Konfirmasi Hapus',
    message = 'Data ini akan dihapus. Tindakan ini tidak bisa dibatalkan.',
    confirmLabel = 'Hapus',
    cancelLabel = 'Batal',
    loading = false,
}: ConfirmDialogProps) {
    return (
        <Modal open={open} onClose={onClose} title={title} width="max-w-md">
            <div className="text-muted text-sm leading-relaxed">{message}</div>
            <div className="modal-action">
                <Button
                    variant="secondary"
                    onClick={onClose}
                    disabled={loading}
                >
                    {cancelLabel}
                </Button>
                <Button variant="danger" onClick={onConfirm} disabled={loading}>
                    {loading ? 'Memproses…' : confirmLabel}
                </Button>
            </div>
        </Modal>
    );
}

// ─── DRAWER ─────────────────────────────────────────────────────────────────

interface DrawerProps {
    open: boolean;
    onClose: () => void;
    title?: string;
    subtitle?: string;
    children: ReactNode;
    width?: string;
    footer?: ReactNode;
}

/*
 * A right-anchored sheet. `modal-end` is daisyUI's own side-aligned modal, so
 * this reuses the modal surface and its platform accessibility rather than the
 * checkbox-toggle drawer, which cannot be opened from arbitrary state.
 */
export function Drawer({
    open,
    onClose,
    title,
    subtitle,
    children,
    width = 'max-w-md',
    footer,
}: DrawerProps) {
    const ref = useRef<HTMLDialogElement>(null);
    const prevOpenRef = useRef(open);
    const [sessionKey, setSessionKey] = useState(0);

    useEffect(() => {
        const dialog = ref.current;

        if (open && !prevOpenRef.current) {
            setSessionKey((k) => k + 1);
        }
        prevOpenRef.current = open;

        if (!dialog) {
            return;
        }

        if (open && !dialog.open) {
            dialog.showModal();
        } else if (!open && dialog.open) {
            dialog.close();
        }
    }, [open]);

    return (
        <dialog ref={ref} className="modal modal-end" onClose={onClose}>
            <div
                className={`modal-box ${width} rounded-box mr-0 flex h-full max-h-screen flex-col overflow-hidden p-0`}
            >
                <div className="border-base-200 flex shrink-0 items-start justify-between gap-3 border-b px-5 py-3">
                    <div className="min-w-0">
                        {title && (
                            <h2 className="text-base-content text-base font-semibold">
                                {title}
                            </h2>
                        )}
                        {subtitle && (
                            <p className="text-base-content/60 mt-0.5 text-xs">
                                {subtitle}
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="btn btn-ghost btn-xs btn-square"
                        aria-label="Tutup panel"
                    >
                        <X className="size-4" aria-hidden="true" />
                    </button>
                </div>

                <div
                    key={sessionKey}
                    className="flex-1 overflow-y-auto px-5 py-4"
                >
                    {children}
                </div>

                {footer && (
                    <div className="modal-action border-base-200 mt-0 shrink-0 border-t px-5 py-3">
                        {footer}
                    </div>
                )}
            </div>
            <form method="dialog" className="modal-backdrop">
                <button aria-label="Tutup panel" onClick={onClose} />
            </form>
        </dialog>
    );
}

// ─── FORM FIELD ─────────────────────────────────────────────────────────────

/*
 * daisyUI 5 dropped the old `form-control` / `label-text` pair; the replacement
 * is `fieldset` with a `fieldset-legend`, which is what an accessible grouping
 * of label plus control actually is.
 */
export function FormField({
    label,
    children,
    hint,
    error,
}: {
    label: string;
    children: ReactNode;
    hint?: string;
    error?: string;
}) {
    return (
        <fieldset className="fieldset">
            <legend className="fieldset-legend text-muted text-xs font-medium">
                {label}
            </legend>
            {children}
            {error && (
                <p role="alert" className="fieldset-label text-error text-xs">
                    {error}
                </p>
            )}
            {hint && (
                <p className="fieldset-label text-muted text-xs">{hint}</p>
            )}
        </fieldset>
    );
}

export const inputClass = 'input w-full';
export const selectClass = 'select w-full';
export const textareaClass = 'textarea w-full';

// ─── STARS ──────────────────────────────────────────────────────────────────

export function Stars({ value, max = 5 }: { value: number; max?: number }) {
    return (
        <span
            className="inline-flex items-center gap-0.5"
            aria-label={`${value} dari ${max}`}
        >
            {Array.from({ length: max }, (_, i) => (
                <Star
                    key={i}
                    className={`size-3.5 ${i < value ? 'fill-accent text-accent' : 'text-base-300'}`}
                    aria-hidden="true"
                />
            ))}
        </span>
    );
}

// ─── BUTTON ─────────────────────────────────────────────────────────────────

type BtnVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

interface ButtonProps {
    variant?: BtnVariant;
    children: ReactNode;
    onClick?: () => void;
    type?: 'button' | 'submit';
    disabled?: boolean;
    className?: string;
    size?: 'sm' | 'md';
    form?: string;
}

const btnTone: Record<BtnVariant, string> = {
    primary: 'btn-primary',
    secondary: 'btn-outline',
    danger: 'btn-error',
    ghost: 'btn-ghost',
};

export function Button({
    variant = 'primary',
    children,
    onClick,
    type = 'button',
    disabled,
    className = '',
    size = 'md',
    form,
}: ButtonProps) {
    return (
        <button
            type={type}
            onClick={onClick}
            disabled={disabled}
            form={form}
            className={`btn ${size === 'sm' ? 'btn-sm' : ''} ${btnTone[variant]} ${className}`}
        >
            {children}
        </button>
    );
}

// ─── ICON BUTTON & ROW ACTIONS ──────────────────────────────────────────────

const iconBtnSize = { xs: 'btn-xs', sm: 'btn-sm', md: 'btn-md' } as const;
const iconBtnIconSize = { xs: 14, sm: 16, md: 18 } as const;

/*
 * MyUNAND row actions use borderless ghost buttons with semantic icon colours
 * and tooltips that preserve a visible explanation of each action.
 */
export function IconButton({
    label,
    icon: Icon,
    onClick,
    tone = 'text-info hover:bg-info/10',
    size = 'xs',
    tooltipPosition = 'tooltip-top',
    disabled = false,
    className = '',
}: {
    label: string;
    icon: LucideIcon;
    onClick?: () => void;
    tone?: string;
    size?: keyof typeof iconBtnSize;
    tooltipPosition?: string;
    disabled?: boolean;
    className?: string;
}) {
    return (
        <TooltipProvider delayDuration={150}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <button
                        type="button"
                        onClick={onClick}
                        disabled={disabled}
                        aria-label={label}
                        className={`btn btn-ghost btn-square shrink-0 ${iconBtnSize[size]} ${tone} ${className}`}
                    >
                        <Icon size={iconBtnIconSize[size]} aria-hidden="true" />
                    </button>
                </TooltipTrigger>
                <TooltipContent
                    side={
                        tooltipPosition === 'tooltip-bottom' ? 'bottom' : 'top'
                    }
                    className="z-[100]"
                >
                    {label}
                </TooltipContent>
            </Tooltip>
        </TooltipProvider>
    );
}

export function RowActions({
    onDetail,
    onEdit,
    onDelete,
    extra,
}: {
    onDetail?: () => void;
    onEdit?: () => void;
    onDelete?: () => void;
    extra?: ReactNode;
}) {
    return (
        <div
            className="inline-flex shrink-0 items-center justify-end gap-1 whitespace-nowrap"
            onClick={(event) => event.stopPropagation()}
        >
            {onDetail && (
                <IconButton
                    label="Lihat detail"
                    icon={Eye}
                    tone="text-info hover:bg-info/10"
                    onClick={onDetail}
                />
            )}
            {onEdit && (
                <IconButton
                    label="Ubah data"
                    icon={Pencil}
                    tone="text-warning hover:bg-warning/10"
                    onClick={onEdit}
                />
            )}
            {onDelete && (
                <IconButton
                    label="Hapus data"
                    icon={Trash2}
                    tone="text-error hover:bg-error/10"
                    onClick={onDelete}
                />
            )}
            {extra}
        </div>
    );
}

// ─── TABS ───────────────────────────────────────────────────────────────────

interface TabsProps {
    tabs: string[];
    active: number;
    onChange: (i: number) => void;
}

export function Tabs({ tabs, active, onChange }: TabsProps) {
    return (
        <div
            role="tablist"
            className="tabs tabs-box mb-4 w-fit max-w-full flex-nowrap overflow-x-auto"
        >
            {tabs.map((t, i) => (
                <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={active === i}
                    onClick={() => onChange(i)}
                    className={`tab shrink-0 whitespace-nowrap ${active === i ? 'tab-active' : ''}`}
                >
                    {t}
                </button>
            ))}
        </div>
    );
}

// ─── SKELETON ───────────────────────────────────────────────────────────────

export function Skeleton({ className = '' }: { className?: string }) {
    return <div className={`skeleton ${className}`} />;
}

export function TableSkeleton({
    rows = 5,
    cols = 4,
}: {
    rows?: number;
    cols?: number;
}) {
    return (
        <div className="space-y-3 p-2" aria-hidden="true">
            <div className="flex gap-3">
                {Array.from({ length: cols }).map((_, i) => (
                    <Skeleton key={i} className="h-3 flex-1" />
                ))}
            </div>
            {Array.from({ length: rows }).map((_, r) => (
                <div key={r} className="flex gap-3">
                    {Array.from({ length: cols }).map((_, c) => (
                        <Skeleton key={c} className="h-3 flex-1" />
                    ))}
                </div>
            ))}
        </div>
    );
}

export function CardSkeleton({ items = 3 }: { items?: number }) {
    return (
        <div className="grid gap-4" aria-hidden="true">
            {Array.from({ length: items }).map((_, i) => (
                <div
                    key={i}
                    className="rounded-box border-base-300 bg-base-100 space-y-3 border p-5"
                >
                    <Skeleton className="h-4 w-1/3" />
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-2/3" />
                </div>
            ))}
        </div>
    );
}
