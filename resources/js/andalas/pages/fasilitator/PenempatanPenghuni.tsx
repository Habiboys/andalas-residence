import { useMemo, useState, type FormEvent } from 'react';
import { router, useForm } from '@inertiajs/react';
import {
    Building2,
    CheckCircle2,
    Clock,
    DoorOpen,
    Info,
    PencilLine,
    Trash2,
    UserCheck,
    UserPlus,
} from 'lucide-react';
import {
    store as storePendingPlacement,
    replaceOccupant,
    destroy as destroyPendingPlacement,
} from '@/routes/andalas/pending-placements';
import {
    Badge,
    Button,
    Card,
    ConfirmDialog,
    DataTable,
    FormField,
    Modal,
    PageHeader,
    inputClass,
    type DataColumn,
} from '../../components/ui';
import { formatDateTime } from '../../lib/format';

type RoomOccupant = {
    kind: 'active' | 'waiting';
    id: string;
    nama: string;
    nim_nip?: string;
    email?: string;
    identifier: string;
    catatan?: string | null;
};

type RoomOption = {
    id: string;
    nomor_kamar: string;
    gedung_nama: string;
    lantai_nama: string;
    kapasitas: number;
    active_count: number;
    waiting_count: number;
    reserved_count: number;
    available_slots: number;
    status: string;
    occupants?: RoomOccupant[];
};

type PendingPlacementRow = {
    id: string;
    identifier: string;
    identifier_type: string;
    status: 'menunggu' | 'terpasang' | 'dibatalkan';
    catatan?: string | null;
    created_at?: string | null;
    applied_at?: string | null;
    gedung?: { nama_gedung?: string } | null;
    kamar?: { nomor_kamar?: string } | null;
    matched_user?: { nama?: string; nim_nip?: string; email?: string } | null;
};

type Props = {
    rooms?: RoomOption[];
    pending_placements?: PendingPlacementRow[];
    building_label?: string;
};

const STATUS_BADGE: Record<
    string,
    { label: string; color: 'yellow' | 'green' | 'gray' }
> = {
    menunggu: { label: 'Menunggu Data Diri', color: 'yellow' },
    terpasang: { label: 'Otomatis Terpasang', color: 'green' },
    dibatalkan: { label: 'Dibatalkan', color: 'gray' },
};

