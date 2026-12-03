import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    CheckCircle2,
    Clock,
    Download,
    ExternalLink,
    FileSpreadsheet,
    MessageCircle,
    Search,
    TriangleAlert,
} from 'lucide-react';
import {
    Badge,
    Button,
    Card,
    Modal,
    PageHeader,
    StatCard,
    StatusBadge,
    inputClass,
} from '../../components/ui';
import { formatRupiah } from '../../lib/format';

type InvoiceSummary = {
    id: string;
    nomor: string;
    total: number;
    total_dibayar: number;
    sisa: number;
    status: string;
    jatuh_tempo?: string | null;
};

type RecapRow = {
    id: string;
    nim_nip: string;
    nama: string;
    email?: string | null;
    no_hp?: string | null;
    angkatan?: string | number | null;
    fakultas?: string | null;
    prodi?: string | null;
    status_huni: string;
    gedung_id?: string | null;
    gedung_nama: string;
    kamar_nomor: string;
    periode_nama: string;
    invoice_count: number;
    total_tagihan: number;
    total_dibayar: number;
    sisa_tunggakan: number;
    pending_verifikasi_nominal: number;
    pending_verifikasi_count: number;
    clearing_status: 'lunas' | 'belum_lunas' | 'menunggu_verifikasi';
    invoices: InvoiceSummary[];
};

type RecapStats = {
    total_penghuni: number;
    total_belum_lunas: number;
    total_menunggu_verifikasi: number;
    total_clear_ukt: number;
    nominal_tunggakan: number;
    nominal_pending_verifikasi: number;
    filtered_count: number;
    filtered_tunggakan: number;
};

