import { useMemo, useState } from 'react';
import { Link, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    Download,
    FileSpreadsheet,
    FileUp,
    Pencil,
    Plus,
    Search,
    UploadCloud,
} from 'lucide-react';
import { show as roomShow } from '@/routes/andalas/kamar';
import {
    exportMethod as exportAssets,
    importMethod as importAssets,
    template as templateAssets,
} from '@/routes/andalas/aset';
import { save as saveRoomInventoryRoute } from '@/routes/andalas/aset/room-inventory';
import {
    Button,
    Card,
    Drawer,
    FormField,
    Modal,
    PageHeader,
    inputClass,
    selectClass,
} from '../../components/ui';

type RoomInventoryRow = {
    kamar_id: string;
    nomor_kamar: string;
    kapasitas: number;
    lantai_id: string;
    nomor_lantai: number;
    lantai_nama: string;
    gedung_id: string;
    gedung_kode: string;
    gedung_nama: string;
    has_inventory: boolean;
    kasur_jumlah: number;
    kasur_jenis: string;
    kasur_kurang: number;
    kasur_catatan: string;
    dipan_jumlah: number;
    dipan_jenis: string;
    dipan_kurang: number;
    dipan_catatan: string;
    meja_jumlah: number;
    meja_kurang: number;
    meja_catatan: string;
    kursi_jumlah: number;
    kursi_kurang: number;
    kursi_catatan: string;
    lemari_jumlah: number;
    lemari_kurang: number;
    lemari_catatan: string;
    lampu_jumlah: number;
    lampu_kurang: number;
    lampu_catatan: string;
    total_ada: number;
    total_kurang: number;
    updated_at?: string | null;
};

type GedungRow = {
    id: string;
    kode_gedung?: string;
    nama_gedung?: string;
};

type Props = {
    gedung: GedungRow[];
    room_inventories?: RoomInventoryRow[];
    scoped_building_only?: boolean;
};

const KASUR_JENIS_OPTIONS = ['Spring Bed', 'Busa'];
const DIPAN_JENIS_OPTIONS = ['Dipan Besi', 'Kayu', 'Spring Bed'];

const emptyInventoryForm = {
    kamar_id: '',
    kasur_jumlah: 0,
    kasur_jenis: '',
    kasur_kurang: 0,
    kasur_catatan: '',
    dipan_jumlah: 0,
    dipan_jenis: '',
    dipan_kurang: 0,
    dipan_catatan: '',
    meja_jumlah: 0,
    meja_kurang: 0,
    meja_catatan: '',
    kursi_jumlah: 0,
    kursi_kurang: 0,
    kursi_catatan: '',
    lemari_jumlah: 0,
    lemari_kurang: 0,
    lemari_catatan: '',
    lampu_jumlah: 0,
    lampu_kurang: 0,
    lampu_catatan: '',
};

