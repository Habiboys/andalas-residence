import { Link, router, useForm, usePoll } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowDownLeft,
    CheckCircle2,
    Clock,
    Download,
    ExternalLink,
    FileSpreadsheet,
    FileText,
    ImageOff,
    RotateCcw,
    Wallet,
    XCircle,
} from 'lucide-react';
import { useState } from 'react';
import {
    ConfirmDialog,
    DataTable,
    inputClass,
    PageHeader,
    StatusBadge,
    type DataColumn,
    type DataTableQuery,
} from '../../components/ui';
import { Modal } from '../../components/atoms/Modal';
import {
    verify,
    bukti,
    exportMethod as exportPayments,
} from '@/routes/andalas/pembayaran';
import { complete as completeRefundRoute } from '@/routes/residence/refunds';
import { show as showWorkflowRegistration } from '@/routes/residence/registrations';
import { verifikasiPembayaran as adminPage } from '@/routes/admin';
import { verifikasiPembayaran as adminLayananPage } from '@/routes/admin_layanan';
import { formatDateTime, formatRupiah } from '../../lib/format';

function evidenceFileKind(path?: string | null): 'image' | 'pdf' | 'other' {
    const ext = (path?.split('.').pop() ?? '').toLowerCase();
    if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
        return 'image';
    }
    if (ext === 'pdf') {
        return 'pdf';
    }
    return 'other';
}

type Payment = {
    id: string;
    kode_transaksi?: string;
    nominal: number;
    status: string;
    rekening_tujuan?: string | null;
    nama_bank?: string | null;
    nomor_rekening_pengirim?: string | null;
    atas_nama_pengirim?: string | null;
    tanggal_bayar?: string | null;
    catatan_verifikasi?: string;
    bukti_transfer_path?: string;
    verifikator?: { nama?: string } | null;
    mahasiswa?: { user?: { nama: string; nim_nip: string } };
    tagihan?: {
        nomor: string;
        total?: number;
        total_dibayar?: number;
        status?: string;
        registration?: { id: string; workflow_version?: number | null } | null;
    };
};

type CashRefundRow = {
    id: string;
    amount: number;
    status: 'due' | 'returned' | string;
    recipient_name?: string | null;
    returned_at?: string | null;
    notes?: string | null;
    created_at?: string | null;
    tagihan_nomor?: string | null;
    kode_transaksi?: string | null;
    pembayaran_nominal?: number | null;
    penghuni_nama: string;
    penghuni_nim: string;
    officer_nama?: string | null;
    registration_id?: string | null;
};

type PaginatedPayments = {
    data: Payment[];
    current_page: number;
    per_page: number;
    last_page: number;
    total: number;
};

type PaymentSummary = {
    menunggu_verifikasi: number;
    lunas: number;
    ditolak: number;
    total_nominal_lunas: number;
    total_refund_due?: number;
    total_refund_returned?: number;
    refund_due_count?: number;
    pendapatan_bersih?: number;
};

type TableState = {
    search: string;
    status: string;
    sort_by: string | null;
    sort_direction: 'asc' | 'desc';
    error?: string | null;
};