function whatsappLink(phone?: string | null, row?: RecapRow): string | null {
    const digits = (phone ?? '').replace(/\D/g, '');
    if (!digits) {
        return null;
    }
    const normalized = digits.startsWith('0')
        ? `62${digits.slice(1)}`
        : digits.startsWith('62')
          ? digits
          : `62${digits}`;
    const text = row
        ? `Halo ${row.nama} (${row.nim_nip}), kami dari Bagian Keuangan Andalas Residence UNAND menginformasikan masih terdapat sisa tagihan asrama sebesar ${formatRupiah(row.sisa_tunggakan)} untuk keperluan clearing UKT. Mohon segera menyelesaikan pembayaran atau menghubungi pengelola.`
        : '';

    return `https://wa.me/${normalized}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export default function RekapTagihanClearingUkt({
    rows = [],
    stats,
    buildings = [],
    cohorts = [],
    can_verify = false,
    verifikasi_url = null,
    export_url = '/keuangan/rekap-tagihan/export',
}: {
    rows?: RecapRow[];
    stats?: RecapStats;
    buildings?: Array<{ id: string; kode_gedung: string; nama_gedung: string }>;
    cohorts?: string[];
    can_verify?: boolean;
    verifikasi_url?: string | null;
    export_url?: string;
}) {
    const [search, setSearch] = useState('');
    const [clearingStatus, setClearingStatus] = useState<string>('all');
    const [gedungId, setGedungId] = useState('');
    const [angkatan, setAngkatan] = useState('');
    const [statusHuni, setStatusHuni] = useState('all');
    const [selectedRow, setSelectedRow] = useState<RecapRow | null>(null);

    const filteredRows = useMemo(() => {
        const q = search.trim().toLowerCase();

        return rows.filter((row) => {
            if (
                clearingStatus !== 'all' &&
                row.clearing_status !== clearingStatus
            ) {
                return false;
            }
            if (gedungId && (row.gedung_id ?? '') !== gedungId) {
                return false;
            }
            if (angkatan && String(row.angkatan ?? '') !== angkatan) {
                return false;
            }
            if (statusHuni !== 'all' && row.status_huni !== statusHuni) {
                return false;
            }
            if (q) {
                const invoiceStr = row.invoices
                    .map((inv) => inv.nomor)
                    .join(' ');
                const hay = [
                    row.nim_nip,
                    row.nama,
                    row.no_hp ?? '',
                    row.gedung_nama,
                    row.kamar_nomor,
                    row.prodi ?? '',
                    row.fakultas ?? '',
                    invoiceStr,
                ]
                    .join(' ')
                    .toLowerCase();
                if (!hay.includes(q)) {
                    return false;
                }
            }

            return true;
        });
    }, [rows, search, clearingStatus, gedungId, angkatan, statusHuni]);

    function buildExportHref(overrideStatus?: string): string {
        const params = new URLSearchParams();
        if (search.trim()) params.set('search', search.trim());
        const statusVal = overrideStatus ?? clearingStatus;
        if (statusVal && statusVal !== 'all') {
            params.set('clearing_status', statusVal);
        }
        if (gedungId) params.set('gedung_id', gedungId);
        if (angkatan) params.set('angkatan', angkatan);
        if (statusHuni !== 'all') params.set('status_huni', statusHuni);
        const qs = params.toString();

        return qs ? `${export_url}?${qs}` : export_url;
    }

    const filteredTunggakan = useMemo(
        () => filteredRows.reduce((acc, row) => acc + row.sisa_tunggakan, 0),
        [filteredRows],
    );

    return (
        <div className="space-y-6">
            <PageHeader
                title="Rekap Tagihan Penghuni (Clearing UKT)"
                subtitle="Database langsung untuk Bidang Keuangan mengecek status lunas atau sisa tunggakan asrama seluruh penghuni/eks-penghuni saat clearing UKT — menggantikan layanan pengajuan Surat Bebas Asrama."
                actions={
                    <div className="flex flex-wrap gap-2">
                        <a
                            href={buildExportHref('belum_lunas')}
                            className="btn btn-error btn-outline btn-sm gap-1.5"
                        >
                            <FileSpreadsheet className="size-4" />
                            <span>Export Belum Lunas (.xlsx)</span>
                        </a>
                        <a
                            href={buildExportHref()}
                            className="btn btn-primary btn-sm gap-1.5"
                        >
                            <Download className="size-4" />
                            <span>Export Rekap Terfilter (.xlsx)</span>
                        </a>
                    </div>
                }
            />

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                    label="Belum Lunas (Ada Tunggakan)"
                    value={stats?.total_belum_lunas ?? 0}
                    color="red"
                />
                <StatCard
                    label="Total Nominal Tunggakan"
                    value={formatRupiah(stats?.nominal_tunggakan ?? 0)}
                    color="red"
                />
                <StatCard
                    label="Menunggu Verifikasi Bukti"
                    value={stats?.total_menunggu_verifikasi ?? 0}
                    color="gold"
                />
                <StatCard
                    label="Lunas · Clear UKT"
                    value={stats?.total_clear_ukt ?? 0}
                    color="green"
                />
            </div>

            <Card className="space-y-4 p-4 md:p-5">
                {/* Quick Status Filter Pills */}
                <div className="flex flex-wrap items-center gap-2">
                    {[
                        {
                            key: 'all',
                            label: `Semua (${stats?.total_penghuni ?? rows.length})`,
                        },
                        {
                            key: 'belum_lunas',
                            label: `Belum Lunas / Tunggakan (${stats?.total_belum_lunas ?? 0})`,
                        },
                        {
                            key: 'menunggu_verifikasi',
                            label: `Menunggu Verifikasi (${stats?.total_menunggu_verifikasi ?? 0})`,
                        },
                        {
                            key: 'lunas',
                            label: `Lunas · Clear UKT (${stats?.total_clear_ukt ?? 0})`,
                        },
                    ].map((pill) => (
                        <button
                            key={pill.key}
                            type="button"
                            onClick={() => setClearingStatus(pill.key)}
                            className={`btn btn-xs ${
                                clearingStatus === pill.key
                                    ? pill.key === 'belum_lunas'
                                        ? 'btn-error'
                                        : pill.key === 'lunas'
                                          ? 'btn-success'
                                          : 'btn-primary'
                                    : 'btn-outline'
                            }`}
                        >
                            {pill.label}
                        </button>
                    ))}
                </div>

                {/* Search & Dimension Filters */}
                <div className="grid gap-3 md:grid-cols-5">
                    <label className="relative md:col-span-2">
                        <span className="sr-only">Cari NIM atau nama</span>
                        <Search className="text-base-content/50 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                        <input
                            type="search"
                            className={`${inputClass} pl-9`}
                            placeholder="Cari NIM, nama, no. HP, nomor tagihan..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </label>
                    <select
                        className={inputClass}
                        value={gedungId}
                        onChange={(e) => setGedungId(e.target.value)}
                        aria-label="Filter gedung"
                    >
                        <option value="">Semua Gedung</option>
                        {buildings.map((b) => (
                            <option key={b.id} value={b.id}>
                                {b.nama_gedung}
                            </option>
                        ))}
                    </select>
                    <select
                        className={inputClass}
                        value={angkatan}
                        onChange={(e) => setAngkatan(e.target.value)}
                        aria-label="Filter angkatan"
                    >
                        <option value="">Semua Angkatan</option>
                        {cohorts.map((yr) => (
                            <option key={yr} value={yr}>
                                Angkatan {yr}
                            </option>
                        ))}
                    </select>
                    <select
                        className={inputClass}
                        value={statusHuni}
                        onChange={(e) => setStatusHuni(e.target.value)}
                        aria-label="Filter status huni"
                    >
                        <option value="all">Semua Status Huni</option>
                        <option value="aktif">Penghuni Aktif</option>
                        <option value="keluar">Sudah Keluar / Alumni</option>
                        <option value="calon">Calon Penghuni</option>
                    </select>
                </div>

                <div className="text-base-content/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                        Menampilkan <strong>{filteredRows.length}</strong> data
                        penghuni · Total sisa tunggakan pada tampilan ini:{' '}
                        <strong className="text-error">
                            {formatRupiah(filteredTunggakan)}
                        </strong>
                    </span>
                    {(search ||
                        clearingStatus !== 'all' ||
                        gedungId ||
                        angkatan ||
                        statusHuni !== 'all') && (
                        <button
                            type="button"
                            className="link link-primary"
                            onClick={() => {
                                setSearch('');
                                setClearingStatus('all');
                                setGedungId('');
                                setAngkatan('');
                                setStatusHuni('all');
                            }}
                        >
                            Reset semua filter
                        </button>
                    )}
                </div>

                {/* Main Financial Table */}
                {filteredRows.length === 0 ? (
                    <div className="bg-base-200/40 rounded-xl p-8 text-center text-sm">
                        <p className="font-medium">
                            Tidak ada data penghuni yang sesuai filter.
                        </p>
                        <p className="text-base-content/60 mt-1 text-xs">
                            Coba ubah kata kunci NIM/nama atau pilih status
                            clearing lainnya.
                        </p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="table-sm table-zebra table w-full">
                            <thead>
                                <tr>
                                    <th>NIM &amp; Mahasiswa</th>
                                    <th>Prodi / Angkatan</th>
                                    <th>Gedung &amp; Kamar</th>
                                    <th>Status Huni</th>
                                    <th className="text-right">
                                        Total Tagihan
                                    </th>
                                    <th className="text-right">
                                        Dibayar (Lunas)
                                    </th>
                                    <th className="text-right">
                                        Sisa Tunggakan
                                    </th>
                                    <th>Status Clearing UKT</th>
                                    <th className="text-right">
                                        Konfirmasi / Aksi
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredRows.map((row) => {
                                    const wa = whatsappLink(row.no_hp, row);
                                    return (
                                        <tr key={row.id}>
                                            <td>
                                                <div className="font-semibold">
                                                    {row.nama}
                                                </div>
                                                <div className="text-base-content/65 font-mono text-xs">
                                                    {row.nim_nip}
                                                </div>
                                                {row.no_hp && (
                                                    <div className="text-base-content/60 text-xs">
                                                        HP: {row.no_hp}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="text-xs">
                                                <div className="font-medium">
                                                    {row.prodi ?? '-'}
                                                </div>
                                                <div className="text-base-content/60">
                                                    {row.fakultas ?? '-'}
                                                    {row.angkatan
                                                        ? ` · ${row.angkatan}`
                                                        : ''}
                                                </div>
                                            </td>
                                            <td className="text-xs">
                                                <div className="font-medium">
                                                    {row.gedung_nama}
                                                </div>
                                                <div className="text-base-content/60">
                                                    Kamar {row.kamar_nomor}
                                                </div>
                                            </td>
                                            <td>
                                                <StatusBadge
                                                    status={row.status_huni}
                                                />
                                            </td>
                                            <td className="text-right tabular-nums">
                                                {formatRupiah(
                                                    row.total_tagihan,
                                                )}
                                            </td>
                                            <td className="text-right tabular-nums">
                                                {formatRupiah(
                                                    row.total_dibayar,
                                                )}
                                            </td>
                                            <td className="text-right font-bold tabular-nums">
                                                <span
                                                    className={
                                                        row.sisa_tunggakan > 0
                                                            ? 'text-error'
                                                            : 'text-success'
                                                    }
                                                >
                                                    {formatRupiah(
                                                        row.sisa_tunggakan,
                                                    )}
                                                </span>
                                                {row.pending_verifikasi_nominal >
                                                    0 && (
                                                    <span className="text-warning block text-[11px] font-normal">
                                                        Pending cek:{' '}
                                                        {formatRupiah(
                                                            row.pending_verifikasi_nominal,
                                                        )}
                                                    </span>
                                                )}
                                            </td>
                                            <td>
                                                {row.clearing_status ===
                                                'lunas' ? (
                                                    <Badge color="green">
                                                        <span className="inline-flex items-center gap-1">
                                                            <CheckCircle2 className="size-3" />
                                                            CLEAR UKT · LUNAS
                                                        </span>
                                                    </Badge>
                                                ) : row.clearing_status ===
                                                  'menunggu_verifikasi' ? (
                                                    <Badge color="yellow">
                                                        <span className="inline-flex items-center gap-1">
                                                            <Clock className="size-3" />
                                                            CEK BUKTI BAYAR
                                                        </span>
                                                    </Badge>
                                                ) : (
                                                    <Badge color="red">
                                                        <span className="inline-flex items-center gap-1">
                                                            <TriangleAlert className="size-3" />
                                                            ADA TUNGGAKAN
                                                        </span>
                                                    </Badge>
                                                )}
                                            </td>
                                            <td className="text-right">
                                                <div className="flex flex-wrap justify-end gap-1.5">
                                                    <button
                                                        type="button"
                                                        className="btn btn-outline btn-xs"
                                                        onClick={() =>
                                                            setSelectedRow(row)
                                                        }
                                                    >
                                                        Rincian (
                                                        {row.invoice_count})
                                                    </button>
                                                    {row.sisa_tunggakan > 0 &&
                                                        wa && (
                                                            <a
                                                                href={wa}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="btn btn-success btn-outline btn-xs gap-1"
                                                                title="Konfirmasi tagihan via WhatsApp"
                                                            >
                                                                <MessageCircle className="size-3" />
                                                                WA
                                                            </a>
                                                        )}
                                                    {can_verify &&
                                                        row.pending_verifikasi_count >
                                                            0 &&
                                                        verifikasi_url && (
                                                            <Link
                                                                href={`${verifikasi_url}?search=${encodeURIComponent(row.nim_nip)}`}
                                                                className="btn btn-primary btn-xs gap-1"
                                                            >
                                                                Verifikasi
                                                                <ExternalLink className="size-3" />
                                                            </Link>
                                                        )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            <Modal
                open={selectedRow !== null}
                onClose={() => setSelectedRow(null)}
                title={
                    selectedRow
                        ? `Rincian Tagihan — ${selectedRow.nama} (${selectedRow.nim_nip})`
                        : 'Rincian Tagihan'
                }
                width="max-w-2xl"
            >
                {selectedRow && (
                    <div className="space-y-4 text-sm">
                        <div className="bg-base-200/50 grid gap-2 rounded-xl p-3 sm:grid-cols-3">
                            <div>
                                <span className="text-base-content/60 block text-xs">
                                    Total Tagihan
                                </span>
                                <strong>
                                    {formatRupiah(selectedRow.total_tagihan)}
                                </strong>
                            </div>
                            <div>
                                <span className="text-base-content/60 block text-xs">
                                    Terverifikasi Dibayar
                                </span>
                                <strong className="text-success">
                                    {formatRupiah(selectedRow.total_dibayar)}
                                </strong>
                            </div>
                            <div>
                                <span className="text-base-content/60 block text-xs">
                                    Sisa Tunggakan
                                </span>
                                <strong
                                    className={
                                        selectedRow.sisa_tunggakan > 0
                                            ? 'text-error'
                                            : 'text-success'
                                    }
                                >
                                    {formatRupiah(selectedRow.sisa_tunggakan)}
                                </strong>
                            </div>
                        </div>

                        {selectedRow.invoices.length === 0 ? (
                            <p className="text-base-content/70 text-sm">
                                Tidak ada tagihan aktif (status Clear UKT).
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="table-sm table w-full">
                                    <thead>
                                        <tr>
                                            <th>Nomor Tagihan</th>
                                            <th>Jatuh Tempo</th>
                                            <th className="text-right">
                                                Total
                                            </th>
                                            <th className="text-right">
                                                Dibayar
                                            </th>
                                            <th className="text-right">Sisa</th>
                                            <th>Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {selectedRow.invoices.map((inv) => (
                                            <tr key={inv.id}>
                                                <td className="font-mono text-xs">
                                                    {inv.nomor}
                                                </td>
                                                <td className="text-xs">
                                                    {inv.jatuh_tempo ?? '-'}
                                                </td>
                                                <td className="text-right tabular-nums">
                                                    {formatRupiah(inv.total)}
                                                </td>
                                                <td className="text-right tabular-nums">
                                                    {formatRupiah(
                                                        inv.total_dibayar,
                                                    )}
                                                </td>
                                                <td className="text-right font-semibold tabular-nums">
                                                    {formatRupiah(inv.sisa)}
                                                </td>
                                                <td>
                                                    <StatusBadge
                                                        status={inv.status}
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className="flex justify-end gap-2 pt-2">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setSelectedRow(null)}
                            >
                                Tutup
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
}
