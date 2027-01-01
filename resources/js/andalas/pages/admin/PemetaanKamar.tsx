import { useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    Building2,
    Calendar,
    CheckCircle2,
    DoorOpen,
    Layers,
    Search,
    Sparkles,
    Users,
    Wrench,
} from 'lucide-react';
import { show as buildingShow } from '@/routes/andalas/gedung';
import { show as floorShow } from '@/routes/andalas/lantai';
import { PageHeader, Card, inputClass } from '../../components/ui';
import {
    RoomGridMap,
    RoomQuickActionModal,
    type RoomGridItem,
} from '../../components/organisms/RoomGridMap';
import GoRoomMonitoring from '../go/GoRoomMonitoring';

type Gedung = {
    id: string;
    kode_gedung: string;
    nama_gedung: string;
    lantai?: Array<{
        id: string;
        nomor_lantai: number;
        nama_lantai: string;
        kamar?: RoomGridItem[];
    }>;
};

type PeriodMapMeta = {
    id: string;
    nama_periode: string;
    angkatan_maba?: number | string | null;
    tanggal_mulai?: string | null;
    tanggal_selesai?: string | null;
};

type QuickFilter =
    | 'all'
    | 'kosong'
    | 'terisi_sebagian'
    | 'penuh'
    | 'kotor'
    | 'maintenance'
    | 'checkout'
    | 'damage';

const ALL_FLOORS_KEY = '__all__';

