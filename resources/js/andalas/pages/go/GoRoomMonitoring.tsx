import { useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    Building2,
    CheckCircle2,
    ClipboardCheck,
    Clock,
    DoorOpen,
    Eye,
    Search,
    Users,
    Wrench,
} from 'lucide-react';
import {
    Badge,
    Card,
    Modal,
    PageHeader,
    StatusBadge,
    inputClass,
} from '../../components/ui';
import { type RoomGridItem } from '../../components/organisms/RoomGridMap';
import { formatDateTime } from '../../lib/format';

export type GoRoomItem = RoomGridItem & {
    requires_go_inspection?: boolean;
    go_inspection_status?: 'uninspected' | 'ready' | 'not_ready' | 'none';
    go_checkout_request_id?: string | null;
    go_inspected_at?: string | null;
    go_inspector_name?: string | null;
    go_pending_occupants?: string[];
};

export type GoBuildingTree = {
    id: string;
    kode_gedung: string;
    nama_gedung: string;
    lantai?: Array<{
        id: string;
        nomor_lantai: number;
        nama_lantai: string;
        kamar?: GoRoomItem[];
    }>;
};

type GoFilter = 'all' | 'uninspected' | 'ready' | 'not_ready' | 'maintenance';

const ALL_FLOORS = '__all__';

