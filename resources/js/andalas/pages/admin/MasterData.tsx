import RoomTypeMaster from './RoomTypeMaster';
import { useState, type ReactNode } from 'react';
import { useForm } from '@inertiajs/react';
import { RefreshCw } from 'lucide-react';
import { sync as syncWilayah } from '@/routes/admin/master-data/wilayah';
import { formatDate } from '../../lib/format';
import {
    save as saveManagement,
    destroy as destroyManagement,
} from '@/routes/andalas/residence-management';
import {
    PageHeader,
    Button,
    Drawer,
    DataTable,
    type DataColumn,
    FormField,
    inputClass,
    Badge,
    ConfirmDialog,
    RowActions,
} from '../../components/ui';
import {
    store as fakultasStore,
    update as fakultasUpdate,
    destroy as fakultasDestroy,
} from '@/routes/admin/master-data/fakultas';
import {
    store as departemenStore,
    update as departemenUpdate,
    destroy as departemenDestroy,
} from '@/routes/admin/master-data/departemen';
import {
    store as prodiStore,
    update as prodiUpdate,
    destroy as prodiDestroy,
} from '@/routes/admin/master-data/prodi';
import {
    store as periodeStore,
    update as periodeUpdate,
    destroy as periodeDestroy,
} from '@/routes/admin/master-data/periode';
import {
    store as provinsiStore,
    update as provinsiUpdate,
    destroy as provinsiDestroy,
} from '@/routes/admin/master-data/provinsi';
import {
    store as kotaStore,
    update as kotaUpdate,
    destroy as kotaDestroy,
} from '@/routes/admin/master-data/kota';
import {
    store as kategoriStore,
    update as kategoriUpdate,
    destroy as kategoriDestroy,
} from '@/routes/admin/master-data/kategori';

import {
    store as typeStore,
    update as typeUpdate,
    destroy as typeDestroy,
} from '@/routes/admin/master-data/jenis-kegiatan';
import {
    store as assignmentStore,
    update as assignmentUpdate,
    destroy as assignmentDestroy,
} from '@/routes/admin/master-data/penugasan';

type Row = Record<string, unknown>;

function valueToString(value: unknown, fallback = ''): string {
    if (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean'
    ) {
        return String(value);
    }

    return fallback;
}

interface Field {
    key: string;
    label: string;
    type?: 'text' | 'number' | 'date' | 'select' | 'textarea';
    options?: { value: string; label: string }[];
    required?: boolean;
}

interface SectionProps {
    readOnly?: boolean;
    title: string;
    subtitle: string;
    data: Row[];
    store: { url: () => string };
    update: { url: (args: { id: string }) => string };
    destroy: { url: (args: { id: string }) => string };
    columns: DataColumn<Row>[];
    fields: Field[];
    emptyMessage: string;
    rowLabel: (row: Row) => string;
}

