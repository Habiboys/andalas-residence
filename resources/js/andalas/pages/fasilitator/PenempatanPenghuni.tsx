import { useMemo, useState, type FormEvent } from 'react';
import { router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowDownRight,
    ArrowLeftRight,
    ArrowRight,
    ArrowUpRight,
    Building2,
    Check,
    CheckCircle2,
    Clock,
    DoorOpen,
    Info,
    PencilLine,
    Search,
    Trash2,
    UserCheck,
    UserPlus,
    Wrench,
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
import { formatDateTime, formatRupiah } from '../../lib/format';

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
    gedung_kode?: string;
    gedung_nama: string;
    is_own_building?: boolean;
    is_asn_building?: boolean;
    is_nakes_building?: boolean;
    lantai_nama: string;
    nomor_lantai?: number;
    kapasitas: number;
    active_count: number;
    waiting_count: number;
    reserved_count: number;
    available_slots: number;
    status: string;
    occupants?: RoomOccupant[];
    tarif_estimates?: Record<string, number>;
};

type ActiveResidentRow = {
    placement_id: string;
    mahasiswa_id: string;
    nama: string;
    nim_nip: string;
    email: string;
    gender?: string | null;
    client_profile_category?: string | null;
    is_maba?: boolean;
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
    tagihan_total?: number;
    tagihan_dibayar?: number;
    tagihan_status?: string | null;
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
    move_target_rooms?: RoomOption[];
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
    period: 'Per Tahun',
    semester: 'Per 6 Bulan',
    month: 'Per Bulan',
    day: 'Per Hari',
};

function initialsOf(name: string): string {
    return (
        name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() ?? '')
            .join('') || 'P'
    );
}

function estimateTargetTariff(
    room: RoomOption,
    resident: ActiveResidentRow,
): number {
    const estimates = room.tarif_estimates ?? {};
    const unit =
        resident.rate_unit === 'period' || !resident.rate_unit
            ? 'year'
            : resident.rate_unit;
    const isFullRoom =
        resident.billing_basis === 'room' || resident.billing_basis === 'group';
    const key = `${unit}_${isFullRoom ? 'room' : 'person'}`;

    return Number(estimates[key] ?? 0);
}