export default function GoRoomMonitoring({
    gedung = [],
}: {
    gedung?: GoBuildingTree[];
}) {
    const [selectedGedung, setSelectedGedung] = useState(gedung[0]?.id ?? '');
    const [selectedLantai, setSelectedLantai] = useState<string>(ALL_FLOORS);
    const [filter, setFilter] = useState<GoFilter>(() => {
        const hasPending = (gedung[0]?.lantai ?? []).some((floor) =>
            (floor.kamar ?? []).some(
                (room) =>
                    (room.go_inspection_status ??
                        (room.needs_go_inspection ? 'uninspected' : 'none')) ===
                    'uninspected',
            ),
        );
        return hasPending ? 'uninspected' : 'all';
    });
    const [query, setQuery] = useState('');
    const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);

    useEffect(() => {
        if (gedung.length > 0 && !gedung.some((g) => g.id === selectedGedung)) {
            setSelectedGedung(gedung[0].id);
            setSelectedLantai(ALL_FLOORS);
        }
    }, [gedung, selectedGedung]);

    const activeBuilding = useMemo(
        () => gedung.find((g) => g.id === selectedGedung) ?? gedung[0],
        [gedung, selectedGedung],
    );

    const floors = activeBuilding?.lantai ?? [];

    const allRooms = useMemo(() => {
        const list =
            selectedLantai === ALL_FLOORS
                ? floors.flatMap((floor) =>
                      (floor.kamar ?? []).map((room) => ({
                          ...room,
                          _floorLabel:
                              floor.nama_lantai ??
                              `Lantai ${floor.nomor_lantai}`,
                      })),
                  )
                : (
                      floors.find((floor) => floor.id === selectedLantai)
                          ?.kamar ?? []
                  ).map((room) => {
                      const floor = floors.find((f) => f.id === selectedLantai);
                      return {
                          ...room,
                          _floorLabel:
                              floor?.nama_lantai ??
                              `Lantai ${floor?.nomor_lantai ?? ''}`,
                      };
                  });

        return list.map((room) => {
            const inspectionStatus =
                room.go_inspection_status ??
                (room.needs_go_inspection ? 'uninspected' : 'none');
            return {
                ...room,
                _inspectionStatus: inspectionStatus,
                _occupantCount:
                    room.okupansi ?? room.penempatan_kamar?.length ?? 0,
            };
        });
    }, [floors, selectedLantai]);

    const counts = useMemo(
        () => ({
            all: allRooms.length,
            uninspected: allRooms.filter(
                (r) => r._inspectionStatus === 'uninspected',
            ).length,
            ready: allRooms.filter((r) => r._inspectionStatus === 'ready')
                .length,
            not_ready: allRooms.filter(
                (r) => r._inspectionStatus === 'not_ready',
            ).length,
            maintenance: allRooms.filter((r) => r.status === 'maintenance')
                .length,
        }),
        [allRooms],
    );

    useEffect(() => {
        if (filter === 'uninspected' && counts.uninspected === 0) {
            setFilter('all');
        }
    }, [selectedGedung]);

    const filteredRooms = useMemo(() => {
        const needle = query.trim().toLowerCase();
        return allRooms
            .filter((room) => {
                if (
                    filter === 'uninspected' &&
                    room._inspectionStatus !== 'uninspected'
                ) {
                    return false;
                }
                if (filter === 'ready' && room._inspectionStatus !== 'ready') {
                    return false;
                }
                if (
                    filter === 'not_ready' &&
                    room._inspectionStatus !== 'not_ready'
                ) {
                    return false;
                }
                if (filter === 'maintenance' && room.status !== 'maintenance') {
                    return false;
                }
                if (!needle) {
                    return true;
                }
                const occupantMatch = (room.go_pending_occupants ?? []).some(
                    (name) => name.toLowerCase().includes(needle),
                );
                return (
                    room.nomor_kamar.toLowerCase().includes(needle) ||
                    room._floorLabel.toLowerCase().includes(needle) ||
                    occupantMatch
                );
            })
            .sort((a, b) => {
                const rank = (status: string) =>
                    status === 'uninspected'
                        ? 0
                        : status === 'not_ready'
                          ? 1
                          : status === 'ready'
                            ? 2
                            : 3;
                const diff =
                    rank(a._inspectionStatus) - rank(b._inspectionStatus);
                if (diff !== 0) {
                    return diff;
                }
                return a.nomor_kamar.localeCompare(b.nomor_kamar);
            });
    }, [allRooms, filter, query]);

    const selectedRoom =
        allRooms.find((r) => r.id === selectedRoomId) ?? null;

    if (gedung.length === 0) {
        return (
            <div className="space-y-4">
                <PageHeader
                    title="Monitoring Kamar"
                    subtitle="Pantau kamar yang menunggu inspeksi check-out (khusus Asrama A–H)."
                />
                <Card className="p-6 text-center text-sm">
                    <DoorOpen className="text-base-content/40 mx-auto mb-2 size-8" />
                    <p className="font-semibold">
                        Tidak ada gedung yang memerlukan inspeksi GO
                    </p>
                    <p className="text-muted mt-1 text-xs">
                        Pemeriksaan kamar oleh GO hanya berlaku untuk Asrama A
                        sampai H. Asrama Nakes dan ASN tidak memerlukan
                        inspeksi GO.
                    </p>
                </Card>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <PageHeader
                title="Monitoring Kamar"
                subtitle="Pantau kamar yang belum diinspeksi, status Ready, dan tindak lanjut Asrama A–H."
            />

            {/* Building & Floor Filter */}
            <Card className="space-y-3 p-3.5">
                {gedung.length > 1 ? (
                    <div className="flex items-center gap-2">
                        <Building2 className="text-primary size-4 shrink-0" />
                        <select
                            aria-label="Pilih gedung"
                            className={`${inputClass} flex-1 font-medium`}
                            value={selectedGedung}
                            onChange={(e) => {
                                setSelectedGedung(e.target.value);
                                setSelectedLantai(ALL_FLOORS);
                            }}
                        >
                            {gedung.map((g) => (
                                <option key={g.id} value={g.id}>
                                    {g.nama_gedung}
                                </option>
                            ))}
                        </select>
                    </div>
                ) : (
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Building2 className="text-primary size-4 shrink-0" />
                            <span className="text-sm font-bold">
                                {activeBuilding?.nama_gedung}
                            </span>
                        </div>
                        <span className="text-muted text-xs">
                            {floors.reduce(
                                (sum, f) => sum + (f.kamar?.length ?? 0),
                                0,
                            )}{' '}
                            kamar
                        </span>
                    </div>
                )}

                {floors.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                        <button
                            type="button"
                            onClick={() => setSelectedLantai(ALL_FLOORS)}
                            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition ${
                                selectedLantai === ALL_FLOORS
                                    ? 'border-primary bg-primary text-primary-content'
                                    : 'border-base-300 bg-base-100 text-base-content/75'
                            }`}
                        >
                            Semua Lantai
                        </button>
                        {floors.map((floor) => {
                            const active = selectedLantai === floor.id;
                            return (
                                <button
                                    key={floor.id}
                                    type="button"
                                    onClick={() => setSelectedLantai(floor.id)}
                                    className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition ${
                                        active
                                            ? 'border-primary bg-primary text-primary-content'
                                            : 'border-base-300 bg-base-100 text-base-content/75'
                                    }`}
                                >
                                    {floor.nama_lantai ??
                                        `Lantai ${floor.nomor_lantai}`}
                                </button>
                            );
                        })}
                    </div>
                )}
            </Card>

            {/* GO Inspection KPI Strip */}
            <div className="grid grid-cols-3 gap-2.5">
                <button
                    type="button"
                    onClick={() =>
                        setFilter((prev) =>
                            prev === 'uninspected' ? 'all' : 'uninspected',
                        )
                    }
                    className={`bg-base-100 flex flex-col gap-1 rounded-2xl border p-3 text-left transition ${
                        filter === 'uninspected'
                            ? 'border-amber-500 ring-2 ring-amber-500/20'
                            : 'border-base-300'
                    }`}
                >
                    <Clock className="size-4 text-amber-600" />
                    <span className="text-xl font-bold text-amber-700">
                        {counts.uninspected}
                    </span>
                    <span className="text-base-content/70 text-[11px] leading-tight font-medium">
                        Belum Diinspeksi
                    </span>
                </button>
                <button
                    type="button"
                    onClick={() =>
                        setFilter((prev) =>
                            prev === 'ready' ? 'all' : 'ready',
                        )
                    }
                    className={`bg-base-100 flex flex-col gap-1 rounded-2xl border p-3 text-left transition ${
                        filter === 'ready'
                            ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                            : 'border-base-300'
                    }`}
                >
                    <CheckCircle2 className="size-4 text-emerald-600" />
                    <span className="text-xl font-bold text-emerald-700">
                        {counts.ready}
                    </span>
                    <span className="text-base-content/70 text-[11px] leading-tight font-medium">
                        Ready Check-in
                    </span>
                </button>
                <button
                    type="button"
                    onClick={() =>
                        setFilter((prev) =>
                            prev === 'not_ready' ? 'all' : 'not_ready',
                        )
                    }
                    className={`bg-base-100 flex flex-col gap-1 rounded-2xl border p-3 text-left transition ${
                        filter === 'not_ready'
                            ? 'border-rose-500 ring-2 ring-rose-500/20'
                            : 'border-base-300'
                    }`}
                >
                    <AlertTriangle className="size-4 text-rose-600" />
                    <span className="text-xl font-bold text-rose-700">
                        {counts.not_ready}
                    </span>
                    <span className="text-base-content/70 text-[11px] leading-tight font-medium">
                        Tidak Ready
                    </span>
                </button>
            </div>

            {/* Search + Status Pills */}
            <div className="space-y-2">
                <label className="relative block">
                    <span className="sr-only">Cari nomor kamar</span>
                    <Search className="text-base-content/45 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                    <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Cari nomor kamar atau nama penghuni..."
                        className={`${inputClass} pl-9`}
                    />
                </label>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {(
                        [
                            {
                                key: 'uninspected',
                                label: 'Belum Diinspeksi',
                                count: counts.uninspected,
                            },
                            {
                                key: 'all',
                                label: 'Semua',
                                count: counts.all,
                            },
                            {
                                key: 'ready',
                                label: 'Ready',
                                count: counts.ready,
                            },
                            {
                                key: 'not_ready',
                                label: 'Tidak Ready',
                                count: counts.not_ready,
                            },
                            {
                                key: 'maintenance',
                                label: 'Maintenance',
                                count: counts.maintenance,
                            },
                        ] as const
                    ).map((pill) => (
                        <button
                            key={pill.key}
                            type="button"
                            onClick={() => setFilter(pill.key)}
                            className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                                filter === pill.key
                                    ? 'border-neutral bg-neutral text-neutral-content'
                                    : 'border-base-300 bg-base-100 text-base-content/75'
                            }`}
                        >
                            <span>{pill.label}</span>
                            <span className="opacity-70">({pill.count})</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* Room Grid */}
            {filteredRooms.length === 0 ? (
                <div className="border-base-300 bg-base-200/30 rounded-2xl border border-dashed px-4 py-10 text-center">
                    <p className="text-sm font-semibold">
                        Tidak ada kamar pada filter ini
                    </p>
                    <p className="text-muted mt-1 text-xs">
                        {filter === 'uninspected'
                            ? 'Semua kamar yang mengajukan check-out sudah diinspeksi.'
                            : 'Coba ubah filter atau kata kunci pencarian.'}
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {filteredRooms.map((room) => {
                        const status = room._inspectionStatus;
                        const borderClass =
                            status === 'uninspected'
                                ? 'border-l-4 border-l-amber-500 border-amber-200 bg-amber-50/40'
                                : status === 'ready'
                                  ? 'border-l-4 border-l-emerald-500 border-base-300 bg-base-100'
                                  : status === 'not_ready'
                                    ? 'border-l-4 border-l-rose-500 border-rose-200 bg-rose-50/30'
                                    : 'border-base-300 bg-base-100';

                        return (
                            <button
                                key={room.id}
                                type="button"
                                onClick={() => setSelectedRoomId(room.id)}
                                className={`flex flex-col justify-between gap-2 rounded-2xl border p-3 text-left shadow-xs transition hover:shadow-sm ${borderClass}`}
                            >
                                <div className="space-y-1.5">
                                    <div className="flex items-start justify-between gap-1.5">
                                        <span className="text-identifier text-sm font-bold">
                                            {room.nomor_kamar}
                                        </span>
                                        {status === 'uninspected' ? (
                                            <Badge color="yellow">
                                                Perlu Cek
                                            </Badge>
                                        ) : status === 'ready' ? (
                                            <Badge color="green">Ready</Badge>
                                        ) : status === 'not_ready' ? (
                                            <Badge color="red">
                                                Tdk Ready
                                            </Badge>
                                        ) : room.status === 'maintenance' ? (
                                            <Badge color="gray">
                                                <Wrench className="mr-0.5 inline size-2.5" />
                                                Perbaikan
                                            </Badge>
                                        ) : null}
                                    </div>
                                    <p className="text-muted text-[11px]">
                                        {room._floorLabel}
                                    </p>
                                </div>

                                <div className="space-y-1">
                                    <p className="text-base-content/70 flex items-center gap-1 text-[11px]">
                                        <Users className="size-3 shrink-0 opacity-60" />
                                        {room._occupantCount}/{room.kapasitas}{' '}
                                        penghuni
                                    </p>
                                    {(room.go_pending_occupants ?? []).length >
                                        0 && (
                                        <p className="truncate text-[11px] font-medium text-amber-800">
                                            CO:{' '}
                                            {room.go_pending_occupants?.join(
                                                ', ',
                                            )}
                                        </p>
                                    )}
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Room Detail & Quick Action Modal */}
            <Modal
                open={selectedRoom !== null}
                onClose={() => setSelectedRoomId(null)}
                title={
                    selectedRoom
                        ? `Kamar ${selectedRoom.nomor_kamar}`
                        : 'Detail Kamar'
                }
                width="max-w-md"
            >
                {selectedRoom && (
                    <div className="space-y-4 text-sm">
                        <div className="border-base-300 bg-base-200/40 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
                            <div>
                                <p className="font-semibold">
                                    {activeBuilding?.nama_gedung}
                                </p>
                                <p className="text-muted text-xs">
                                    {selectedRoom._floorLabel} &middot;{' '}
                                    {selectedRoom._occupantCount}/
                                    {selectedRoom.kapasitas} penghuni
                                </p>
                            </div>
                            <StatusBadge status={selectedRoom.status} />
                        </div>

                        <div className="space-y-1.5 text-xs">
                            <p className="text-muted font-semibold uppercase">
                                Status Inspeksi GO
                            </p>
                            {selectedRoom._inspectionStatus ===
                            'uninspected' ? (
                                <Badge color="yellow">
                                    Menunggu Inspeksi Check-out
                                </Badge>
                            ) : selectedRoom._inspectionStatus === 'ready' ? (
                                <Badge color="green">
                                    Ready untuk Check-in
                                </Badge>
                            ) : selectedRoom._inspectionStatus ===
                              'not_ready' ? (
                                <Badge color="red">
                                    Tidak Ready untuk Check-in
                                </Badge>
                            ) : (
                                <span className="text-muted">
                                    Tidak ada pengajuan check-out aktif.
                                </span>
                            )}
                            {selectedRoom.go_inspected_at && (
                                <p className="text-muted pt-1">
                                    Terakhir diperiksa:{' '}
                                    {formatDateTime(
                                        selectedRoom.go_inspected_at,
                                    )}
                                    {selectedRoom.go_inspector_name
                                        ? ` oleh ${selectedRoom.go_inspector_name}`
                                        : ''}
                                </p>
                            )}
                        </div>

                        {(selectedRoom.go_pending_occupants ?? []).length >
                            0 && (
                            <div className="space-y-1 text-xs">
                                <p className="text-muted font-semibold uppercase">
                                    Penghuni Mengajukan Check-out
                                </p>
                                <ul className="list-disc space-y-0.5 pl-4">
                                    {selectedRoom.go_pending_occupants?.map(
                                        (name, idx) => (
                                            <li key={idx}>{name}</li>
                                        ),
                                    )}
                                </ul>
                            </div>
                        )}

                        {selectedRoom.go_checkout_request_id && (
                            <Link
                                href={`/go/checkout-inspection?checkout=${selectedRoom.go_checkout_request_id}`}
                                className="btn btn-primary btn-sm w-full gap-1.5"
                            >
                                {selectedRoom._inspectionStatus ===
                                'uninspected' ? (
                                    <>
                                        <ClipboardCheck className="size-4" />
                                        Mulai Inspeksi Kamar
                                    </>
                                ) : (
                                    <>
                                        <Eye className="size-4" />
                                        Lihat Hasil Inspeksi
                                    </>
                                )}
                            </Link>
                        )}
                    </div>
                )}
            </Modal>
        </div>
    );
}
