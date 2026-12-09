import {
    BedDouble,
    Building2,
    Check,
    Eye,
    Plus,
    Search,
    Sparkles,
    Users,
    X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatRupiah } from '../lib/format';
import { Modal, inputClass, selectClass } from './ui';
import type { PublicBookingRoom } from './PublicStayBookingSection';

const UNIT_SHORT_LABELS: Record<string, string> = {
    day: 'hari',
    week: 'minggu',
    two_weeks: '2 minggu',
    month: 'bulan',
    quarter: '3 bulan',
    semester: '6 bulan',
    year: 'tahun',
};

const UNIT_FULL_LABELS: Record<string, string> = {
    day: 'Per Hari',
    week: 'Per Minggu',
    two_weeks: 'Per 2 Minggu',
    month: 'Per Bulan',
    quarter: 'Per 3 Bulan',
    semester: 'Per 6 Bulan',
    year: 'Per Tahun',
};

const GENDER_LABELS: Record<string, string> = {
    laki_laki: 'Putra',
    perempuan: 'Putri',
    campur: 'Campur',
};

function primaryPriceForRoom(
    room: PublicBookingRoom,
    preferredUnit: string,
): { unit: string; price: number } {
    if (Number(room.rates[preferredUnit] ?? 0) > 0) {
        return { unit: preferredUnit, price: Number(room.rates[preferredUnit]) };
    }
    const order = ['day', 'month', 'semester', 'year', ...Object.keys(room.rates)];
    for (const unit of order) {
        const val = Number(room.rates[unit] ?? 0);
        if (val > 0) {
            return { unit, price: val };
        }
    }
    return { unit: preferredUnit, price: 0 };
}

