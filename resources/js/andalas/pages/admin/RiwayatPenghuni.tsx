import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    Building2,
    Calendar,
    CheckCircle2,
    FileSpreadsheet,
    History,
    RotateCcw,
    Search,
    Users,
} from 'lucide-react';
import { show as residentShow } from '@/routes/andalas/mahasiswa';
import { exportMethod as exportHistory } from '@/routes/andalas/riwayat-penghuni';
import {
    Badge,
    Button,
    Card,
    DataTable,
    PageHeader,
    type DataColumn,
} from '../../components/ui';
import { formatDate } from '../../lib/format';

type HistoryRecord = {
    id: string;
    resident_id?: string | null;
    source: 'sistem' | 'arsip_lama';
    year: number;
    period_label: string;
    gedung_id: string;
    gedung_kode: string;
    gedung_nama: string;
    kamar_nomor: string;
    nama: string;
    nim_nip: string;
    email: string;
    no_hp: string;
    gender: string;
    kategori: string;
    prodi: string;
    angkatan: string;
    tanggal_mulai?: string | null;
    tanggal_selesai?: string | null;
    status: string;
};

type YearlySummaryRow = {
    year: number;
    gedung_id: string;
    gedung_kode: string;
    gedung_nama: string;
    total: number;
    aktif: number;
    berakhir: number;
    arsip: number;
};

type GedungOption = {
    id: string;
    kode_gedung: string;
    nama_gedung: string;
};

type Props = {
    records?: HistoryRecord[];
    yearly_summary?: YearlySummaryRow[];
    years?: number[];
    gedung?: GedungOption[];
};

const STATUS_BADGE: Record<
    string,
    { label: string; color: 'green' | 'gray' | 'blue' }
> = {
    aktif: { label: 'Aktif Menghuni', color: 'green' },
    berakhir: { label: 'Selesai / Keluar', color: 'gray' },
    arsip: { label: 'Arsip Lama', color: 'blue' },
};

