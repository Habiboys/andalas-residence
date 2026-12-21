import { useMemo, useState, type FormEvent } from 'react';
import { router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeftRight,
    Building2,
    CheckCircle2,
    Clock,
    DoorOpen,
    Info,
    PencilLine,
    Search,
    Trash2,
    UserCheck,
    UserPlus,
} from 'lucide-react';
import {
    store as storePendingPlacement,
    replaceOccupant,
    moveOccupant,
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
    gender?: string | null;
    identifier: string;
    catatan?: string | null;
};

type RoomOption = {
    id: string;
    nomor_kamar: string;
    tipe_kamar?: string;
    room_gender?: string;
    gedung_id?: string;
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

type ActiveResidentRow = {
    placement_id: string;
    mahasiswa_id: string;
    nama: string;
    nim_nip: string;
    email: string;
    gender?: string | null;
    client_profile_category?: string | null;
    current_room_id: string;
    current_room_nomor: string;
    current_room_type?: string | null;
    current_gedung_id: string;
    current_gedung_nama: string;
    current_lantai_nama: string;
    billing_basis: string;
    rate_unit?: string | null;
    stay_kind?: string | null;
    has_registration?: boolean;
    group_member_count: number;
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
    active_residents?: ActiveResidentRow[];
    building_label?: string;
    is_asn_building?: boolean;
};

const STATUS_BADGE: Record<
    string,
    { label: string; color: 'yellow' | 'green' | 'gray' }
> = {
    menunggu: { label: 'Menunggu Data Diri', color: 'yellow' },
    terpasang: { label: 'Otomatis Terpasang', color: 'green' },
    dibatalkan: { label: 'Dibatalkan', color: 'gray' },
};

const GENDER_LABEL: Record<string, string> = {
    laki_laki: 'Putra',
    perempuan: 'Putri',
    campur: 'Campur',
};

const BASIS_LABEL: Record<string, string> = {
    person: 'Per Orang (Sharing)',
    room: 'Per Kamar (Eksklusif)',
    group: 'Per Grup (Sekamar)',
};

const RATE_UNIT_LABEL: Record<string, string> = {
    year: 'Per Tahun',
    semester: 'Per 6 Bulan',
    month: 'Per Bulan',
    day: 'Per Hari',
};

export default function PenempatanPenghuni({
    rooms = [],
    pending_placements = [],
    active_residents = [],
    building_label = 'Asrama Penugasan',
    is_asn_building = false,
}: Props) {
    const unitTitle = is_asn_building ? 'Unit' : 'Kamar';
    const unitLower = is_asn_building ? 'unit' : 'kamar';
    const idLabel = is_asn_building
        ? 'NIP / Email / Akun SSO'
        : 'NIM / Email / Akun SSO';
    const idShort = is_asn_building ? 'NIP' : 'NIM';
    const [activeTab, setActiveTab] = useState<'preplacement' | 'move'>(
        'preplacement',
    );
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [cancelTarget, setCancelTarget] =
        useState<PendingPlacementRow | null>(null);
    const [cancelling, setCancelling] = useState(false);
    const [fullRoomModal, setFullRoomModal] = useState<RoomOption | null>(null);
    const [residentSearch, setResidentSearch] = useState('');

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

    const moveForm = useForm({
        placement_id: '',
        target_kamar_id: '',
        reason: '',
        old_room_condition: 'ready' as 'ready' | 'damaged',
    });

    const selectedRoom = useMemo(
        () => rooms.find((r) => r.id === form.data.kamar_id) ?? null,
        [rooms, form.data.kamar_id],
    );

    const filteredResidents = useMemo(() => {
        const q = residentSearch.trim().toLowerCase();
        if (!q) {
            return active_residents;
        }
        return active_residents.filter(
            (r) =>
                r.nama.toLowerCase().includes(q) ||
                r.nim_nip.toLowerCase().includes(q) ||
                r.email.toLowerCase().includes(q) ||
                r.current_room_nomor.toLowerCase().includes(q),
        );
    }, [active_residents, residentSearch]);

    const selectedResident = useMemo(
        () =>
            active_residents.find(
                (r) => r.placement_id === moveForm.data.placement_id,
            ) ?? null,
        [active_residents, moveForm.data.placement_id],
    );

    const openFullRoomCorrection = (room: RoomOption) => {
        const firstOccupant = room.occupants?.[0] ?? null;
        replaceForm.clearErrors();
        replaceForm.setData({
            kamar_id: room.id,
            target_kind: firstOccupant?.kind ?? 'active',
            target_id: firstOccupant?.id ?? '',
            identifier: form.data.identifier.trim(),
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

    const evaluateMoveTarget = (
        room: RoomOption,
        resident: ActiveResidentRow | null,
    ): { allowed: boolean; note: string } => {
        if (!resident) {
            return { allowed: true, note: '' };
        }
        if (room.id === resident.current_room_id) {
            return { allowed: false, note: `${unitTitle} saat ini` };
        }
        if (room.status === 'maintenance') {
            return { allowed: false, note: 'Sedang maintenance' };
        }
        if (
            room.room_gender &&
            room.room_gender !== 'campur' &&
            resident.gender &&
            room.room_gender !== resident.gender
        ) {
            return {
                allowed: false,
                note: `Khusus ${GENDER_LABEL[room.room_gender] ?? room.room_gender}`,
            };
        }
        const isExclusive =
            resident.billing_basis === 'room' ||
            resident.billing_basis === 'group' ||
            resident.stay_kind === 'non_student' ||
            resident.stay_kind === 'summer_course';
        const used =
            room.active_count + room.waiting_count + room.reserved_count;
        if (isExclusive && used > 0) {
            return {
                allowed: false,
                note: 'Harus kosong (tarif eksklusif)',
            };
        }
        if (room.available_slots <= 0) {
            return { allowed: false, note: 'Penuh' };
        }
        if (
            resident.current_room_type &&
            room.tipe_kamar &&
            resident.current_room_type !== room.tipe_kamar
        ) {
            return {
                allowed: true,
                note: `Tipe ${room.tipe_kamar} · tarif menyesuaikan`,
            };
        }
        return {
            allowed: true,
            note: `Tipe ${room.tipe_kamar ?? 'Standar'} · sisa ${room.available_slots}`,
        };
    };

    const selectedTargetRoom = useMemo(
        () => rooms.find((r) => r.id === moveForm.data.target_kamar_id) ?? null,
        [rooms, moveForm.data.target_kamar_id],
    );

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

    function handleMoveSubmit(event: FormEvent) {
        event.preventDefault();
        moveForm.post(moveOccupant.url(), {
            preserveScroll: true,
            onSuccess: () => {
                moveForm.reset();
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
            label: idLabel,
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
            label: `${unitTitle} Tujuan`,
            value: (row) =>
                `${row.gedung?.nama_gedung ?? ''} ${row.kamar?.nomor_kamar ?? ''}`,
            render: (row) => (
                <div className="space-y-0.5">
                    <p className="text-xs font-semibold">
                        {unitTitle} {row.kamar?.nomor_kamar ?? '-'}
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
                subtitle={`Kelola penempatan pra-sistem dan pemindahan ${unitLower} penghuni aktif di ${building_label}.`}
            />

            {/* Mode Tabs */}
            <div className="bg-base-200/70 inline-flex flex-wrap gap-1.5 rounded-2xl p-1.5">
                <button
                    type="button"
                    onClick={() => setActiveTab('preplacement')}
                    className={`btn btn-sm gap-1.5 rounded-xl border-0 ${
                        activeTab === 'preplacement'
                            ? 'btn-primary shadow-sm'
                            : 'btn-ghost'
                    }`}
                >
                    <UserPlus className="size-4" />
                    Penempatan Pra-Sistem ({counts.all})
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('move')}
                    className={`btn btn-sm gap-1.5 rounded-xl border-0 ${
                        activeTab === 'move'
                            ? 'btn-primary shadow-sm'
                            : 'btn-ghost'
                    }`}
                >
                    <ArrowLeftRight className="size-4" />
                    Pindah {unitTitle} Penghuni ({active_residents.length})
                </button>
            </div>

            {activeTab === 'preplacement' ? (
                <>
                    <div className="border-info/40 bg-info/10 flex items-start gap-2.5 rounded-2xl border p-4 text-xs sm:text-sm">
                        <Info className="text-info mt-0.5 size-4 shrink-0" />
                        <p>
                            Gunakan menu ini untuk penghuni yang sudah menghuni
                            sebelum sistem berjalan. Sistem otomatis memvalidasi{' '}
                            <strong>kesesuaian jenis kelamin</strong>,{' '}
                            <strong>kategori gedung</strong>, dan memastikan
                            akun belum terdaftar di {unitLower} lain sebelum
                            menyimpan.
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
                                    label={`${idLabel} Penghuni *`}
                                    error={form.errors.identifier}
                                >
                                    <input
                                        type="text"
                                        required
                                        className={inputClass}
                                        placeholder={
                                            is_asn_building
                                                ? 'Contoh: 198001012010121001 atau nama@unand.ac.id'
                                                : 'Contoh: 2411521001 atau 2411521001@student.unand.ac.id'
                                        }
                                        value={form.data.identifier}
                                        onChange={(e) =>
                                            form.setData(
                                                'identifier',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                            </div>

                            <div className="md:col-span-4">
                                <FormField
                                    label={`Pilih Nomor ${unitTitle} *`}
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
                                        <option value="">
                                            -- Pilih {unitTitle} --
                                        </option>
                                        {groupedRooms.map(
                                            ([groupLabel, list]) => (
                                                <optgroup
                                                    key={groupLabel}
                                                    label={groupLabel}
                                                >
                                                    {list.map((room) => {
                                                        const full =
                                                            room.available_slots <=
                                                            0;
                                                        const genderHint =
                                                            room.room_gender &&
                                                            room.room_gender !==
                                                                'campur'
                                                                ? ` · ${GENDER_LABEL[room.room_gender] ?? room.room_gender}`
                                                                : '';
                                                        return (
                                                            <option
                                                                key={room.id}
                                                                value={room.id}
                                                                disabled={
                                                                    room.status ===
                                                                    'maintenance'
                                                                }
                                                            >
                                                                {unitTitle}{' '}
                                                                {
                                                                    room.nomor_kamar
                                                                }
                                                                {genderHint} —
                                                                Terisi{' '}
                                                                {
                                                                    room.active_count
                                                                }
                                                                /
                                                                {room.kapasitas}
                                                                {room.waiting_count >
                                                                0
                                                                    ? ` (+${room.waiting_count} antrean)`
                                                                    : ''}
                                                                {room.status ===
                                                                'maintenance'
                                                                    ? ' [Maintenance]'
                                                                    : full
                                                                      ? ' [Penuh · Koreksi penghuni]'
                                                                      : ` (Sisa ${room.available_slots})`}
                                                            </option>
                                                        );
                                                    })}
                                                </optgroup>
                                            ),
                                        )}
                                    </select>
                                    {selectedRoom &&
                                        selectedRoom.available_slots <= 0 && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    openFullRoomCorrection(
                                                        selectedRoom,
                                                    )
                                                }
                                                className="text-primary mt-1.5 inline-flex items-center gap-1 text-xs font-medium hover:underline"
                                            >
                                                <PencilLine className="size-3.5" />
                                                {unitTitle}{' '}
                                                {selectedRoom.nomor_kamar} penuh
                                                — buka popup koreksi penghuni (
                                                {selectedRoom.occupants
                                                    ?.length ?? 0}{' '}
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
                                            form.setData(
                                                'catatan',
                                                e.target.value,
                                            )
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
                                {
                                    key: 'all',
                                    label: 'Semua',
                                    count: counts.all,
                                },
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
                        searchPlaceholder={`Cari ${idShort}, email, atau status...`}
                        emptyMessage={
                            is_asn_building
                                ? 'Belum ada data penempatan pra-daftar di Rusun ASN ini.'
                                : 'Belum ada data penempatan pra-daftar di asrama ini.'
                        }
                    />
                </>
            ) : (
                <div className="space-y-4">
                    <div className="border-info/40 bg-info/10 flex items-start gap-2.5 rounded-2xl border p-4 text-xs sm:text-sm">
                        <Info className="text-info mt-0.5 size-4 shrink-0" />
                        <p>
                            Pindahkan penghuni aktif ke {unitLower} lain pada
                            gedung kewenangan Anda. Sistem memeriksa kesesuaian{' '}
                            <strong>jenis kelamin</strong>,{' '}
                            <strong>tipe {unitLower}</strong>,{' '}
                            <strong>dasar tarif (sharing / eksklusif)</strong>,
                            dan menyesuaikan tagihan (termasuk pencatatan{' '}
                            <strong>refund</strong> otomatis jika tarif baru
                            lebih rendah dari pembayaran terverifikasi).
                        </p>
                    </div>

                    <Card className="p-5">
                        <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
                            <ArrowLeftRight className="text-primary size-4" />
                            Form Pemindahan {unitTitle} Penghuni
                        </h2>

                        {active_residents.length === 0 ? (
                            <p className="text-muted py-6 text-center text-sm">
                                Belum ada penghuni aktif di {building_label}{' '}
                                yang dapat dipindahkan.
                            </p>
                        ) : (
                            <form
                                onSubmit={handleMoveSubmit}
                                className="space-y-4"
                            >
                                <div className="grid gap-4 md:grid-cols-2">
                                    <div className="space-y-2">
                                        <label className="text-xs font-semibold">
                                            Cari & Pilih Penghuni Aktif *
                                        </label>
                                        <div className="relative">
                                            <Search className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                                            <input
                                                type="text"
                                                className={`${inputClass} pl-9`}
                                                placeholder={`Filter nama, ${idShort}, atau nomor ${unitLower}...`}
                                                value={residentSearch}
                                                onChange={(e) =>
                                                    setResidentSearch(
                                                        e.target.value,
                                                    )
                                                }
                                            />
                                        </div>
                                        <FormField
                                            label=""
                                            error={moveForm.errors.placement_id}
                                        >
                                            <select
                                                required
                                                className={inputClass}
                                                value={
                                                    moveForm.data.placement_id
                                                }
                                                onChange={(e) => {
                                                    moveForm.setData({
                                                        ...moveForm.data,
                                                        placement_id:
                                                            e.target.value,
                                                        target_kamar_id: '',
                                                    });
                                                }}
                                            >
                                                <option value="">
                                                    -- Pilih Penghuni (
                                                    {filteredResidents.length}{' '}
                                                    tersedia) --
                                                </option>
                                                {filteredResidents.map((r) => (
                                                    <option
                                                        key={r.placement_id}
                                                        value={r.placement_id}
                                                    >
                                                        {r.nama} (
                                                        {r.nim_nip || r.email})
                                                        — {unitTitle}{' '}
                                                        {r.current_room_nomor}
                                                        {r.current_room_type
                                                            ? ` · ${r.current_room_type}`
                                                            : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </FormField>
                                    </div>

                                    <div>
                                        <FormField
                                            label={`Pilih ${unitTitle} Tujuan *`}
                                            error={
                                                moveForm.errors.target_kamar_id
                                            }
                                        >
                                            <select
                                                required
                                                disabled={!selectedResident}
                                                className={inputClass}
                                                value={
                                                    moveForm.data
                                                        .target_kamar_id
                                                }
                                                onChange={(e) =>
                                                    moveForm.setData(
                                                        'target_kamar_id',
                                                        e.target.value,
                                                    )
                                                }
                                            >
                                                <option value="">
                                                    {selectedResident
                                                        ? `-- Pilih ${unitTitle} Tujuan --`
                                                        : '-- Pilih penghuni terlebih dahulu --'}
                                                </option>
                                                {groupedRooms.map(
                                                    ([groupLabel, list]) => (
                                                        <optgroup
                                                            key={groupLabel}
                                                            label={groupLabel}
                                                        >
                                                            {list.map(
                                                                (room) => {
                                                                    const check =
                                                                        evaluateMoveTarget(
                                                                            room,
                                                                            selectedResident,
                                                                        );
                                                                    return (
                                                                        <option
                                                                            key={
                                                                                room.id
                                                                            }
                                                                            value={
                                                                                room.id
                                                                            }
                                                                            disabled={
                                                                                !check.allowed
                                                                            }
                                                                        >
                                                                            {
                                                                                unitTitle
                                                                            }{' '}
                                                                            {
                                                                                room.nomor_kamar
                                                                            }{' '}
                                                                            —{' '}
                                                                            {
                                                                                room.active_count
                                                                            }
                                                                            /
                                                                            {
                                                                                room.kapasitas
                                                                            }{' '}
                                                                            [
                                                                            {
                                                                                check.note
                                                                            }
                                                                            ]
                                                                        </option>
                                                                    );
                                                                },
                                                            )}
                                                        </optgroup>
                                                    ),
                                                )}
                                            </select>
                                        </FormField>
                                    </div>
                                </div>

                                {selectedResident && (
                                    <div className="border-base-300 bg-base-200/40 rounded-xl border p-3.5 text-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <p className="text-sm font-bold">
                                                    {selectedResident.nama}
                                                </p>
                                                <p className="text-muted">
                                                    {selectedResident.nim_nip ||
                                                        '-'}{' '}
                                                    · {selectedResident.email}
                                                </p>
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {selectedResident.gender && (
                                                    <Badge color="blue">
                                                        {GENDER_LABEL[
                                                            selectedResident
                                                                .gender
                                                        ] ??
                                                            selectedResident.gender}
                                                    </Badge>
                                                )}
                                                <Badge color="gray">
                                                    {
                                                        selectedResident.current_gedung_nama
                                                    }{' '}
                                                    · {unitTitle}{' '}
                                                    {
                                                        selectedResident.current_room_nomor
                                                    }{' '}
                                                    (
                                                    {selectedResident.current_room_type ??
                                                        'Standar'}
                                                    )
                                                </Badge>
                                                <Badge color="green">
                                                    {BASIS_LABEL[
                                                        selectedResident
                                                            .billing_basis
                                                    ] ??
                                                        selectedResident.billing_basis}
                                                    {selectedResident.rate_unit
                                                        ? ` · ${RATE_UNIT_LABEL[selectedResident.rate_unit] ?? selectedResident.rate_unit}`
                                                        : ''}
                                                </Badge>
                                            </div>
                                        </div>

                                        {selectedResident.billing_basis ===
                                            'group' &&
                                            selectedResident.group_member_count >
                                                1 && (
                                                <div className="border-warning/50 bg-warning/10 mt-3 flex items-start gap-2 rounded-lg border p-2.5 text-xs">
                                                    <AlertTriangle className="text-warning mt-0.5 size-4 shrink-0" />
                                                    <span>
                                                        Penghuni ini tergabung
                                                        dalam kontrak{' '}
                                                        <strong>
                                                            Per Grup (
                                                            {
                                                                selectedResident.group_member_count
                                                            }{' '}
                                                            anggota)
                                                        </strong>
                                                        . Ubah skema dasar tarif
                                                        penghuni terlebih dahulu
                                                        di menu{' '}
                                                        <strong>
                                                            Data Penghuni
                                                        </strong>{' '}
                                                        sebelum memindahkan ke{' '}
                                                        {unitLower} terpisah.
                                                    </span>
                                                </div>
                                            )}

                                        {selectedTargetRoom &&
                                            selectedResident.current_room_type &&
                                            selectedTargetRoom.tipe_kamar &&
                                            selectedResident.current_room_type !==
                                                selectedTargetRoom.tipe_kamar && (
                                                <div className="border-info/40 bg-info/10 mt-3 flex items-start gap-2 rounded-lg border p-2.5 text-xs">
                                                    <Info className="text-info mt-0.5 size-4 shrink-0" />
                                                    <span>
                                                        Tipe {unitLower} tujuan
                                                        berbeda (
                                                        <strong>
                                                            {
                                                                selectedResident.current_room_type
                                                            }
                                                        </strong>{' '}
                                                        →{' '}
                                                        <strong>
                                                            {
                                                                selectedTargetRoom.tipe_kamar
                                                            }
                                                        </strong>
                                                        ). Tagihan akan otomatis
                                                        disesuaikan dengan tarif{' '}
                                                        {unitLower} tujuan.
                                                    </span>
                                                </div>
                                            )}
                                    </div>
                                )}

                                <div className="grid gap-4 md:grid-cols-2">
                                    <FormField
                                        label={`Kondisi ${unitTitle} Lama Setelah Ditinggalkan`}
                                        error={
                                            moveForm.errors.old_room_condition
                                        }
                                    >
                                        <select
                                            className={inputClass}
                                            value={
                                                moveForm.data.old_room_condition
                                            }
                                            onChange={(e) =>
                                                moveForm.setData(
                                                    'old_room_condition',
                                                    e.target.value as
                                                        | 'ready'
                                                        | 'damaged',
                                                )
                                            }
                                        >
                                            <option value="ready">
                                                Normal / Siap Dihuni Kembali
                                            </option>
                                            <option value="damaged">
                                                Rusak / Tandai Maintenance (jika
                                                kamar kosong)
                                            </option>
                                        </select>
                                    </FormField>

                                    <FormField
                                        label="Alasan Pemindahan (opsional)"
                                        error={moveForm.errors.reason}
                                    >
                                        <input
                                            type="text"
                                            className={inputClass}
                                            placeholder={`Contoh: Permintaan pindah ${unitLower} / perbaikan fasilitas`}
                                            value={moveForm.data.reason}
                                            onChange={(e) =>
                                                moveForm.setData(
                                                    'reason',
                                                    e.target.value,
                                                )
                                            }
                                        />
                                    </FormField>
                                </div>

                                <div className="flex justify-end">
                                    <Button
                                        type="submit"
                                        disabled={
                                            moveForm.processing ||
                                            !moveForm.data.placement_id ||
                                            !moveForm.data.target_kamar_id ||
                                            (selectedResident?.billing_basis ===
                                                'group' &&
                                                (selectedResident?.group_member_count ??
                                                    0) > 1)
                                        }
                                        className="gap-1.5"
                                    >
                                        <ArrowLeftRight className="size-4" />
                                        {moveForm.processing
                                            ? 'Memindahkan...'
                                            : `Pindahkan ${unitTitle} Penghuni`}
                                    </Button>
                                </div>
                            </form>
                        )}
                    </Card>
                </div>
            )}

            <Modal
                open={fullRoomModal !== null}
                onClose={() =>
                    !replaceForm.processing && setFullRoomModal(null)
                }
                title={
                    fullRoomModal
                        ? `Koreksi Penghuni — ${unitTitle} ${fullRoomModal.nomor_kamar}`
                        : `Koreksi Penghuni ${unitTitle}`
                }
            >
                {fullRoomModal && (
                    <form onSubmit={handleReplaceSubmit} className="space-y-4">
                        <div className="border-base-300 bg-base-200/50 rounded-xl border p-3 text-xs sm:text-sm">
                            <p className="font-semibold">
                                {fullRoomModal.gedung_nama} ·{' '}
                                {fullRoomModal.lantai_nama} · {unitTitle}{' '}
                                {fullRoomModal.nomor_kamar}
                                {fullRoomModal.room_gender &&
                                fullRoomModal.room_gender !== 'campur'
                                    ? ` (${GENDER_LABEL[fullRoomModal.room_gender] ?? fullRoomModal.room_gender})`
                                    : ''}
                            </p>
                            <p className="text-muted mt-0.5 text-xs">
                                {unitTitle} sudah penuh (
                                {fullRoomModal.active_count}/
                                {fullRoomModal.kapasitas}
                                {fullRoomModal.waiting_count > 0
                                    ? ` + ${fullRoomModal.waiting_count} antrean`
                                    : ''}
                                ). Pilih penghuni yang datanya keliru lalu
                                masukkan {idShort} / email / akun SSO pengganti.
                                Sistem akan mengecek kesesuaian jenis kelamin
                                dan memastikan akun pengganti belum terdaftar di{' '}
                                {unitLower} lain.
                            </p>
                        </div>

                        {(fullRoomModal.occupants ?? []).length === 0 ? (
                            <div className="border-warning/40 bg-warning/10 rounded-xl border p-3 text-xs">
                                {unitTitle} ini sedang ditahan oleh pendaftaran
                                online ({fullRoomModal.reserved_count} reservasi
                                aktif) sehingga belum memiliki penghuni
                                aktif/pra-daftar yang dapat diganti di sini.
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
                                                                <div className="flex items-center gap-1">
                                                                    {occ.gender && (
                                                                        <Badge color="blue">
                                                                            {GENDER_LABEL[
                                                                                occ
                                                                                    .gender
                                                                            ] ??
                                                                                occ.gender}
                                                                        </Badge>
                                                                    )}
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
                                                            </div>
                                                            <p className="text-muted break-all">
                                                                {occ.nim_nip
                                                                    ? `${idShort}/ID: ${occ.nim_nip}`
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
                                    label={`${idShort} / ID / Email / Akun SSO Pengganti *`}
                                    error={replaceForm.errors.identifier}
                                >
                                    <input
                                        type="text"
                                        required
                                        className={inputClass}
                                        placeholder={`Masukkan ${idShort}, email, atau akun SSO pengganti yang valid`}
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
                                        placeholder={`Contoh: Perbaikan typo ${idShort} penghuni lama`}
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
                message={`Batalkan penempatan otomatis untuk ${cancelTarget?.identifier ?? ''} ke ${unitTitle} ${cancelTarget?.kamar?.nomor_kamar ?? ''}? Slot ${unitLower} akan kembali tersedia.`}
                confirmLabel={cancelling ? 'Membatalkan...' : 'Ya, Batalkan'}
                loading={cancelling}
                onConfirm={confirmCancel}
                onClose={() => !cancelling && setCancelTarget(null)}
            />
        </div>
    );
}
