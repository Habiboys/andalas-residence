import { useState } from 'react';
import { useForm, router } from '@inertiajs/react';
import {
    PageHeader,
    Card,
    Table,
    Button,
    Drawer,
    FormField,
    inputClass,
    Tabs,
    ConfirmDialog,
    RowActions,
    StatusBadge,
} from '../../components/ui';
import {
    store as usersStore,
    update as usersUpdate,
    destroy as usersDestroy,
} from '@/routes/andalas/admin/users';
import { useAuth } from '../../context/AppContext';
import UserProfileDetails, {
    type ProfileSummary,
} from '../../components/UserProfileDetails';
import { PhoneInput } from '../../components/PhoneInput';

type UserRow = {
    profile_summary?: ProfileSummary;
    id: string;
    nim_nip?: string;
    nama?: string;
    email?: string;
    no_hp?: string;
    status?: string;
    roles?: string[];
    assigned_gedung_id?: string | null;
    assigned_gedung_nama?: string | null;
};

type RoleRow = { name: string; users_count: number };
type BuildingOption = { id: string; kode_gedung?: string; nama_gedung: string };

type Props = {
    users: UserRow[] | null;
    roles: RoleRow[] | null;
    gedung?: BuildingOption[];
};

const ROLES = [
    'superadmin',
    'pimpinan',
    'admin_layanan',
    'admin_aset',
    'staff_admin',
    'fasilitator',
    'teknisi',
    'go',
];

const ROLE_LABELS: Record<string, string> = {
    superadmin: 'Superadmin',
    pimpinan: 'Pimpinan',
    admin_layanan: 'Admin Layanan & Keuangan',
    admin_aset: 'Admin Aset & Fasilitas',
    staff_admin: 'Staff Administrasi',
    fasilitator: 'Fasilitator Gedung',
    teknisi: 'Teknisi',
    go: 'Petugas General Operation (GO)',
};
const emptyForm = {
    nim_nip: '',
    nama: '',
    email: '',
    password: '',
    no_hp: '',
    role: 'fasilitator',
    gedung_id: '',
};

