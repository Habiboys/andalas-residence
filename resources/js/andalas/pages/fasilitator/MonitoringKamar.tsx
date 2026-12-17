import { useMemo, useState } from 'react';
import {
    RoomGridMap,
    RoomQuickActionModal,
    type RoomGridItem,
} from '../../components/organisms/RoomGridMap';
import { Card, PageHeader, StatCard, inputClass } from '../../components/ui';
import GoRoomMonitoring, {
    type GoBuildingTree,
} from '../go/GoRoomMonitoring';

type GedungRow = {
    id?: string;
    nama_gedung?: string;
    lantai?: Array<{
        id?: string;
        nomor_lantai?: number;
        nama_lantai?: string;
        kamar?: RoomGridItem[];
    }>;
};

type Props = {
    gedung: GedungRow[];
    can_update_room_status?: boolean;
    role?: string;
};

export default function MonitoringKamar({
    gedung = [],
    can_update_room_status = true,
    role,
}: Props) {
    if (role === 'go') {
        return <GoRoomMonitoring gedung={gedung as GoBuildingTree[]} />;
    }
    const [selectedGedung, setSelectedGedung] = useState(gedung[0]?.id ?? '');
    const [selectedLantai, setSelectedLantai] = useState('');
    const [selectedStatus, setSelectedStatus] = useState('');
    const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);

    const activeGedung = useMemo(
        () => gedung.find((g) => g.id === selectedGedung) ?? gedung[0],
        [gedung, selectedGedung],
    );
    const floors = activeGedung?.lantai ?? [];
    const activeLantai = useMemo(
        () =>
            selectedLantai
                ? floors.filter((f) => f.id === selectedLantai)
                : floors,
        [floors, selectedLantai],
    );
    const allRooms = useMemo(
        () =>
            activeLantai.flatMap((l) =>
                (l.kamar ?? []).map((k) => ({
                    ...k,
                    okupansi: k.penempatan_kamar?.length ?? 0,
                })),
            ),
        [activeLantai],
    );
    const filteredRooms = useMemo(
        () =>
            selectedStatus
                ? allRooms.filter((r) => r.status === selectedStatus)
                : allRooms,
        [allRooms, selectedStatus],
    );

    const activeRoom = useMemo(
        () => allRooms.find((r) => r.id === selectedRoomId) ?? null,
        [allRooms, selectedRoomId],
    );

    const counts = useMemo(
        () => ({
            total: allRooms.length,
            kosong: allRooms.filter((r) => r.status === 'kosong').length,
            sebagian: allRooms.filter((r) => r.status === 'terisi_sebagian')
                .length,
            penuh: allRooms.filter((r) => r.status === 'penuh').length,
            maintenance: allRooms.filter((r) => r.status === 'maintenance')
                .length,
        }),
        [allRooms],
    );

    return (
        <div className="space-y-4">
            <PageHeader
                title="Monitoring Kamar"
                subtitle="Pantau kondisi kamar wilayah penugasan Anda dan ubah status kamar saat rusak atau dalam perbaikan."
            />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <StatCard label="Total Kamar" value={counts.total} />
                <StatCard label="Kosong" value={counts.kosong} color="green" />
                <StatCard
                    label="Terisi Sebagian"
                    value={counts.sebagian}
                    color="gold"
                />
                <StatCard label="Penuh" value={counts.penuh} color="red" />
                <StatCard label="Maintenance" value={counts.maintenance} />
            </div>
            <Card className="space-y-4 p-5">
                <div className="flex flex-wrap items-center gap-3">
                    {gedung.length > 1 && (
                        <select
                            aria-label="Filter gedung"
                            className={`${inputClass} w-auto`}
                            value={activeGedung?.id ?? ''}
                            onChange={(e) => {
                                setSelectedGedung(e.target.value);
                                setSelectedLantai('');
                            }}
                        >
                            {gedung.map((g, i) => (
                                <option key={g.id ?? i} value={g.id ?? ''}>
                                    {g.nama_gedung ?? `Gedung ${i + 1}`}
                                </option>
                            ))}
                        </select>
                    )}
                    <select
                        aria-label="Filter lantai"
                        className={`${inputClass} w-auto`}
                        value={selectedLantai}
                        onChange={(e) => setSelectedLantai(e.target.value)}
                    >
                        <option value="">Semua Lantai</option>
                        {floors.map((f, i) => (
                            <option key={f.id ?? i} value={f.id ?? ''}>
                                {f.nomor_lantai != null
                                    ? `Lantai ${f.nomor_lantai}`
                                    : (f.nama_lantai ?? `Lantai ${i + 1}`)}
                            </option>
                        ))}
                    </select>
                    <select
                        aria-label="Filter status kamar"
                        className={`${inputClass} w-auto`}
                        value={selectedStatus}
                        onChange={(e) => setSelectedStatus(e.target.value)}
                    >
                        <option value="">Semua Status</option>
                        <option value="kosong">Kosong</option>
                        <option value="terisi_sebagian">Terisi sebagian</option>
                        <option value="penuh">Penuh</option>
                        <option value="maintenance">Maintenance</option>
                    </select>
                </div>
                <RoomGridMap
                    rooms={filteredRooms}
                    onSelect={(room) => setSelectedRoomId(room.id)}
                />
            </Card>
            <RoomQuickActionModal
                room={activeRoom}
                canUpdateStatus={can_update_room_status}
                onClose={() => setSelectedRoomId(null)}
            />
        </div>
    );
}
