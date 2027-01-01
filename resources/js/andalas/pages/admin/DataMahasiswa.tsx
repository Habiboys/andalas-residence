import AcademicFields, {
    cohortFromNim,
    type AcademicOptions,
} from '../../components/AcademicFields';
import PasswordInput from '@/components/password-input';
import UserProfileDetails, {
    type ProfileSummary,
} from '../../components/UserProfileDetails';
import { PhoneInput } from '../../components/PhoneInput';
import { useMemo, useState } from 'react';
import { Link, useForm, router } from '@inertiajs/react';
import {
    Building2,
    CheckCircle2,
    Clock,
    FileSpreadsheet,
    Plus,
    RotateCcw,
    Search,
    SlidersHorizontal,
    Users,
} from 'lucide-react';
import {
    ResidentSchemeModal,
    type ResidentSchemeContext,
} from '../../components/ResidentSchemeModal';
import {
    show as residentShow,
    store as mahasiswaStore,
    update as mahasiswaUpdate,
    destroy as mahasiswaDestroy,
    exportMethod as exportResidents,
} from '@/routes/andalas/mahasiswa';
import {
    PageHeader,
    DataTable,
    Button,
    Card,
    Drawer,
    FormField,
    inputClass,
    ConfirmDialog,
    RowActions,
    StatusBadge,
    type DataColumn,
} from '../../components/ui';

type MhsRow = {
    profile_summary?: ProfileSummary;
    id: string;
    angkatan?: string | number | null;
    unit_kerja?: string | null;
    agama?: string;
    no_hp_orang_tua?: string | null;
    status_huni?: string;
    active_gedung_id?: string | null;
    active_gedung_nama?: string | null;
    active_kamar_nomor?: string | null;
    user?: {
        nim_nip?: string;
        nama?: string;
        email?: string;
        no_hp?: string;
        gender?: string;
        client_profile_category?: string;
    };
    prodi?: { id?: string; name?: string };
    periode?: { id?: string; nama_periode?: string };
    scheme_context?: ResidentSchemeContext | null;
};

type GedungOption = {
    id: string;
    kode_gedung?: string;
    nama_gedung: string;
};

type PeriodeRow = { id: string; nama_periode?: string };

type Props = AcademicOptions & {
    mahasiswa: MhsRow[];
    periode: PeriodeRow[];
    gedung?: GedungOption[];
    can_manage?: boolean;
    can_create?: boolean;
    can_edit?: boolean;
    can_delete?: boolean;
    can_adjust_scheme?: boolean;
    scoped_building_only?: boolean;
    is_asn_building?: boolean;
};

const emptyForm = {
    nim_nip: '',
    nama: '',
    email: '',
    password: '',
    no_hp: '',
    no_hp_orang_tua: '',
    prodi_id: '',
    faculty_id: '',
    departemen_id: '',
    client_profile_category: 'local_non_kipk',
    gender: 'laki_laki',
    agama: 'islam',
};

function initialsOf(name?: string): string {
    const parts = (name ?? 'P').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
        return 'P';
    }
    return parts
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('');
}