export default function PenempatanPenghuni({
    rooms = [],
    move_target_rooms,
    pending_placements = [],
    active_residents = [],
    building_label = 'Asrama Penugasan',
    is_asn_building = false,
}: Props) {
    const targetRoomsPool =
        move_target_rooms && move_target_rooms.length > 0
            ? move_target_rooms
            : rooms;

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

    // Visual picker filters for Pindah Kamar
    const [residentSearch, setResidentSearch] = useState('');
    const [targetBuildingId, setTargetBuildingId] = useState('');
    const [targetFloorName, setTargetFloorName] = useState('');
    const [targetRoomSearch, setTargetRoomSearch] = useState('');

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
        custom_total: '',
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
                r.current_room_nomor.toLowerCase().includes(q) ||
                (r.current_room_type ?? '').toLowerCase().includes(q),
        );
    }, [active_residents, residentSearch]);

    const selectedResident = useMemo(
        () =>
            active_residents.find(
                (r) => r.placement_id === moveForm.data.placement_id,
            ) ?? null,
        [active_residents, moveForm.data.placement_id],
    );

    const evaluateMoveTarget = (
        room: RoomOption,
        resident: ActiveResidentRow | null,
    ): { allowed: boolean; note: string } => {
        if (!resident) {
            return { allowed: false, note: 'Pilih penghuni' };
        }
        if (room.id === resident.current_room_id) {
            return { allowed: false, note: `${unitTitle} saat ini` };
        }
        if (room.status === 'maintenance') {
            return { allowed: false, note: 'Maintenance' };
        }
        const residentIsAsn = resident.client_profile_category === 'asn';
        if (
            typeof room.is_asn_building === 'boolean' &&
            residentIsAsn !== room.is_asn_building
        ) {
            return {
                allowed: false,
                note: room.is_asn_building ? 'Khusus ASN' : 'Bukan Rusun ASN',
            };
        }
        const isRegularStudent =
            (resident.stay_kind ?? 'regular') === 'regular' &&
            !residentIsAsn &&
            resident.client_profile_category !== 'non_student';
        if (
            isRegularStudent &&
            ['umum', 'umum_vip'].includes(
                (room.tipe_kamar ?? '').toLowerCase(),
            )
        ) {
            return { allowed: false, note: 'Khusus Umum' };
        }
        if (isRegularStudent && resident.is_maba && room.is_nakes_building) {
            return { allowed: false, note: 'Khusus Smtr 3+' };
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
            return { allowed: false, note: 'Harus kosong (eksklusif)' };
        }
        if (room.available_slots <= 0) {
            return { allowed: false, note: 'Penuh' };
        }

        return {
            allowed: true,
            note: `Sisa ${room.available_slots}/${room.kapasitas}`,
        };
    };

    // Compatible buildings for the currently selected resident
    const availableTargetBuildings = useMemo(() => {
        if (!selectedResident) {
            return [];
        }
        const map = new Map<
            string,
            {
                id: string;
                nama: string;
                isOwn: boolean;
                availableRoomsCount: number;
            }
        >();

        for (const room of targetRoomsPool) {
            const bid = room.gedung_id ?? '';
            if (!bid) {
                continue;
            }
            const check = evaluateMoveTarget(room, selectedResident);
            if (!check.allowed) {
                continue;
            }
            const existing = map.get(bid);
            if (existing) {
                existing.availableRoomsCount += 1;
            } else {
                map.set(bid, {
                    id: bid,
                    nama: room.gedung_nama,
                    isOwn:
                        room.is_own_building ??
                        bid === selectedResident.current_gedung_id,
                    availableRoomsCount: 1,
                });
            }
        }

        return Array.from(map.values()).sort((a, b) => {
            if (a.id === selectedResident.current_gedung_id) return -1;
            if (b.id === selectedResident.current_gedung_id) return 1;
            if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;

            return a.nama.localeCompare(b.nama);
        });
    }, [targetRoomsPool, selectedResident]);

    const effectiveTargetBuildingId = useMemo(() => {
        if (!selectedResident) {
            return '';
        }
        if (
            targetBuildingId &&
            availableTargetBuildings.some((b) => b.id === targetBuildingId)
        ) {
            return targetBuildingId;
        }

        return (
            availableTargetBuildings[0]?.id ??
            selectedResident.current_gedung_id
        );
    }, [selectedResident, targetBuildingId, availableTargetBuildings]);

    const candidateRoomsInBuilding = useMemo(() => {
        if (!selectedResident || !effectiveTargetBuildingId) {
            return [];
        }
        return targetRoomsPool.filter((room) => {
            if (room.gedung_id !== effectiveTargetBuildingId) {
                return false;
            }
            return evaluateMoveTarget(room, selectedResident).allowed;
        });
    }, [targetRoomsPool, selectedResident, effectiveTargetBuildingId]);

    const floorTabs = useMemo(() => {
        const seen = new Map<string, number>();
        for (const room of candidateRoomsInBuilding) {
            if (!seen.has(room.lantai_nama)) {
                seen.set(room.lantai_nama, room.nomor_lantai ?? 0);
            }
        }
        return Array.from(seen.entries())
            .sort((a, b) => a[1] - b[1])
            .map(([label]) => label);
    }, [candidateRoomsInBuilding]);

    const visibleTargetRooms = useMemo(() => {
        const q = targetRoomSearch.trim().toLowerCase();
        return candidateRoomsInBuilding.filter((room) => {
            if (targetFloorName && room.lantai_nama !== targetFloorName) {
                return false;
            }
            if (
                q &&
                !`${room.nomor_kamar} ${room.tipe_kamar ?? ''} ${room.lantai_nama}`
                    .toLowerCase()
                    .includes(q)
            ) {
                return false;
            }
            return true;
        });
    }, [candidateRoomsInBuilding, targetFloorName, targetRoomSearch]);

    const selectedTargetRoom = useMemo(
        () =>
            targetRoomsPool.find(
                (r) => r.id === moveForm.data.target_kamar_id,
            ) ?? null,
        [targetRoomsPool, moveForm.data.target_kamar_id],
    );

    const billingPreview = useMemo(() => {
        if (!selectedResident || !selectedTargetRoom) {
            return null;
        }
        const oldTotal = Number(selectedResident.tagihan_total ?? 0);
        const paid = Number(selectedResident.tagihan_dibayar ?? 0);
        const estimatedNew = estimateTargetTariff(
            selectedTargetRoom,
            selectedResident,
        );
        const customProvided = moveForm.data.custom_total.trim() !== '';
        const effectiveNew = customProvided
            ? Math.max(0, Number(moveForm.data.custom_total) || 0)
            : estimatedNew;
        const hasPrice = effectiveNew > 0 || customProvided;
        const delta = hasPrice ? effectiveNew - oldTotal : 0;
        const additionalDue = hasPrice ? Math.max(0, effectiveNew - paid) : 0;
        const refundDue = hasPrice ? Math.max(0, paid - effectiveNew) : 0;

        return {
            oldTotal,
            paid,
            estimatedNew,
            effectiveNew,
            hasPrice,
            delta,
            additionalDue,
            refundDue,
        };
    }, [selectedResident, selectedTargetRoom, moveForm.data.custom_total]);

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

    function handleSelectResidentForMove(resident: ActiveResidentRow) {
        moveForm.clearErrors();
        moveForm.setData({
            ...moveForm.data,
            placement_id: resident.placement_id,
            target_kamar_id: '',
            custom_total: '',
        });
        setTargetBuildingId(resident.current_gedung_id);
        setTargetFloorName('');
        setTargetRoomSearch('');
    }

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
                setTargetFloorName('');
                setTargetRoomSearch('');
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
                subtitle={`Kelola penempatan pra-sistem dan pemindahan ${unitLower} penghuni aktif di ${building_label} (termasuk upgrade, downgrade, dan pindah lintas gedung).`}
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
                <form onSubmit={handleMoveSubmit} className="space-y-4">
                    <div className="border-info/40 bg-info/10 flex items-start gap-2.5 rounded-2xl border p-4 text-xs sm:text-sm">
                        <Info className="text-info mt-0.5 size-4 shrink-0" />
                        <p>
                            Pilih penghuni di sebelah kiri lalu pilih gedung dan{' '}
                            {unitLower} tujuan di sebelah kanan (mendukung{' '}
                            <strong>pindah lintas gedung</strong>,{' '}
                            <strong>upgrade</strong>, maupun{' '}
                            <strong>downgrade</strong>). Tagihan otomatis
                            menyesuaikan harga yang telah dibayar, termasuk
                            pencatatan <strong>refund otomatis</strong> jika
                            tarif baru lebih rendah.
                        </p>
                    </div>

                    {(moveForm.errors.placement_id ||
                        moveForm.errors.target_kamar_id) && (
                        <div
                            role="alert"
                            className="alert alert-error rounded-2xl text-sm"
                        >
                            <AlertTriangle className="size-4 shrink-0" />
                            <span>
                                {moveForm.errors.placement_id ||
                                    moveForm.errors.target_kamar_id}
                            </span>
                        </div>
                    )}

                    {active_residents.length === 0 ? (
                        <Card className="p-8 text-center">
                            <p className="text-muted text-sm">
                                Belum ada penghuni aktif di {building_label}{' '}
                                yang dapat dipindahkan.
                            </p>
                        </Card>
                    ) : (
                        <div className="grid gap-4 lg:grid-cols-12">
                            {/* Left Column: Visual Resident Picker */}
                            <Card className="flex flex-col p-4 lg:col-span-5">
                                <div className="mb-3 flex items-center justify-between gap-2">
                                    <div>
                                        <span className="text-primary text-[11px] font-bold tracking-wider uppercase">
                                            Langkah 1
                                        </span>
                                        <h2 className="text-sm font-bold sm:text-base">
                                            Pilih Penghuni Aktif
                                        </h2>
                                    </div>
                                    <Badge color="gray">
                                        {filteredResidents.length} penghuni
                                    </Badge>
                                </div>

                                <div className="relative mb-3">
                                    <Search className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                                    <input
                                        type="search"
                                        className={`${inputClass} pl-9`}
                                        placeholder={`Cari nama, ${idShort}, nomor ${unitLower}...`}
                                        value={residentSearch}
                                        onChange={(e) =>
                                            setResidentSearch(e.target.value)
                                        }
                                    />
                                </div>

                                <div className="max-h-[440px] space-y-2 overflow-y-auto pr-1">
                                    {filteredResidents.length === 0 ? (
                                        <p className="text-muted py-8 text-center text-xs">
                                            Tidak ada penghuni yang cocok dengan
                                            pencarian.
                                        </p>
                                    ) : (
                                        filteredResidents.map((res) => {
                                            const active =
                                                moveForm.data.placement_id ===
                                                res.placement_id;
                                            return (
                                                <button
                                                    key={res.placement_id}
                                                    type="button"
                                                    onClick={() =>
                                                        handleSelectResidentForMove(
                                                            res,
                                                        )
                                                    }
                                                    className={`w-full rounded-xl border p-3 text-left transition ${
                                                        active
                                                            ? 'border-primary bg-primary/5 ring-primary/20 ring-2'
                                                            : 'border-base-300 bg-base-100 hover:border-primary/40 hover:bg-base-200/40'
                                                    }`}
                                                >
                                                    <div className="flex items-start gap-3">
                                                        <div
                                                            className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                                                active
                                                                    ? 'bg-primary text-primary-content'
                                                                    : 'bg-primary/10 text-primary'
                                                            }`}
                                                        >
                                                            {active ? (
                                                                <Check className="size-4" />
                                                            ) : (
                                                                initialsOf(
                                                                    res.nama,
                                                                )
                                                            )}
                                                        </div>
                                                        <div className="min-w-0 flex-1 space-y-1">
                                                            <div className="flex flex-wrap items-center justify-between gap-1">
                                                                <p className="truncate text-sm font-semibold">
                                                                    {res.nama}
                                                                </p>
                                                                <span className="bg-base-200 text-identifier rounded px-1.5 py-0.5 text-[11px] font-semibold">
                                                                    {unitTitle}{' '}
                                                                    {
                                                                        res.current_room_nomor
                                                                    }
                                                                </span>
                                                            </div>
                                                            <p className="text-muted truncate text-xs">
                                                                {res.nim_nip ||
                                                                    res.email}{' '}
                                                                ·{' '}
                                                                <span className="capitalize">
                                                                    {(
                                                                        res.current_room_type ??
                                                                        'Standar'
                                                                    ).replaceAll(
                                                                        '_',
                                                                        ' ',
                                                                    )}
                                                                </span>
                                                            </p>
                                                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                                                {res.gender && (
                                                                    <span className="badge badge-ghost badge-xs">
                                                                        {GENDER_LABEL[
                                                                            res
                                                                                .gender
                                                                        ] ??
                                                                            res.gender}
                                                                    </span>
                                                                )}
                                                                <span className="badge badge-outline badge-xs">
                                                                    {RATE_UNIT_LABEL[
                                                                        res.rate_unit ??
                                                                            'year'
                                                                    ] ??
                                                                        res.rate_unit}
                                                                </span>
                                                                {(res.tagihan_dibayar ??
                                                                    0) > 0 && (
                                                                    <span className="text-success font-semibold">
                                                                        Dibayar:{' '}
                                                                        {formatRupiah(
                                                                            res.tagihan_dibayar ??
                                                                                0,
                                                                        )}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </button>
                                            );
                                        })
                                    )}
                                </div>
                            </Card>

                            {/* Right Column: Visual Building + Room Grid Picker */}
                            <Card className="flex flex-col p-4 lg:col-span-7">
                                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <span className="text-primary text-[11px] font-bold tracking-wider uppercase">
                                            Langkah 2
                                        </span>
                                        <h2 className="text-sm font-bold sm:text-base">
                                            Pilih Gedung &amp; {unitTitle}{' '}
                                            Tujuan
                                        </h2>
                                    </div>
                                    {selectedResident && (
                                        <Badge color="blue">
                                            {candidateRoomsInBuilding.length}{' '}
                                            {unitLower} tersedia
                                        </Badge>
                                    )}
                                </div>

                                {!selectedResident ? (
                                    <div className="border-base-300 bg-base-200/30 flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed py-16 text-center">
                                        <ArrowLeftRight className="text-base-content/30 mb-2 size-10" />
                                        <p className="text-sm font-medium">
                                            Pilih penghuni terlebih dahulu di
                                            panel sebelah kiri
                                        </p>
                                        <p className="text-muted mt-1 text-xs">
                                            Daftar gedung &amp; {unitLower}{' '}
                                            kompatibel (termasuk lintas gedung)
                                            akan ditampilkan otomatis.
                                        </p>
                                    </div>
                                ) : selectedResident.billing_basis ===
                                      'group' &&
                                  selectedResident.group_member_count > 1 ? (
                                    <div className="border-warning/50 bg-warning/10 flex items-start gap-2.5 rounded-xl border p-4 text-xs">
                                        <AlertTriangle className="text-warning mt-0.5 size-4 shrink-0" />
                                        <span>
                                            Penghuni ini tergabung dalam kontrak{' '}
                                            <strong>
                                                Per Grup (
                                                {
                                                    selectedResident.group_member_count
                                                }{' '}
                                                anggota)
                                            </strong>
                                            . Ubah skema dasar tarif penghuni
                                            terlebih dahulu di menu{' '}
                                            <strong>Data Penghuni</strong>{' '}
                                            sebelum memindahkan ke {unitLower}{' '}
                                            terpisah.
                                        </span>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {/* Building Pills (supports cross-building move!) */}
                                        <div className="space-y-1.5">
                                            <p className="text-muted text-[11px] font-semibold uppercase">
                                                Gedung Tujuan (Bisa Lintas
                                                Gedung)
                                            </p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {availableTargetBuildings.map(
                                                    (b) => {
                                                        const active =
                                                            effectiveTargetBuildingId ===
                                                            b.id;
                                                        const isCross =
                                                            b.id !==
                                                            selectedResident.current_gedung_id;
                                                        return (
                                                            <button
                                                                key={b.id}
                                                                type="button"
                                                                onClick={() => {
                                                                    setTargetBuildingId(
                                                                        b.id,
                                                                    );
                                                                    setTargetFloorName(
                                                                        '',
                                                                    );
                                                                    moveForm.setData(
                                                                        'target_kamar_id',
                                                                        '',
                                                                    );
                                                                }}
                                                                className={`btn btn-xs gap-1 rounded-full ${
                                                                    active
                                                                        ? 'btn-primary'
                                                                        : 'btn-outline'
                                                                }`}
                                                            >
                                                                <Building2 className="size-3" />
                                                                <span>
                                                                    {b.nama}
                                                                </span>
                                                                {isCross && (
                                                                    <span className="opacity-75">
                                                                        · Lintas
                                                                    </span>
                                                                )}
                                                                <span className="opacity-75">
                                                                    (
                                                                    {
                                                                        b.availableRoomsCount
                                                                    }
                                                                    )
                                                                </span>
                                                            </button>
                                                        );
                                                    },
                                                )}
                                            </div>
                                        </div>

                                        {/* Floor Pills + Room Search */}
                                        <div className="flex flex-wrap items-center gap-2">
                                            <div className="flex flex-wrap gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setTargetFloorName('')
                                                    }
                                                    className={`btn btn-xs rounded-lg ${
                                                        targetFloorName === ''
                                                            ? 'btn-neutral'
                                                            : 'btn-ghost'
                                                    }`}
                                                >
                                                    Semua Lantai
                                                </button>
                                                {floorTabs.map((fl) => (
                                                    <button
                                                        key={fl}
                                                        type="button"
                                                        onClick={() =>
                                                            setTargetFloorName(
                                                                fl,
                                                            )
                                                        }
                                                        className={`btn btn-xs rounded-lg ${
                                                            targetFloorName ===
                                                            fl
                                                                ? 'btn-neutral'
                                                                : 'btn-ghost'
                                                        }`}
                                                    >
                                                        {fl}
                                                    </button>
                                                ))}
                                            </div>
                                            <div className="relative ml-auto min-w-40 flex-1 sm:flex-none">
                                                <Search className="text-muted pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                                                <input
                                                    type="search"
                                                    className="input input-bordered input-xs w-full pl-8"
                                                    placeholder={`Cari no. ${unitLower}/tipe...`}
                                                    value={targetRoomSearch}
                                                    onChange={(e) =>
                                                        setTargetRoomSearch(
                                                            e.target.value,
                                                        )
                                                    }
                                                />
                                            </div>
                                        </div>

                                        {/* Room Visual Cards Grid */}
                                        <div className="grid max-h-[340px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
                                            {visibleTargetRooms.length === 0 ? (
                                                <p className="text-muted col-span-full py-10 text-center text-xs">
                                                    Tidak ada {unitLower}{' '}
                                                    tersedia pada filter ini.
                                                </p>
                                            ) : (
                                                visibleTargetRooms.map(
                                                    (room) => {
                                                        const active =
                                                            moveForm.data
                                                                .target_kamar_id ===
                                                            room.id;
                                                        const estTariff =
                                                            estimateTargetTariff(
                                                                room,
                                                                selectedResident,
                                                            );
                                                        const oldTotal = Number(
                                                            selectedResident.tagihan_total ??
                                                                0,
                                                        );
                                                        const delta =
                                                            estTariff > 0 &&
                                                            oldTotal > 0
                                                                ? estTariff -
                                                                  oldTotal
                                                                : 0;

                                                        return (
                                                            <button
                                                                key={room.id}
                                                                type="button"
                                                                onClick={() =>
                                                                    moveForm.setData(
                                                                        'target_kamar_id',
                                                                        room.id,
                                                                    )
                                                                }
                                                                className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                                                                    active
                                                                        ? 'border-primary bg-primary/10 ring-primary/25 ring-2'
                                                                        : 'border-base-300 bg-base-100 hover:border-primary/50 hover:bg-base-200/40'
                                                                }`}
                                                            >
                                                                <div className="space-y-1">
                                                                    <div className="flex items-center justify-between gap-1">
                                                                        <span className="text-identifier text-sm font-bold">
                                                                            {
                                                                                room.nomor_kamar
                                                                            }
                                                                        </span>
                                                                        <span className="badge badge-success badge-xs">
                                                                            Sisa{' '}
                                                                            {
                                                                                room.available_slots
                                                                            }
                                                                        </span>
                                                                    </div>
                                                                    <p className="text-muted text-[11px] capitalize">
                                                                        {
                                                                            room.lantai_nama
                                                                        }{' '}
                                                                        ·{' '}
                                                                        {(
                                                                            room.tipe_kamar ??
                                                                            'Standar'
                                                                        ).replaceAll(
                                                                            '_',
                                                                            ' ',
                                                                        )}
                                                                    </p>
                                                                </div>
                                                                <div className="border-base-200 mt-2 space-y-1 border-t pt-2">
                                                                    <p className="text-xs font-bold">
                                                                        {estTariff >
                                                                        0
                                                                            ? formatRupiah(
                                                                                  estTariff,
                                                                              )
                                                                            : 'Tarif khusus'}
                                                                    </p>
                                                                    {delta >
                                                                        0 && (
                                                                        <span className="text-warning inline-flex items-center gap-0.5 text-[10px] font-semibold">
                                                                            <ArrowUpRight className="size-3" />
                                                                            Upgrade
                                                                            +
                                                                            {formatRupiah(
                                                                                delta,
                                                                            )}
                                                                        </span>
                                                                    )}
                                                                    {delta <
                                                                        0 && (
                                                                        <span className="text-success inline-flex items-center gap-0.5 text-[10px] font-semibold">
                                                                            <ArrowDownRight className="size-3" />
                                                                            Downgrade
                                                                            -
                                                                            {formatRupiah(
                                                                                Math.abs(
                                                                                    delta,
                                                                                ),
                                                                            )}
                                                                        </span>
                                                                    )}
                                                                    {delta ===
                                                                        0 &&
                                                                        estTariff >
                                                                            0 && (
                                                                            <span className="text-muted block text-[10px]">
                                                                                Tarif
                                                                                sama
                                                                            </span>
                                                                        )}
                                                                </div>
                                                            </button>
                                                        );
                                                    },
                                                )
                                            )}
                                        </div>
                                    </div>
                                )}
                            </Card>
                        </div>
                    )}

                    {/* Step 3: Confirmation & Upgrade/Downgrade Financial Preview */}
                    {selectedResident && selectedTargetRoom && (
                        <Card className="border-primary/40 space-y-4 p-5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <span className="text-primary text-[11px] font-bold tracking-wider uppercase">
                                        Langkah 3 · Konfirmasi Pemindahan
                                    </span>
                                    <h3 className="text-base font-bold">
                                        {selectedResident.nama}
                                    </h3>
                                </div>
                                {selectedTargetRoom.gedung_id !==
                                    selectedResident.current_gedung_id && (
                                    <Badge color="yellow">
                                        Pindah Lintas Gedung
                                    </Badge>
                                )}
                            </div>

                            {/* Origin -> Destination Banner */}
                            <div className="bg-base-200/60 border-base-300 grid items-center gap-3 rounded-xl border p-3.5 sm:grid-cols-11">
                                <div className="sm:col-span-5">
                                    <p className="text-muted text-[11px] uppercase">
                                        {unitTitle} Asal
                                    </p>
                                    <p className="text-sm font-bold">
                                        {selectedResident.current_gedung_nama} ·{' '}
                                        {unitTitle}{' '}
                                        {selectedResident.current_room_nomor}
                                    </p>
                                    <p className="text-muted text-xs capitalize">
                                        {(
                                            selectedResident.current_room_type ??
                                            'Standar'
                                        ).replaceAll('_', ' ')}{' '}
                                        ·{' '}
                                        {BASIS_LABEL[
                                            selectedResident.billing_basis
                                        ] ?? selectedResident.billing_basis}
                                    </p>
                                </div>
                                <div className="flex justify-center sm:col-span-1">
                                    <ArrowRight className="text-primary size-5" />
                                </div>
                                <div className="sm:col-span-5">
                                    <p className="text-muted text-[11px] uppercase">
                                        {unitTitle} Tujuan
                                    </p>
                                    <p className="text-primary text-sm font-bold">
                                        {selectedTargetRoom.gedung_nama} ·{' '}
                                        {unitTitle}{' '}
                                        {selectedTargetRoom.nomor_kamar}
                                    </p>
                                    <p className="text-muted text-xs capitalize">
                                        {selectedTargetRoom.lantai_nama} ·{' '}
                                        {(
                                            selectedTargetRoom.tipe_kamar ??
                                            'Standar'
                                        ).replaceAll('_', ' ')}
                                    </p>
                                </div>
                            </div>

                            {/* Live Upgrade/Downgrade Financial Adjustment Card */}
                            {billingPreview && (
                                <div className="border-base-300 bg-base-100 grid grid-cols-2 gap-3 rounded-xl border p-3.5 text-xs sm:grid-cols-4">
                                    <div>
                                        <span className="text-muted block text-[11px]">
                                            Tagihan Sebelumnya
                                        </span>
                                        <strong className="text-sm">
                                            {formatRupiah(
                                                billingPreview.oldTotal,
                                            )}
                                        </strong>
                                    </div>
                                    <div>
                                        <span className="text-muted block text-[11px]">
                                            Sudah Dibayar
                                        </span>
                                        <strong className="text-success text-sm">
                                            {formatRupiah(billingPreview.paid)}
                                        </strong>
                                    </div>
                                    <div>
                                        <span className="text-muted block text-[11px]">
                                            Tarif {unitTitle} Baru
                                        </span>
                                        <strong className="text-sm">
                                            {billingPreview.hasPrice
                                                ? formatRupiah(
                                                      billingPreview.effectiveNew,
                                                  )
                                                : 'Isi manual'}
                                        </strong>
                                    </div>
                                    <div>
                                        {billingPreview.refundDue > 0 ? (
                                            <>
                                                <span className="text-success block text-[11px] font-semibold">
                                                    Estimasi Refund (Downgrade)
                                                </span>
                                                <strong className="text-success text-sm">
                                                    {formatRupiah(
                                                        billingPreview.refundDue,
                                                    )}
                                                </strong>
                                            </>
                                        ) : (
                                            <>
                                                <span className="text-muted block text-[11px]">
                                                    Sisa Harus Dibayar
                                                </span>
                                                <strong
                                                    className={`text-sm ${
                                                        billingPreview.additionalDue >
                                                        0
                                                            ? 'text-warning'
                                                            : ''
                                                    }`}
                                                >
                                                    {formatRupiah(
                                                        billingPreview.additionalDue,
                                                    )}
                                                </strong>
                                            </>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div className="grid gap-4 md:grid-cols-3">
                                <div className="space-y-1.5">
                                    <span className="block text-xs font-semibold">
                                        Kondisi {unitTitle} Lama
                                    </span>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                moveForm.setData(
                                                    'old_room_condition',
                                                    'ready',
                                                )
                                            }
                                            className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                                                moveForm.data
                                                    .old_room_condition ===
                                                'ready'
                                                    ? 'border-success bg-success/10 text-success'
                                                    : 'border-base-300'
                                            }`}
                                        >
                                            <CheckCircle2 className="size-3.5 shrink-0" />
                                            Siap Dihuni
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                moveForm.setData(
                                                    'old_room_condition',
                                                    'damaged',
                                                )
                                            }
                                            className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                                                moveForm.data
                                                    .old_room_condition ===
                                                'damaged'
                                                    ? 'border-warning bg-warning/15 text-warning-content'
                                                    : 'border-base-300'
                                            }`}
                                        >
                                            <Wrench className="size-3.5 shrink-0" />
                                            Maintenance
                                        </button>
                                    </div>
                                </div>

                                <FormField
                                    label="Nominal Tagihan Khusus (opsional)"
                                    error={moveForm.errors.custom_total}
                                    hint="Kosongkan untuk pakai tarif otomatis."
                                >
                                    <input
                                        type="number"
                                        min={0}
                                        step={1000}
                                        className={inputClass}
                                        placeholder={
                                            billingPreview &&
                                            billingPreview.estimatedNew > 0
                                                ? `Otomatis: ${Math.round(billingPreview.estimatedNew)}`
                                                : 'Contoh: 3000000'
                                        }
                                        value={moveForm.data.custom_total}
                                        onChange={(e) =>
                                            moveForm.setData(
                                                'custom_total',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>

                                <FormField
                                    label="Alasan Pemindahan (opsional)"
                                    error={moveForm.errors.reason}
                                >
                                    <input
                                        type="text"
                                        className={inputClass}
                                        placeholder={`Contoh: Upgrade tipe / pindah gedung`}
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

                            <div className="flex justify-end gap-2 pt-1">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={moveForm.processing}
                                    onClick={() => moveForm.reset()}
                                >
                                    Reset Pilihan
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={
                                        moveForm.processing ||
                                        !moveForm.data.placement_id ||
                                        !moveForm.data.target_kamar_id
                                    }
                                    className="gap-1.5"
                                >
                                    <ArrowLeftRight className="size-4" />
                                    {moveForm.processing
                                        ? 'Memindahkan...'
                                        : `Konfirmasi Pindah ${unitTitle}`}
                                </Button>
                            </div>
                        </Card>
                    )}
                </form>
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