export default function PenempatanPenghuni({
    rooms = [],
    pending_placements = [],
    building_label = 'Asrama Penugasan',
}: Props) {
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [cancelTarget, setCancelTarget] =
        useState<PendingPlacementRow | null>(null);
    const [cancelling, setCancelling] = useState(false);
    const [fullRoomModal, setFullRoomModal] = useState<RoomOption | null>(null);

    const form = useForm({
        identifier: '',
        kamar_id: '',
        catatan: '',
    });

    const replaceForm = useForm({
        kamar_id: '',
        target_kind: 'active' as 'active' | 'waiting',
        target_id: '',
        identifier: '',
        catatan: '',
    });

    const selectedRoom = useMemo(
        () => rooms.find((r) => r.id === form.data.kamar_id) ?? null,
        [rooms, form.data.kamar_id],
    );

    const openFullRoomCorrection = (room: RoomOption) => {
        const firstOccupant = room.occupants?.[0] ?? null;
        const prefilledIdentifier =
            form.data.identifier.trim() || firstOccupant?.identifier || '';
        replaceForm.clearErrors();
        replaceForm.setData({
            kamar_id: room.id,
            target_kind: firstOccupant?.kind ?? 'active',
            target_id: firstOccupant?.id ?? '',
            identifier: prefilledIdentifier,
            catatan: form.data.catatan.trim(),
        });
        setFullRoomModal(room);
    };

    const handleRoomChange = (roomId: string) => {
        form.setData('kamar_id', roomId);
        const picked = rooms.find((r) => r.id === roomId);
        if (picked && picked.available_slots <= 0) {
            openFullRoomCorrection(picked);
        }
    };

    const groupedRooms = useMemo(() => {
        const map = new Map<string, RoomOption[]>();
        for (const room of rooms) {
            const key = `${room.gedung_nama} — ${room.lantai_nama}`;
            const list = map.get(key) ?? [];
            list.push(room);
            map.set(key, list);
        }
        return Array.from(map.entries());
    }, [rooms]);

    const filteredRows = useMemo(
        () =>
            statusFilter === 'all'
                ? pending_placements
                : pending_placements.filter((r) => r.status === statusFilter),
        [pending_placements, statusFilter],
    );

    const counts = useMemo(
        () => ({
            all: pending_placements.length,
            menunggu: pending_placements.filter((r) => r.status === 'menunggu')
                .length,
            terpasang: pending_placements.filter(
                (r) => r.status === 'terpasang',
            ).length,
        }),
        [pending_placements],
    );

    function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (selectedRoom && selectedRoom.available_slots <= 0) {
            openFullRoomCorrection(selectedRoom);
            return;
        }
        form.post(storePendingPlacement.url(), {
            preserveScroll: true,
            onSuccess: () => form.reset(),
        });
    }

    function handleReplaceSubmit(event: FormEvent) {
        event.preventDefault();
        replaceForm.post(replaceOccupant.url(), {
            preserveScroll: true,
            onSuccess: () => {
                setFullRoomModal(null);
                replaceForm.reset();
                form.reset();
            },
        });
    }

    function confirmCancel() {
        if (!cancelTarget) {
            return;
        }
        setCancelling(true);
        router.delete(
            destroyPendingPlacement.url({
                pendingRoomPlacement: cancelTarget.id,
            }),
            {
                preserveScroll: true,
                onFinish: () => {
                    setCancelling(false);
                    setCancelTarget(null);
                },
            },
        );
    }

    const columns: DataColumn<PendingPlacementRow>[] = [
        {
            key: 'identifier',
            label: 'NIM / Email / SSO',
            render: (row) => (
                <div className="space-y-0.5">
                    <p className="text-identifier text-sm font-semibold">
                        {row.identifier}
                    </p>
                    {row.matched_user?.nama && (
                        <p className="text-muted text-xs">
                            Akun: <strong>{row.matched_user.nama}</strong>
                        </p>
                    )}
                </div>
            ),
        },
        {
            key: 'kamar',
            label: 'Kamar Tujuan',
            value: (row) =>
                `${row.gedung?.nama_gedung ?? ''} ${row.kamar?.nomor_kamar ?? ''}`,
            render: (row) => (
                <div className="space-y-0.5">
                    <p className="text-xs font-semibold">
                        Kamar {row.kamar?.nomor_kamar ?? '-'}
                    </p>
                    <p className="text-muted text-xs">
                        {row.gedung?.nama_gedung ?? '-'}
                    </p>
                </div>
            ),
        },
        {
            key: 'status',
            label: 'Status',
            render: (row) => {
                const meta = STATUS_BADGE[row.status] ?? {
                    label: row.status,
                    color: 'gray' as const,
                };
                return <Badge color={meta.color}>{meta.label}</Badge>;
            },
        },
        {
            key: 'catatan',
            label: 'Catatan',
            render: (row) => (
                <span className="text-xs">{row.catatan || '-'}</span>
            ),
        },
        {
            key: 'waktu',
            label: 'Waktu',
            render: (row) => (
                <div className="text-muted text-xs">
                    <p>Input: {formatDateTime(row.created_at)}</p>
                    {row.applied_at && (
                        <p className="text-success">
                            Aktif: {formatDateTime(row.applied_at)}
                        </p>
                    )}
                </div>
            ),
        },
        {
            key: 'aksi',
            label: 'Aksi',
            action: true,
            render: (row) =>
                row.status === 'menunggu' ? (
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="text-error gap-1"
                        onClick={() => setCancelTarget(row)}
                    >
                        <Trash2 className="size-3.5" />
                        Batalkan
                    </Button>
                ) : (
                    <span className="text-muted text-xs">-</span>
                ),
        },
    ];

    return (
        <div className="space-y-5">
            <PageHeader
                title="Penempatan Penghuni"
                subtitle={`Daftarkan penghuni lama / belum terekap di ${building_label} agar otomatis masuk ke kamar begitu mereka login/daftar dan melengkapi data diri.`}
            />

            <div className="border-info/40 bg-info/10 flex items-start gap-2.5 rounded-2xl border p-4 text-xs sm:text-sm">
                <Info className="text-info mt-0.5 size-4 shrink-0" />
                <p>
                    Gunakan menu ini untuk penghuni yang sudah menghuni sebelum
                    sistem berjalan. Input <strong>NIM / Email / Akun SSO</strong>{' '}
                    dan <strong>Nomor Kamar</strong>. Jika penghuni sudah punya
                    akun dengan data diri lengkap, kamar langsung aktif; jika
                    belum, kamar akan <strong>otomatis aktif</strong> begitu
                    penghuni login/daftar dan melengkapi data diri.
                </p>
            </div>

            {/* Form Input Penempatan */}
            <Card className="p-5">
                <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
                    <UserPlus className="text-primary size-4" />
                    Tambah Penempatan Penghuni Pra-Sistem
                </h2>
                <form
                    onSubmit={handleSubmit}
                    className="grid gap-4 md:grid-cols-12"
                >
                    <div className="md:col-span-5">
                        <FormField
                            label="NIM / Email / Akun SSO Penghuni *"
                            error={form.errors.identifier}
                        >
                            <input
                                type="text"
                                required
                                className={inputClass}
                                placeholder="Contoh: 2411521001 atau 2411521001@student.unand.ac.id"
                                value={form.data.identifier}
                                onChange={(e) =>
                                    form.setData('identifier', e.target.value)
                                }
                            />
                        </FormField>
                    </div>

                    <div className="md:col-span-4">
                        <FormField
                            label="Pilih Nomor Kamar *"
                            error={form.errors.kamar_id}
                        >
                            <select
                                required
                                className={inputClass}
                                value={form.data.kamar_id}
                                onChange={(e) =>
                                    handleRoomChange(e.target.value)
                                }
                            >
                                <option value="">-- Pilih Kamar --</option>
                                {groupedRooms.map(([groupLabel, list]) => (
                                    <optgroup
                                        key={groupLabel}
                                        label={groupLabel}
                                    >
                                        {list.map((room) => {
                                            const full =
                                                room.available_slots <= 0;
                                            return (
                                                <option
                                                    key={room.id}
                                                    value={room.id}
                                                >
                                                    Kamar {room.nomor_kamar} —
                                                    Terisi {room.active_count}/
                                                    {room.kapasitas}
                                                    {room.waiting_count > 0
                                                        ? ` (+${room.waiting_count} antrean)`
                                                        : ''}
                                                    {full
                                                        ? ' [Penuh · Koreksi penghuni]'
                                                        : ` (Sisa ${room.available_slots})`}
                                                </option>
                                            );
                                        })}
                                    </optgroup>
                                ))}
                            </select>
                            {selectedRoom && selectedRoom.available_slots <= 0 && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        openFullRoomCorrection(selectedRoom)
                                    }
                                    className="text-primary mt-1.5 inline-flex items-center gap-1 text-xs font-medium hover:underline"
                                >
                                    <PencilLine className="size-3.5" />
                                    Kamar {selectedRoom.nomor_kamar} penuh —
                                    buka popup koreksi penghuni (
                                    {selectedRoom.occupants?.length ?? 0}{' '}
                                    penghuni)
                                </button>
                            )}
                        </FormField>
                    </div>

                    <div className="md:col-span-3">
                        <FormField
                            label="Catatan (opsional)"
                            error={form.errors.catatan}
                        >
                            <input
                                type="text"
                                className={inputClass}
                                placeholder="Contoh: Penghuni lama belum rekap"
                                value={form.data.catatan}
                                onChange={(e) =>
                                    form.setData('catatan', e.target.value)
                                }
                            />
                        </FormField>
                    </div>

                    <div className="flex justify-end md:col-span-12">
                        <Button
                            type="submit"
                            disabled={form.processing}
                            className="gap-1.5"
                        >
                            <DoorOpen className="size-4" />
                            {form.processing
                                ? 'Menyimpan...'
                                : 'Simpan Penempatan Penghuni'}
                        </Button>
                    </div>
                </form>
            </Card>

            {/* KPI + Filter Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                    {[
                        { key: 'all', label: 'Semua', count: counts.all },
                        {
                            key: 'menunggu',
                            label: 'Menunggu Data Diri',
                            count: counts.menunggu,
                        },
                        {
                            key: 'terpasang',
                            label: 'Otomatis Terpasang',
                            count: counts.terpasang,
                        },
                    ].map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setStatusFilter(tab.key)}
                            className={`btn btn-xs rounded-full px-3 ${
                                statusFilter === tab.key
                                    ? 'btn-primary'
                                    : 'btn-outline'
                            }`}
                        >
                            {tab.key === 'menunggu' && (
                                <Clock className="size-3" />
                            )}
                            {tab.key === 'terpasang' && (
                                <CheckCircle2 className="size-3" />
                            )}
                            {tab.key === 'all' && (
                                <Building2 className="size-3" />
                            )}
                            {tab.label} ({tab.count})
                        </button>
                    ))}
                </div>
            </div>

            {/* Table */}
            <DataTable
                columns={columns}
                data={filteredRows}
                searchKeys={['identifier', 'status']}
                searchPlaceholder="Cari NIM, email, atau status..."
                emptyMessage="Belum ada data penempatan pra-daftar di asrama ini."
            />

            <Modal
                open={fullRoomModal !== null}
                onClose={() =>
                    !replaceForm.processing && setFullRoomModal(null)
                }
                title={
                    fullRoomModal
                        ? `Koreksi Penghuni — Kamar ${fullRoomModal.nomor_kamar}`
                        : 'Koreksi Penghuni Kamar'
                }
            >
                {fullRoomModal && (
                    <form onSubmit={handleReplaceSubmit} className="space-y-4">
                        <div className="border-base-300 bg-base-200/50 rounded-xl border p-3 text-xs sm:text-sm">
                            <p className="font-semibold">
                                {fullRoomModal.gedung_nama} ·{' '}
                                {fullRoomModal.lantai_nama} · Kamar{' '}
                                {fullRoomModal.nomor_kamar}
                            </p>
                            <p className="text-muted mt-0.5 text-xs">
                                Kamar sudah penuh ({fullRoomModal.active_count}/
                                {fullRoomModal.kapasitas}
                                {fullRoomModal.waiting_count > 0
                                    ? ` + ${fullRoomModal.waiting_count} antrean`
                                    : ''}
                                ). Pilih penghuni yang datanya keliru untuk
                                mengganti NIM / ID / email / akun SSO dan
                                menyimpan penempatan baru.
                            </p>
                        </div>

                        {(fullRoomModal.occupants ?? []).length === 0 ? (
                            <div className="border-warning/40 bg-warning/10 rounded-xl border p-3 text-xs">
                                Kamar ini sedang ditahan oleh pendaftaran online
                                ({fullRoomModal.reserved_count} reservasi aktif)
                                sehingga belum memiliki penghuni aktif/pra-daftar
                                yang dapat diganti di sini.
                            </div>
                        ) : (
                            <>
                                <div className="space-y-2">
                                    <p className="text-xs font-semibold tracking-wide uppercase opacity-70">
                                        Pilih Penghuni yang Datanya Salah (
                                        {fullRoomModal.occupants?.length ?? 0}{' '}
                                        terdaftar)
                                    </p>
                                    <div className="space-y-2">
                                        {(fullRoomModal.occupants ?? []).map(
                                            (occ) => {
                                                const isSelected =
                                                    replaceForm.data
                                                        .target_id === occ.id &&
                                                    replaceForm.data
                                                        .target_kind ===
                                                        occ.kind;
                                                return (
                                                    <label
                                                        key={`${occ.kind}-${occ.id}`}
                                                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                                                            isSelected
                                                                ? 'border-primary bg-primary/5 ring-primary/20 ring-2'
                                                                : 'border-base-300 hover:border-primary/40'
                                                        }`}
                                                    >
                                                        <input
                                                            type="radio"
                                                            name="replace_occupant_target"
                                                            className="radio radio-primary radio-sm mt-0.5"
                                                            checked={isSelected}
                                                            onChange={() => {
                                                                replaceForm.setData(
                                                                    (prev) => ({
                                                                        ...prev,
                                                                        target_kind:
                                                                            occ.kind,
                                                                        target_id:
                                                                            occ.id,
                                                                        identifier:
                                                                            form.data.identifier.trim() ||
                                                                            occ.identifier,
                                                                    }),
                                                                );
                                                            }}
                                                        />
                                                        <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                                                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                                <span className="flex items-center gap-1.5 text-sm font-semibold">
                                                                    <UserCheck className="text-primary size-3.5 shrink-0" />
                                                                    {occ.nama}
                                                                </span>
                                                                <Badge
                                                                    color={
                                                                        occ.kind ===
                                                                        'active'
                                                                            ? 'green'
                                                                            : 'yellow'
                                                                    }
                                                                >
                                                                    {occ.kind ===
                                                                    'active'
                                                                        ? 'Penghuni Aktif'
                                                                        : 'Menunggu Data Diri'}
                                                                </Badge>
                                                            </div>
                                                            <p className="text-muted break-all">
                                                                {occ.nim_nip
                                                                    ? `NIM/ID: ${occ.nim_nip}`
                                                                    : `ID: ${occ.identifier}`}
                                                                {occ.email
                                                                    ? ` · ${occ.email}`
                                                                    : ''}
                                                            </p>
                                                        </div>
                                                    </label>
                                                );
                                            },
                                        )}
                                    </div>
                                    {replaceForm.errors.target_id && (
                                        <p className="text-error text-xs">
                                            {replaceForm.errors.target_id}
                                        </p>
                                    )}
                                </div>

                                <FormField
                                    label="NIM / ID / Email / Akun SSO Pengganti *"
                                    error={replaceForm.errors.identifier}
                                >
                                    <input
                                        type="text"
                                        required
                                        className={inputClass}
                                        placeholder="Masukkan NIM, email, atau akun SSO yang benar"
                                        value={replaceForm.data.identifier}
                                        onChange={(e) =>
                                            replaceForm.setData(
                                                'identifier',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>

                                <FormField
                                    label="Catatan Koreksi (opsional)"
                                    error={replaceForm.errors.catatan}
                                >
                                    <input
                                        type="text"
                                        className={inputClass}
                                        placeholder="Contoh: Perbaikan typo NIM penghuni lama"
                                        value={replaceForm.data.catatan}
                                        onChange={(e) =>
                                            replaceForm.setData(
                                                'catatan',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>

                                {replaceForm.errors.kamar_id && (
                                    <p className="text-error text-xs">
                                        {replaceForm.errors.kamar_id}
                                    </p>
                                )}

                                <div className="flex justify-end gap-2 pt-2">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        disabled={replaceForm.processing}
                                        onClick={() => setFullRoomModal(null)}
                                    >
                                        Batal
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={
                                            replaceForm.processing ||
                                            !replaceForm.data.target_id ||
                                            replaceForm.data.identifier.trim() ===
                                                ''
                                        }
                                        className="gap-1.5"
                                    >
                                        <DoorOpen className="size-4" />
                                        {replaceForm.processing
                                            ? 'Menyimpan...'
                                            : 'Simpan Penempatan Baru'}
                                    </Button>
                                </div>
                            </>
                        )}
                    </form>
                )}
            </Modal>

            <ConfirmDialog
                open={cancelTarget !== null}
                title="Batalkan Penempatan Pra-Daftar"
                message={`Batalkan penempatan otomatis untuk ${cancelTarget?.identifier ?? ''} ke Kamar ${cancelTarget?.kamar?.nomor_kamar ?? ''}? Slot kamar akan kembali tersedia.`}
                confirmLabel={cancelling ? 'Membatalkan...' : 'Ya, Batalkan'}
                loading={cancelling}
                onConfirm={confirmCancel}
                onClose={() => !cancelling && setCancelTarget(null)}
            />
        </div>
    );
}
