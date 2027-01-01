import { StatusBadge } from '@/andalas/components/ui';
import { formatRupiah } from '@/andalas/lib/format';
import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    BedDouble,
    CheckCircle2,
    CreditCard,
    Home,
    RefreshCw,
    Search,
    SlidersHorizontal,
    Users,
    Wallet,
    X,
} from 'lucide-react';
import { useState } from 'react';
import ApplicationsTab from './workflow/ApplicationsTab';
import ChangeRegistrationStatusModal from './workflow/ChangeRegistrationStatusModal';
import ContractsTab from './workflow/ContractsTab';
import FinanceTab from './workflow/FinanceTab';
import PoliciesTab from './workflow/PoliciesTab';
import PublicTab from './workflow/PublicTab';
import RegistrationDetailCard from './workflow/RegistrationDetailCard';
import {
    CATEGORY_LABELS,
    WORKFLOW_STATUS_LABELS,
    type Registration,
    type WorkflowProps,
} from './workflow/types';

export default function ResidenceWorkflowPage(props: WorkflowProps) {
    const tab = props.section ?? 'registrations';
    const { errors } = usePage().props;

    const [searchQuery, setSearchQuery] = useState(props.filters?.search ?? '');
    const [statusFilter, setStatusFilter] = useState(
        props.filters?.status ?? '',
    );
    const [categoryFilter, setCategoryFilter] = useState(
        props.filters?.category ?? '',
    );
    const [statusTarget, setStatusTarget] = useState<Registration | null>(null);

    const detailRegistration = props.detailMode
        ? (props.registrations.data[0] ?? null)
        : null;

    const pendingContracts =
        props.pendingRoomContracts && props.pendingRoomContracts.length > 0
            ? props.pendingRoomContracts
            : props.registrations.data.filter(
                  (r) =>
                      r.billing_basis === 'room' &&
                      !r.room_contract_id &&
                      !r.completed_at &&
                      r.status !== 'rejected',
              );

    const sectionTitles: Record<string, { title: string; subtitle: string }> = {
        registrations: {
            title: 'Daftar Pengajuan',
            subtitle:
                'Kelola pengajuan pendaftaran, ubah status, atur skema pembayaran, hingga serah kunci.',
        },
        opening: {
            title: 'Kelola Pendaftaran',
            subtitle:
                'Kelola pembukaan pendaftaran per kategori penghuni, data penerima KIP-K, dan kesiapan Gedung & Kamar.',
        },
        applications: {
            title: 'Permohonan Institusi, S2/S3 & Kegiatan',
            subtitle:
                'Catat permohonan mahasiswa internasional, pascasarjana mandiri, dan peserta Summer Course.',
        },
        public: {
            title: 'Sewa Umum & Summer Course',
            subtitle:
                'Pantau dan kelola daftar pengajuan Sewa Umum & Summer Course yang masuk dari halaman beranda.',
        },
        finance: {
            title: 'Rekening Koran DPUB & Invoice Institusi',
            subtitle:
                'Unggah arsip rekening koran DPUB sebagai referensi pengecekan manual admin serta kelola invoice gabungan institusi.',
        },
        contracts: {
            title: 'Penerbitan Tagihan Kamar Bersama',
            subtitle:
                'Undangan teman sekamar dilakukan antar penghuni. Sahkan anggota per kamar untuk membagi tagihan kamar.',
        },
    };

    const currentHeader = sectionTitles[tab] ?? sectionTitles.registrations;
    const hasActiveFilter = Boolean(
        props.filters?.search ||
            props.filters?.status ||
            props.filters?.category,
    );

    function applyRegistrationFilters(e?: React.FormEvent) {
        e?.preventDefault();
        const params: Record<string, string> = {};
        if (searchQuery.trim()) {
            params.search = searchQuery.trim();
        }
        if (statusFilter) {
            params.status = statusFilter;
        }
        if (categoryFilter) {
            params.category = categoryFilter;
        }
        router.get('/residence-process', params, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    }

    function resetFilters() {
        setSearchQuery('');
        setStatusFilter('');
        setCategoryFilter('');
        router.get(
            '/residence-process',
            {},
            { preserveState: true, preserveScroll: true, replace: true },
        );
    }

    return (
        <div className="space-y-5">
            <Head title={currentHeader.title} />

            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <h1 className="text-2xl font-bold tracking-tight">
                        {props.detailMode
                            ? `Detail Pengajuan — ${detailRegistration?.student_profile.user.nama ?? ''}`
                            : currentHeader.title}
                    </h1>
                    <p className="text-base-content/70 text-sm">
                        {props.detailMode
                            ? `${detailRegistration?.policy?.category === 'asn' ? 'NIP / Identitas' : 'NIM / Identitas'} ${detailRegistration?.student_profile.user.nim_nip ?? '—'} · Pemeriksaan berkas, skema pembiayaan, dan check-in penghuni.`
                            : currentHeader.subtitle}
                    </p>
                </div>
                {props.detailMode && (
                    <Link
                        href="/residence-process"
                        className="btn btn-outline btn-sm"
                    >
                        Semua Pengajuan
                    </Link>
                )}
            </header>

            {Object.entries(errors ?? {}).map(([key, error]) => (
                <p key={key} className="alert alert-error text-sm" role="alert">
                    {String(error)}
                </p>
            ))}

            {!props.manager && !props.finance && !props.leader && (
                <div className="alert alert-info text-sm">
                    <span>
                        Menampilkan pengajuan penghuni pada gedung penugasan
                        Anda untuk pemeriksaan berkas pendaftaran dan serah
                        kunci. Verifikasi serta rekonsiliasi pembayaran dikelola
                        oleh Pengelola.
                    </span>
                </div>
            )}

            {tab === 'registrations' && !props.detailMode && (
                <>
                    {/* Compact, modern 4-card KPI strip */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                            <span className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-xl">
                                <Users className="size-5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                                <p className="text-base-content/60 text-xs font-medium">
                                    Pendaftar Berjalan
                                </p>
                                <p className="text-2xl font-bold">
                                    {props.summary.applicants ?? 0}
                                </p>
                                <p className="text-base-content/55 text-[11px]">
                                    Alokasi belum masuk:{' '}
                                    {props.summary.allocated ?? 0}
                                </p>
                            </div>
                        </div>

                        <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                            <span className="bg-emerald-500/10 flex size-11 shrink-0 items-center justify-center rounded-xl text-emerald-600">
                                <CheckCircle2
                                    className="size-5"
                                    aria-hidden="true"
                                />
                            </span>
                            <div className="min-w-0">
                                <p className="text-base-content/60 text-xs font-medium">
                                    Siap Check-in
                                </p>
                                <p className="text-2xl font-bold text-emerald-600">
                                    {props.summary.ready ?? 0}
                                </p>
                                <p className="text-base-content/55 text-[11px]">
                                    Syarat administrasi terpenuhi
                                </p>
                            </div>
                        </div>

                        <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                            <span className="bg-sky-500/10 flex size-11 shrink-0 items-center justify-center rounded-xl text-sky-600">
                                <Home className="size-5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                                <p className="text-base-content/60 text-xs font-medium">
                                    Penghuni Aktif
                                </p>
                                <p className="text-2xl font-bold text-sky-600">
                                    {props.summary.occupants ?? 0}
                                </p>
                                <p className="text-base-content/55 text-[11px]">
                                    Fisik terkonfirmasi:{' '}
                                    {props.summary.physical ?? 0}
                                </p>
                            </div>
                        </div>

                        <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                            <span className="bg-rose-500/10 flex size-11 shrink-0 items-center justify-center rounded-xl text-rose-600">
                                <Wallet className="size-5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                                <p className="text-base-content/60 text-xs font-medium">
                                    Piutang Berjalan
                                </p>
                                <p className="truncate text-xl font-bold text-rose-600">
                                    {formatRupiah(
                                        props.summary.receivables ?? 0,
                                    )}
                                </p>
                                <p className="text-base-content/55 text-[11px]">
                                    Lebih bayar:{' '}
                                    {formatRupiah(props.summary.credits ?? 0)}
                                </p>
                            </div>
                        </div>
                    </div>

                    {props.manager && (
                        <ContractsTab
                            pendingContracts={pendingContracts}
                            compact
                        />
                    )}
                </>
            )}

            {tab === 'registrations' && (
                <div className="space-y-4">
                    {props.detailMode && detailRegistration ? (
                        <RegistrationDetailCard
                            rooms={props.rooms}
                            r={detailRegistration}
                            manager={props.manager}
                            finance={props.finance}
                            leader={props.leader}
                            role={props.role}
                        />
                    ) : (
                        <div className="bg-base-100 border-base-300 max-w-full min-w-0 overflow-hidden rounded-2xl border shadow-xs">
                            <div className="border-base-200 bg-base-200/30 border-b p-4">
                                <form
                                    onSubmit={applyRegistrationFilters}
                                    className="flex flex-wrap items-center gap-2.5"
                                >
                                    <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                                        <Search
                                            className="text-base-content/45 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                                            aria-hidden="true"
                                        />
                                        <input
                                            type="search"
                                            className="input input-bordered input-sm w-full pl-9"
                                            placeholder="Cari nama, NIM/NIP, gedung, atau kamar..."
                                            value={searchQuery}
                                            onChange={(e) =>
                                                setSearchQuery(e.target.value)
                                            }
                                        />
                                    </div>
                                    <select
                                        aria-label="Filter status pengajuan"
                                        className="select select-bordered select-sm"
                                        value={statusFilter}
                                        onChange={(e) =>
                                            setStatusFilter(e.target.value)
                                        }
                                    >
                                        <option value="">Semua status</option>
                                        <option value="submitted">
                                            Diajukan
                                        </option>
                                        <option value="accepted">
                                            Diterima
                                        </option>
                                        <option value="checked_in">
                                            Sudah check-in
                                        </option>
                                        <option value="keys_returned">
                                            Kunci kembali
                                        </option>
                                        <option value="rejected">
                                            Ditolak
                                        </option>
                                        <option value="cancelled">
                                            Dibatalkan
                                        </option>
                                    </select>
                                    <select
                                        aria-label="Filter kategori penghuni"
                                        className="select select-bordered select-sm"
                                        value={categoryFilter}
                                        onChange={(e) =>
                                            setCategoryFilter(e.target.value)
                                        }
                                    >
                                        <option value="">Semua kategori</option>
                                        {Object.entries(CATEGORY_LABELS).map(
                                            ([val, label]) => (
                                                <option key={val} value={val}>
                                                    {label}
                                                </option>
                                            ),
                                        )}
                                    </select>
                                    <button
                                        type="submit"
                                        className="btn btn-primary btn-sm gap-1.5"
                                    >
                                        <SlidersHorizontal className="size-3.5" />
                                        Terapkan
                                    </button>
                                    {hasActiveFilter && (
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm gap-1"
                                            onClick={resetFilters}
                                        >
                                            <X className="size-3.5" />
                                            Reset
                                        </button>
                                    )}
                                </form>
                            </div>

                            {props.registrations.data.length === 0 ? (
                                <div className="text-base-content/65 py-12 text-center text-sm">
                                    <Users
                                        className="mx-auto mb-2 size-8 opacity-35"
                                        aria-hidden="true"
                                    />
                                    <p className="font-medium">
                                        Belum ada pengajuan yang cocok dengan
                                        filter saat ini.
                                    </p>
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="table w-full text-sm">
                                        <thead className="bg-base-200/50 text-base-content/70 text-xs uppercase">
                                            <tr>
                                                <th>Pemohon / Penghuni</th>
                                                <th>Kategori &amp; Skema</th>
                                                <th>Kamar</th>
                                                <th>Status &amp; Syarat</th>
                                                <th className="text-right">
                                                    Aksi
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-base-200 divide-y">
                                            {props.registrations.data.map(
                                                (r) => {
                                                    const canChangeStatus =
                                                        props.manager &&
                                                        !r.completed_at &&
                                                        !r.checked_in_at &&
                                                        !r.keys_returned_at;
                                                    const canEditScheme =
                                                        props.manager &&
                                                        !r.completed_at &&
                                                        !r.keys_returned_at &&
                                                        !r.is_kipk &&
                                                        Boolean(r.tagihan) &&
                                                        ![
                                                            'rejected',
                                                            'cancelled',
                                                        ].includes(r.status);
                                                    const initialChar = (
                                                        r.student_profile.user
                                                            .nama || '?'
                                                    )
                                                        .charAt(0)
                                                        .toUpperCase();

                                                    return (
                                                        <tr
                                                            key={r.id}
                                                            className="hover:bg-base-200/35 transition-colors"
                                                        >
                                                            <td>
                                                                <div className="flex items-center gap-3">
                                                                    <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold">
                                                                        {
                                                                            initialChar
                                                                        }
                                                                    </span>
                                                                    <div className="min-w-0">
                                                                        <Link
                                                                            href={`/residence-process/registrations/${r.id}`}
                                                                            className="hover:text-primary block truncate font-semibold"
                                                                        >
                                                                            {
                                                                                r
                                                                                    .student_profile
                                                                                    .user
                                                                                    .nama
                                                                            }
                                                                        </Link>
                                                                        <span className="text-base-content/60 font-mono text-xs">
                                                                            {
                                                                                r
                                                                                    .student_profile
                                                                                    .user
                                                                                    .nim_nip
                                                                            }
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td>
                                                                <span className="badge badge-outline badge-sm font-medium">
                                                                    {r.policy
                                                                        ?.category
                                                                        ? (CATEGORY_LABELS[
                                                                              r
                                                                                  .policy
                                                                                  .category
                                                                          ] ??
                                                                          r
                                                                              .policy
                                                                              .category)
                                                                        : r.is_kipk
                                                                          ? 'Lokal KIP-K'
                                                                          : 'Reguler'}
                                                                </span>
                                                                <div className="text-base-content/60 mt-1 text-xs">
                                                                    {r.rate_unit ===
                                                                    'day'
                                                                        ? 'Harian'
                                                                        : r.rate_unit ===
                                                                            'month'
                                                                          ? 'Bulanan'
                                                                          : r.rate_unit ===
                                                                              'semester'
                                                                            ? 'Per 6 Bulan'
                                                                            : 'Tahunan'}{' '}
                                                                    ·{' '}
                                                                    {r.billing_basis ===
                                                                    'room'
                                                                        ? 'Per Kamar'
                                                                        : r.billing_basis ===
                                                                            'group'
                                                                          ? 'Per Grup'
                                                                          : 'Per Penghuni'}
                                                                </div>
                                                            </td>
                                                            <td>
                                                                {r.reserved_room ? (
                                                                    <div className="flex items-center gap-1.5 text-sm">
                                                                        <BedDouble
                                                                            className="text-primary size-4 shrink-0"
                                                                            aria-hidden="true"
                                                                        />
                                                                        <span>
                                                                            <strong className="font-medium">
                                                                                {
                                                                                    r
                                                                                        .reserved_room
                                                                                        .lantai
                                                                                        ?.gedung
                                                                                        ?.nama_gedung
                                                                                }
                                                                            </strong>{' '}
                                                                            ·{' '}
                                                                            {
                                                                                r
                                                                                    .reserved_room
                                                                                    .nomor_kamar
                                                                            }
                                                                        </span>
                                                                    </div>
                                                                ) : (
                                                                    <span className="text-base-content/55 text-xs italic">
                                                                        Menunggu
                                                                        alokasi
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td>
                                                                <StatusBadge
                                                                    status={
                                                                        r.completed_at
                                                                            ? 'aktif'
                                                                            : r.status
                                                                    }
                                                                    label={
                                                                        r.keys_returned_at
                                                                            ? 'Kunci kembali'
                                                                            : r.checked_in_at
                                                                              ? 'Menghuni'
                                                                              : (WORKFLOW_STATUS_LABELS[
                                                                                    r
                                                                                        .status
                                                                                ] ??
                                                                                r.status)
                                                                    }
                                                                />
                                                                {r.blockers
                                                                    .length >
                                                                0 ? (
                                                                    <span className="text-warning mt-1 block text-xs">
                                                                        {
                                                                            r
                                                                                .blockers
                                                                                .length
                                                                        }{' '}
                                                                        kendala
                                                                        syarat
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-success mt-1 block text-xs">
                                                                        {r.completed_at
                                                                            ? 'Aktif / selesai'
                                                                            : 'Siap check-in'}
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td className="text-right">
                                                                <div className="flex flex-wrap justify-end gap-1.5">
                                                                    {canChangeStatus && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                setStatusTarget(
                                                                                    r,
                                                                                )
                                                                            }
                                                                            className="btn btn-outline btn-xs gap-1"
                                                                        >
                                                                            <RefreshCw className="size-3" />
                                                                            Ubah
                                                                            Status
                                                                        </button>
                                                                    )}
                                                                    {canEditScheme && (
                                                                        <Link
                                                                            href={`/residence-process/registrations/${r.id}#atur-skema`}
                                                                            className="btn btn-outline btn-primary btn-xs gap-1"
                                                                        >
                                                                            <CreditCard className="size-3" />
                                                                            Atur
                                                                            Skema
                                                                        </Link>
                                                                    )}
                                                                    <Link
                                                                        href={`/residence-process/registrations/${r.id}`}
                                                                        className="btn btn-primary btn-xs"
                                                                    >
                                                                        Detail
                                                                    </Link>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                },
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {props.registrations.last_page > 1 && (
                        <nav
                            className="flex flex-wrap gap-2"
                            aria-label="Halaman pendaftaran"
                        >
                            {props.registrations.links.map(
                                (link, i) =>
                                    link.url && (
                                        <Link
                                            key={i}
                                            href={link.url}
                                            className={`btn btn-sm ${link.active ? 'btn-primary' : 'btn-ghost'}`}
                                        >
                                            {link.label
                                                .replace(/&laquo;/g, '‹')
                                                .replace(/&raquo;/g, '›')}
                                        </Link>
                                    ),
                            )}
                        </nav>
                    )}

                    <ChangeRegistrationStatusModal
                        registration={statusTarget}
                        onClose={() => setStatusTarget(null)}
                    />
                </div>
            )}

            {tab === 'public' && <PublicTab stays={props.publicStays} />}

            {tab === 'opening' && (
                <PoliciesTab
                    buildings={props.buildings}
                    policyCatalog={props.policyCatalog}
                    defaultAgreementClauses={
                        props.defaultAgreementClauses ?? {}
                    }
                    masterHousingUrl={props.masterHousingUrl}
                    pricingUrl={props.pricingUrl ?? null}
                    periodsUrl={props.periodsUrl ?? null}
                    activePeriod={props.activePeriod ?? null}
                    upcomingPeriod={props.upcomingPeriod ?? null}
                    nextAcademicYearPreview={
                        props.nextAcademicYearPreview ?? null
                    }
                    activeBinaanCount={props.activeBinaanCount ?? 0}
                    policies={props.policies}
                    templates={props.templates ?? []}
                    kipkRecipients={props.kipkRecipients ?? []}
                />
            )}

            {tab === 'applications' && (
                <ApplicationsTab
                    rooms={props.rooms}
                    programs={props.programs}
                    items={props.applications}
                />
            )}

            {tab === 'finance' && (
                <FinanceTab
                    proofs={props.paymentProofs}
                    references={props.reconciliations}
                    invoices={props.invoices}
                    groups={props.invoiceGroups}
                    applicationItems={props.applications}
                />
            )}

            {tab === 'contracts' && (
                <ContractsTab pendingContracts={pendingContracts} />
            )}
        </div>
    );
}