function MasterCrudSection({
    readOnly = false,
    title,
    subtitle,
    data,
    store,
    update,
    destroy,
    columns,
    fields,
    emptyMessage,
    rowLabel,
}: SectionProps) {
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<Row | null>(null);
    const [deleting, setDeleting] = useState<Row | null>(null);
    const {
        data: formData,
        setData,
        post,
        put,
        processing,
        errors,
        clearErrors,
    } = useForm<Record<string, string>>({});
    const deleteForm = useForm<Record<string, string>>({});
    const syncForm = useForm<Record<string, string>>({});

    function openCreate() {
        clearErrors();
        setEditing(null);
        const d: Record<string, string> = {};
        fields.forEach((f) => {
            if (f.options?.length) d[f.key] = f.options[0].value;
        });
        setData(d);
        setOpen(true);
    }

    function openEdit(row: Row) {
        clearErrors();
        setEditing(row);
        const d: Record<string, string> = {};
        fields.forEach((f) => {
            let v = row[f.key];
            if (v == null && f.key.endsWith('_id')) {
                const rel = row[f.key.replace('_id', '')] as
                    | { id?: string }
                    | undefined;
                v = rel?.id;
            }
            const str = valueToString(v);
            d[f.key] =
                f.type === 'date' && str.length >= 10 ? str.slice(0, 10) : str;
        });
        setData(d);
        setOpen(true);
    }

    function save(e: React.FormEvent) {
        e.preventDefault();
        if (editing) {
            put(update.url({ id: valueToString(editing.id) }), {
                onSuccess: () => setOpen(false),
            });
        } else {
            post(store.url(), {
                onSuccess: () => setOpen(false),
            });
        }
    }

    function confirmDelete() {
        if (!deleting) return;
        deleteForm.delete(destroy.url({ id: valueToString(deleting.id) }), {
            onSuccess: () => setDeleting(null),
        });
    }

    const actionCol: DataColumn<Row> = {
        key: 'aksi',
        label: '',
        render: (r) => (
            <RowActions
                onEdit={() => openEdit(r)}
                onDelete={() => setDeleting(r)}
            />
        ),
    };

    if (readOnly) {
        return (
            <section className="space-y-4">
                <PageHeader
                    title={title}
                    subtitle="Data bersumber dari wilayah.id. Sinkronisasi juga memperbarui pilihan wilayah pada formulir mahasiswa."
                />
                {syncForm.errors.wilayah && (
                    <p role="alert" className="text-error text-sm">
                        {syncForm.errors.wilayah}
                    </p>
                )}
                <DataTable
                    columns={columns}
                    data={data}
                    searchKeys={columns.map((column) => column.key)}
                    emptyMessage="Belum ada data wilayah. Klik Sinkronkan dari wilayah.id."
                    actions={
                        <Button
                            disabled={syncForm.processing}
                            onClick={() =>
                                syncForm.post(syncWilayah.url(), {
                                    preserveScroll: true,
                                })
                            }
                        >
                            <RefreshCw
                                className={`size-4 ${syncForm.processing ? 'animate-spin' : ''}`}
                                aria-hidden="true"
                            />
                            {syncForm.processing
                                ? 'Menyinkronkan…'
                                : 'Sinkronkan dari wilayah.id'}
                        </Button>
                    }
                />
            </section>
        );
    }

    return (
        <section className="space-y-4">
            <PageHeader
                title={title}
                subtitle={subtitle}
                actions={<Button onClick={openCreate}>Tambah {title}</Button>}
            />

            <DataTable
                columns={[...columns, actionCol]}
                data={data}
                searchKeys={columns.map((c) => c.key)}
                emptyMessage={emptyMessage}
            />

            <Drawer
                open={open}
                onClose={() => setOpen(false)}
                title={editing ? `Edit ${title}` : `Tambah ${title}`}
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
                            form="master-crud-form"
                            disabled={processing}
                        >
                            Simpan
                        </Button>
                    </div>
                }
            >
                <form
                    id="master-crud-form"
                    onSubmit={save}
                    className="space-y-3"
                >
                    {fields.map((f) => {
                        const options = f.options ?? [];
                        return (
                            <FormField key={f.key} label={f.label}>
                                {f.type === 'textarea' ? (
                                    <textarea
                                        className={inputClass}
                                        rows={3}
                                        value={String(formData[f.key] ?? '')}
                                        onChange={(e) =>
                                            setData(f.key, e.target.value)
                                        }
                                        required={f.required}
                                    />
                                ) : f.type === 'select' ? (
                                    <select
                                        className={`${inputClass} w-full`}
                                        value={String(formData[f.key] ?? '')}
                                        onChange={(e) =>
                                            setData(f.key, e.target.value)
                                        }
                                        required={f.required}
                                    >
                                        <option value="">-- Pilih --</option>
                                        {options.map((o) => (
                                            <option
                                                key={o.value}
                                                value={o.value}
                                            >
                                                {o.label}
                                            </option>
                                        ))}
                                    </select>
                                ) : (
                                    <input
                                        type={
                                            f.type === 'date'
                                                ? 'date'
                                                : f.type === 'number'
                                                  ? 'number'
                                                  : 'text'
                                        }
                                        className={`${inputClass} w-full`}
                                        value={String(formData[f.key] ?? '')}
                                        onChange={(e) =>
                                            setData(f.key, e.target.value)
                                        }
                                        required={f.required}
                                    />
                                )}
                                {errors[f.key] && (
                                    <p className="text-error mt-1 text-sm">
                                        {errors[f.key]}
                                    </p>
                                )}
                            </FormField>
                        );
                    })}
                </form>
            </Drawer>

            <ConfirmDialog
                open={!!deleting}
                onClose={() => setDeleting(null)}
                onConfirm={confirmDelete}
                loading={deleteForm.processing}
                title={`Hapus ${title}`}
                message={`Hapus ${title.toLowerCase()} "${rowLabel(deleting ?? {})}"? Tindakan ini tidak dapat dibatalkan.`}
            />
        </section>
    );
}