export default function PemetaanKamar({
    gedung = [],
    upcoming_gedung = null,
    period_maps = null,
    can_update_room_status = false,
    role,
}: {
    gedung?: Gedung[];
    upcoming_gedung?: Gedung[] | null;
    period_maps?: {
        current?: PeriodMapMeta | null;
        upcoming?: PeriodMapMeta | null;
    } | null;
    can_update_room_status?: boolean;
    role?: string;
}) {
    const hasUpcomingMap = Boolean(
        period_maps?.upcoming && Array.isArray(upcoming_gedung),
    );
    const [periodSide, setPeriodSide] = useState<'current' | 'upcoming'>(
        'current',
    );
    const effectiveSide = hasUpcomingMap ? periodSide : 'current';
    const activeGedungList = useMemo(
        () =>
            effectiveSide === 'upcoming' && upcoming_gedung
                ? upcoming_gedung
                : gedung,
        [effectiveSide, gedung, upcoming_gedung],
    );

    const [selectedGedung, setSelectedGedung] = useState(
        activeGedungList[0]?.id ?? '',
    );
    const [selectedLantai, setSelectedLantai] = useState(
        activeGedungList[0]?.lantai?.[0]?.id ?? ALL_FLOORS_KEY,
    );
    const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
    const [roomQuery, setRoomQuery] = useState('');
    const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);

    useEffect(() => {
        if (
            activeGedungList.length > 0 &&
            (!selectedGedung ||
                !activeGedungList.some((g) => g.id === selectedGedung))
        ) {
            setSelectedGedung(activeGedungList[0].id);
            setSelectedLantai(
                activeGedungList[0].lantai?.[0]?.id ?? ALL_FLOORS_KEY,
            );
        }
    }, [activeGedungList, selectedGedung]);

    const activeBuilding = useMemo(
        () =>
            activeGedungList.find((g) => g.id === selectedGedung) ??
            activeGedungList[0],
        [activeGedungList, selectedGedung],
    );

    const lantaiForGedung = useMemo(
        () => activeBuilding?.lantai ?? [],
        [activeBuilding],
    );

    const isAllFloors = selectedLantai === ALL_FLOORS_KEY;

    const totalBuildingRooms = useMemo(
        () =>
            lantaiForGedung.reduce(
                (sum, floor) => sum + (floor.kamar?.length ?? 0),
                0,
            ),
        [lantaiForGedung],
    );

    const floorRooms = useMemo(() => {
        if (isAllFloors) {
            return lantaiForGedung.flatMap((l) =>
                (l.kamar ?? []).map((k) => ({
                    ...k,
                    okupansi: k.penempatan_kamar?.length ?? 0,
                    _floorId: l.id,
                    _floorName: l.nama_lantai ?? `Lantai ${l.nomor_lantai}`,
                })),
            );
        }
        const lantai =
            lantaiForGedung.find((l) => l.id === selectedLantai) ??
            lantaiForGedung[0];
        return (lantai?.kamar ?? []).map((k) => ({
            ...k,
            okupansi: k.penempatan_kamar?.length ?? 0,
            _floorId: lantai?.id ?? '',
            _floorName:
                lantai?.nama_lantai ?? `Lantai ${lantai?.nomor_lantai ?? ''}`,
        }));
    }, [isAllFloors, lantaiForGedung, selectedLantai]);

    const activeRoom = useMemo(
        () => floorRooms.find((r) => r.id === selectedRoomId) ?? null,
        [floorRooms, selectedRoomId],
    );

    const stats = useMemo(() => {
        const kosong = floorRooms.filter((k) => k.status === 'kosong').length;
        const sebagian = floorRooms.filter(
            (k) => k.status === 'terisi_sebagian',
        ).length;
        const penuh = floorRooms.filter((k) => k.status === 'penuh').length;
        const kotor = floorRooms.filter((k) => k.status === 'kotor').length;
        const maintenance = floorRooms.filter(
            (k) => k.status === 'maintenance',
        ).length;
        const checkout = floorRooms.filter(
            (k) =>
                k.needs_go_inspection || (k.pending_checkout_count ?? 0) > 0,
        ).length;
        const damage = floorRooms.filter(
            (k) => (k.open_damage_count ?? 0) > 0,
        ).length;
        const totalBeds = floorRooms.reduce(
            (sum, k) => sum + (k.kapasitas || 0),
            0,
        );
        const occupiedBeds = floorRooms.reduce(
            (sum, k) => sum + (k.okupansi ?? 0),
            0,
        );
        const occupancyPct =
            totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

        return {
            kosong,
            sebagian,
            penuh,
            kotor,
            maintenance,
            checkout,
            damage,
            totalBeds,
            occupiedBeds,
            occupancyPct,
        };
    }, [floorRooms]);

    const filteredKamar = useMemo(() => {
        const query = roomQuery.trim().toLowerCase();
        return floorRooms.filter((k) => {
            if (
                query !== '' &&
                !k.nomor_kamar.toLowerCase().includes(query) &&
                !(k.tipe_kamar ?? '').toLowerCase().includes(query)
            ) {
                return false;
            }
            if (quickFilter === 'checkout') {
                return (
                    Boolean(k.needs_go_inspection) ||
                    (k.pending_checkout_count ?? 0) > 0
                );
            }
            if (quickFilter === 'damage') {
                return (k.open_damage_count ?? 0) > 0;
            }
            if (
                quickFilter === 'kosong' ||
                quickFilter === 'terisi_sebagian' ||
                quickFilter === 'penuh' ||
                quickFilter === 'kotor' ||
                quickFilter === 'maintenance'
            ) {
                return k.status === quickFilter;
            }
            return true;
        });
    }, [floorRooms, quickFilter, roomQuery]);

    const groupedByFloor = useMemo(() => {
        if (!isAllFloors) {
            return [];
        }
        return lantaiForGedung
            .map((floor) => ({
                id: floor.id,
                label: floor.nama_lantai ?? `Lantai ${floor.nomor_lantai}`,
                rooms: filteredKamar.filter((r) => r._floorId === floor.id),
            }))
            .filter((group) => group.rooms.length > 0);
    }, [isAllFloors, lantaiForGedung, filteredKamar]);

    function toggleStatusFilter(target: QuickFilter) {
        setQuickFilter((current) => (current === target ? 'all' : target));
    }

    const isAsnBuilding =
        activeBuilding?.kode_gedung?.toUpperCase() === 'ASN';
    const unitTitle = isAsnBuilding ? 'Unit' : 'Kamar';
    const unitLower = isAsnBuilding ? 'unit' : 'kamar';

    const pageHeading =
        role === 'fasilitator'
            ? isAsnBuilding
                ? 'Monitoring Unit'
                : 'Monitoring Kamar'
            : 'Pemetaan Kamar';

    if (role === 'go') {
        return <GoRoomMonitoring gedung={gedung} />;
    }

    return (
        <div className="space-y-5">
            <PageHeader
                title={pageHeading}
                subtitle={
                    can_update_room_status
                        ? `Pantau okupansi tiap ${unitLower} dan klik kartu ${unitLower} untuk melihat penghuni atau mengubah status perbaikan (maintenance).`
                        : `Visualisasi status dan okupansi ${unitLower} per gedung dan lantai.`
                }
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        {selectedGedung && (
                            <Link
                                className="btn btn-outline btn-sm gap-1.5"
                                href={buildingShow.url(selectedGedung)}
                            >
                                <Building2 className="size-4" />
                                Detail Gedung
                            </Link>
                        )}
                        {selectedLantai && !isAllFloors && (
                            <Link
                                className="btn btn-outline btn-sm gap-1.5"
                                href={floorShow.url(selectedLantai)}
                            >
                                <Layers className="size-4" />
                                Detail Lantai
                            </Link>
                        )}
                    </div>
                }
            />

            {hasUpcomingMap && (
                <Card className="space-y-3 p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                            <Calendar className="text-primary size-4" />
                            <span>Pilih Tahun Ajaran Pemetaan {unitTitle}</span>
                        </div>
                        <div
                            role="tablist"
                            aria-label="Pilih pemetaan kamar berdasarkan tahun ajaran"
                            className="bg-base-200 grid grid-cols-1 gap-1.5 rounded-xl p-1 sm:inline-grid sm:grid-cols-2"
                        >
                            <button
                                type="button"
                                role="tab"
                                aria-selected={effectiveSide === 'current'}
                                onClick={() => {
                                    setPeriodSide('current');
                                    setSelectedRoomId(null);
                                    setQuickFilter('all');
                                }}
                                className={`rounded-lg px-3.5 py-2 text-left text-xs font-semibold transition sm:text-center ${
                                    effectiveSide === 'current'
                                        ? 'bg-base-100 text-primary shadow-xs'
                                        : 'text-base-content/70 hover:text-base-content'
                                }`}
                            >
                                Pemetaan {unitTitle} Tahun Ajaran Sekarang
                                {period_maps?.current?.nama_periode
                                    ? ` (${period_maps.current.nama_periode})`
                                    : ''}
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={effectiveSide === 'upcoming'}
                                onClick={() => {
                                    setPeriodSide('upcoming');
                                    setSelectedRoomId(null);
                                    setQuickFilter('all');
                                }}
                                className={`rounded-lg px-3.5 py-2 text-left text-xs font-semibold transition sm:text-center ${
                                    effectiveSide === 'upcoming'
                                        ? 'bg-primary text-primary-content shadow-xs'
                                        : 'text-base-content/70 hover:text-base-content'
                                }`}
                            >
                                Pemetaan {unitTitle} Tahun Ajaran Baru
                                {period_maps?.upcoming?.nama_periode
                                    ? ` (${period_maps.upcoming.nama_periode})`
                                    : ''}
                            </button>
                        </div>
                    </div>
                    {effectiveSide === 'upcoming' ? (
                        <p className="border-primary/25 bg-primary/5 text-base-content/80 rounded-xl border px-3.5 py-2.5 text-xs">
                            Menampilkan ketersediaan {unitLower} untuk{' '}
                            <strong>
                                Tahun Ajaran Baru{' '}
                                {period_maps?.upcoming?.nama_periode}
                            </strong>{' '}
                            (mulai 1 Juli). Seluruh slot Mahasiswa Binaan tahun
                            ajaran berjalan dianggap kosong, sedangkan penghuni
                            Mahasiswa Hunian tetap tercatat. Pemetaan ini
                            otomatis menjadi pemetaan tahun ajaran sekarang saat
                            memasuki 1 Juli.
                        </p>
                    ) : (
                        <p className="text-base-content/65 text-xs">
                            Menampilkan penghuni aktif pada{' '}
                            <strong>
                                Tahun Ajaran Sekarang{' '}
                                {period_maps?.current?.nama_periode}
                            </strong>
                            . Pendaftaran Tahun Ajaran Baru{' '}
                            <strong>
                                {period_maps?.upcoming?.nama_periode}
                            </strong>{' '}
                            sedang dibuka dan dapat dipantau pada tab{' '}
                            <strong>Pemetaan {unitTitle} Tahun Ajaran Baru</strong>
                            .
                        </p>
                    )}
                </Card>
            )}

            {/* Building & Floor Selector Bar */}
            <Card className="space-y-4 p-4 md:p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-3">
                        <label className="text-base-content/70 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
                            <Building2 className="text-primary size-4" />
                            Gedung
                        </label>
                        <select
                            className={`${inputClass} w-auto min-w-[220px] font-medium`}
                            value={selectedGedung}
                            onChange={(e) => {
                                setSelectedGedung(e.target.value);
                                const first = activeGedungList.find(
                                    (g) => g.id === e.target.value,
                                )?.lantai?.[0];
                                setSelectedLantai(first?.id ?? ALL_FLOORS_KEY);
                                setQuickFilter('all');
                            }}
                        >
                            {activeGedungList.map((g) => (
                                <option key={g.id} value={g.id}>
                                    {g.nama_gedung}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="text-right text-xs">
                            <p className="text-base-content/60">
                                {isAllFloors
                                    ? 'Okupansi Seluruh Lantai'
                                    : 'Okupansi Lantai Ini'}
                            </p>
                            <p className="font-semibold">
                                {stats.occupiedBeds}/{stats.totalBeds}{' '}
                                {isAsnBuilding ? 'unit' : 'tempat'} (
                                {stats.occupancyPct}%)
                            </p>
                        </div>
                        <div className="bg-base-300 h-2 w-24 overflow-hidden rounded-full">
                            <div
                                className="bg-primary h-full rounded-full transition-all"
                                style={{ width: `${stats.occupancyPct}%` }}
                            />
                        </div>
                    </div>
                </div>

                {/* Floor Pills (with Semua Lantai option) */}
                {lantaiForGedung.length > 0 && (
                    <div className="border-base-200 flex flex-wrap items-center gap-2 border-t pt-3">
                        <span className="text-base-content/60 mr-1 text-xs font-medium">
                            Lantai:
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedLantai(ALL_FLOORS_KEY);
                                setQuickFilter('all');
                            }}
                            className={`btn btn-xs rounded-full px-3 ${
                                isAllFloors
                                    ? 'btn-primary'
                                    : 'btn-ghost border-base-300 border'
                            }`}
                        >
                            Semua Lantai
                            <span className="opacity-70">
                                ({totalBuildingRooms})
                            </span>
                        </button>
                        {lantaiForGedung.map((l) => {
                            const active =
                                !isAllFloors &&
                                (selectedLantai || lantaiForGedung[0]?.id) ===
                                    l.id;
                            return (
                                <button
                                    key={l.id}
                                    type="button"
                                    onClick={() => {
                                        setSelectedLantai(l.id);
                                        setQuickFilter('all');
                                    }}
                                    className={`btn btn-xs rounded-full px-3 ${
                                        active
                                            ? 'btn-primary'
                                            : 'btn-ghost border-base-300 border'
                                    }`}
                                >
                                    {l.nama_lantai ?? `Lantai ${l.nomor_lantai}`}
                                    <span className="opacity-70">
                                        ({l.kamar?.length ?? 0})
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}
            </Card>

            {/* Interactive KPI Status Strip */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <button
                    type="button"
                    onClick={() => toggleStatusFilter('kosong')}
                    className={`bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 text-left shadow-xs transition-all hover:shadow-sm ${
                        quickFilter === 'kosong'
                            ? 'border-success ring-success/20 ring-2'
                            : 'border-base-300'
                    }`}
                >
                    <div className="bg-success/15 text-success flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <DoorOpen className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Kosong
                        </p>
                        <p className="text-success text-2xl font-bold">
                            {stats.kosong}
                        </p>
                    </div>
                </button>
                <button
                    type="button"
                    onClick={() => toggleStatusFilter('terisi_sebagian')}
                    className={`bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 text-left shadow-xs transition-all hover:shadow-sm ${
                        quickFilter === 'terisi_sebagian'
                            ? 'border-warning ring-warning/20 ring-2'
                            : 'border-base-300'
                    }`}
                >
                    <div className="bg-warning/15 text-warning flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <Users className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Terisi Sebagian
                        </p>
                        <p className="text-warning text-2xl font-bold">
                            {stats.sebagian}
                        </p>
                    </div>
                </button>
                <button
                    type="button"
                    onClick={() => toggleStatusFilter('penuh')}
                    className={`bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 text-left shadow-xs transition-all hover:shadow-sm ${
                        quickFilter === 'penuh'
                            ? 'border-error ring-error/20 ring-2'
                            : 'border-base-300'
                    }`}
                >
                    <div className="bg-error/15 text-error flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <CheckCircle2 className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Penuh
                        </p>
                        <p className="text-error text-2xl font-bold">
                            {stats.penuh}
                        </p>
                    </div>
                </button>
                <button
                    type="button"
                    onClick={() => toggleStatusFilter('kotor')}
                    className={`bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 text-left shadow-xs transition-all hover:shadow-sm ${
                        quickFilter === 'kotor'
                            ? 'border-orange-500 ring-2 ring-orange-500/20'
                            : 'border-base-300'
                    }`}
                >
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-600">
                        <Sparkles className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Kotor
                        </p>
                        <p className="text-2xl font-bold text-orange-600">
                            {stats.kotor}
                        </p>
                    </div>
                </button>
                <button
                    type="button"
                    onClick={() => toggleStatusFilter('maintenance')}
                    className={`bg-base-100 flex items-center gap-3.5 rounded-2xl border p-4 text-left shadow-xs transition-all hover:shadow-sm ${
                        quickFilter === 'maintenance'
                            ? 'border-neutral ring-neutral/20 ring-2'
                            : 'border-base-300'
                    }`}
                >
                    <div className="bg-base-200 text-base-content/70 flex size-11 shrink-0 items-center justify-center rounded-xl">
                        <Wrench className="size-5" />
                    </div>
                    <div>
                        <p className="text-base-content/60 text-xs font-medium uppercase">
                            Maintenance
                        </p>
                        <p className="text-base-content text-2xl font-bold">
                            {stats.maintenance}
                        </p>
                    </div>
                </button>
            </div>

            {/* Room Grid Card */}
            <Card className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                            type="button"
                            onClick={() => setQuickFilter('all')}
                            className={`btn btn-xs rounded-full ${
                                quickFilter === 'all'
                                    ? 'btn-primary'
                                    : 'btn-outline'
                            }`}
                        >
                            Semua ({floorRooms.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setQuickFilter('checkout')}
                            className={`btn btn-xs rounded-full ${
                                quickFilter === 'checkout'
                                    ? 'btn-warning'
                                    : 'btn-outline'
                            }`}
                        >
                            {isAsnBuilding
                                ? `Pengajuan Checkout (${stats.checkout})`
                                : `Perlu Cek GO / Checkout (${stats.checkout})`}
                        </button>
                        <button
                            type="button"
                            onClick={() => setQuickFilter('damage')}
                            className={`btn btn-xs rounded-full ${
                                quickFilter === 'damage'
                                    ? 'btn-error'
                                    : 'btn-outline'
                            }`}
                        >
                            Ada Kerusakan Aktif ({stats.damage})
                        </button>
                    </div>

                    <div className="relative w-full sm:w-56">
                        <Search className="text-base-content/45 pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
                        <input
                            type="search"
                            value={roomQuery}
                            onChange={(e) => setRoomQuery(e.target.value)}
                            placeholder={`Cari nomor ${unitLower}...`}
                            className="input input-bordered input-sm w-full pl-8"
                        />
                    </div>
                </div>

                {isAllFloors ? (
                    groupedByFloor.length === 0 ? (
                        <RoomGridMap
                            rooms={[]}
                            isAsnBuilding={isAsnBuilding}
                            onSelect={(room) => setSelectedRoomId(room.id)}
                        />
                    ) : (
                        <div className="space-y-6">
                            {groupedByFloor.map((group) => (
                                <div key={group.id} className="space-y-2.5">
                                    <div className="border-base-200 flex items-center justify-between border-b pb-1.5">
                                        <div className="flex items-center gap-2">
                                            <Layers className="text-primary size-4" />
                                            <h3 className="text-sm font-bold">
                                                {group.label}
                                            </h3>
                                        </div>
                                        <span className="text-base-content/60 text-xs font-medium">
                                            {group.rooms.length} {unitLower}
                                        </span>
                                    </div>
                                    <RoomGridMap
                                        rooms={group.rooms}
                                        isAsnBuilding={isAsnBuilding}
                                        onSelect={(room) =>
                                            setSelectedRoomId(room.id)
                                        }
                                    />
                                </div>
                            ))}
                        </div>
                    )
                ) : (
                    <RoomGridMap
                        rooms={filteredKamar}
                        isAsnBuilding={isAsnBuilding}
                        onSelect={(room) => setSelectedRoomId(room.id)}
                    />
                )}
            </Card>

            <RoomQuickActionModal
                room={activeRoom}
                canUpdateStatus={can_update_room_status}
                isAsnBuilding={isAsnBuilding}
                onClose={() => setSelectedRoomId(null)}
            />
        </div>
    );
}