export default function DataMahasiswa({
    mahasiswa = [],
    prodi = [],
    fakultas = [],
    departemen = [],
    gedung = [],
    can_manage = true,
    can_create,
    can_edit,
    can_delete,
    can_adjust_scheme = false,
    scoped_building_only = false,
    is_asn_building = false,
}: Props) {
    const canCreate = can_create ?? can_manage;
    const canEdit = can_edit ?? can_manage;
    const canDelete = can_delete ?? can_manage;

    const [open, setOpen] = useState(false);
    const [viewing, setViewing] = useState<MhsRow | null>(null);
    const [editing, setEditing] = useState<MhsRow | null>(null);
    const [deleting, setDeleting] = useState<MhsRow | null>(null);
    const [deletingBusy, setDeletingBusy] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [adjustingScheme, setAdjustingScheme] = useState<MhsRow | null>(null);

    // Filter state (synced to both table display and Excel export)
    const [searchText, setSearchText] = useState('');
    const [gedungFilter, setGedungFilter] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [statusHuniFilter, setStatusHuniFilter] = useState('');
    const [prodiFilter, setProdiFilter] = useState('');
    const [angkatanFilter, setAngkatanFilter] = useState('');

    const {
        data,
        setData,
        post,
        put,
        errors,
        processing,
        resetAndClearErrors,
        clearErrors,
    } = useForm(emptyForm);

    const categoryOptions = useMemo(
        () => [
            ...new Set(
                mahasiswa
                    .map((row) => row.profile_summary?.category ?? '')
                    .filter(Boolean),
            ),
        ],
        [mahasiswa],
    );

    const angkatanOptions = useMemo(
        () =>
            [
                ...new Set(
                    mahasiswa
                        .map((row) => String(row.angkatan ?? ''))
                        .filter(Boolean),
                ),
            ]
                .sort()
                .reverse(),
        [mahasiswa],
    );

    const statusOptions = useMemo(
        () => [
            ...new Set(
                mahasiswa
                    .map((row) => row.status_huni ?? '')
                    .filter(Boolean),
            ),
        ],
        [mahasiswa],
    );

    const filteredRows = useMemo(() => {
        const q = searchText.trim().toLowerCase();
        return mahasiswa.filter((row) => {
            if (gedungFilter === '__unassigned__') {
                if (row.active_gedung_id) {
                    return false;
                }
            } else if (
                gedungFilter !== '' &&
                row.active_gedung_id !== gedungFilter
            ) {
                return false;
            }
            if (
                categoryFilter !== '' &&
                (row.profile_summary?.category ?? '') !== categoryFilter
            ) {
                return false;
            }
            if (
                statusHuniFilter !== '' &&
                (row.status_huni ?? '') !== statusHuniFilter
            ) {
                return false;
            }
            if (prodiFilter !== '' && (row.prodi?.name ?? '') !== prodiFilter) {
                return false;
            }
            if (
                angkatanFilter !== '' &&
                String(row.angkatan ?? '') !== angkatanFilter
            ) {
                return false;
            }
            if (q !== '') {
                const haystack = [
                    row.user?.nim_nip ?? '',
                    row.user?.nama ?? '',
                    row.user?.email ?? '',
                    row.prodi?.name ?? '',
                    row.unit_kerja ?? '',
                    String(row.angkatan ?? ''),
                    row.active_gedung_nama ?? '',
                    row.active_kamar_nomor ?? '',
                ]
                    .join(' ')
                    .toLowerCase();
                if (!haystack.includes(q)) {
                    return false;
                }
            }
            return true;
        });
    }, [
        mahasiswa,
        searchText,
        gedungFilter,
        categoryFilter,
        statusHuniFilter,
        prodiFilter,
        angkatanFilter,
    ]);

    const hasActiveFilters = Boolean(
        searchText ||
            gedungFilter ||
            categoryFilter ||
            statusHuniFilter ||
            prodiFilter ||
            angkatanFilter,
    );

    const exportUrl = useMemo(() => {
        const query: Record<string, string> = {};
        if (searchText.trim()) {
            query.search = searchText.trim();
        }
        if (gedungFilter) {
            query.gedung_id = gedungFilter;
        }
        if (categoryFilter) {
            query.category = categoryFilter;
        }
        if (statusHuniFilter) {
            query.status_huni = statusHuniFilter;
        }
        if (prodiFilter) {
            query.prodi = prodiFilter;
        }
        if (angkatanFilter) {
            query.angkatan = angkatanFilter;
        }
        return exportResidents.url(
            Object.keys(query).length > 0 ? { query } : undefined,
        );
    }, [
        searchText,
        gedungFilter,
        categoryFilter,
        statusHuniFilter,
        prodiFilter,
        angkatanFilter,
    ]);

    const stats = useMemo(
        () => ({
            total: filteredRows.length,
            aktif: filteredRows.filter((r) => r.status_huni === 'aktif').length,
            calon: filteredRows.filter((r) => r.status_huni === 'calon').length,
            ditempatkan: filteredRows.filter((r) => Boolean(r.active_gedung_id))
                .length,
        }),
        [filteredRows],
    );

    function resetFilters() {
        setSearchText('');
        setGedungFilter('');
        setCategoryFilter('');
        setStatusHuniFilter('');
        setProdiFilter('');
        setAngkatanFilter('');
    }

    function openCreate() {
        setEditing(null);
        resetAndClearErrors();
        setOpen(true);
    }

    function openEdit(row: MhsRow) {
        setEditing(row);
        const selectedProdi = prodi.find((item) => item.id === row.prodi?.id);
        const selectedDept = departemen.find(
            (item) => item.id === selectedProdi?.departemen_id,
        );
        setData({
            nim_nip: row.user?.nim_nip ?? '',
            nama: row.user?.nama ?? '',
            email: row.user?.email ?? '',
            password: '',
            no_hp: row.user?.no_hp ?? '',
            no_hp_orang_tua: row.no_hp_orang_tua ?? '',
            prodi_id: row.prodi?.id ?? '',
            faculty_id: selectedDept?.faculty_id ?? '',
            departemen_id: selectedProdi?.departemen_id ?? '',
            client_profile_category:
                row.user?.client_profile_category ?? 'local_non_kipk',
            gender: row.user?.gender ?? 'laki_laki',
            agama: row.agama ?? 'islam',
        });
        clearErrors();
        setOpen(true);
    }

    function save(e: React.FormEvent) {
        e.preventDefault();
        if (editing) {
            put(mahasiswaUpdate.url({ id: editing.id }), {
                onSuccess: () => setOpen(false),
            });
        } else {
            post(mahasiswaStore.url(), { onSuccess: () => setOpen(false) });
        }
    }

    function confirmDelete() {
        if (!deleting) {
            return;
        }
        setDeletingBusy(true);
        setDeleteError(null);
        router.delete(mahasiswaDestroy.url({ id: deleting.id }), {
            preserveScroll: true,
            onSuccess: () => {
                setDeleting(null);
                setDeleteError(null);
            },
            onError: (err) => {
                const firstError = Object.values(err).find(
                    (value) => typeof value === 'string' && value.trim() !== '',
                );
                setDeleteError(
                    firstError ?? 'Gagal menghapus data penghuni.',
                );
            },
            onFinish: () => setDeletingBusy(false),
        });
    }

    const columns: DataColumn<MhsRow>[] = [
        {
            key: 'nama',
            label: 'Penghuni',
            value: (r) => `${r.user?.nama ?? ''} ${r.user?.nim_nip ?? ''}`,
            render: (r: MhsRow) => (
                <div className="flex items-center gap-3">
                    <div className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold">
                        {initialsOf(r.user?.nama)}
                    </div>
                    <div className="min-w-0">
                        <Link
                            className="link link-hover text-base-content hover:text-primary block truncate font-semibold"
                            href={residentShow.url(r.id)}
                        >
                            {r.user?.nama ?? '-'}
                        </Link>
                        <div className="text-base-content/60 flex flex-wrap items-center gap-x-2 text-xs">
                            <span className="text-identifier font-medium">
                                {r.user?.nim_nip ?? '-'}
                            </span>
                            {r.user?.email && (
                                <span className="truncate opacity-80">
                                    · {r.user.email}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            ),
        },
        {
            key: 'category',
            label: 'Kategori',
            value: (row) => row.profile_summary?.category ?? '',
            render: (row: MhsRow) => (
                <span className="badge badge-outline badge-sm whitespace-nowrap">
                    {row.profile_summary?.category ?? '-'}
                </span>
            ),
        },
        {
            key: 'asrama',
            label: is_asn_building ? 'Gedung & Unit' : 'Asrama & Kamar',
            value: (r) =>
                `${r.active_gedung_nama ?? ''} ${r.active_kamar_nomor ?? ''}`,
            render: (r: MhsRow) =>
                r.active_gedung_nama ? (
                    <div className="space-y-0.5">
                        <p className="text-xs font-semibold">
                            {r.active_gedung_nama}
                        </p>
                        {r.active_kamar_nomor && (
                            <span className="text-identifier bg-base-200 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium">
                                {is_asn_building ||
                                r.user?.client_profile_category === 'asn'
                                    ? 'Unit'
                                    : 'Kamar'}{' '}
                                {r.active_kamar_nomor}
                            </span>
                        )}
                    </div>
                ) : (
                    <span className="text-base-content/45 text-xs italic">
                        Belum ditempatkan
                    </span>
                ),
        },
        {
            key: 'prodi',
            label: is_asn_building
                ? 'Unit Kerja / Instansi'
                : 'Prodi / Unit Kerja',
            value: (r) =>
                `${r.prodi?.name ?? ''} ${r.unit_kerja ?? ''} ${r.angkatan ?? ''}`,
            render: (r: MhsRow) =>
                r.user?.client_profile_category === 'asn' ? (
                    <div className="space-y-0.5 text-xs">
                        <p className="font-medium">
                            {r.unit_kerja || 'ASN / Dosen UNAND'}
                        </p>
                    </div>
                ) : (
                    <div className="space-y-0.5 text-xs">
                        <p className="font-medium">
                            {r.prodi?.name ?? r.unit_kerja ?? '-'}
                        </p>
                        {r.angkatan && (
                            <p className="text-base-content/55">
                                Angkatan {r.angkatan}
                            </p>
                        )}
                    </div>
                ),
        },
        {
            key: 'status_huni',
            label: 'Status',
            value: (r) => r.status_huni ?? '',
            render: (r: MhsRow) => (
                <div className="space-y-1">
                    <StatusBadge status={r.status_huni ?? 'calon'} />
                    {r.profile_summary?.residence && (
                        <p className="text-base-content/55 text-[11px]">
                            {r.profile_summary.residence}
                        </p>
                    )}
                    {r.profile_summary?.account && (
                        <p className="text-base-content/50 text-[11px]">
                            Status akun: {r.profile_summary.account}
                        </p>
                    )}
                </div>
            ),
        },
        {
            key: 'aksi',
            label: 'Aksi',
            action: true,
            render: (r: MhsRow) => (
                <div className="flex items-center justify-end gap-1">
                    {can_adjust_scheme && (
                        <button
                            type="button"
                            onClick={() => setAdjustingScheme(r)}
                            title="Ubah dasar / satuan tarif atau batalkan hunian & refund"
                            className="btn btn-ghost btn-xs text-primary gap-1"
                        >
                            <SlidersHorizontal className="size-3.5" />
                            <span className="hidden xl:inline">
                                Tarif / Batal
                            </span>
                        </button>
                    )}
                    <RowActions
                        onDetail={() => setViewing(r)}
                        onEdit={canEdit ? () => openEdit(r) : undefined}
                        onDelete={
                            canDelete
                                ? () => {
                                      setDeleteError(null);
                                      setDeleting(r);
                                  }
                                : undefined
                        }
                    />
                </div>
            ),
        },
    ];

    const isNonAcademicCategory =
        data.client_profile_category === 'non_student' ||
        data.client_profile_category === 'asn';

    return (
        <div className="space-y-5">
            <PageHeader
                title="Data Penghuni"
                subtitle={
                    is_asn_building
                        ? 'Data detail penghuni ASN / Dosen pada Rusun ASN beserta ekspor Excel.'
                        : scoped_building_only
                          ? 'Data detail penghuni pada asrama wilayah penugasan Anda beserta ekspor Excel.'
                          : 'Kelola identitas seluruh penghuni (mahasiswa, ASN, maupun penghuni umum), filter per gedung, dan ekspor ke Excel.'
                }
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <a
                            href={exportUrl}
                            className="btn btn-outline btn-success btn-sm gap-2"
                        >
                            <FileSpreadsheet className="size-4" />
                            Export Excel
                        </a>
                        {canCreate && (
                            <Button
                                onClick={openCreate}
                                size="sm"
                                className="gap-1.5"
                            >
                                <Plus className="size-4" />
                                Tambah Penghuni
                            </Button>
                        )}
                    </div>
                }
            />

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-primary/15 text-primary flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <Users className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Total Penghuni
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
                            Penghuni Aktif
                        </p>
                        <p className="text-success text-2xl font-bold">
                            {stats.aktif}
                        </p>
                    </div>
                </div>
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-info/15 text-info flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <Clock className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Calon Penghuni
                        </p>
                        <p className="text-info text-2xl font-bold">
                            {stats.calon}
                        </p>
                    </div>
                </div>
                <div className="border-base-300 bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 shadow-xs">
                    <div className="bg-warning/15 text-warning flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <Building2 className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            {is_asn_building
                                ? 'Terdata di Rusun ASN'
                                : 'Terdata di Asrama'}
                        </p>
                        <p className="text-warning text-2xl font-bold">
                            {stats.ditempatkan}
                        </p>
                    </div>
                </div>
            </div>

            {/* Modern Filter Toolbar */}
            <Card className="p-4">
                <div className="grid gap-3 md:grid-cols-12">
                    <div className="relative md:col-span-4">
                        <Search className="text-base-content/45 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                        <input
                            type="search"
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            placeholder={
                                is_asn_building
                                    ? 'Cari nama, NIP/identitas, email, unit...'
                                    : 'Cari nama, NIM/identitas, email, kamar...'
                            }
                            className="input input-bordered input-sm w-full pl-9"
                        />
                    </div>

                    {!scoped_building_only && (
                        <div className="md:col-span-3">
                            <select
                                aria-label="Filter Asrama"
                                value={gedungFilter}
                                onChange={(e) =>
                                    setGedungFilter(e.target.value)
                                }
                                className="select select-bordered select-sm w-full font-medium"
                            >
                                <option value="">Semua Asrama / Gedung</option>
                                {gedung.map((g) => (
                                    <option key={g.id} value={g.id}>
                                        {g.nama_gedung}
                                    </option>
                                ))}
                                <option value="__unassigned__">
                                    Belum Ditempatkan
                                </option>
                            </select>
                        </div>
                    )}
                    {scoped_building_only && gedung.length > 1 && (
                        <div className="md:col-span-3">
                            <select
                                aria-label="Filter Asrama"
                                value={gedungFilter}
                                onChange={(e) =>
                                    setGedungFilter(e.target.value)
                                }
                                className="select select-bordered select-sm w-full font-medium"
                            >
                                <option value="">Semua Gedung Tugas</option>
                                {gedung.map((g) => (
                                    <option key={g.id} value={g.id}>
                                        {g.nama_gedung}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div className="md:col-span-2">
                        <select
                            aria-label="Filter Kategori"
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                            className="select select-bordered select-sm w-full"
                        >
                            <option value="">Semua Kategori</option>
                            {categoryOptions.map((cat) => (
                                <option key={cat} value={cat}>
                                    {cat}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="md:col-span-3 flex gap-2">
                        <select
                            aria-label="Filter Status"
                            value={statusHuniFilter}
                            onChange={(e) =>
                                setStatusHuniFilter(e.target.value)
                            }
                            className="select select-bordered select-sm w-full"
                        >
                            <option value="">Semua Status</option>
                            {statusOptions.map((st) => (
                                <option key={st} value={st}>
                                    {st.replaceAll('_', ' ')}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {(!is_asn_building || hasActiveFilters) && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            {!is_asn_building && (
                                <>
                                    <select
                                        aria-label="Filter Program Studi"
                                        value={prodiFilter}
                                        onChange={(e) =>
                                            setProdiFilter(e.target.value)
                                        }
                                        className="select select-bordered select-xs w-auto max-w-[220px]"
                                    >
                                        <option value="">Semua Prodi</option>
                                        {prodi
                                            .filter((item) => item.name)
                                            .map((item) => (
                                                <option
                                                    key={item.id}
                                                    value={item.name!}
                                                >
                                                    {item.name}
                                                </option>
                                            ))}
                                    </select>
                                    <select
                                        aria-label="Filter Angkatan"
                                        value={angkatanFilter}
                                        onChange={(e) =>
                                            setAngkatanFilter(e.target.value)
                                        }
                                        className="select select-bordered select-xs w-auto"
                                    >
                                        <option value="">Semua Angkatan</option>
                                        {angkatanOptions.map((ang) => (
                                            <option key={ang} value={ang}>
                                                Angkatan {ang}
                                            </option>
                                        ))}
                                    </select>
                                </>
                            )}
                        </div>

                        {hasActiveFilters && (
                            <button
                                type="button"
                                onClick={resetFilters}
                                className="btn btn-ghost btn-xs gap-1"
                            >
                                <RotateCcw className="size-3.5" />
                                Reset Filter
                            </button>
                        )}
                    </div>
                )}
            </Card>

            <DataTable
                columns={columns}
                data={filteredRows}
                emptyMessage="Tidak ada data penghuni yang sesuai dengan filter."
            />

            <Drawer
                open={!!viewing}
                onClose={() => setViewing(null)}
                title={`Profil ${viewing?.user?.nama ?? ''}`}
                width="w-full max-w-3xl"
            >
                <UserProfileDetails summary={viewing?.profile_summary} />
            </Drawer>

            <Drawer
                open={open}
                onClose={() => setOpen(false)}
                title={editing ? 'Edit Penghuni' : 'Tambah Penghuni'}
                width="w-full max-w-xl"
                footer={
                    <div className="flex justify-end gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setOpen(false)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            form="penghuni-form"
                            disabled={processing}
                        >
                            {processing ? 'Menyimpan...' : 'Simpan'}
                        </Button>
                    </div>
                }
            >
                <form id="penghuni-form" onSubmit={save} className="space-y-3">
                    <FormField label="NIM / Identitas">
                        <input
                            className={inputClass}
                            value={data.nim_nip}
                            onChange={(e) => setData('nim_nip', e.target.value)}
                            required
                        />
                        {errors.nim_nip && (
                            <p className="text-error mt-1 text-sm">
                                {errors.nim_nip}
                            </p>
                        )}
                    </FormField>
                    <FormField label="Nama Lengkap">
                        <input
                            className={inputClass}
                            value={data.nama}
                            onChange={(e) => setData('nama', e.target.value)}
                            required
                        />
                        {errors.nama && (
                            <p className="text-error mt-1 text-sm">
                                {errors.nama}
                            </p>
                        )}
                    </FormField>
                    <FormField label="Email">
                        <input
                            type="email"
                            className={inputClass}
                            value={data.email}
                            onChange={(e) => setData('email', e.target.value)}
                            required
                        />
                        {errors.email && (
                            <p className="text-error mt-1 text-sm">
                                {errors.email}
                            </p>
                        )}
                    </FormField>
                    <FormField
                        label={
                            editing
                                ? 'Password (kosongkan jika tidak diubah)'
                                : 'Password'
                        }
                    >
                        <PasswordInput
                            className={inputClass}
                            value={data.password}
                            onChange={(e) =>
                                setData('password', e.target.value)
                            }
                            required={!editing}
                        />
                        {errors.password && (
                            <p className="text-error mt-1 text-sm">
                                {errors.password}
                            </p>
                        )}
                    </FormField>
                    <FormField label="No. HP / WhatsApp">
                        <PhoneInput
                            aria-label="No. HP / WhatsApp"
                            value={data.no_hp}
                            onChange={(val) => setData('no_hp', val)}
                            placeholder="81234567890"
                        />
                        {errors.no_hp && (
                            <p className="text-error mt-1 text-sm">
                                {errors.no_hp}
                            </p>
                        )}
                    </FormField>
                    {!isNonAcademicCategory && (
                        <>
                            <FormField label="No. HP / WA Orang Tua / Wali">
                                <PhoneInput
                                    aria-label="No. HP / WA Orang Tua / Wali"
                                    value={data.no_hp_orang_tua}
                                    onChange={(val) =>
                                        setData('no_hp_orang_tua', val)
                                    }
                                    placeholder="81234567890"
                                />
                                {errors.no_hp_orang_tua && (
                                    <p className="text-error mt-1 text-sm">
                                        {errors.no_hp_orang_tua}
                                    </p>
                                )}
                            </FormField>
                            <p className="text-sm">
                                Angkatan dari NIM:{' '}
                                <strong>
                                    {cohortFromNim(data.nim_nip) ||
                                        'NIM belum valid'}
                                </strong>
                            </p>
                            <AcademicFields
                                fakultas={fakultas}
                                departemen={departemen}
                                prodi={prodi}
                                value={data}
                                errors={errors}
                                onChange={(selection) =>
                                    setData({ ...data, ...selection })
                                }
                            />
                        </>
                    )}
                    <FormField label="Kategori Penghuni">
                        <select
                            className={inputClass}
                            value={data.client_profile_category}
                            onChange={(e) =>
                                setData(
                                    'client_profile_category',
                                    e.target.value,
                                )
                            }
                        >
                            <option value="local_non_kipk">
                                Mahasiswa lokal non-KIPK
                            </option>
                            <option value="local_kipk">
                                Mahasiswa lokal KIPK
                            </option>
                            <option value="international_student">
                                Mahasiswa internasional
                            </option>
                            <option value="international_free_facility">
                                Internasional fasilitas gratis
                            </option>
                            <option value="asn">ASN / Dosen</option>
                            <option value="non_student">Non-mahasiswa</option>
                            <option value="student">
                                Mahasiswa (data lama)
                            </option>
                        </select>
                        {errors.client_profile_category && (
                            <p className="text-error">
                                {errors.client_profile_category}
                            </p>
                        )}
                    </FormField>
                    <FormField label="Jenis kelamin">
                        <select
                            className={inputClass}
                            value={data.gender}
                            onChange={(e) => setData('gender', e.target.value)}
                        >
                            <option value="laki_laki">Laki-laki</option>
                            <option value="perempuan">Perempuan</option>
                        </select>
                    </FormField>
                    <FormField label="Agama">
                        <select
                            className={inputClass}
                            value={data.agama}
                            onChange={(e) => setData('agama', e.target.value)}
                        >
                            <option value="islam">Islam</option>
                            <option value="kristen">Kristen Protestan</option>
                            <option value="katolik">Katolik</option>
                            <option value="hindu">Hindu</option>
                            <option value="buddha">Buddha</option>
                            <option value="konghucu">Konghucu</option>
                        </select>
                    </FormField>
                    <p className="text-muted text-sm">
                        Status hunian mengikuti pendaftaran dan checkout.
                    </p>
                </form>
            </Drawer>

            <ConfirmDialog
                open={!!deleting}
                onClose={() => {
                    setDeleting(null);
                    setDeleteError(null);
                }}
                onConfirm={confirmDelete}
                loading={deletingBusy}
                title="Hapus Penghuni"
                message={
                    deleteError
                        ? `${deleteError} (Penghuni: ${deleting?.user?.nama ?? ''})`
                        : `Hapus data penghuni ${deleting?.user?.nama ?? ''} beserta riwayat pendaftaran, penempatan, dan tagihannya? Tindakan ini tidak dapat dibatalkan.`
                }
            />

            <ResidentSchemeModal
                resident={adjustingScheme}
                onClose={() => setAdjustingScheme(null)}
            />
        </div>
    );
}
