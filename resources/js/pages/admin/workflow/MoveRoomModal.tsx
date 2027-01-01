import * as amendments from '@/actions/App/Http/Controllers/ResidenceAmendmentController';
import { Modal } from '@/andalas/components/ui';
import { formatRupiah } from '@/andalas/lib/format';
import {
    ArrowDownRight,
    ArrowLeftRight,
    ArrowRight,
    ArrowUpRight,
    Building2,
    Check,
    Info,
    Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    ActionForm,
    ConfirmCheckbox,
    Field,
    fieldInputClass,
} from './shared';
import { newReference, type Registration, type Room } from './types';

export default function MoveRoomModal({
    open,
    onClose,
    registration,
    rooms,
}: {
    open: boolean;
    onClose: () => void;
    registration: Registration;
    rooms: Room[];
}) {
    const [moveReference, setMoveReference] = useState(() => newReference());
    const [selectedBuildingId, setSelectedBuildingId] = useState('');
    const [selectedFloor, setSelectedFloor] = useState('');
    const [roomSearch, setRoomSearch] = useState('');
    const [selectedRoomId, setSelectedRoomId] = useState('');

    const currentRoomId = registration.reserved_room?.id ?? '';
    const currentBuildingId =
        registration.reserved_room?.lantai?.gedung?.id ?? '';
    const currentRoomLabel = registration.reserved_room
        ? `${registration.reserved_room.lantai.gedung.nama_gedung} · Kamar ${registration.reserved_room.nomor_kamar}`
        : 'Belum ada kamar';

    const oldTotal = Number(registration.tagihan?.total ?? 0);
    const alreadyPaid = Number(registration.tagihan?.total_dibayar ?? 0);

    const eligibleRooms = useMemo(
        () =>
            rooms.filter(
                (room) =>
                    room.id !== currentRoomId &&
                    (room.available_places === undefined ||
                        room.available_places > 0),
            ),
        [rooms, currentRoomId],
    );

    const availableBuildings = useMemo(() => {
        const map = new Map<
            string,
            { id: string; nama: string; count: number }
        >();
        for (const room of eligibleRooms) {
            const bid = room.lantai?.gedung?.id;
            if (!bid) {
                continue;
            }
            const existing = map.get(bid);
            if (existing) {
                existing.count += 1;
            } else {
                map.set(bid, {
                    id: bid,
                    nama: room.lantai.gedung.nama_gedung,
                    count: 1,
                });
            }
        }

        return Array.from(map.values()).sort((a, b) => {
            if (a.id === currentBuildingId) {
                return -1;
            }
            if (b.id === currentBuildingId) {
                return 1;
            }
            return a.nama.localeCompare(b.nama);
        });
    }, [eligibleRooms, currentBuildingId]);

    const effectiveBuildingId = useMemo(() => {
        if (
            selectedBuildingId &&
            availableBuildings.some((b) => b.id === selectedBuildingId)
        ) {
            return selectedBuildingId;
        }
        return availableBuildings[0]?.id ?? '';
    }, [selectedBuildingId, availableBuildings]);

    const roomsInBuilding = useMemo(
        () =>
            eligibleRooms.filter(
                (room) => room.lantai?.gedung?.id === effectiveBuildingId,
            ),
        [eligibleRooms, effectiveBuildingId],
    );

    const floorTabs = useMemo(() => {
        const map = new Map<string, number>();
        for (const room of roomsInBuilding) {
            const label =
                room.lantai?.nama_lantai ??
                (room.lantai?.nomor_lantai !== undefined
                    ? `Lantai ${room.lantai.nomor_lantai}`
                    : 'Lantai');
            if (!map.has(label)) {
                map.set(label, room.lantai?.nomor_lantai ?? 0);
            }
        }
        return Array.from(map.entries())
            .sort((a, b) => a[1] - b[1])
            .map(([label]) => label);
    }, [roomsInBuilding]);

    const visibleRooms = useMemo(() => {
        const q = roomSearch.trim().toLowerCase();
        return roomsInBuilding.filter((room) => {
            const floorLabel =
                room.lantai?.nama_lantai ??
                (room.lantai?.nomor_lantai !== undefined
                    ? `Lantai ${room.lantai.nomor_lantai}`
                    : 'Lantai');
            if (selectedFloor && floorLabel !== selectedFloor) {
                return false;
            }
            if (
                q &&
                !`${room.nomor_kamar} ${room.tipe_kamar ?? ''} ${floorLabel}`
                    .toLowerCase()
                    .includes(q)
            ) {
                return false;
            }
            return true;
        });
    }, [roomsInBuilding, selectedFloor, roomSearch]);

    const selectedRoom = useMemo(
        () => eligibleRooms.find((room) => room.id === selectedRoomId) ?? null,
        [eligibleRooms, selectedRoomId],
    );

    const billingPreview = useMemo(() => {
        if (!selectedRoom || !registration.tagihan) {
            return null;
        }
        const estimated =
            selectedRoom.estimated_total !== undefined &&
            selectedRoom.estimated_total !== null
                ? Number(selectedRoom.estimated_total)
                : null;
        if (estimated === null) {
            return null;
        }
        const delta = estimated - oldTotal;
        const additionalDue = Math.max(0, estimated - alreadyPaid);
        const refundDue = Math.max(0, alreadyPaid - estimated);

        return { estimated, delta, additionalDue, refundDue };
    }, [selectedRoom, registration.tagihan, oldTotal, alreadyPaid]);

    const handleClose = () => {
        setSelectedRoomId('');
        setSelectedFloor('');
        setRoomSearch('');
        onClose();
    };

    return (
        <Modal
            open={open}
            onClose={handleClose}
            title="Pindah Kamar"
            width="max-w-3xl"
        >
            <ActionForm
                onSuccess={() => {
                    setMoveReference(newReference());
                    setSelectedRoomId('');
                    setSelectedFloor('');
                    setRoomSearch('');
                    onClose();
                }}
                onCancel={handleClose}
                url={amendments.move.url(registration.id)}
                label="Konfirmasi mutasi dan serah kunci"
                disabled={!selectedRoomId}
                confirmTitle="Proses Mutasi Kamar?"
                confirmMessage={
                    selectedRoom
                        ? `Penghuni akan dipindahkan ke ${selectedRoom.lantai.gedung.nama_gedung} · Kamar ${selectedRoom.nomor_kamar} dan selisih tarif berlaku sesuai ketentuan kontrak.`
                        : 'Penghuni akan dipindahkan ke kamar tujuan dan selisih tarif berlaku sesuai ketentuan kontrak.'
                }
            >
                <input type="hidden" name="reference" value={moveReference} />
                <input type="hidden" name="room_id" value={selectedRoomId} />

                <div className="border-info/35 bg-info/10 flex items-start gap-2.5 rounded-xl border p-3 text-xs">
                    <Info className="text-info mt-0.5 size-4 shrink-0" />
                    <p className="text-base-content/85">
                        Pilih gedung dan kamar tujuan di bawah ini (mendukung{' '}
                        <strong>antar kamar</strong>,{' '}
                        <strong>lintas gedung</strong>,{' '}
                        <strong>upgrade</strong>, maupun{' '}
                        <strong>downgrade</strong>). Tarif kamar tujuan berlaku
                        untuk seluruh masa kontrak; komitmen sponsor tetap dan
                        selisih menjadi kewajiban pribadi.
                    </p>
                </div>

                {/* Current Resident / Room Strip */}
                <div className="border-base-300 bg-base-200/40 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs">
                    <div>
                        <span className="text-base-content/60 block text-[11px]">
                            Kamar saat ini
                        </span>
                        <span className="font-semibold">
                            {currentRoomLabel}
                        </span>
                    </div>
                    {registration.tagihan && (
                        <div className="flex flex-wrap items-center gap-3">
                            <div>
                                <span className="text-base-content/60 block text-[11px]">
                                    Tagihan saat ini
                                </span>
                                <span className="font-semibold">
                                    {formatRupiah(oldTotal)}
                                </span>
                            </div>
                            <div>
                                <span className="text-base-content/60 block text-[11px]">
                                    Sudah dibayar
                                </span>
                                <span className="text-success font-semibold">
                                    {formatRupiah(alreadyPaid)}
                                </span>
                            </div>
                        </div>
                    )}
                </div>

                {/* Visual Room Picker */}
                {eligibleRooms.length === 0 ? (
                    <div className="border-base-300 bg-base-200/30 rounded-xl border border-dashed p-6 text-center">
                        <p className="text-warning text-xs font-medium">
                            Tidak ada kamar tujuan yang tersedia pada
                            gedung/kategori ini.
                        </p>
                    </div>
                ) : (
                    <div className="border-base-300 space-y-3 rounded-xl border p-3.5">
                        {/* Building Pills */}
                        <div className="space-y-1.5">
                            <p className="text-base-content/60 text-[11px] font-semibold uppercase">
                                Gedung Tujuan (Bisa Lintas Gedung)
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {availableBuildings.map((b) => {
                                    const active = effectiveBuildingId === b.id;
                                    const isCross =
                                        currentBuildingId !== '' &&
                                        b.id !== currentBuildingId;
                                    return (
                                        <button
                                            key={b.id}
                                            type="button"
                                            onClick={() => {
                                                setSelectedBuildingId(b.id);
                                                setSelectedFloor('');
                                                setSelectedRoomId('');
                                            }}
                                            className={`btn btn-xs gap-1 rounded-full ${
                                                active
                                                    ? 'btn-primary'
                                                    : 'btn-outline'
                                            }`}
                                        >
                                            <Building2 className="size-3" />
                                            <span>{b.nama}</span>
                                            {isCross && (
                                                <span className="opacity-75">
                                                    · Lintas
                                                </span>
                                            )}
                                            <span className="opacity-75">
                                                ({b.count})
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Floor Pills + Search */}
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex flex-wrap gap-1">
                                <button
                                    type="button"
                                    onClick={() => setSelectedFloor('')}
                                    className={`btn btn-xs rounded-lg ${
                                        selectedFloor === ''
                                            ? 'btn-neutral'
                                            : 'btn-ghost'
                                    }`}
                                >
                                    Semua Lantai
                                </button>
                                {floorTabs.map((floorLabel) => (
                                    <button
                                        key={floorLabel}
                                        type="button"
                                        onClick={() =>
                                            setSelectedFloor(floorLabel)
                                        }
                                        className={`btn btn-xs rounded-lg ${
                                            selectedFloor === floorLabel
                                                ? 'btn-neutral'
                                                : 'btn-ghost'
                                        }`}
                                    >
                                        {floorLabel}
                                    </button>
                                ))}
                            </div>
                            <div className="relative ml-auto min-w-44 flex-1 sm:flex-none">
                                <Search className="text-base-content/50 pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                                <input
                                    type="search"
                                    className="input input-bordered input-xs w-full pl-8"
                                    placeholder="Cari no. kamar atau tipe..."
                                    value={roomSearch}
                                    onChange={(e) =>
                                        setRoomSearch(e.target.value)
                                    }
                                />
                            </div>
                        </div>

                        {/* Room Cards Grid */}
                        <div className="grid max-h-[260px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
                            {visibleRooms.length === 0 ? (
                                <p className="text-base-content/60 col-span-full py-8 text-center text-xs">
                                    Tidak ada kamar yang cocok dengan pencarian
                                    ini.
                                </p>
                            ) : (
                                visibleRooms.map((room) => {
                                    const active = selectedRoomId === room.id;
                                    const floorLabel =
                                        room.lantai?.nama_lantai ??
                                        (room.lantai?.nomor_lantai !== undefined
                                            ? `Lantai ${room.lantai.nomor_lantai}`
                                            : 'Lantai');
                                    const est =
                                        room.estimated_total !== undefined &&
                                        room.estimated_total !== null
                                            ? Number(room.estimated_total)
                                            : null;
                                    const delta =
                                        est !== null && oldTotal > 0
                                            ? est - oldTotal
                                            : null;

                                    return (
                                        <button
                                            key={room.id}
                                            type="button"
                                            onClick={() =>
                                                setSelectedRoomId(room.id)
                                            }
                                            className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                                                active
                                                    ? 'border-primary bg-primary/10 ring-primary/25 ring-2'
                                                    : 'border-base-300 bg-base-100 hover:border-primary/50 hover:bg-base-200/40'
                                            }`}
                                        >
                                            <div className="space-y-1">
                                                <div className="flex items-center justify-between gap-1">
                                                    <span className="text-identifier inline-flex items-center gap-1 text-sm font-bold">
                                                        {active && (
                                                            <Check className="text-primary size-3.5" />
                                                        )}
                                                        {room.nomor_kamar}
                                                    </span>
                                                    {room.available_places !==
                                                        undefined && (
                                                        <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-600/20 ring-inset dark:bg-emerald-950/40 dark:text-emerald-300">
                                                            Sisa{' '}
                                                            {
                                                                room.available_places
                                                            }
                                                            /{room.kapasitas}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-base-content/65 text-[11px] capitalize">
                                                    {floorLabel}
                                                    {room.tipe_kamar
                                                        ? ` · ${room.tipe_kamar.replaceAll('_', ' ')}`
                                                        : ''}
                                                </p>
                                            </div>
                                            {est !== null && (
                                                <div className="border-base-200 mt-2 space-y-0.5 border-t pt-2">
                                                    <p className="text-xs font-bold">
                                                        {formatRupiah(est)}
                                                    </p>
                                                    {delta !== null &&
                                                        delta > 0 && (
                                                            <span className="text-warning inline-flex items-center gap-0.5 text-[10px] font-semibold">
                                                                <ArrowUpRight className="size-3" />
                                                                Upgrade +
                                                                {formatRupiah(
                                                                    delta,
                                                                )}
                                                            </span>
                                                        )}
                                                    {delta !== null &&
                                                        delta < 0 && (
                                                            <span className="text-success inline-flex items-center gap-0.5 text-[10px] font-semibold">
                                                                <ArrowDownRight className="size-3" />
                                                                Downgrade -
                                                                {formatRupiah(
                                                                    Math.abs(
                                                                        delta,
                                                                    ),
                                                                )}
                                                            </span>
                                                        )}
                                                    {delta === 0 && (
                                                        <span className="text-base-content/55 block text-[10px]">
                                                            Tarif sama
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>
                )}

                {/* Selected Room & Billing Delta Preview */}
                {selectedRoom ? (
                    <div className="border-primary/35 bg-primary/5 space-y-2 rounded-xl border p-3 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                            <ArrowLeftRight className="text-primary size-3.5 shrink-0" />
                            <span>{currentRoomLabel}</span>
                            <ArrowRight className="size-3.5 opacity-60" />
                            <span className="text-primary">
                                {selectedRoom.lantai.gedung.nama_gedung} · Kamar{' '}
                                {selectedRoom.nomor_kamar}
                            </span>
                        </div>
                        {billingPreview && (
                            <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
                                <div>
                                    <span className="text-base-content/60 block text-[11px]">
                                        Estimasi Tagihan Baru
                                    </span>
                                    <span className="font-bold">
                                        {formatRupiah(billingPreview.estimated)}
                                    </span>
                                </div>
                                {billingPreview.refundDue > 0 ? (
                                    <div>
                                        <span className="text-base-content/60 block text-[11px]">
                                            Estimasi Refund Tunai
                                        </span>
                                        <span className="text-success font-bold">
                                            {formatRupiah(
                                                billingPreview.refundDue,
                                            )}
                                        </span>
                                    </div>
                                ) : (
                                    <div>
                                        <span className="text-base-content/60 block text-[11px]">
                                            Sisa Kewajiban Bayar
                                        </span>
                                        <span className="font-bold">
                                            {formatRupiah(
                                                billingPreview.additionalDue,
                                            )}
                                        </span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                ) : (
                    eligibleRooms.length > 0 && (
                        <p className="text-base-content/65 text-xs">
                            Klik salah satu kartu kamar di atas untuk memilih
                            kamar tujuan mutasi.
                        </p>
                    )
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                    <Field
                        name="reason"
                        label="Alasan dan dasar persetujuan mutasi"
                    />

                    <Field name="room_condition" label="Kondisi kamar asal">
                        <select
                            className={fieldInputClass}
                            name="room_condition"
                        >
                            <option value="ready">Layak</option>
                            <option value="damaged">
                                Rusak — tahan untuk perbaikan
                            </option>
                        </select>
                    </Field>
                </div>

                {registration.room_contract_id && (
                    <Field
                        name="consent"
                        label="Persetujuan perubahan kontrak seluruh anggota (PDF/gambar)"
                        type="file"
                    />
                )}

                <ConfirmCheckbox name="keys_exchanged">
                    Identitas diperiksa, kunci asal diterima, dan kunci tujuan
                    diserahkan.
                </ConfirmCheckbox>
            </ActionForm>
        </Modal>
    );
}