const JENJANG = [
    { value: 'D3', label: 'D3' },
    { value: 'D4', label: 'D4' },
    { value: 'S1', label: 'S1' },
    { value: 'S2', label: 'S2' },
    { value: 'S3', label: 'S3' },
];

type FakultasRow = { id: string; name: string };
type DepartemenRow = { id: string; name: string; faculty?: { name?: string } };
type ProdiRow = {
    id: string;
    name: string;
    jenjang?: string;
    departemen?: { name?: string };
};
type PeriodeRow = {
    id: string;
    nama_periode?: string;
    status?: string;
    tanggal_mulai?: string;
    tanggal_selesai?: string;
};
type ProvinsiRow = { id: string; name: string };
type KotaRow = { id: string; name: string; province?: { name?: string } };
type KategoriRow = {
    id: string;
    nama_kategori?: string;
    tipe?: string;
    kode_rekening?: string;
};
type PaymentAccountRow = {
    id: string;
    bank_name: string;
    account_number: string;
    account_name: string;
    instructions?: string | null;
    is_active?: boolean;
};

function PaymentAccountsMasterSection({
    accounts = [],
}: {
    accounts?: PaymentAccountRow[];
}) {
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<PaymentAccountRow | null>(null);
    const [deleting, setDeleting] = useState<PaymentAccountRow | null>(null);
    const form = useForm({
        id: '',
        bank_name: '',
        account_number: '',
        account_name: '',
        instructions: '',
        is_active: '1',
    });
    const deleteForm = useForm({ id: '' });

    function openCreate() {
        form.clearErrors();
        setEditing(null);
        form.setData({
            id: '',
            bank_name: '',
            account_number: '',
            account_name: '',
            instructions: '',
            is_active: '1',
        });
        setOpen(true);
    }

    function openEdit(row: PaymentAccountRow) {
        form.clearErrors();
        setEditing(row);
        form.setData({
            id: row.id,
            bank_name: row.bank_name,
            account_number: row.account_number,
            account_name: row.account_name,
            instructions: row.instructions ?? '',
            is_active: row.is_active === false ? '0' : '1',
        });
        setOpen(true);
    }

    function submit(e: React.FormEvent) {
        e.preventDefault();
        form.transform((data) => ({
            ...(data.id ? { id: data.id } : {}),
            bank_name: data.bank_name,
            account_number: data.account_number,
            account_name: data.account_name,
            instructions: data.instructions,
            is_active: data.is_active === '1',
        }));
        form.post(saveManagement.url('payment-account'), {
            preserveScroll: true,
            onSuccess: () => setOpen(false),
        });
    }

    function confirmDelete() {
        if (!deleting) return;
        deleteForm.transform(() => ({ id: deleting.id }));
        deleteForm.delete(destroyManagement.url('payment-account'), {
            preserveScroll: true,
            onSuccess: () => setDeleting(null),
        });
    }

    const columns: DataColumn<PaymentAccountRow>[] = [
        { key: 'bank_name', label: 'Nama Bank', sortable: true },
        { key: 'account_number', label: 'Nomor Rekening', sortable: true },
        { key: 'account_name', label: 'Atas Nama', sortable: true },
        {
            key: 'instructions',
            label: 'Instruksi',
            render: (r) => r.instructions || '—',
        },
        {
            key: 'is_active',
            label: 'Status',
            render: (r) => (
                <Badge color={r.is_active !== false ? 'green' : 'gray'}>
                    {r.is_active !== false ? 'Aktif' : 'Nonaktif'}
                </Badge>
            ),
        },
        {
            key: 'aksi',
            label: '',
            render: (r) => (
                <RowActions
                    onEdit={() => openEdit(r)}
                    onDelete={() => setDeleting(r)}
                />
            ),
        },
    ];

    return (
        <section className="space-y-4">
            <PageHeader
                title="Rekening Pembayaran"
                subtitle="Daftar rekening resmi tujuan transfer asrama yang tampil di halaman pembayaran penghuni."
                actions={
                    <Button onClick={openCreate}>
                        Tambah Rekening Pembayaran
                    </Button>
                }
            />

            <DataTable
                columns={columns}
                data={accounts}
                searchKeys={['bank_name', 'account_number', 'account_name']}
                emptyMessage="Belum ada rekening pembayaran resmi."
            />

            <Drawer
                open={open}
                onClose={() => setOpen(false)}
                title={
                    editing
                        ? 'Edit Rekening Pembayaran'
                        : 'Tambah Rekening Pembayaran'
                }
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
                            form="payment-account-form"
                            disabled={form.processing}
                        >
                            Simpan
                        </Button>
                    </div>
                }
            >
                <form
                    id="payment-account-form"
                    onSubmit={submit}
                    className="space-y-3"
                >
                    <FormField
                        label="Nama Bank"
                        error={form.errors.bank_name}
                    >
                        <input
                            className={`${inputClass} w-full`}
                            value={form.data.bank_name}
                            onChange={(e) =>
                                form.setData('bank_name', e.target.value)
                            }
                            required
                        />
                    </FormField>
                    <FormField
                        label="Nomor Rekening"
                        error={form.errors.account_number}
                    >
                        <input
                            className={`${inputClass} w-full`}
                            value={form.data.account_number}
                            onChange={(e) =>
                                form.setData('account_number', e.target.value)
                            }
                            required
                        />
                    </FormField>
                    <FormField
                        label="Atas Nama"
                        error={form.errors.account_name}
                    >
                        <input
                            className={`${inputClass} w-full`}
                            value={form.data.account_name}
                            onChange={(e) =>
                                form.setData('account_name', e.target.value)
                            }
                            required
                        />
                    </FormField>
                    <FormField
                        label="Instruksi Transfer (Opsional)"
                        error={form.errors.instructions}
                    >
                        <textarea
                            rows={3}
                            className={`${inputClass} w-full`}
                            value={form.data.instructions}
                            onChange={(e) =>
                                form.setData('instructions', e.target.value)
                            }
                        />
                    </FormField>
                    <FormField label="Status" error={form.errors.is_active}>
                        <select
                            className={`${inputClass} w-full`}
                            value={form.data.is_active}
                            onChange={(e) =>
                                form.setData('is_active', e.target.value)
                            }
                        >
                            <option value="1">Aktif</option>
                            <option value="0">Nonaktif</option>
                        </select>
                    </FormField>
                </form>
            </Drawer>

            <ConfirmDialog
                open={!!deleting}
                onClose={() => setDeleting(null)}
                onConfirm={confirmDelete}
                loading={deleteForm.processing}
                title="Hapus Rekening Pembayaran"
                message={`Hapus rekening "${deleting?.bank_name ?? ''} - ${deleting?.account_number ?? ''}"? Tindakan ini tidak dapat dibatalkan.`}
            />
        </section>
    );
}