export default function AkunInternal({ users, roles, gedung = [] }: Props) {
    const { currentUser } = useAuth();
    const isSuperadmin =
        currentUser?.role === 'superadmin' ||
        currentUser?.raw_role === 'superadmin';
    const isStaffAdmin =
        currentUser?.role === 'staff_admin' ||
        currentUser?.raw_role === 'staff_admin';
    const canAccess = isSuperadmin || isStaffAdmin;
    const availableRoles = isSuperadmin ? ROLES : ['fasilitator', 'go'];
    const [tab, setTab] = useState(0);
    const [viewing, setViewing] = useState<UserRow | null>(null);
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<UserRow | null>(null);
    const [deleting, setDeleting] = useState<UserRow | null>(null);
    const [deletingBusy, setDeletingBusy] = useState(false);
    const { data, setData, post, put, errors, processing, clearErrors } =
        useForm(emptyForm);

    if (!canAccess) {
        return (
            <div className="space-y-4">
                <PageHeader
                    title="Akun & Role Internal"
                    subtitle="Hanya superadmin atau staff admin yang dapat mengakses halaman ini"
                />
                <Card className="text-muted p-6 text-sm">
                    Anda tidak memiliki akses ke modul ini.
                </Card>
            </div>
        );
    }

    function openCreate() {
        setEditing(null);
        setData({
            ...emptyForm,
            role: isSuperadmin ? 'staff_admin' : 'fasilitator',
            gedung_id: '',
        });
        clearErrors();
        setOpen(true);
    }

    function openEdit(row: UserRow) {
        setEditing(row);
        setData({
            nim_nip: row.nim_nip ?? '',
            nama: row.nama ?? '',
            email: row.email ?? '',
            password: '',
            no_hp: row.no_hp ?? '',
            role:
                row.roles?.[0] ??
                (isSuperadmin ? 'staff_admin' : 'fasilitator'),
            gedung_id: row.assigned_gedung_id ?? '',
        });
        clearErrors();
        setOpen(true);
    }

    function save(e: React.FormEvent) {
        e.preventDefault();
        if (editing) {
            put(usersUpdate.url({ id: editing.id }), {
                onSuccess: () => setOpen(false),
            });
        } else {
            post(usersStore.url(), { onSuccess: () => setOpen(false) });
        }
    }

    function confirmDelete() {
        if (!deleting) return;
        setDeletingBusy(true);
        router.delete(usersDestroy.url({ id: deleting.id }), {
            onSuccess: () => setDeleting(null),
            onFinish: () => setDeletingBusy(false),
        });
    }

    return (
        <div className="space-y-4">
            <PageHeader
                title="Akun & Role Internal"
                subtitle={
                    isSuperadmin
                        ? 'Kelola akun petugas internal, role, dan penugasan gedung Fasilitator & GO'
                        : 'Kelola akun Fasilitator & GO dan wajib tetapkan gedung penugasannya'
                }
                actions={
                    <Button onClick={openCreate}>
                        {isSuperadmin
                            ? 'Tambah Akun'
                            : 'Tambah Fasilitator / GO'}
                    </Button>
                }
            />

            <section className="space-y-4">
                <Tabs
                    tabs={['Daftar Akun', 'Ringkasan Role']}
                    active={tab}
                    onChange={setTab}
                />
                {tab === 0 ? (
                    <Table
                        columns={[
                            { key: 'nim_nip', label: 'NIP/NIM' },
                            { key: 'nama', label: 'Nama' },
                            { key: 'email', label: 'Email' },
                            {
                                key: 'role',
                                label: 'Role',
                                render: (r: UserRow) =>
                                    r.roles?.[0]
                                        ? (ROLE_LABELS[r.roles[0]] ??
                                          r.roles[0].replace('_', ' '))
                                        : '-',
                            },
                            {
                                key: 'assigned_gedung_nama',
                                label: 'Gedung Penugasan',
                                render: (r: UserRow) =>
                                    ['fasilitator', 'go'].includes(
                                        r.roles?.[0] ?? '',
                                    ) ? (
                                        r.assigned_gedung_nama ? (
                                            <span className="badge badge-outline badge-sm font-medium">
                                                {r.assigned_gedung_nama}
                                            </span>
                                        ) : (
                                            <span className="badge badge-warning badge-sm">
                                                Belum ditugaskan
                                            </span>
                                        )
                                    ) : (
                                        '-'
                                    ),
                            },
                            {
                                key: 'status',
                                label: 'Status',
                                render: (r: UserRow) => (
                                    <StatusBadge status={r.status ?? 'aktif'} />
                                ),
                            },
                            {
                                key: 'aksi',
                                label: '',
                                render: (r: UserRow) => (
                                    <RowActions
                                        onDetail={() => setViewing(r)}
                                        onEdit={() => openEdit(r)}
                                        onDelete={() => setDeleting(r)}
                                    />
                                ),
                            },
                        ]}
                        data={users ?? []}
                        emptyMessage="Belum ada akun internal"
                    />
                ) : (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {(roles ?? []).map((r) => (
                            <div
                                key={r.name}
                                className="rounded-box border-base-300 bg-base-200 border p-4"
                            >
                                <p className="font-semibold">
                                    {ROLE_LABELS[r.name] ??
                                        r.name.replace('_', ' ')}
                                </p>
                                <p className="text-muted text-sm">
                                    {r.users_count} pengguna
                                </p>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <Drawer
                open={!!viewing}
                onClose={() => setViewing(null)}
                title={`Profil ${viewing?.nama ?? ''}`}
                width="w-full max-w-3xl"
            >
                <UserProfileDetails summary={viewing?.profile_summary} />
            </Drawer>

            <Drawer
                open={open}
                onClose={() => setOpen(false)}
                title={editing ? 'Edit Akun' : 'Tambah Akun Internal'}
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
                            form="akun-internal-form"
                            disabled={processing}
                        >
                            {processing ? 'Menyimpan...' : 'Simpan'}
                        </Button>
                    </div>
                }
            >
                <form
                    id="akun-internal-form"
                    onSubmit={save}
                    className="space-y-3"
                >
                    <FormField label="NIP/NIM">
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
                    <FormField label="Nama">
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
                    <FormField label="No. HP (opsional)">
                        <PhoneInput
                            aria-label="No. HP"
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
                    <FormField
                        label={
                            editing
                                ? 'Password (kosongkan jika tidak diubah)'
                                : 'Password'
                        }
                    >
                        <input
                            type="password"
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
                    <FormField label="Role">
                        <select
                            className={inputClass}
                            value={data.role}
                            onChange={(e) => {
                                const nextRole = e.target.value;
                                setData({
                                    ...data,
                                    role: nextRole,
                                    gedung_id: ['fasilitator', 'go'].includes(
                                        nextRole,
                                    )
                                        ? data.gedung_id
                                        : '',
                                });
                            }}
                            required
                        >
                            {availableRoles.map((r) => (
                                <option key={r} value={r}>
                                    {ROLE_LABELS[r] ?? r.replace('_', ' ')}
                                </option>
                            ))}
                        </select>
                        {errors.role && (
                            <p className="text-error mt-1 text-sm">
                                {errors.role}
                            </p>
                        )}
                    </FormField>
                    {['fasilitator', 'go'].includes(data.role) && (
                        <FormField
                            label={
                                data.role === 'go'
                                    ? 'Gedung Penugasan GO (Wajib)'
                                    : 'Gedung Penugasan Fasilitator (Wajib)'
                            }
                            hint="Penugasan gedung wajib ditetapkan saat membuat atau memperbarui akun Fasilitator dan GO."
                        >
                            <select
                                className={inputClass}
                                value={data.gedung_id}
                                onChange={(e) =>
                                    setData('gedung_id', e.target.value)
                                }
                                required
                            >
                                <option value="">
                                    -- Pilih gedung penugasan (wajib) --
                                </option>
                                {gedung.map((g) => (
                                    <option key={g.id} value={g.id}>
                                        {g.nama_gedung}
                                    </option>
                                ))}
                            </select>
                            {errors.gedung_id && (
                                <p className="text-error mt-1 text-sm">
                                    {errors.gedung_id}
                                </p>
                            )}
                        </FormField>
                    )}
                </form>
            </Drawer>

            <ConfirmDialog
                open={!!deleting}
                onClose={() => setDeleting(null)}
                onConfirm={confirmDelete}
                loading={deletingBusy}
                title="Hapus Akun"
                message={`Hapus akun ${deleting?.nama ?? ''}? Tindakan ini tidak dapat dibatalkan.`}
            />
        </div>
    );
}