export function PublicStayRoomPicker({
    rooms,
    selectedRoomIds,
    onToggleRoom,
    onClearAll,
    rateUnit = 'day',
    error,
}: {
    rooms: PublicBookingRoom[];
    selectedRoomIds: string[];
    onToggleRoom: (roomId: string) => void;
    onClearAll?: () => void;
    rateUnit?: string;
    error?: string;
}) {
    const [search, setSearch] = useState('');
    const [buildingFilter, setBuildingFilter] = useState('all');
    const [typeFilter, setTypeFilter] = useState('all');
    const [sortBy, setSortBy] = useState<'cheapest' | 'room' | 'capacity'>(
        'cheapest',
    );
    const [detailRoom, setDetailRoom] = useState<PublicBookingRoom | null>(null);
    const [activePhotoIndex, setActivePhotoIndex] = useState(0);

    const buildingOptions = useMemo(() => {
        const map = new Map<string, string>();
        for (const room of rooms) {
            map.set(room.building_id, room.building_name);
        }
        return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
    }, [rooms]);

    const typeOptions = useMemo(() => {
        const map = new Map<string, string>();
        for (const room of rooms) {
            map.set(
                room.tipe_kamar,
                room.type_name || room.tipe_kamar.replace(/_/g, ' '),
            );
        }
        return Array.from(map.entries()).map(([code, name]) => ({
            code,
            name,
        }));
    }, [rooms]);

    const selectedRooms = useMemo(
        () =>
            selectedRoomIds
                .map((id) => rooms.find((room) => room.id === id))
                .filter((room): room is PublicBookingRoom => Boolean(room)),
        [rooms, selectedRoomIds],
    );

    const filteredRooms = useMemo(() => {
        const q = search.trim().toLowerCase();
        const list = rooms.filter((room) => {
            if (
                buildingFilter !== 'all' &&
                room.building_id !== buildingFilter
            ) {
                return false;
            }
            if (typeFilter !== 'all' && room.tipe_kamar !== typeFilter) {
                return false;
            }
            if (q) {
                const haystack = [
                    room.nomor_kamar,
                    room.building_name,
                    room.building_code,
                    room.floor_name,
                    room.type_name ?? room.tipe_kamar,
                    ...(room.facilities ?? []),
                ]
                    .join(' ')
                    .toLowerCase();
                if (!haystack.includes(q)) {
                    return false;
                }
            }
            return true;
        });

        return [...list].sort((a, b) => {
            if (sortBy === 'cheapest') {
                const pa = primaryPriceForRoom(a, rateUnit).price;
                const pb = primaryPriceForRoom(b, rateUnit).price;
                if (pa !== pb) return pa - pb;
            }
            if (sortBy === 'capacity') {
                if (b.kapasitas !== a.kapasitas) {
                    return b.kapasitas - a.kapasitas;
                }
            }
            const bCmp = a.building_name.localeCompare(b.building_name);
            if (bCmp !== 0) return bCmp;
            return a.nomor_kamar.localeCompare(b.nomor_kamar, undefined, {
                numeric: true,
            });
        });
    }, [rooms, buildingFilter, typeFilter, search, sortBy, rateUnit]);

    const openDetail = (room: PublicBookingRoom) => {
        setActivePhotoIndex(0);
        setDetailRoom(room);
    };

    const detailPhotos = detailRoom
        ? detailRoom.photos && detailRoom.photos.length > 0
            ? detailRoom.photos
            : detailRoom.foto
              ? [detailRoom.foto]
              : []
        : [];

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="text-sm font-semibold">
                        Pilih Kamar Kosong ({filteredRooms.length} tersedia)
                    </p>
                    <p className="text-muted text-xs">
                        Hanya menampilkan kamar yang benar-benar kosong tanpa
                        penghuni. Anda dapat memilih lebih dari satu kamar
                        sekaligus.
                    </p>
                </div>
                {selectedRooms.length > 0 && (
                    <span className="badge badge-primary badge-md gap-1 font-semibold">
                        <Check className="size-3.5" aria-hidden="true" />
                        {selectedRooms.length} kamar dipilih
                    </span>
                )}
            </div>

            {error && (
                <p role="alert" className="alert alert-error py-2 text-xs">
                    {error}
                </p>
            )}

            {/* Selected Rooms Tray */}
            {selectedRooms.length > 0 && (
                <div className="border-primary/30 bg-primary/5 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-primary text-xs font-semibold">
                            Kamar Dipilih:
                        </span>
                        {selectedRooms.map((room) => (
                            <span
                                key={room.id}
                                className="badge badge-primary badge-outline bg-base-100 gap-1.5 py-3 text-xs font-medium"
                            >
                                <span>
                                    {room.building_name} · Kamar{' '}
                                    {room.nomor_kamar}
                                </span>
                                <button
                                    type="button"
                                    aria-label={`Hapus pilihan kamar ${room.nomor_kamar}`}
                                    onClick={() => onToggleRoom(room.id)}
                                    className="hover:text-error"
                                >
                                    <X className="size-3" />
                                </button>
                            </span>
                        ))}
                    </div>
                    {onClearAll && selectedRooms.length > 1 && (
                        <button
                            type="button"
                            className="btn btn-ghost btn-xs text-error"
                            onClick={onClearAll}
                        >
                            Hapus Semua
                        </button>
                    )}
                </div>
            )}

            {/* Filters */}
            <div className="bg-base-200/40 border-base-300 grid gap-2 rounded-xl border p-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative">
                    <Search
                        className="text-base-content/45 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                        aria-hidden="true"
                    />
                    <input
                        type="search"
                        aria-label="Cari kamar kosong"
                        className={`${inputClass} pl-9`}
                        placeholder="Cari kamar, gedung, fasilitas…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
                <select
                    aria-label="Filter gedung"
                    className={selectClass}
                    value={buildingFilter}
                    onChange={(e) => setBuildingFilter(e.target.value)}
                >
                    <option value="all">Semua Gedung</option>
                    {buildingOptions.map((b) => (
                        <option key={b.id} value={b.id}>
                            {b.name}
                        </option>
                    ))}
                </select>
                <select
                    aria-label="Filter tipe kamar"
                    className={selectClass}
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                >
                    <option value="all">Semua Tipe Kamar</option>
                    {typeOptions.map((t) => (
                        <option key={t.code} value={t.code}>
                            {t.name}
                        </option>
                    ))}
                </select>
                <select
                    aria-label="Urutkan kamar"
                    className={selectClass}
                    value={sortBy}
                    onChange={(e) =>
                        setSortBy(
                            e.target.value as 'cheapest' | 'room' | 'capacity',
                        )
                    }
                >
                    <option value="cheapest">Urutkan: Termurah</option>
                    <option value="room">Urutkan: Nomor Kamar</option>
                    <option value="capacity">Urutkan: Kapasitas</option>
                </select>
            </div>

            {filteredRooms.length === 0 ? (
                <div className="border-base-300 bg-base-200/30 rounded-xl border border-dashed p-8 text-center text-sm">
                    <BedDouble
                        className="text-base-content/35 mx-auto size-8"
                        aria-hidden="true"
                    />
                    <p className="mt-2 font-semibold">
                        Tidak ada kamar kosong yang cocok dengan filter
                    </p>
                    <p className="text-muted mt-1 text-xs">
                        Coba ubah kata kunci pencarian, pilihan gedung, atau
                        jenis kelamin penghuni.
                    </p>
                </div>
            ) : (
                <div className="grid max-h-[34rem] gap-4 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredRooms.map((room) => {
                        const isSelected = selectedRoomIds.includes(room.id);
                        const coverPhoto = room.foto || room.photos?.[0] || null;
                        const { unit: priceUnit, price } = primaryPriceForRoom(
                            room,
                            rateUnit,
                        );
                        const facilities = room.facilities ?? [];
                        const typeLabel =
                            room.type_name ||
                            room.tipe_kamar.replace(/_/g, ' ');

                        return (
                            <article
                                key={room.id}
                                className={`bg-base-100 flex flex-col overflow-hidden rounded-2xl border transition ${
                                    isSelected
                                        ? 'border-primary ring-primary/25 shadow-md ring-2'
                                        : 'border-base-300 hover:border-primary/50 hover:shadow-sm'
                                }`}
                            >
                                <div className="bg-base-200 relative aspect-[16/10] w-full overflow-hidden">
                                    {coverPhoto ? (
                                        <img
                                            src={coverPhoto}
                                            alt={`${room.building_name} Kamar ${room.nomor_kamar}`}
                                            className="h-full w-full object-cover"
                                            loading="lazy"
                                        />
                                    ) : (
                                        <div className="from-primary/15 via-base-200 to-base-300 flex h-full w-full flex-col items-center justify-center bg-gradient-to-br">
                                            <BedDouble
                                                className="text-primary/50 size-9"
                                                aria-hidden="true"
                                            />
                                            <span className="text-base-content/50 mt-1 text-[11px] font-medium">
                                                {room.building_name}
                                            </span>
                                        </div>
                                    )}
                                    <span className="badge badge-success badge-sm absolute top-2.5 left-2.5 gap-1 font-semibold shadow-xs">
                                        Kosong
                                    </span>
                                    <span className="badge badge-neutral badge-sm absolute top-2.5 right-2.5 bg-neutral/85 text-neutral-content">
                                        {GENDER_LABELS[room.gender] ??
                                            room.gender}
                                    </span>
                                    {isSelected && (
                                        <span className="bg-primary text-primary-content absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow">
                                            <Check className="size-3" />
                                            Dipilih
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                                    <div className="space-y-2">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <p className="text-muted flex items-center gap-1 text-xs">
                                                    <Building2
                                                        className="size-3.5 shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                    <span className="truncate">
                                                        {room.building_name} ·{' '}
                                                        {room.floor_name}
                                                    </span>
                                                </p>
                                                <h4 className="mt-0.5 text-base font-bold">
                                                    Kamar {room.nomor_kamar}
                                                </h4>
                                            </div>
                                            <span className="badge badge-outline badge-xs shrink-0 capitalize">
                                                {typeLabel}
                                            </span>
                                        </div>

                                        <p className="text-base-content/75 flex items-center gap-1.5 text-xs">
                                            <Users
                                                className="text-primary size-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>
                                                {room.capacity_unit ===
                                                'keluarga'
                                                    ? 'Maks. 1 Keluarga (Kamar Penuh)'
                                                    : `Kapasitas ${room.kapasitas} orang · Kosong Penuh`}
                                            </span>
                                        </p>

                                        {facilities.length > 0 && (
                                            <div className="flex flex-wrap gap-1 pt-0.5">
                                                {facilities
                                                    .slice(0, 3)
                                                    .map((item) => (
                                                        <span
                                                            key={item}
                                                            className="bg-base-200/80 text-base-content/80 rounded-md px-2 py-0.5 text-[11px]"
                                                        >
                                                            {item}
                                                        </span>
                                                    ))}
                                                {facilities.length > 3 && (
                                                    <span className="text-muted px-1 py-0.5 text-[11px]">
                                                        +{facilities.length - 3}{' '}
                                                        lainnya
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <div className="border-base-200 space-y-2.5 border-t pt-3">
                                        <div className="flex items-baseline justify-between gap-2">
                                            <span className="text-muted text-[11px]">
                                                Tarif
                                            </span>
                                            <div className="text-right">
                                                <span className="text-primary text-base font-bold">
                                                    {formatRupiah(price)}
                                                </span>
                                                <span className="text-muted text-xs">
                                                    /
                                                    {UNIT_SHORT_LABELS[
                                                        priceUnit
                                                    ] ?? priceUnit}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-sm flex-none gap-1 px-2.5"
                                                onClick={() => openDetail(room)}
                                            >
                                                <Eye className="size-3.5" />
                                                Detail
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    onToggleRoom(room.id)
                                                }
                                                className={`btn btn-sm flex-1 gap-1.5 ${
                                                    isSelected
                                                        ? 'btn-primary'
                                                        : 'btn-outline btn-primary'
                                                }`}
                                            >
                                                {isSelected ? (
                                                    <>
                                                        <Check className="size-3.5" />
                                                        Dipilih
                                                    </>
                                                ) : (
                                                    <>
                                                        <Plus className="size-3.5" />
                                                        Tambah Kamar
                                                    </>
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            {/* Room Detail Modal */}
            <Modal
                open={detailRoom !== null}
                onClose={() => setDetailRoom(null)}
                title={
                    detailRoom
                        ? `${detailRoom.building_name} · Kamar ${detailRoom.nomor_kamar}`
                        : 'Detail Kamar'
                }
                width="max-w-2xl"
            >
                {detailRoom && (
                    <div className="space-y-4">
                        <div className="bg-base-200 relative aspect-[16/9] overflow-hidden rounded-xl">
                            {detailPhotos.length > 0 ? (
                                <img
                                    src={
                                        detailPhotos[activePhotoIndex] ??
                                        detailPhotos[0]
                                    }
                                    alt={`Foto kamar ${detailRoom.nomor_kamar}`}
                                    className="h-full w-full object-cover"
                                />
                            ) : (
                                <div className="flex h-full w-full flex-col items-center justify-center">
                                    <BedDouble className="text-base-content/35 size-12" />
                                    <span className="text-muted mt-2 text-xs">
                                        Foto kamar belum diunggah
                                    </span>
                                </div>
                            )}
                        </div>

                        {detailPhotos.length > 1 && (
                            <div className="flex gap-2 overflow-x-auto pb-1">
                                {detailPhotos.map((src, idx) => (
                                    <button
                                        key={src + idx}
                                        type="button"
                                        onClick={() => setActivePhotoIndex(idx)}
                                        className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 ${
                                            activePhotoIndex === idx
                                                ? 'border-primary'
                                                : 'border-transparent opacity-70'
                                        }`}
                                    >
                                        <img
                                            src={src}
                                            alt=""
                                            className="h-full w-full object-cover"
                                        />
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="grid gap-3 text-sm sm:grid-cols-2">
                            <div className="bg-base-200/40 rounded-xl p-3">
                                <p className="text-muted text-xs">Lokasi</p>
                                <p className="font-semibold">
                                    {detailRoom.building_name} ·{' '}
                                    {detailRoom.floor_name}
                                </p>
                            </div>
                            <div className="bg-base-200/40 rounded-xl p-3">
                                <p className="text-muted text-xs">
                                    Tipe &amp; Peruntukan
                                </p>
                                <p className="font-semibold capitalize">
                                    {detailRoom.type_name ||
                                        detailRoom.tipe_kamar.replace(
                                            /_/g,
                                            ' ',
                                        )}{' '}
                                    ·{' '}
                                    {GENDER_LABELS[detailRoom.gender] ??
                                        detailRoom.gender}
                                </p>
                            </div>
                        </div>

                        {(detailRoom.facilities?.length ?? 0) > 0 && (
                            <div className="space-y-1.5">
                                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase">
                                    <Sparkles className="text-primary size-3.5" />
                                    Fasilitas Kamar
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                    {detailRoom.facilities?.map((item) => (
                                        <span
                                            key={item}
                                            className="badge badge-outline badge-sm"
                                        >
                                            {item}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <p className="text-xs font-semibold uppercase">
                                Pilihan Tarif Tersedia
                            </p>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {Object.entries(detailRoom.rates)
                                    .filter(([, amount]) => Number(amount) > 0)
                                    .map(([unit, amount]) => (
                                        <div
                                            key={unit}
                                            className="border-base-300 flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                                        >
                                            <span className="text-muted">
                                                {UNIT_FULL_LABELS[unit] ?? unit}
                                            </span>
                                            <span className="text-primary font-bold">
                                                {formatRupiah(Number(amount))}
                                            </span>
                                        </div>
                                    ))}
                            </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setDetailRoom(null)}
                            >
                                Tutup
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${
                                    selectedRoomIds.includes(detailRoom.id)
                                        ? 'btn-outline btn-error'
                                        : 'btn-primary'
                                }`}
                                onClick={() => {
                                    onToggleRoom(detailRoom.id);
                                    setDetailRoom(null);
                                }}
                            >
                                {selectedRoomIds.includes(detailRoom.id)
                                    ? 'Batalkan Pilihan Kamar'
                                    : 'Tambah Kamar Ini'}
                            </button>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
}