export default function MasterData({
    section = 'jenis-kegiatan',
    fakultas = [],
    departemen = [],
    prodi = [],
    periode = [],
    provinsi = [],
    kota = [],
    kategori_transaksi = [],
    jenis_kegiatan = [],
    penugasan = [],
    fasilitator = [],
    gedung = [],
    payment_accounts = [],
}: {
    section?: string;
    fakultas?: FakultasRow[];
    departemen?: DepartemenRow[];
    prodi?: ProdiRow[];
    periode?: PeriodeRow[];
    provinsi?: ProvinsiRow[];
    kota?: KotaRow[];
    kategori_transaksi?: KategoriRow[];
    jenis_kegiatan?: { id: string; nama: string; is_other: boolean }[];
    penugasan?: {
        id: string;
        user_id: string;
        gedung_id: string;
        user: { nama: string; email?: string; role?: string };
        gedung: { nama_gedung: string };
    }[];
    fasilitator?: { id: string; nama: string; email: string; role?: string }[];
    gedung?: { id: string; nama_gedung: string }[];
    payment_accounts?: PaymentAccountRow[];
}) {
    const sectionKeys = [
        'jenis-kegiatan',
        'penugasan',
        'fakultas',
        'departemen',
        'prodi',
        'periode',
        'provinsi',
        'kota',
        'kategori',
    ];
    const tab = Math.max(sectionKeys.indexOf(section), 0);

    const fakultasOptions = fakultas.map((f) => ({
        value: String(f.id),
        label: f.name,
    }));
    const departemenOptions = departemen.map((d) => ({
        value: String(d.id),
        label: d.name,
    }));
    const provinsiOptions = provinsi.map((p) => ({
        value: String(p.id),
        label: p.name,
    }));

    const tabs: { label: string; section: ReactNode }[] = [
        {
            label: 'Jenis Kegiatan',
            section: (
                <MasterCrudSection
                    title="Jenis Kegiatan"
                    subtitle="Lainnya menyediakan nama kegiatan bebas. Jenis yang sudah digunakan tetap disimpan untuk riwayat."
                    data={jenis_kegiatan}
                    store={typeStore}
                    update={typeUpdate}
                    destroy={typeDestroy}
                    columns={[{ key: 'nama', label: 'Jenis kegiatan' }]}
                    fields={[
                        {
                            key: 'nama',
                            label: 'Nama jenis kegiatan',
                            required: true,
                        },
                    ]}
                    rowLabel={(row) => valueToString(row.nama)}
                    emptyMessage="Belum ada jenis kegiatan."
                />
            ),
        },
        {
            label: 'Penugasan Fasilitator & GO',
            section: (
                <MasterCrudSection
                    title="Penugasan Fasilitator & GO per Gedung"
                    subtitle="Tetapkan gedung tugas untuk akun Fasilitator maupun GO (General Officer). Satu petugas bertugas pada satu gedung; satu gedung dapat memiliki beberapa Fasilitator dan GO."
                    data={penugasan.map((row) => ({
                        ...row,
                        nama: row.user.nama,
                        peran: row.user.role === 'go' ? 'GO' : 'Fasilitator',
                        nama_gedung: row.gedung.nama_gedung,
                    }))}
                    store={assignmentStore}
                    update={assignmentUpdate}
                    destroy={assignmentDestroy}
                    columns={[
                        { key: 'nama', label: 'Petugas' },
                        {
                            key: 'peran',
                            label: 'Peran',
                            filter: {
                                type: 'select',
                                options: ['Fasilitator', 'GO'],
                            },
                            render: (row) => (
                                <Badge
                                    color={
                                        row.peran === 'GO' ? 'blue' : 'green'
                                    }
                                >
                                    {valueToString(row.peran)}
                                </Badge>
                            ),
                        },
                        {
                            key: 'nama_gedung',
                            label: 'Gedung',
                            filter: {
                                type: 'select',
                                options: gedung.map((row) => row.nama_gedung),
                            },
                        },
                    ]}
                    fields={[
                        {
                            key: 'user_id',
                            label: 'Akun Fasilitator / GO',
                            type: 'select',
                            required: true,
                            options: fasilitator.map((row) => ({
                                value: row.id,
                                label: `[${row.role === 'go' ? 'GO' : 'Fasilitator'}] ${row.nama} · ${row.email}`,
                            })),
                        },
                        {
                            key: 'gedung_id',
                            label: 'Gedung penugasan',
                            type: 'select',
                            required: true,
                            options: gedung.map((row) => ({
                                value: row.id,
                                label: row.nama_gedung,
                            })),
                        },
                    ]}
                    rowLabel={(row) => valueToString(row.nama)}
                    emptyMessage="Belum ada penugasan fasilitator atau GO."
                />
            ),
        },

        {
            label: 'Fakultas',
            section: (
                <MasterCrudSection
                    title="Fakultas"
                    subtitle="Unit akademik tingkat fakultas"
                    data={fakultas}
                    store={fakultasStore}
                    update={fakultasUpdate}
                    destroy={fakultasDestroy}
                    emptyMessage="Belum ada fakultas"
                    rowLabel={(r) => valueToString(r.name)}
                    fields={[
                        { key: 'name', label: 'Nama Fakultas', required: true },
                    ]}
                    columns={[
                        { key: 'name', label: 'Nama Fakultas', sortable: true },
                        { key: 'departemen_count', label: 'Departemen' },
                    ]}
                />
            ),
        },
        {
            label: 'Departemen',
            section: (
                <MasterCrudSection
                    title="Departemen"
                    subtitle="Departemen di bawah fakultas"
                    data={departemen}
                    store={departemenStore}
                    update={departemenUpdate}
                    destroy={departemenDestroy}
                    emptyMessage="Belum ada departemen"
                    rowLabel={(r) => valueToString(r.name)}
                    fields={[
                        {
                            key: 'faculty_id',
                            label: 'Fakultas',
                            type: 'select',
                            required: true,
                            options: fakultasOptions,
                        },
                        {
                            key: 'name',
                            label: 'Nama Departemen',
                            required: true,
                        },
                    ]}
                    columns={[
                        {
                            key: 'name',
                            label: 'Nama Departemen',
                            sortable: true,
                        },
                        {
                            key: 'faculty',
                            label: 'Fakultas',
                            render: (r) =>
                                String(
                                    (r.faculty as { name?: string } | undefined)
                                        ?.name ?? '-',
                                ),
                        },
                        { key: 'prodi_count', label: 'Prodi' },
                    ]}
                />
            ),
        },
        {
            label: 'Prodi',
            section: (
                <MasterCrudSection
                    title="Program Studi"
                    subtitle="Program studi di bawah departemen"
                    data={prodi}
                    store={prodiStore}
                    update={prodiUpdate}
                    destroy={prodiDestroy}
                    emptyMessage="Belum ada program studi"
                    rowLabel={(r) => valueToString(r.name)}
                    fields={[
                        {
                            key: 'departemen_id',
                            label: 'Departemen',
                            type: 'select',
                            required: true,
                            options: departemenOptions,
                        },
                        { key: 'name', label: 'Nama Prodi', required: true },
                        {
                            key: 'jenjang',
                            label: 'Jenjang',
                            type: 'select',
                            required: true,
                            options: JENJANG,
                        },
                    ]}
                    columns={[
                        { key: 'name', label: 'Nama Prodi', sortable: true },
                        { key: 'jenjang', label: 'Jenjang' },
                        {
                            key: 'departemen',
                            label: 'Departemen',
                            render: (r) =>
                                String(
                                    (
                                        r.departemen as
                                            | { name?: string }
                                            | undefined
                                    )?.name ?? '-',
                                ),
                        },
                    ]}
                />
            ),
        },
        {
            label: 'Periode',
            section: (
                <MasterCrudSection
                    title="Periode"
                    subtitle="Periode akademik asrama"
                    data={periode}
                    store={periodeStore}
                    update={periodeUpdate}
                    destroy={periodeDestroy}
                    emptyMessage="Belum ada periode"
                    rowLabel={(r) => valueToString(r.nama_periode)}
                    fields={[
                        {
                            key: 'nama_periode',
                            label: 'Nama Periode',
                            required: true,
                        },
                        {
                            key: 'status',
                            label: 'Status',
                            type: 'select',
                            required: true,
                            options: [
                                { value: 'aktif', label: 'Aktif' },
                                { value: 'nonaktif', label: 'Nonaktif' },
                            ],
                        },
                        {
                            key: 'tanggal_mulai',
                            label: 'Tanggal Mulai',
                            type: 'date',
                            required: true,
                        },
                        {
                            key: 'tanggal_selesai',
                            label: 'Tanggal Selesai',
                            type: 'date',
                            required: true,
                        },
                    ]}
                    columns={[
                        {
                            key: 'nama_periode',
                            label: 'Nama Periode',
                            sortable: true,
                        },
                        {
                            key: 'status',
                            label: 'Status',
                            render: (r) => (
                                <Badge
                                    color={
                                        (r.status as string) === 'aktif'
                                            ? 'green'
                                            : 'gray'
                                    }
                                >
                                    {valueToString(r.status)}
                                </Badge>
                            ),
                        },
                        {
                            key: 'tanggal_mulai',
                            label: 'Mulai Hunian',
                            render: (r) =>
                                formatDate(valueToString(r.tanggal_mulai)),
                        },
                        {
                            key: 'tanggal_selesai',
                            label: 'Akhir Hunian',
                            render: (r) =>
                                formatDate(valueToString(r.tanggal_selesai)),
                        },
                    ]}
                />
            ),
        },
        {
            label: 'Provinsi',
            section: (
                <MasterCrudSection
                    title="Provinsi"
                    readOnly
                    subtitle="Provinsi asal mahasiswa"
                    data={provinsi}
                    store={provinsiStore}
                    update={provinsiUpdate}
                    destroy={provinsiDestroy}
                    emptyMessage="Belum ada provinsi"
                    rowLabel={(r) => valueToString(r.name)}
                    fields={[
                        { key: 'name', label: 'Nama Provinsi', required: true },
                    ]}
                    columns={[
                        { key: 'name', label: 'Nama Provinsi', sortable: true },
                        { key: 'cities_count', label: 'Kota/Kabupaten' },
                    ]}
                />
            ),
        },
        {
            label: 'Kota / Kabupaten',
            section: (
                <MasterCrudSection
                    title="Kota / Kabupaten"
                    readOnly
                    subtitle="Kota/kabupaten di bawah provinsi"
                    data={kota}
                    store={kotaStore}
                    update={kotaUpdate}
                    destroy={kotaDestroy}
                    emptyMessage="Belum ada kota"
                    rowLabel={(r) => valueToString(r.name)}
                    fields={[
                        {
                            key: 'province_id',
                            label: 'Provinsi',
                            type: 'select',
                            required: true,
                            options: provinsiOptions,
                        },
                        {
                            key: 'name',
                            label: 'Nama Kota/Kabupaten',
                            required: true,
                        },
                    ]}
                    columns={[
                        {
                            key: 'name',
                            label: 'Nama Kota/Kabupaten',
                            sortable: true,
                        },
                        {
                            key: 'province',
                            label: 'Provinsi',
                            render: (r) =>
                                String(
                                    (
                                        r.province as
                                            | { name?: string }
                                            | undefined
                                    )?.name ?? '-',
                                ),
                        },
                    ]}
                />
            ),
        },
        {
            label: 'Kategori Transaksi',
            section: (
                <MasterCrudSection
                    title="Kategori Transaksi"
                    subtitle="Kategori pemasukan/pengeluaran keuangan"
                    data={kategori_transaksi}
                    store={kategoriStore}
                    update={kategoriUpdate}
                    destroy={kategoriDestroy}
                    emptyMessage="Belum ada kategori transaksi"
                    rowLabel={(r) => valueToString(r.nama_kategori)}
                    fields={[
                        {
                            key: 'nama_kategori',
                            label: 'Nama Kategori',
                            required: true,
                        },
                        {
                            key: 'tipe',
                            label: 'Tipe',
                            type: 'select',
                            required: true,
                            options: [
                                { value: 'pemasukan', label: 'Pemasukan' },
                                { value: 'pengeluaran', label: 'Pengeluaran' },
                            ],
                        },
                        { key: 'kode_rekening', label: 'Kode Rekening' },
                    ]}
                    columns={[
                        {
                            key: 'nama_kategori',
                            label: 'Nama Kategori',
                            sortable: true,
                        },
                        {
                            key: 'tipe',
                            label: 'Tipe',
                            render: (r) => (
                                <Badge
                                    color={
                                        (r.tipe as string) === 'pemasukan'
                                            ? 'green'
                                            : 'red'
                                    }
                                >
                                    {valueToString(r.tipe)}
                                </Badge>
                            ),
                        },
                        {
                            key: 'kode_rekening',
                            label: 'Kode Rekening',
                            render: (r) => valueToString(r.kode_rekening, '-'),
                        },
                        { key: 'transaksi_count', label: 'Transaksi' },
                    ]}
                />
            ),
        },
    ];

    return (
        <div className="space-y-4">
            <section className="space-y-4">
                <div key={section}>
                    {section === 'tipe-kamar' ? (
                        <RoomTypeMaster />
                    ) : section === 'rekening-pembayaran' ? (
                        <PaymentAccountsMasterSection
                            accounts={payment_accounts}
                        />
                    ) : (
                        tabs[tab]?.section
                    )}
                </div>
            </section>
        </div>
    );
}