export default function KelolaAset({
    gedung = [],
    room_inventories = [],
    scoped_building_only = false,
}: Props) {
    const [search, setSearch] = useState('');
    const [buildingFilter, setBuildingFilter] = useState(
        gedung.length === 1 ? gedung[0].id : '',
    );
    const [floorFilter, setFloorFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState<
        'all' | 'recorded' | 'shortage' | 'unrecorded'
    >('all');
    const [perPage, setPerPage] = useState(15);
    const [page, setPage] = useState(1);

    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editingRoom, setEditingRoom] = useState<RoomInventoryRow | null>(
        null,
    );
    const [importOpen, setImportOpen] = useState(false);

    const inventoryForm = useForm(emptyInventoryForm);
    const importForm = useForm({
        gedung_id: gedung.length === 1 ? gedung[0].id : '',
        file: null as File | null,
    });

    const isAsnOnly =
        gedung.length > 0 &&
        gedung.every((g) => g.kode_gedung?.toUpperCase() === 'ASN');

    const floorOptions = useMemo(() => {
        const seen = new Map<string, string>();
        for (const row of room_inventories) {
            if (buildingFilter && row.gedung_id !== buildingFilter) {
                continue;
            }
            if (!seen.has(row.lantai_nama)) {
                seen.set(row.lantai_nama, row.lantai_nama);
            }
        }
        return Array.from(seen.values());
    }, [room_inventories, buildingFilter]);

    const filteredRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return room_inventories.filter((row) => {
            if (buildingFilter && row.gedung_id !== buildingFilter) {
                return false;
            }
            if (floorFilter && row.lantai_nama !== floorFilter) {
                return false;
            }
            if (statusFilter === 'recorded' && !row.has_inventory) {
                return false;
            }
            if (statusFilter === 'unrecorded' && row.has_inventory) {
                return false;
            }
            if (statusFilter === 'shortage' && row.total_kurang <= 0) {
                return false;
            }
            if (q) {
                const haystack = [
                    row.nomor_kamar,
                    row.gedung_nama,
                    row.lantai_nama,
                    row.kasur_jenis,
                    row.kasur_catatan,
                    row.dipan_jenis,
                    row.dipan_catatan,
                    row.meja_catatan,
                    row.kursi_catatan,
                    row.lemari_catatan,
                    row.lampu_catatan,
                ]
                    .join(' ')
                    .toLowerCase();
                if (!haystack.includes(q)) {
                    return false;
                }
            }
            return true;
        });
    }, [room_inventories, search, buildingFilter, floorFilter, statusFilter]);

    const summary = useMemo(() => {
        let recorded = 0;
        let totalAda = 0;
        let totalKurang = 0;
        let roomsWithShortage = 0;
        for (const row of filteredRows) {
            if (row.has_inventory) {
                recorded += 1;
            }
            totalAda += row.total_ada;
            totalKurang += row.total_kurang;
            if (row.total_kurang > 0) {
                roomsWithShortage += 1;
            }
        }
        return {
            totalRooms: filteredRows.length,
            recorded,
            totalAda,
            totalKurang,
            roomsWithShortage,
        };
    }, [filteredRows]);

    const totalPages = Math.max(1, Math.ceil(filteredRows.length / perPage));
    const currentPage = Math.min(page, totalPages);
    const pagedRows = useMemo(() => {
        const start = (currentPage - 1) * perPage;
        return filteredRows.slice(start, start + perPage);
    }, [filteredRows, currentPage, perPage]);

    function openEditDrawer(row: RoomInventoryRow) {
        inventoryForm.clearErrors();
        setEditingRoom(row);
        inventoryForm.setData({
            kamar_id: row.kamar_id,
            kasur_jumlah: row.kasur_jumlah,
            kasur_jenis: row.kasur_jenis,
            kasur_kurang: row.kasur_kurang,
            kasur_catatan: row.kasur_catatan,
            dipan_jumlah: row.dipan_jumlah,
            dipan_jenis: row.dipan_jenis,
            dipan_kurang: row.dipan_kurang,
            dipan_catatan: row.dipan_catatan,
            meja_jumlah: row.meja_jumlah,
            meja_kurang: row.meja_kurang,
            meja_catatan: row.meja_catatan,
            kursi_jumlah: row.kursi_jumlah,
            kursi_kurang: row.kursi_kurang,
            kursi_catatan: row.kursi_catatan,
            lemari_jumlah: row.lemari_jumlah,
            lemari_kurang: row.lemari_kurang,
            lemari_catatan: row.lemari_catatan,
            lampu_jumlah: row.lampu_jumlah,
            lampu_kurang: row.lampu_kurang,
            lampu_catatan: row.lampu_catatan,
        });
        setDrawerOpen(true);
    }

    function openCreateDrawer() {
        const firstTarget =
            filteredRows.find((r) => !r.has_inventory) ??
            filteredRows[0] ??
            room_inventories[0] ??
            null;
        if (firstTarget) {
            openEditDrawer(firstTarget);
        }
    }

    function handleRoomSelectChange(roomId: string) {
        const target = room_inventories.find((r) => r.kamar_id === roomId);
        if (target) {
            openEditDrawer(target);
        }
    }

    function saveInventory(event: React.FormEvent) {
        event.preventDefault();
        const targetId = editingRoom?.kamar_id || inventoryForm.data.kamar_id;
        if (!targetId) {
            return;
        }
        inventoryForm.put(saveRoomInventoryRoute.url({ kamar: targetId }), {
            preserveScroll: true,
            onSuccess: () => {
                setDrawerOpen(false);
                setEditingRoom(null);
            },
        });
    }

    const activeBuildingIdForFile =
        importForm.data.gedung_id ||
        buildingFilter ||
        (gedung.length === 1 ? gedung[0].id : '');

    const templateDownloadUrl = activeBuildingIdForFile
        ? templateAssets.url({ query: { gedung_id: activeBuildingIdForFile } })
        : templateAssets.url();

    const exportDownloadUrl = buildingFilter
        ? exportAssets.url({ query: { gedung_id: buildingFilter } })
        : exportAssets.url();

    const renderShortageCell = (value: number, recorded: boolean) => {
        if (!recorded) {
            return <span className="text-muted">—</span>;
        }
        if (value > 0) {
            return (
                <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                    {value}
                </span>
            );
        }
        return <span className="text-muted text-xs">0</span>;
    };

    const renderQtyCell = (value: number, recorded: boolean) =>
        recorded ? (
            <span className="font-semibold">{value}</span>
        ) : (
            <span className="text-muted">—</span>
        );

    const renderNoteCell = (note: string) =>
        note ? (
            <span
                className="text-base-content/80 block max-w-[140px] truncate text-xs"
                title={note}
            >
                {note}
            </span>
        ) : (
            <span className="text-muted text-xs">—</span>
        );

    return (
        <div className="space-y-4">
            <PageHeader
                title={isAsnOnly ? 'Aset per Unit' : 'Aset per Kamar'}
                subtitle={
                    isAsnOnly
                        ? 'Pendataan inventaris Kasur, Dipan, Meja belajar, Kursi belajar, Lemari pakaian, dan Lampu unit.'
                        : 'Pendataan inventaris per kamar: Kasur, Dipan, Meja belajar, Kursi belajar, Lemari pakaian, dan Lampu kamar.'
                }
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <a
                            href={exportDownloadUrl}
                            className="btn btn-outline btn-sm gap-1.5"
                        >
                            <Download className="size-4" aria-hidden="true" />
                            Ekspor Excel
                        </a>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setImportOpen(true)}
                            className="gap-1.5"
                        >
                            <FileUp className="size-4" aria-hidden="true" />
                            Impor Excel
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={room_inventories.length === 0}
                            onClick={openCreateDrawer}
                            className="gap-1.5"
                        >
                            <Plus className="size-4" aria-hidden="true" />
                            Input Aset Kamar
                        </Button>
                    </div>
                }
            />

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="p-4">
                    <p className="text-muted text-xs font-medium uppercase">
                        Total Kamar
                    </p>
                    <p className="mt-1 text-2xl font-bold">
                        {summary.totalRooms}
                    </p>
                </Card>
                <Card className="p-4">
                    <p className="text-muted text-xs font-medium uppercase">
                        Kamar Sudah Terdata
                    </p>
                    <p className="text-primary mt-1 text-2xl font-bold">
                        {summary.recorded}
                        <span className="text-muted ml-1 text-xs font-normal">
                            / {summary.totalRooms}
                        </span>
                    </p>
                </Card>
                <Card className="p-4">
                    <p className="text-muted text-xs font-medium uppercase">
                        Total Unit Terpasang
                    </p>
                    <p className="mt-1 text-2xl font-bold">
                        {summary.totalAda}
                    </p>
                </Card>
                <Card className="p-4">
                    <p className="text-muted text-xs font-medium uppercase">
                        Kekurangan / Perlu Perbaikan
                    </p>
                    <p
                        className={`mt-1 text-2xl font-bold ${
                            summary.totalKurang > 0
                                ? 'text-error'
                                : 'text-success'
                        }`}
                    >
                        {summary.totalKurang}
                        {summary.roomsWithShortage > 0 && (
                            <span className="text-muted ml-1.5 text-xs font-normal">
                                ({summary.roomsWithShortage} kamar)
                            </span>
                        )}
                    </p>
                </Card>
            </div>

            <Card className="space-y-4 p-4">
                <div className="flex flex-wrap items-center gap-2.5">
                    <label className="input input-bordered input-sm flex min-w-[220px] flex-1 items-center gap-2">
                        <Search
                            className="text-muted size-4 shrink-0"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            className="w-full"
                            placeholder="Cari nomor kamar, jenis kasur/dipan, atau catatan…"
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPage(1);
                            }}
                        />
                    </label>
                    {gedung.length > 1 && (
                        <select
                            aria-label="Filter gedung"
                            className="select select-bordered select-sm"
                            value={buildingFilter}
                            onChange={(e) => {
                                setBuildingFilter(e.target.value);
                                setFloorFilter('');
                                setPage(1);
                            }}
                        >
                            <option value="">Semua Gedung</option>
                            {gedung.map((g) => (
                                <option key={g.id} value={g.id}>
                                    {g.nama_gedung}
                                </option>
                            ))}
                        </select>
                    )}
                    {floorOptions.length > 1 && (
                        <select
                            aria-label="Filter lantai"
                            className="select select-bordered select-sm"
                            value={floorFilter}
                            onChange={(e) => {
                                setFloorFilter(e.target.value);
                                setPage(1);
                            }}
                        >
                            <option value="">Semua Lantai</option>
                            {floorOptions.map((floor) => (
                                <option key={floor} value={floor}>
                                    {floor}
                                </option>
                            ))}
                        </select>
                    )}
                    <select
                        aria-label="Filter status pendataan"
                        className="select select-bordered select-sm"
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(
                                e.target.value as
                                    | 'all'
                                    | 'recorded'
                                    | 'shortage'
                                    | 'unrecorded',
                            );
                            setPage(1);
                        }}
                    >
                        <option value="all">Semua Status</option>
                        <option value="recorded">Sudah Terdata</option>
                        <option value="shortage">Ada Kekurangan</option>
                        <option value="unrecorded">Belum Terdata</option>
                    </select>
                </div>

                <div className="border-base-300 overflow-x-auto rounded-xl border">
                    <table className="table-xs table w-full border-collapse">
                        <thead>
                            <tr className="border-base-300 border-b text-center text-xs">
                                <th
                                    rowSpan={2}
                                    className="bg-base-200/90 border-base-300 sticky left-0 z-10 min-w-[130px] border-r text-left font-bold"
                                >
                                    Nomor Kamar
                                </th>
                                <th
                                    colSpan={4}
                                    className="border-base-300 border-r bg-emerald-50/80 font-bold text-emerald-900"
                                >
                                    Kasur
                                </th>
                                <th
                                    colSpan={4}
                                    className="border-base-300 border-r bg-sky-50/80 font-bold text-sky-900"
                                >
                                    Dipan
                                </th>
                                <th
                                    colSpan={3}
                                    className="border-base-300 border-r bg-amber-50/80 font-bold text-amber-900"
                                >
                                    Meja belajar
                                </th>
                                <th
                                    colSpan={3}
                                    className="border-base-300 border-r bg-purple-50/80 font-bold text-purple-900"
                                >
                                    Kursi belajar
                                </th>
                                <th
                                    colSpan={3}
                                    className="border-base-300 border-r bg-teal-50/80 font-bold text-teal-900"
                                >
                                    Lemari pakaian
                                </th>
                                <th
                                    colSpan={3}
                                    className="border-base-300 border-r bg-orange-50/80 font-bold text-orange-900"
                                >
                                    Lampu kamar
                                </th>
                                <th
                                    rowSpan={2}
                                    className="bg-base-200/90 text-center font-bold"
                                >
                                    Aksi
                                </th>
                            </tr>
                            <tr className="bg-base-100 border-base-300 border-b text-[11px] font-semibold">
                                {/* Kasur */}
                                <th className="text-center">Ada</th>
                                <th>Jenis</th>
                                <th className="text-center">Kurang</th>
                                <th className="border-base-300 border-r">
                                    Catatan
                                </th>
                                {/* Dipan */}
                                <th className="text-center">Ada</th>
                                <th>Jenis</th>
                                <th className="text-center">Kurang</th>
                                <th className="border-base-300 border-r">
                                    Catatan
                                </th>
                                {/* Meja */}
                                <th className="text-center">Ada</th>
                                <th className="text-center">Kurang</th>
                                <th className="border-base-300 border-r">
                                    Catatan
                                </th>
                                {/* Kursi */}
                                <th className="text-center">Ada</th>
                                <th className="text-center">Kurang</th>
                                <th className="border-base-300 border-r">
                                    Catatan
                                </th>
                                {/* Lemari */}
                                <th className="text-center">Ada</th>
                                <th className="text-center">Kurang</th>
                                <th className="border-base-300 border-r">
                                    Catatan
                                </th>
                                {/* Lampu */}
                                <th className="text-center">Ada</th>
                                <th className="text-center">Kurang</th>
                                <th className="border-base-300 border-r">
                                    Catatan
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {pagedRows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={22}
                                        className="text-muted py-10 text-center text-sm"
                                    >
                                        Tidak ada data kamar yang cocok dengan
                                        filter.
                                    </td>
                                </tr>
                            ) : (
                                pagedRows.map((row) => (
                                    <tr
                                        key={row.kamar_id}
                                        className="border-base-200 hover:bg-base-200/40 border-b transition"
                                    >
                                        <td className="bg-base-100 border-base-300 sticky left-0 z-10 border-r">
                                            <div className="flex flex-col">
                                                <Link
                                                    href={roomShow.url(
                                                        row.kamar_id,
                                                    )}
                                                    className="link link-primary font-semibold whitespace-nowrap"
                                                >
                                                    {row.nomor_kamar}
                                                </Link>
                                                <span className="text-muted text-[11px] whitespace-nowrap">
                                                    {!scoped_building_only &&
                                                    gedung.length > 1
                                                        ? `${row.gedung_nama} · `
                                                        : ''}
                                                    {row.lantai_nama}
                                                </span>
                                            </div>
                                        </td>

                                        {/* Kasur */}
                                        <td className="text-center">
                                            {renderQtyCell(
                                                row.kasur_jumlah,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="text-xs whitespace-nowrap">
                                            {row.kasur_jenis || (
                                                <span className="text-muted">
                                                    —
                                                </span>
                                            )}
                                        </td>
                                        <td className="text-center">
                                            {renderShortageCell(
                                                row.kasur_kurang,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="border-base-200 border-r">
                                            {renderNoteCell(row.kasur_catatan)}
                                        </td>

                                        {/* Dipan */}
                                        <td className="text-center">
                                            {renderQtyCell(
                                                row.dipan_jumlah,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="text-xs whitespace-nowrap">
                                            {row.dipan_jenis || (
                                                <span className="text-muted">
                                                    —
                                                </span>
                                            )}
                                        </td>
                                        <td className="text-center">
                                            {renderShortageCell(
                                                row.dipan_kurang,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="border-base-200 border-r">
                                            {renderNoteCell(row.dipan_catatan)}
                                        </td>

                                        {/* Meja belajar */}
                                        <td className="text-center">
                                            {renderQtyCell(
                                                row.meja_jumlah,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="text-center">
                                            {renderShortageCell(
                                                row.meja_kurang,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="border-base-200 border-r">
                                            {renderNoteCell(row.meja_catatan)}
                                        </td>

                                        {/* Kursi belajar */}
                                        <td className="text-center">
                                            {renderQtyCell(
                                                row.kursi_jumlah,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="text-center">
                                            {renderShortageCell(
                                                row.kursi_kurang,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="border-base-200 border-r">
                                            {renderNoteCell(row.kursi_catatan)}
                                        </td>

                                        {/* Lemari pakaian */}
                                        <td className="text-center">
                                            {renderQtyCell(
                                                row.lemari_jumlah,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="text-center">
                                            {renderShortageCell(
                                                row.lemari_kurang,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="border-base-200 border-r">
                                            {renderNoteCell(row.lemari_catatan)}
                                        </td>

                                        {/* Lampu kamar */}
                                        <td className="text-center">
                                            {renderQtyCell(
                                                row.lampu_jumlah,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="text-center">
                                            {renderShortageCell(
                                                row.lampu_kurang,
                                                row.has_inventory,
                                            )}
                                        </td>
                                        <td className="border-base-200 border-r">
                                            {renderNoteCell(row.lampu_catatan)}
                                        </td>

                                        <td className="text-center">
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-xs text-primary gap-1"
                                                onClick={() =>
                                                    openEditDrawer(row)
                                                }
                                            >
                                                <Pencil className="size-3.5" />
                                                Edit
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {filteredRows.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-muted">
                            Menampilkan {(currentPage - 1) * perPage + 1}–
                            {Math.min(
                                currentPage * perPage,
                                filteredRows.length,
                            )}{' '}
                            dari {filteredRows.length} kamar
                        </span>
                        <div className="flex items-center gap-2">
                            <select
                                aria-label="Jumlah baris per halaman"
                                className="select select-bordered select-xs"
                                value={perPage}
                                onChange={(e) => {
                                    setPerPage(Number(e.target.value));
                                    setPage(1);
                                }}
                            >
                                <option value={15}>15 / hal</option>
                                <option value={30}>30 / hal</option>
                                <option value={50}>50 / hal</option>
                                <option value={200}>200 / hal</option>
                            </select>
                            <div className="join">
                                <button
                                    type="button"
                                    className="btn btn-xs join-item"
                                    disabled={currentPage <= 1}
                                    onClick={() =>
                                        setPage((p) => Math.max(1, p - 1))
                                    }
                                >
                                    Sebelumnya
                                </button>
                                <span className="btn btn-xs btn-ghost join-item pointer-events-none">
                                    {currentPage} / {totalPages}
                                </span>
                                <button
                                    type="button"
                                    className="btn btn-xs join-item"
                                    disabled={currentPage >= totalPages}
                                    onClick={() =>
                                        setPage((p) =>
                                            Math.min(totalPages, p + 1),
                                        )
                                    }
                                >
                                    Berikutnya
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </Card>

            {/* Improved Import Modal (Gambar 3) */}
            <Modal
                open={importOpen}
                onClose={() => {
                    setImportOpen(false);
                    importForm.reset('file');
                    importForm.clearErrors();
                }}
                title="Impor Aset Per Kamar (Excel)"
                width="max-w-xl"
            >
                <div className="space-y-4">
                    {/* Step 1: Prominent Download Template Card */}
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-start gap-3">
                                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                                    <FileSpreadsheet className="size-5" />
                                </div>
                                <div className="space-y-0.5">
                                    <p className="text-sm font-bold text-emerald-950">
                                        1. Unduh Template Excel Resmi (.xlsx)
                                    </p>
                                    <p className="text-xs leading-relaxed text-emerald-900/80">
                                        Template berisi kolom{' '}
                                        <strong>
                                            Nomor Kamar, Kasur, Dipan, Meja
                                            belajar, Kursi belajar, Lemari
                                            pakaian, dan Lampu kamar
                                        </strong>
                                        . Daftar nomor kamar gedung Anda sudah
                                        disiapkan agar lebih cepat diisi.
                                    </p>
                                </div>
                            </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <a
                                href={templateDownloadUrl}
                                className="btn btn-sm border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 gap-2"
                            >
                                <Download className="size-4" />
                                Unduh Template Excel (.xlsx)
                            </a>
                            <span className="text-[11px] text-emerald-900/75">
                                Isi mulai baris ke-4 · Kolom Catatan opsional
                            </span>
                        </div>
                    </div>

                    {/* Step 2: Upload Form */}
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            importForm.post(importAssets.url(), {
                                forceFormData: true,
                                preserveScroll: true,
                                onSuccess: () => {
                                    importForm.reset('file');
                                    setImportOpen(false);
                                },
                            });
                        }}
                    >
                        <div className="border-base-300 space-y-3 rounded-xl border p-4">
                            <p className="text-sm font-bold">
                                2. Unggah Berkas Excel yang Sudah Diisi
                            </p>

                            {gedung.length > 1 && (
                                <FormField
                                    label="Gedung Tujuan (opsional jika nomor kamar unik)"
                                    hint="Pilih gedung tujuan agar template & pencocokan nomor kamar tepat sasaran."
                                >
                                    <select
                                        className={selectClass}
                                        value={importForm.data.gedung_id}
                                        onChange={(e) =>
                                            importForm.setData(
                                                'gedung_id',
                                                e.target.value,
                                            )
                                        }
                                    >
                                        <option value="">
                                            Otomatis sesuai nomor kamar
                                        </option>
                                        {gedung.map((g) => (
                                            <option key={g.id} value={g.id}>
                                                {g.nama_gedung}
                                            </option>
                                        ))}
                                    </select>
                                </FormField>
                            )}

                            {gedung.length === 1 && (
                                <div className="bg-base-200/70 flex items-center gap-2 rounded-lg px-3 py-2 text-xs">
                                    <CheckCircle2 className="text-primary size-4 shrink-0" />
                                    <span>
                                        Gedung tujuan otomatis:{' '}
                                        <strong>{gedung[0].nama_gedung}</strong>
                                    </span>
                                </div>
                            )}

                            <FormField
                                label="Pilih File Excel (.xlsx / .xls / .csv)"
                                hint="Maksimal 500 baris kamar atau 5 MB. Jika ada 1 baris yang tidak valid, seluruh impor dibatalkan agar data tetap konsisten."
                            >
                                <label className="border-base-300 hover:border-primary/60 bg-base-200/30 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed p-5 text-center transition">
                                    <UploadCloud className="text-primary size-7" />
                                    <span className="text-sm font-medium">
                                        {importForm.data.file
                                            ? importForm.data.file.name
                                            : 'Klik untuk memilih berkas Excel'}
                                    </span>
                                    <span className="text-muted text-xs">
                                        {importForm.data.file
                                            ? `${Math.max(1, Math.round(importForm.data.file.size / 1024))} KB`
                                            : 'Format didukung: .xlsx, .xls, .csv'}
                                    </span>
                                    <input
                                        required
                                        type="file"
                                        accept=".xlsx,.xls,.csv"
                                        className="sr-only"
                                        onChange={(event) =>
                                            importForm.setData(
                                                'file',
                                                event.target.files?.[0] ?? null,
                                            )
                                        }
                                    />
                                </label>
                            </FormField>

                            {importForm.errors.file && (
                                <div
                                    role="alert"
                                    className="alert alert-error text-xs"
                                >
                                    <AlertTriangle className="size-4 shrink-0" />
                                    <span>{importForm.errors.file}</span>
                                </div>
                            )}
                        </div>

                        <div className="modal-action mt-0">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => {
                                    setImportOpen(false);
                                    importForm.reset('file');
                                    importForm.clearErrors();
                                }}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                disabled={
                                    importForm.processing ||
                                    !importForm.data.file
                                }
                                className="gap-1.5"
                            >
                                <FileUp className="size-4" />
                                {importForm.processing
                                    ? 'Mengimpor…'
                                    : 'Impor Aset Per Kamar'}
                            </Button>
                        </div>
                    </form>
                </div>
            </Modal>

            {/* Drawer Edit/Input Aset Per Kamar */}
            <Drawer
                open={drawerOpen}
                onClose={() => {
                    inventoryForm.clearErrors();
                    setDrawerOpen(false);
                    setEditingRoom(null);
                }}
                title={
                    editingRoom
                        ? `Aset Kamar ${editingRoom.nomor_kamar}`
                        : 'Input Aset Kamar'
                }
                width="w-full max-w-2xl"
                footer={
                    <div className="flex justify-end gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                                inventoryForm.clearErrors();
                                setDrawerOpen(false);
                                setEditingRoom(null);
                            }}
                        >
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            form="room-inventory-form"
                            disabled={inventoryForm.processing}
                        >
                            {inventoryForm.processing
                                ? 'Menyimpan…'
                                : 'Simpan Aset Kamar'}
                        </Button>
                    </div>
                }
            >
                <form
                    id="room-inventory-form"
                    onSubmit={saveInventory}
                    className="space-y-4"
                >
                    <FormField label="Pilih Kamar">
                        <select
                            className={selectClass}
                            value={inventoryForm.data.kamar_id}
                            onChange={(e) =>
                                handleRoomSelectChange(e.target.value)
                            }
                            required
                        >
                            {room_inventories.map((room) => (
                                <option
                                    key={room.kamar_id}
                                    value={room.kamar_id}
                                >
                                    {gedung.length > 1
                                        ? `${room.gedung_nama} · `
                                        : ''}
                                    Kamar {room.nomor_kamar} ({room.lantai_nama}
                                    )
                                </option>
                            ))}
                        </select>
                    </FormField>

                    {/* 1. Kasur */}
                    <div className="border-base-300 space-y-3 rounded-xl border p-4">
                        <h3 className="text-sm font-bold text-emerald-800">
                            1. Kasur
                        </h3>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <FormField label="Jumlah yang ada">
                                <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    required
                                    className={inputClass}
                                    value={inventoryForm.data.kasur_jumlah}
                                    onChange={(e) =>
                                        inventoryForm.setData(
                                            'kasur_jumlah',
                                            Math.max(0, Number(e.target.value)),
                                        )
                                    }
                                />
                            </FormField>
                            <FormField label="Jenis (Spring Bed/Busa)">
                                <input
                                    list="kasur-jenis-list"
                                    className={inputClass}
                                    placeholder="Spring Bed / Busa"
                                    value={inventoryForm.data.kasur_jenis}
                                    onChange={(e) =>
                                        inventoryForm.setData(
                                            'kasur_jenis',
                                            e.target.value,
                                        )
                                    }
                                />
                                <datalist id="kasur-jenis-list">
                                    {KASUR_JENIS_OPTIONS.map((opt) => (
                                        <option key={opt} value={opt} />
                                    ))}
                                </datalist>
                            </FormField>
                            <FormField label="Jumlah Kurang / Penggantian">
                                <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    required
                                    className={inputClass}
                                    value={inventoryForm.data.kasur_kurang}
                                    onChange={(e) =>
                                        inventoryForm.setData(
                                            'kasur_kurang',
                                            Math.max(0, Number(e.target.value)),
                                        )
                                    }
                                />
                            </FormField>
                        </div>
                        <FormField label="Catatan Kasur (Opsional)">
                            <input
                                type="text"
                                className={inputClass}
                                placeholder="Catatan kekurangan / pergantian kasur…"
                                value={inventoryForm.data.kasur_catatan}
                                onChange={(e) =>
                                    inventoryForm.setData(
                                        'kasur_catatan',
                                        e.target.value,
                                    )
                                }
                            />
                        </FormField>
                    </div>

                    {/* 2. Dipan */}
                    <div className="border-base-300 space-y-3 rounded-xl border p-4">
                        <h3 className="text-sm font-bold text-sky-800">
                            2. Dipan
                        </h3>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <FormField label="Jumlah yang ada">
                                <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    required
                                    className={inputClass}
                                    value={inventoryForm.data.dipan_jumlah}
                                    onChange={(e) =>
                                        inventoryForm.setData(
                                            'dipan_jumlah',
                                            Math.max(0, Number(e.target.value)),
                                        )
                                    }
                                />
                            </FormField>
                            <FormField label="Jenis (Dipan Besi/Kayu/Spring Bed)">
                                <input
                                    list="dipan-jenis-list"
                                    className={inputClass}
                                    placeholder="Dipan Besi / Kayu / Spring Bed"
                                    value={inventoryForm.data.dipan_jenis}
                                    onChange={(e) =>
                                        inventoryForm.setData(
                                            'dipan_jenis',
                                            e.target.value,
                                        )
                                    }
                                />
                                <datalist id="dipan-jenis-list">
                                    {DIPAN_JENIS_OPTIONS.map((opt) => (
                                        <option key={opt} value={opt} />
                                    ))}
                                </datalist>
                            </FormField>
                            <FormField label="Jumlah Kurang / Perbaikan">
                                <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    required
                                    className={inputClass}
                                    value={inventoryForm.data.dipan_kurang}
                                    onChange={(e) =>
                                        inventoryForm.setData(
                                            'dipan_kurang',
                                            Math.max(0, Number(e.target.value)),
                                        )
                                    }
                                />
                            </FormField>
                        </div>
                        <FormField label="Catatan Dipan (Opsional)">
                            <input
                                type="text"
                                className={inputClass}
                                placeholder="Catatan kekurangan / perbaikan dipan…"
                                value={inventoryForm.data.dipan_catatan}
                                onChange={(e) =>
                                    inventoryForm.setData(
                                        'dipan_catatan',
                                        e.target.value,
                                    )
                                }
                            />
                        </FormField>
                    </div>

                    {/* 3–6: Meja, Kursi, Lemari, Lampu */}
                    {(
                        [
                            {
                                title: '3. Meja belajar',
                                color: 'text-amber-800',
                                jumlahKey: 'meja_jumlah',
                                kurangKey: 'meja_kurang',
                                catatanKey: 'meja_catatan',
                                placeholder:
                                    'Catatan kekurangan / perbaikan meja belajar…',
                            },
                            {
                                title: '4. Kursi belajar',
                                color: 'text-purple-800',
                                jumlahKey: 'kursi_jumlah',
                                kurangKey: 'kursi_kurang',
                                catatanKey: 'kursi_catatan',
                                placeholder:
                                    'Catatan kekurangan / perbaikan kursi belajar…',
                            },
                            {
                                title: '5. Lemari pakaian',
                                color: 'text-teal-800',
                                jumlahKey: 'lemari_jumlah',
                                kurangKey: 'lemari_kurang',
                                catatanKey: 'lemari_catatan',
                                placeholder:
                                    'Catatan kekurangan / perbaikan lemari pakaian…',
                            },
                            {
                                title: '6. Lampu kamar',
                                color: 'text-orange-800',
                                jumlahKey: 'lampu_jumlah',
                                kurangKey: 'lampu_kurang',
                                catatanKey: 'lampu_catatan',
                                placeholder:
                                    'Catatan kekurangan / penggantian lampu kamar…',
                            },
                        ] as const
                    ).map((section) => (
                        <div
                            key={section.title}
                            className="border-base-300 space-y-3 rounded-xl border p-4"
                        >
                            <h3 className={`text-sm font-bold ${section.color}`}>
                                {section.title}
                            </h3>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <FormField label="Jumlah yang ada">
                                    <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        required
                                        className={inputClass}
                                        value={
                                            inventoryForm.data[
                                                section.jumlahKey
                                            ]
                                        }
                                        onChange={(e) =>
                                            inventoryForm.setData(
                                                section.jumlahKey,
                                                Math.max(
                                                    0,
                                                    Number(e.target.value),
                                                ),
                                            )
                                        }
                                    />
                                </FormField>
                                <FormField label="Jumlah Kurang / Perbaikan">
                                    <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        required
                                        className={inputClass}
                                        value={
                                            inventoryForm.data[
                                                section.kurangKey
                                            ]
                                        }
                                        onChange={(e) =>
                                            inventoryForm.setData(
                                                section.kurangKey,
                                                Math.max(
                                                    0,
                                                    Number(e.target.value),
                                                ),
                                            )
                                        }
                                    />
                                </FormField>
                            </div>
                            <FormField label="Catatan (Opsional)">
                                <input
                                    type="text"
                                    className={inputClass}
                                    placeholder={section.placeholder}
                                    value={
                                        inventoryForm.data[section.catatanKey]
                                    }
                                    onChange={(e) =>
                                        inventoryForm.setData(
                                            section.catatanKey,
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                        </div>
                    ))}
                </form>
            </Drawer>
        </div>
    );
}