export default function RiwayatPenghuni({
    records = [],
    years = [],
    gedung = [],
}: Props) {
    const [search, setSearch] = useState('');
    const [yearFilter, setYearFilter] = useState('');
    const [gedungFilter, setGedungFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');

    const filteredRecords = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return records.filter((row) => {
            if (yearFilter !== '' && String(row.year) !== yearFilter) {
                return false;
            }
            if (gedungFilter !== '' && row.gedung_id !== gedungFilter) {
                return false;
            }
            if (statusFilter !== '' && row.status !== statusFilter) {
                return false;
            }
            if (needle !== '') {
                const haystack = [
                    row.nama,
                    row.nim_nip,
                    row.email,
                    row.gedung_nama,
                    row.kamar_nomor,
                    row.prodi,
                    row.period_label,
                    String(row.year),
                ]
                    .join(' ')
                    .toLowerCase();
                if (!haystack.includes(needle)) {
                    return false;
                }
            }
            return true;
        });
    }, [records, search, yearFilter, gedungFilter, statusFilter]);

    const filteredSummary = useMemo(() => {
        const map = new Map<string, YearlySummaryRow>();
        for (const row of filteredRecords) {
            const key = `${row.year}|${row.gedung_id}`;
            const current = map.get(key) ?? {
                year: row.year,
                gedung_id: row.gedung_id,
                gedung_kode: row.gedung_kode,
                gedung_nama: row.gedung_nama,
                total: 0,
                aktif: 0,
                berakhir: 0,
                arsip: 0,
            };
            current.total += 1;
            if (row.status === 'aktif') {
                current.aktif += 1;
            } else if (row.status === 'berakhir') {
                current.berakhir += 1;
            } else {
                current.arsip += 1;
            }
            map.set(key, current);
        }
        return Array.from(map.values()).sort((a, b) => {
            if (b.year !== a.year) {
                return b.year - a.year;
            }
            return a.gedung_kode.localeCompare(b.gedung_kode);
        });
    }, [filteredRecords]);

    const stats = useMemo(
        () => ({
            total: filteredRecords.length,
            aktif: filteredRecords.filter((r) => r.status === 'aktif').length,
            selesai: filteredRecords.filter((r) => r.status !== 'aktif').length,
            yearsCount: new Set(filteredRecords.map((r) => r.year)).size,
        }),
        [filteredRecords],
    );

    const exportUrl = useMemo(() => {
        const query: Record<string, string> = {};
        if (yearFilter) {
            query.year = yearFilter;
        }
        if (gedungFilter) {
            query.gedung_id = gedungFilter;
        }
        if (statusFilter) {
            query.status = statusFilter;
        }
        if (search.trim()) {
            query.search = search.trim();
        }
        return exportHistory.url(
            Object.keys(query).length > 0 ? { query } : undefined,
        );
    }, [yearFilter, gedungFilter, statusFilter, search]);

    const hasFilters = Boolean(
        search || yearFilter || gedungFilter || statusFilter,
    );

    const columns: DataColumn<HistoryRecord>[] = [
        {
            key: 'year',
            label: 'Tahun / Periode',
            value: (r) => `${r.year} ${r.period_label}`,
            render: (r) => (
                <div className="space-y-0.5">
                    <p className="text-sm font-bold">{r.year}</p>
                    <p className="text-muted text-xs">{r.period_label}</p>
                </div>
            ),
        },
        {
            key: 'gedung_nama',
            label: 'Asrama & Kamar',
            value: (r) => `${r.gedung_nama} ${r.kamar_nomor}`,
            render: (r) => (
                <div className="space-y-0.5">
                    <p className="text-xs font-semibold">{r.gedung_nama}</p>
                    {r.kamar_nomor !== '-' && (
                        <span className="text-identifier bg-base-200 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium">
                            Kamar {r.kamar_nomor}
                        </span>
                    )}
                </div>
            ),
        },
        {
            key: 'nama',
            label: 'Penghuni',
            value: (r) => `${r.nama} ${r.nim_nip}`,
            render: (r) => (
                <div className="space-y-0.5">
                    {r.resident_id ? (
                        <Link
                            href={residentShow.url(r.resident_id)}
                            className="link link-hover hover:text-primary font-semibold"
                        >
                            {r.nama}
                        </Link>
                    ) : (
                        <p className="font-semibold">{r.nama}</p>
                    )}
                    <p className="text-identifier text-muted text-xs">
                        {r.nim_nip}
                    </p>
                </div>
            ),
        },
        {
            key: 'kategori',
            label: 'Kategori & Prodi',
            value: (r) => `${r.kategori} ${r.prodi}`,
            render: (r) => (
                <div className="space-y-0.5 text-xs">
                    <p className="font-medium">{r.kategori}</p>
                    <p className="text-muted">
                        {r.prodi}
                        {r.angkatan !== '-' ? ` · Angkatan ${r.angkatan}` : ''}
                    </p>
                </div>
            ),
        },
        {
            key: 'masa_huni',
            label: 'Masa Huni',
            render: (r) => (
                <div className="text-xs">
                    <p>Masuk: {formatDate(r.tanggal_mulai)}</p>
                    <p className="text-muted">
                        Keluar:{' '}
                        {r.tanggal_selesai
                            ? formatDate(r.tanggal_selesai)
                            : r.status === 'aktif'
                              ? 'Masih aktif'
                              : '-'}
                    </p>
                </div>
            ),
        },
        {
            key: 'status',
            label: 'Status',
            render: (r) => {
                const meta = STATUS_BADGE[r.status] ?? {
                    label: r.status,
                    color: 'gray' as const,
                };
                return <Badge color={meta.color}>{meta.label}</Badge>;
            },
        },
    ];

    return (
        <div className="space-y-5">
            <PageHeader
                title="Riwayat Penghuni"
                subtitle="Rekam jejak penghuni asrama dari tahun ke tahun di setiap gedung, lengkap dengan rekap tahunan dan ekspor Excel."
                actions={
                    <a
                        href={exportUrl}
                        className="btn btn-outline btn-success btn-sm gap-2"
                    >
                        <FileSpreadsheet className="size-4" />
                        Export Excel
                    </a>
                }
            />

            {/* KPI Strip */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-primary/15 text-primary flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <Users className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Total Riwayat
                        </p>
                        <p className="text-2xl font-bold">{stats.total}</p>
                    </div>
                </div>
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-success/15 text-success flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <CheckCircle2 className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Aktif Menghuni
                        </p>
                        <p className="text-success text-2xl font-bold">
                            {stats.aktif}
                        </p>
                    </div>
                </div>
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-base-200 text-base-content/75 flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <History className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Selesai / Arsip
                        </p>
                        <p className="text-2xl font-bold">{stats.selesai}</p>
                    </div>
                </div>
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-info/15 text-info flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <Calendar className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Rentang Tahun
                        </p>
                        <p className="text-info text-2xl font-bold">
                            {stats.yearsCount}
                        </p>
                    </div>
                </div>
            </div>

            {/* Filter Toolbar */}
            <Card className="p-4">
                <div className="grid gap-3 md:grid-cols-12">
                    <div className="relative md:col-span-4">
                        <Search className="text-base-content/45 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Cari nama, NIM/NIP, kamar, prodi..."
                            className="input input-bordered input-sm w-full pl-9"
                        />
                    </div>
                    <div className="md:col-span-2">
                        <select
                            aria-label="Filter Tahun"
                            value={yearFilter}
                            onChange={(e) => setYearFilter(e.target.value)}
                            className="select select-bordered select-sm w-full font-medium"
                        >
                            <option value="">Semua Tahun</option>
                            {years.map((y) => (
                                <option key={y} value={String(y)}>
                                    Tahun {y}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="md:col-span-3">
                        <select
                            aria-label="Filter Asrama"
                            value={gedungFilter}
                            onChange={(e) => setGedungFilter(e.target.value)}
                            className="select select-bordered select-sm w-full font-medium"
                        >
                            <option value="">Semua Asrama / Gedung</option>
                            {gedung.map((g) => (
                                <option key={g.id} value={g.id}>
                                    {g.nama_gedung}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="flex gap-2 md:col-span-3">
                        <select
                            aria-label="Filter Status"
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            className="select select-bordered select-sm w-full"
                        >
                            <option value="">Semua Status</option>
                            <option value="aktif">Aktif Menghuni</option>
                            <option value="berakhir">Selesai / Keluar</option>
                            <option value="arsip">Arsip Lama</option>
                        </select>
                        {hasFilters && (
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                    setSearch('');
                                    setYearFilter('');
                                    setGedungFilter('');
                                    setStatusFilter('');
                                }}
                            >
                                <RotateCcw className="size-3.5" />
                            </Button>
                        )}
                    </div>
                </div>
            </Card>

            {/* Rekap per Tahun & Asrama */}
            {filteredSummary.length > 0 && (
                <Card className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="flex items-center gap-2 text-sm font-bold">
                            <Building2 className="text-primary size-4" />
                            Rekap Penghuni per Tahun &amp; Asrama
                        </h2>
                        <span className="text-muted text-xs">
                            Klik baris untuk memfilter detail di bawah
                        </span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="table table-sm">
                            <thead>
                                <tr>
                                    <th>Tahun</th>
                                    <th>Asrama / Gedung</th>
                                    <th className="text-right">Total</th>
                                    <th className="text-right">Aktif</th>
                                    <th className="text-right">
                                        Selesai / Keluar
                                    </th>
                                    <th className="text-right">Arsip Lama</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredSummary.map((row) => (
                                    <tr
                                        key={`${row.year}-${row.gedung_id}`}
                                        className="hover:bg-base-200/50 cursor-pointer"
                                        onClick={() => {
                                            setYearFilter(String(row.year));
                                            if (row.gedung_id) {
                                                setGedungFilter(row.gedung_id);
                                            }
                                        }}
                                    >
                                        <td className="font-bold">
                                            {row.year}
                                        </td>
                                        <td className="font-medium">
                                            {row.gedung_nama}
                                        </td>
                                        <td className="text-right font-semibold">
                                            {row.total}
                                        </td>
                                        <td className="text-success text-right font-medium">
                                            {row.aktif}
                                        </td>
                                        <td className="text-right">
                                            {row.berakhir}
                                        </td>
                                        <td className="text-muted text-right">
                                            {row.arsip}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}

            {/* Detailed Resident History Table */}
            <DataTable
                columns={columns}
                data={filteredRecords}
                searchKeys={['nama', 'nim_nip', 'gedung_nama', 'kamar_nomor']}
                emptyMessage="Belum ada data riwayat penghuni untuk filter ini."
            />
        </div>
    );
}