export default function VerifikasiPembayaran({
    pembayaran,
    cash_refunds = [],
    summary,
    table_state = {
        search: '',
        status: '',
        sort_by: 'created_at',
        sort_direction: 'desc',
    },
    role = 'staff_admin',
}: {
    pembayaran?: PaginatedPayments;
    cash_refunds?: CashRefundRow[];
    summary?: PaymentSummary;
    table_state?: TableState;
    role?: string;
}) {
    usePoll(5000, {
        only: ['pembayaran', 'cash_refunds', 'summary', 'table_state'],
    });
    const [activeTab, setActiveTab] = useState<'payments' | 'refunds'>(
        'payments',
    );
    const [refundFilter, setRefundFilter] = useState<'all' | 'due' | 'returned'>(
        'all',
    );
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [selectedRefundId, setSelectedRefundId] = useState<string | null>(
        null,
    );
    const [confirmVerify, setConfirmVerify] = useState(false);
    const [loading, setLoading] = useState(false);
    const [requestError, setRequestError] = useState<string | null>(null);
    const rows = pembayaran?.data ?? [];
    const selected = rows.find((item) => item.id === selectedId) ?? null;
    const selectedRefund =
        cash_refunds.find((item) => item.id === selectedRefundId) ?? null;
    const form = useForm({ status: 'lunas', catatan_verifikasi: '' });
    const refundForm = useForm({
        recipient_name: '',
        returned_at: '',
        notes: '',
    });

    const tableQuery = {
        search: table_state.search,
        page: pembayaran?.current_page ?? 1,
        perPage: pembayaran?.per_page ?? 10,
        sortBy: table_state.sort_by,
        sortDirection: table_state.sort_direction,
        filters: { status: table_state.status ?? '' },
    } satisfies DataTableQuery;

    const exportQuery: Record<string, string> = {};
    if (table_state.search) {
        exportQuery.search = table_state.search;
    }
    if (table_state.status) {
        exportQuery.status = table_state.status;
    }
    const exportUrl = exportPayments.url(
        Object.keys(exportQuery).length > 0
            ? { query: exportQuery }
            : undefined,
    );

    const fallbackTotalLunas = rows
        .filter((r) => r.status === 'lunas')
        .reduce((acc, r) => acc + Number(r.nominal ?? 0), 0);
    const fallbackRefundDue = cash_refunds
        .filter((r) => r.status === 'due')
        .reduce((acc, r) => acc + Number(r.amount ?? 0), 0);
    const fallbackRefundReturned = cash_refunds
        .filter((r) => r.status === 'returned')
        .reduce((acc, r) => acc + Number(r.amount ?? 0), 0);

    const kpi = {
        menunggu_verifikasi:
            summary?.menunggu_verifikasi ??
            rows.filter((r) => r.status === 'menunggu_verifikasi').length,
        lunas:
            summary?.lunas ?? rows.filter((r) => r.status === 'lunas').length,
        ditolak:
            summary?.ditolak ??
            rows.filter((r) => r.status === 'ditolak').length,
        total_nominal_lunas: summary?.total_nominal_lunas ?? fallbackTotalLunas,
        total_refund_due: summary?.total_refund_due ?? fallbackRefundDue,
        total_refund_returned:
            summary?.total_refund_returned ?? fallbackRefundReturned,
        refund_due_count:
            summary?.refund_due_count ??
            cash_refunds.filter((r) => r.status === 'due').length,
        pendapatan_bersih:
            summary?.pendapatan_bersih ??
            (summary?.total_nominal_lunas ?? fallbackTotalLunas) -
                (summary?.total_refund_returned ?? fallbackRefundReturned),
    };

    const filteredRefunds = cash_refunds.filter((item) =>
        refundFilter === 'all' ? true : item.status === refundFilter,
    );

    function openRefundModal(refund: CashRefundRow) {
        refundForm.clearErrors();
        refundForm.setData({
            recipient_name: refund.recipient_name || refund.penghuni_nama || '',
            returned_at: new Date().toISOString().slice(0, 10),
            notes: refund.notes || '',
        });
        setSelectedRefundId(refund.id);
    }

    function closeRefundModal() {
        setSelectedRefundId(null);
        refundForm.reset();
        refundForm.clearErrors();
    }

    function openReview(payment: Payment) {
        form.reset();
        form.clearErrors();
        form.setData({ status: 'lunas', catatan_verifikasi: '' });
        setConfirmVerify(false);
        setSelectedId(payment.id);
    }

    function closeReview() {
        setConfirmVerify(false);
        setSelectedId(null);
        form.reset();
        form.clearErrors();
    }

    function changeTable(query: DataTableQuery) {
        const parameters: Record<string, string | number> = {
            page: query.page,
            per_page: query.perPage,
            sort_direction: query.sortDirection,
        };
        if (query.search) {
            parameters.search = query.search;
        }
        if (query.sortBy) {
            parameters.sort_by = query.sortBy;
        }
        if (query.filters.status) {
            parameters.status = query.filters.status;
        }
        const routeOptions = { query: parameters };
        const url =
            role === 'admin_layanan'
                ? adminLayananPage.url(routeOptions)
                : adminPage.url(routeOptions);

        setRequestError(null);
        router.get(
            url,
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setLoading(true),
                onError: (errors) =>
                    setRequestError(
                        Object.values(errors)[0] ??
                            'Data pembayaran gagal dimuat.',
                    ),
                onFinish: () => setLoading(false),
            },
        );
    }

    const columns: DataColumn<Payment>[] = [
        {
            key: 'kode_transaksi',
            label: 'Transaksi / Tagihan',
            value: (row) =>
                `${row.kode_transaksi ?? ''} ${row.tagihan?.nomor ?? ''}`,
            render: (row) => (
                <div className="space-y-0.5">
                    <p className="text-identifier font-semibold">
                        {row.kode_transaksi ?? 'Transaksi'}
                    </p>
                    <p className="text-base-content/60 text-xs">
                        {row.tagihan?.nomor ?? 'Tanpa nomor tagihan'}
                    </p>
                </div>
            ),
        },
        {
            key: 'mahasiswa',
            label: 'Penghuni',
            sortable: false,
            value: (row) =>
                `${row.mahasiswa?.user?.nama ?? ''} ${row.mahasiswa?.user?.nim_nip ?? ''}`,
            render: (row) => (
                <div className="space-y-0.5">
                    <p className="font-medium">
                        {row.mahasiswa?.user?.nama ?? 'Penghuni'}
                    </p>
                    <p className="text-identifier text-base-content/60 text-xs">
                        {row.mahasiswa?.user?.nim_nip ?? '-'}
                    </p>
                </div>
            ),
        },
        {
            key: 'nominal',
            label: 'Nominal',
            render: (row) => (
                <div className="space-y-0.5">
                    <p className="font-semibold">
                        {formatRupiah(row.nominal)}
                    </p>
                    {row.tanggal_bayar && (
                        <p className="text-base-content/55 text-[11px]">
                            {formatDateTime(row.tanggal_bayar)}
                        </p>
                    )}
                </div>
            ),
        },
        {
            key: 'status',
            label: 'Status',
            filter: {
                type: 'select',
                options: [
                    {
                        value: 'menunggu_verifikasi',
                        label: 'Menunggu verifikasi',
                    },
                    { value: 'lunas', label: 'Lunas' },
                    { value: 'ditolak', label: 'Ditolak' },
                    { value: 'kadaluarsa', label: 'Kedaluwarsa' },
                ],
            },
            render: (row) => <StatusBadge status={row.status} />,
        },
        {
            key: 'aksi',
            label: 'Aksi',
            action: true,
            render: (row) => (
                <button
                    type="button"
                    className={`btn btn-sm ${
                        row.status === 'menunggu_verifikasi'
                            ? 'btn-primary'
                            : 'btn-outline btn-neutral'
                    }`}
                    onClick={() => openReview(row)}
                >
                    {row.status === 'menunggu_verifikasi'
                        ? 'Verifikasi'
                        : 'Lihat detail'}
                </button>
            ),
        },
    ];

    const selectedProofUrl = selected?.bukti_transfer_path
        ? bukti.url({ pembayaran: selected.id })
        : null;
    const selectedProofKind = evidenceFileKind(selected?.bukti_transfer_path);
    const selectedRemainingBalance =
        selected?.tagihan?.total !== undefined
            ? Math.max(
                  0,
                  Number(selected.tagihan.total) -
                      Number(selected.tagihan.total_dibayar ?? 0),
              )
            : null;
    const selectedOverpayment =
        selected &&
        selected.status === 'menunggu_verifikasi' &&
        selectedRemainingBalance !== null &&
        Number(selected.nominal) - selectedRemainingBalance > 0.005
            ? Math.round(
                  (Number(selected.nominal) - selectedRemainingBalance) * 100,
              ) / 100
            : 0;

    return (
        <div className="space-y-5">
            <PageHeader
                title="Verifikasi Pembayaran"
                subtitle="Periksa bukti transfer penghuni secara langsung, sahkan pembayaran, kelola pengembalian kelebihan bayar, dan ekspor data ke Excel."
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

            {(requestError || table_state.error) && (
                <p className="alert alert-error text-sm" role="alert">
                    {requestError ?? table_state.error}
                </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-warning/15 text-warning flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <Clock className="size-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Menunggu Verifikasi
                        </p>
                        <p className="text-warning text-2xl font-bold">
                            {kpi.menunggu_verifikasi}
                        </p>
                    </div>
                </div>
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-success/15 text-success flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <CheckCircle2 className="size-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Terverifikasi Lunas
                        </p>
                        <p className="text-success text-2xl font-bold">
                            {kpi.lunas}
                        </p>
                    </div>
                </div>
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-error/15 text-error flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <XCircle className="size-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Ditolak
                        </p>
                        <p className="text-error text-2xl font-bold">
                            {kpi.ditolak}
                        </p>
                    </div>
                </div>
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-primary/15 text-primary flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <Wallet className="size-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Total Dana Lunas
                        </p>
                        <p className="text-base-content truncate text-lg font-bold">
                            {formatRupiah(kpi.total_nominal_lunas)}
                        </p>
                        <p className="text-success truncate text-[11px] font-medium">
                            Pendapatan bersih:{' '}
                            {formatRupiah(kpi.pendapatan_bersih)}
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => setActiveTab('refunds')}
                    className={`border-base-300 bg-base-100 hover:border-warning/60 flex items-center gap-3.5 rounded-2xl border p-4 text-left shadow-xs transition ${
                        activeTab === 'refunds'
                            ? 'border-warning ring-warning/20 ring-2'
                            : ''
                    }`}
                >
                    <div className="bg-amber-500/15 text-amber-600 flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <RotateCcw className="size-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Pengembalian Dana
                        </p>
                        <p className="truncate text-lg font-bold text-amber-700">
                            {formatRupiah(kpi.total_refund_due)}
                        </p>
                        <p className="text-base-content/60 truncate text-[11px]">
                            {kpi.refund_due_count} belum dikembalikan
                        </p>
                    </div>
                </button>
            </div>

            <div
                role="tablist"
                aria-label="Menu verifikasi pembayaran dan pengembalian dana"
                className="bg-base-200 inline-flex flex-wrap gap-1 rounded-xl p-1"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'payments'}
                    onClick={() => setActiveTab('payments')}
                    className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                        activeTab === 'payments'
                            ? 'bg-base-100 text-primary shadow-xs'
                            : 'text-base-content/70 hover:text-base-content'
                    }`}
                >
                    <Wallet className="size-4" aria-hidden="true" />
                    Verifikasi Pembayaran
                    <span className="badge badge-sm badge-ghost">
                        {pembayaran?.total ?? rows.length}
                    </span>
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'refunds'}
                    onClick={() => setActiveTab('refunds')}
                    className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                        activeTab === 'refunds'
                            ? 'bg-base-100 text-primary shadow-xs'
                            : 'text-base-content/70 hover:text-base-content'
                    }`}
                >
                    <ArrowDownLeft className="size-4" aria-hidden="true" />
                    Pengembalian Dana (Refund)
                    {kpi.refund_due_count > 0 ? (
                        <span className="badge badge-warning badge-sm font-bold">
                            {kpi.refund_due_count}
                        </span>
                    ) : (
                        <span className="badge badge-sm badge-ghost">
                            {cash_refunds.length}
                        </span>
                    )}
                </button>
            </div>

            {activeTab === 'payments' ? (
                <DataTable
                    columns={columns}
                    data={rows}
                    searchKeys={['kode_transaksi', 'mahasiswa']}
                    searchPlaceholder="Cari kode transaksi, tagihan, penghuni, atau NIM..."
                    emptyMessage="Belum ada data pembayaran."
                    server={{
                        ...tableQuery,
                        total: pembayaran?.total ?? 0,
                        lastPage: pembayaran?.last_page ?? 1,
                        loading,
                        error: requestError,
                        onChange: changeTable,
                    }}
                />
            ) : (
                <section
                    aria-label="Daftar pengembalian dana kelebihan bayar"
                    className="border-base-300 bg-base-100 space-y-4 rounded-2xl border p-4 shadow-xs"
                >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-base font-bold">
                                Daftar Pengembalian Kelebihan Bayar (Refund)
                            </h2>
                            <p className="text-base-content/65 text-xs">
                                Kelebihan pembayaran yang telah disahkan otomatis
                                tercatat di sini. Menandai sudah dikembalikan akan
                                langsung memperbarui saldo pendapatan bersih secara
                                realtime.
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {[
                                {
                                    key: 'all' as const,
                                    label: `Semua (${cash_refunds.length})`,
                                },
                                {
                                    key: 'due' as const,
                                    label: `Belum Dikembalikan (${cash_refunds.filter((r) => r.status === 'due').length})`,
                                },
                                {
                                    key: 'returned' as const,
                                    label: `Sudah Dikembalikan (${cash_refunds.filter((r) => r.status === 'returned').length})`,
                                },
                            ].map((pill) => (
                                <button
                                    key={pill.key}
                                    type="button"
                                    onClick={() => setRefundFilter(pill.key)}
                                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                                        refundFilter === pill.key
                                            ? 'border-primary bg-primary text-primary-content'
                                            : 'border-base-300 bg-base-100 text-base-content/75 hover:bg-base-200'
                                    }`}
                                >
                                    {pill.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {filteredRefunds.length === 0 ? (
                        <div className="border-base-300 bg-base-200/40 rounded-xl border border-dashed px-6 py-10 text-center text-sm">
                            <p className="font-semibold">
                                Belum ada data pengembalian dana
                            </p>
                            <p className="text-base-content/60 mt-1 text-xs">
                                Apabila penghuni membayar melebihi nominal
                                tagihan, selisihnya akan otomatis muncul di
                                tabel ini setelah pembayaran disahkan.
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="table-sm table w-full">
                                <thead>
                                    <tr className="text-base-content/65 text-xs uppercase">
                                        <th>Penghuni</th>
                                        <th>Transaksi / Tagihan</th>
                                        <th>Nominal Refund</th>
                                        <th>Status</th>
                                        <th>Keterangan / Penerima</th>
                                        <th className="text-right">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredRefunds.map((refund) => {
                                        const isReturned =
                                            refund.status === 'returned';
                                        return (
                                            <tr
                                                key={refund.id}
                                                className="hover"
                                            >
                                                <td>
                                                    <p className="font-medium">
                                                        {refund.penghuni_nama}
                                                    </p>
                                                    <p className="text-identifier text-base-content/60 text-xs">
                                                        {refund.penghuni_nim}
                                                    </p>
                                                </td>
                                                <td className="text-xs">
                                                    <p className="text-identifier font-semibold">
                                                        {refund.kode_transaksi ??
                                                            '-'}
                                                    </p>
                                                    <p className="text-base-content/60">
                                                        {refund.tagihan_nomor ??
                                                            '-'}
                                                    </p>
                                                </td>
                                                <td>
                                                    <span
                                                        className={`font-bold ${
                                                            isReturned
                                                                ? 'text-success'
                                                                : 'text-amber-700'
                                                        }`}
                                                    >
                                                        {formatRupiah(
                                                            refund.amount,
                                                        )}
                                                    </span>
                                                </td>
                                                <td>
                                                    {isReturned ? (
                                                        <span className="badge badge-success badge-sm font-medium">
                                                            Sudah Dikembalikan
                                                        </span>
                                                    ) : (
                                                        <span className="badge badge-warning badge-sm font-medium">
                                                            Belum Dikembalikan
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="max-w-xs text-xs">
                                                    {isReturned ? (
                                                        <div className="space-y-0.5">
                                                            <p className="font-medium">
                                                                Penerima:{' '}
                                                                {refund.recipient_name ??
                                                                    '-'}
                                                            </p>
                                                            {refund.returned_at && (
                                                                <p className="text-base-content/60">
                                                                    {formatDateTime(
                                                                        refund.returned_at,
                                                                    )}
                                                                    {refund.officer_nama
                                                                        ? ` · ${refund.officer_nama}`
                                                                        : ''}
                                                                </p>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <p className="text-base-content/70 line-clamp-2">
                                                            {refund.notes ||
                                                                'Menunggu pengembalian dana kepada penghuni.'}
                                                        </p>
                                                    )}
                                                </td>
                                                <td className="text-right">
                                                    {isReturned ? (
                                                        <span className="text-success inline-flex items-center gap-1 text-xs font-semibold">
                                                            <CheckCircle2 className="size-3.5" />
                                                            Selesai
                                                        </span>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                openRefundModal(
                                                                    refund,
                                                                )
                                                            }
                                                            className="btn btn-primary btn-xs"
                                                        >
                                                            Tandai Sudah
                                                            Dikembalikan
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            )}

            <Modal
                open={!!selected}
                onClose={closeReview}
                title={
                    selected
                        ? `Verifikasi Pembayaran · ${selected.kode_transaksi ?? ''}`
                        : 'Detail dan verifikasi pembayaran'
                }
                width="w-11/12 max-w-5xl"
            >
                {selected && (
                    <div className="grid gap-5 lg:grid-cols-12">
                        {/* Left pane: Direct inline payment proof preview */}
                        <div className="border-base-300 bg-base-200/35 flex flex-col overflow-hidden rounded-2xl border lg:col-span-7">
                            <div className="border-base-300 bg-base-100 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
                                <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                                    <FileText className="text-primary size-4" />
                                    Bukti Pembayaran
                                </span>
                                {selectedProofUrl && (
                                    <div className="flex items-center gap-1.5">
                                        <a
                                            href={selectedProofUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="btn btn-ghost btn-xs gap-1"
                                        >
                                            <ExternalLink className="size-3.5" />
                                            Tab Baru
                                        </a>
                                        <a
                                            href={selectedProofUrl}
                                            download
                                            className="btn btn-outline btn-xs gap-1"
                                        >
                                            <Download className="size-3.5" />
                                            Unduh
                                        </a>
                                    </div>
                                )}
                            </div>
                            <div className="flex min-h-[340px] flex-1 items-center justify-center p-3 lg:min-h-[480px]">
                                {!selectedProofUrl ? (
                                    <div className="text-base-content/55 flex flex-col items-center gap-2 text-center text-sm">
                                        <ImageOff className="size-10 opacity-40" />
                                        <p className="font-medium">
                                            Bukti transfer belum dilampirkan
                                        </p>
                                    </div>
                                ) : selectedProofKind === 'image' ? (
                                    <a
                                        href={selectedProofUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        title="Klik untuk membuka ukuran penuh"
                                        className="block w-full"
                                    >
                                        <img
                                            src={selectedProofUrl}
                                            alt={`Bukti pembayaran ${selected.kode_transaksi ?? ''}`}
                                            className="mx-auto max-h-[64vh] w-auto rounded-xl object-contain shadow-xs transition-transform hover:scale-[1.01]"
                                        />
                                    </a>
                                ) : selectedProofKind === 'pdf' ? (
                                    <iframe
                                        src={selectedProofUrl}
                                        title={`Bukti pembayaran ${selected.kode_transaksi ?? ''}`}
                                        className="border-base-300 h-[64vh] w-full rounded-xl border bg-white"
                                    />
                                ) : (
                                    <div className="space-y-3 text-center">
                                        <FileText className="text-base-content/40 mx-auto size-10" />
                                        <p className="text-base-content/75 text-sm">
                                            Pratinjau tidak tersedia untuk format
                                            berkas ini.
                                        </p>
                                        <a
                                            href={selectedProofUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="btn btn-primary btn-sm gap-1.5"
                                        >
                                            <Download className="size-4" />
                                            Unduh Bukti Pembayaran
                                        </a>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Right pane: Payment summary & verification form */}
                        <div className="flex flex-col justify-between space-y-4 lg:col-span-5">
                            <div className="space-y-4">
                                <div className="border-base-300 bg-base-100 rounded-2xl border p-4 shadow-xs">
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <p className="text-base-content/60 text-xs font-medium uppercase">
                                                Nominal Transfer
                                            </p>
                                            <p className="text-primary mt-0.5 text-2xl font-bold tracking-tight">
                                                {formatRupiah(selected.nominal)}
                                            </p>
                                            {selectedRemainingBalance !==
                                                null && (
                                                <p className="text-base-content/60 mt-1 text-xs">
                                                    Sisa tagihan:{' '}
                                                    <span className="text-base-content font-semibold">
                                                        {formatRupiah(
                                                            selectedRemainingBalance,
                                                        )}
                                                    </span>
                                                </p>
                                            )}
                                        </div>
                                        <StatusBadge status={selected.status} />
                                    </div>
                                    {selected.tanggal_bayar && (
                                        <p className="text-base-content/60 mt-2 text-xs">
                                            Waktu transfer:{' '}
                                            <span className="text-base-content font-medium">
                                                {formatDateTime(
                                                    selected.tanggal_bayar,
                                                )}
                                            </span>
                                        </p>
                                    )}
                                </div>

                                {selectedOverpayment > 0 && (
                                    <div
                                        role="status"
                                        className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
                                    >
                                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                                        <div className="space-y-0.5">
                                            <p className="font-semibold">
                                                Kelebihan bayar{' '}
                                                {formatRupiah(
                                                    selectedOverpayment,
                                                )}{' '}
                                                terdeteksi
                                            </p>
                                            <p className="leading-relaxed">
                                                Pembayaran tetap dapat disahkan
                                                lunas. Kelebihan dana akan
                                                otomatis dicatat di tab{' '}
                                                <strong>
                                                    Pengembalian Dana (Refund)
                                                </strong>
                                                .
                                            </p>
                                        </div>
                                    </div>
                                )}

                                <dl className="border-base-300 bg-base-100 divide-base-200 divide-y rounded-2xl border text-xs">
                                    <div className="flex items-start justify-between gap-3 px-4 py-2.5">
                                        <dt className="text-base-content/60 shrink-0">
                                            Penghuni
                                        </dt>
                                        <dd className="text-right font-medium">
                                            <div>
                                                {selected.mahasiswa?.user
                                                    ?.nama ?? 'Penghuni'}
                                            </div>
                                            <div className="text-identifier text-base-content/60 font-normal">
                                                {selected.mahasiswa?.user
                                                    ?.nim_nip ?? '-'}
                                            </div>
                                        </dd>
                                    </div>
                                    <div className="flex items-start justify-between gap-3 px-4 py-2.5">
                                        <dt className="text-base-content/60 shrink-0">
                                            Transaksi / Tagihan
                                        </dt>
                                        <dd className="text-identifier text-right font-medium">
                                            <div>
                                                {selected.kode_transaksi ?? '-'}
                                            </div>
                                            <div className="text-base-content/60 font-normal">
                                                {selected.tagihan?.nomor ?? '-'}
                                            </div>
                                        </dd>
                                    </div>
                                    {selected.rekening_tujuan && (
                                        <div className="flex items-start justify-between gap-3 px-4 py-2.5">
                                            <dt className="text-base-content/60 shrink-0">
                                                Rekening Tujuan
                                            </dt>
                                            <dd className="text-right font-medium">
                                                {selected.rekening_tujuan}
                                            </dd>
                                        </div>
                                    )}
                                    {(selected.nama_bank ||
                                        selected.nomor_rekening_pengirim ||
                                        selected.atas_nama_pengirim) && (
                                        <div className="flex items-start justify-between gap-3 px-4 py-2.5">
                                            <dt className="text-base-content/60 shrink-0">
                                                Rekening Pengirim
                                            </dt>
                                            <dd className="text-right font-medium">
                                                {selected.nama_bank || '-'}
                                                {selected.nomor_rekening_pengirim
                                                    ? ` · ${selected.nomor_rekening_pengirim}`
                                                    : ''}
                                                {selected.atas_nama_pengirim
                                                    ? ` a.n. ${selected.atas_nama_pengirim}`
                                                    : ''}
                                            </dd>
                                        </div>
                                    )}
                                    {selected.verifikator?.nama && (
                                        <div className="flex items-start justify-between gap-3 px-4 py-2.5">
                                            <dt className="text-base-content/60 shrink-0">
                                                Verifikator
                                            </dt>
                                            <dd className="text-right font-medium">
                                                {selected.verifikator.nama}
                                            </dd>
                                        </div>
                                    )}
                                    {selected.catatan_verifikasi && (
                                        <div className="flex items-start justify-between gap-3 px-4 py-2.5">
                                            <dt className="text-base-content/60 shrink-0">
                                                Catatan
                                            </dt>
                                            <dd className="text-right">
                                                {selected.catatan_verifikasi}
                                            </dd>
                                        </div>
                                    )}
                                </dl>

                                {selected.tagihan?.registration
                                    ?.workflow_version === 2 && (
                                    <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
                                        <span>
                                            Terkait pengajuan pendaftaran aktif.
                                        </span>
                                        <Link
                                            href={showWorkflowRegistration.url(
                                                selected.tagihan.registration
                                                    .id,
                                            )}
                                            className="link link-primary shrink-0 font-semibold"
                                        >
                                            Detail Pengajuan →
                                        </Link>
                                    </div>
                                )}
                            </div>

                            {selected.status === 'menunggu_verifikasi' ? (
                                <form
                                    className="border-base-300 bg-base-100 space-y-4 rounded-2xl border p-4 shadow-xs"
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        setConfirmVerify(true);
                                    }}
                                >
                                    <div className="space-y-2">
                                        <span className="text-xs font-semibold uppercase tracking-wide">
                                            Keputusan Verifikasi
                                        </span>
                                        <div className="grid grid-cols-2 gap-2.5">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    form.setData(
                                                        'status',
                                                        'lunas',
                                                    )
                                                }
                                                className={`flex items-center gap-2 rounded-xl border p-3 text-left text-xs font-semibold transition-all ${
                                                    form.data.status === 'lunas'
                                                        ? 'border-success bg-success/10 text-success ring-success/20 ring-2'
                                                        : 'border-base-300 hover:border-success/50'
                                                }`}
                                            >
                                                <CheckCircle2 className="size-4 shrink-0" />
                                                <div>
                                                    <div>Pembayaran Valid</div>
                                                    <div className="text-base-content/60 font-normal">
                                                        Sahkan lunas
                                                    </div>
                                                </div>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    form.setData(
                                                        'status',
                                                        'ditolak',
                                                    )
                                                }
                                                className={`flex items-center gap-2 rounded-xl border p-3 text-left text-xs font-semibold transition-all ${
                                                    form.data.status ===
                                                    'ditolak'
                                                        ? 'border-error bg-error/10 text-error ring-error/20 ring-2'
                                                        : 'border-base-300 hover:border-error/50'
                                                }`}
                                            >
                                                <XCircle className="size-4 shrink-0" />
                                                <div>
                                                    <div>Tolak Bukti</div>
                                                    <div className="text-base-content/60 font-normal">
                                                        Minta unggah ulang
                                                    </div>
                                                </div>
                                            </button>
                                        </div>
                                        {form.errors.status && (
                                            <span className="text-error text-xs">
                                                {form.errors.status}
                                            </span>
                                        )}
                                    </div>

                                    <label className="block space-y-1 text-xs">
                                        <span className="font-medium">
                                            {form.data.status === 'ditolak'
                                                ? 'Catatan penolakan (wajib)'
                                                : 'Catatan verifikasi (opsional)'}
                                        </span>
                                        <textarea
                                            className={inputClass}
                                            rows={3}
                                            required={
                                                form.data.status === 'ditolak'
                                            }
                                            placeholder={
                                                form.data.status === 'ditolak'
                                                    ? 'Jelaskan alasan penolakan (mis. nominal kurang, bukti buram)...'
                                                    : 'Catatan tambahan jika diperlukan...'
                                            }
                                            value={form.data.catatan_verifikasi}
                                            onChange={(event) =>
                                                form.setData(
                                                    'catatan_verifikasi',
                                                    event.target.value,
                                                )
                                            }
                                        />
                                        {form.errors.catatan_verifikasi && (
                                            <span className="text-error text-xs">
                                                {form.errors.catatan_verifikasi}
                                            </span>
                                        )}
                                    </label>

                                    <div className="flex justify-end gap-2 pt-1">
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={closeReview}
                                            disabled={form.processing}
                                        >
                                            Batal
                                        </button>
                                        <button
                                            className={`btn btn-sm ${
                                                form.data.status === 'ditolak'
                                                    ? 'btn-error'
                                                    : 'btn-primary'
                                            }`}
                                            disabled={form.processing}
                                        >
                                            {form.processing
                                                ? 'Menyimpan...'
                                                : form.data.status === 'ditolak'
                                                  ? 'Tolak Pembayaran'
                                                  : 'Sahkan Pembayaran'}
                                        </button>
                                    </div>

                                    {confirmVerify && (
                                        <ConfirmDialog
                                            open
                                            onClose={() =>
                                                setConfirmVerify(false)
                                            }
                                            loading={form.processing}
                                            title={
                                                form.data.status === 'ditolak'
                                                    ? 'Tolak Bukti Pembayaran?'
                                                    : 'Sahkan Pembayaran?'
                                            }
                                            message={
                                                form.data.status === 'ditolak'
                                                    ? `Tolak bukti pembayaran ${formatRupiah(Number(selected.nominal ?? 0))} milik ${selected.mahasiswa?.user?.nama ?? 'penghuni'}?`
                                                    : selectedOverpayment > 0
                                                      ? `Konfirmasi pembayaran sebesar ${formatRupiah(Number(selected.nominal ?? 0))} untuk ${selected.mahasiswa?.user?.nama ?? 'penghuni'}? Kelebihan bayar ${formatRupiah(selectedOverpayment)} akan otomatis masuk ke daftar Pengembalian Dana (Refund).`
                                                      : `Konfirmasi pembayaran sebesar ${formatRupiah(Number(selected.nominal ?? 0))} untuk ${selected.mahasiswa?.user?.nama ?? 'penghuni'} telah valid?`
                                            }
                                            confirmLabel={
                                                form.data.status === 'ditolak'
                                                    ? 'Ya, tolak bukti'
                                                    : 'Ya, sahkan pembayaran'
                                            }
                                            onConfirm={() =>
                                                form.post(
                                                    verify.url({
                                                        pembayaran: selected.id,
                                                    }),
                                                    {
                                                        preserveScroll: true,
                                                        onSuccess: closeReview,
                                                        onFinish: () =>
                                                            setConfirmVerify(
                                                                false,
                                                            ),
                                                    },
                                                )
                                            }
                                        />
                                    )}
                                </form>
                            ) : (
                                <div className="flex justify-end pt-1">
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        onClick={closeReview}
                                    >
                                        Tutup
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </Modal>

            <Modal
                open={!!selectedRefund}
                onClose={closeRefundModal}
                title="Catat Pengembalian Dana (Refund)"
                width="max-w-lg"
            >
                {selectedRefund && (
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            refundForm.post(
                                completeRefundRoute.url({
                                    refund: selectedRefund.id,
                                }),
                                {
                                    preserveScroll: true,
                                    onSuccess: closeRefundModal,
                                },
                            );
                        }}
                    >
                        <div className="border-base-300 bg-base-200/50 rounded-xl border p-3.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-base-content/65">
                                    Nominal Pengembalian
                                </span>
                                <span className="text-base font-bold text-amber-700">
                                    {formatRupiah(selectedRefund.amount)}
                                </span>
                            </div>
                            <p className="mt-1 font-medium">
                                {selectedRefund.penghuni_nama} (
                                {selectedRefund.penghuni_nim})
                            </p>
                            {selectedRefund.kode_transaksi && (
                                <p className="text-base-content/60">
                                    Transaksi: {selectedRefund.kode_transaksi}
                                </p>
                            )}
                        </div>

                        <label className="block space-y-1 text-xs">
                            <span className="font-medium">
                                Nama Penerima Pengembalian{' '}
                                <span className="text-error">*</span>
                            </span>
                            <input
                                type="text"
                                required
                                className={inputClass}
                                value={refundForm.data.recipient_name}
                                onChange={(event) =>
                                    refundForm.setData(
                                        'recipient_name',
                                        event.target.value,
                                    )
                                }
                                placeholder="Nama penghuni atau penerima kuasa"
                            />
                            {refundForm.errors.recipient_name && (
                                <span className="text-error text-xs">
                                    {refundForm.errors.recipient_name}
                                </span>
                            )}
                        </label>

                        <label className="block space-y-1 text-xs">
                            <span className="font-medium">
                                Tanggal Pengembalian
                            </span>
                            <input
                                type="date"
                                className={inputClass}
                                value={refundForm.data.returned_at}
                                onChange={(event) =>
                                    refundForm.setData(
                                        'returned_at',
                                        event.target.value,
                                    )
                                }
                            />
                        </label>

                        <label className="block space-y-1 text-xs">
                            <span className="font-medium">
                                Catatan Pengembalian (opsional)
                            </span>
                            <textarea
                                rows={3}
                                className={inputClass}
                                value={refundForm.data.notes}
                                onChange={(event) =>
                                    refundForm.setData(
                                        'notes',
                                        event.target.value,
                                    )
                                }
                                placeholder="Nomor kwitansi, metode pengembalian tunai/transfer, dll."
                            />
                        </label>

                        <p className="text-base-content/65 text-xs">
                            Setelah disimpan, status refund berubah menjadi{' '}
                            <strong>Sudah Dikembalikan</strong> dan pengeluaran
                            tercatat otomatis pada laporan keuangan sehingga
                            pendapatan bersih langsung terbarui.
                        </p>

                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={closeRefundModal}
                                disabled={refundForm.processing}
                            >
                                Batal
                            </button>
                            <button
                                type="submit"
                                className="btn btn-primary btn-sm"
                                disabled={refundForm.processing}
                            >
                                {refundForm.processing
                                    ? 'Menyimpan...'
                                    : 'Simpan Pengembalian'}
                            </button>
                        </div>
                    </form>
                )}
            </Modal>
        </div>
    );
}
