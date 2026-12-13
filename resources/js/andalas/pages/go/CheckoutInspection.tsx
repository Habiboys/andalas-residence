import { useMemo, useState, type FormEvent } from 'react';
import { useForm } from '@inertiajs/react';
import {
    Building2,
    CheckCircle2,
    ClipboardCheck,
    Clock,
    DoorOpen,
    Eye,
    Package,
    Plus,
    Search,
    Trash2,
    User as UserIcon,
} from 'lucide-react';
import { update } from '@/routes/andalas/checkout/inspection';
import {
    Badge,
    Button,
    ConfirmDialog,
    Drawer,
    FormField,
    inputClass,
    PageHeader,
    StatusBadge,
} from '../../components/ui';

type Asset = {
    id: string;
    nama_aset: string;
    kode_inventaris: string;
    jumlah: number;
};

type AssetCheck = {
    aset_id: string;
    actual_quantity: number;
    condition: string;
    note: string;
    expected_quantity?: number;
    name?: string;
};

type GeneralFinding = {
    aset_id: null;
    description: string;
    severity: 'rusak_ringan' | 'rusak_berat' | 'hilang';
};

type Row = {
    id: string;
    status: string;
    room_active_occupants?: number;
    room_pending_checkouts?: number;
    all_room_occupants_checked_out?: boolean;
    mahasiswa?: { user?: { nama: string } };
    placement?: {
        kamar?: {
            nomor_kamar: string;
            aset?: Asset[];
            lantai?: { gedung?: { nama_gedung: string } };
        };
    };
    inspection?: {
        status: string;
        catatan?: string;
        asset_checks?: AssetCheck[];
        findings?: Array<{
            id: string;
            aset_id?: string | null;
            description: string;
            severity: string;
        }>;
    };
};

type RoomInspectionCard = Row & {
    mahasiswa_nama: string;
    building_name: string;
    room_number: string;
    lokasi: string;
    status_inspeksi: string;
};

export default function CheckoutInspection({
    checkout = [],
}: {
    checkout?: Row[];
}) {
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [confirmComplete, setConfirmComplete] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [buildingFilter, setBuildingFilter] = useState<string>('all');
    const form = useForm({
        status: 'selesai',
        catatan: '',
        asset_checks: [] as AssetCheck[],
        findings: [] as GeneralFinding[],
    });
    const rows: RoomInspectionCard[] = useMemo(
        () =>
            checkout.map((row) => {
                const selectedRoom = row.placement?.kamar;
                const building =
                    selectedRoom?.lantai?.gedung?.nama_gedung ??
                    'Gedung Belum Ditentukan';
                const roomNumber = selectedRoom?.nomor_kamar ?? '-';

                return {
                    ...row,
                    mahasiswa_nama: row.mahasiswa?.user?.nama ?? '-',
                    building_name: building,
                    room_number: roomNumber,
                    lokasi: [
                        selectedRoom?.lantai?.gedung?.nama_gedung,
                        selectedRoom?.nomor_kamar &&
                            `Kamar ${selectedRoom.nomor_kamar}`,
                    ]
                        .filter(Boolean)
                        .join(' · '),
                    status_inspeksi: row.inspection?.status ?? 'menunggu',
                };
            }),
        [checkout],
    );
    const selected = rows.find((item) => item.id === selectedId) ?? null;
    const room = selected?.placement?.kamar;
    const done =
        selected?.inspection?.status === 'selesai' ||
        selected?.status === 'selesai';
    const savedFindings = (selected?.inspection?.findings ?? []).filter(
        (item) => !item.aset_id,
    );

    const statusCounts = useMemo(
        () => ({
            all: rows.length,
            menunggu: rows.filter((r) => r.status_inspeksi === 'menunggu')
                .length,
            berlangsung: rows.filter((r) => r.status_inspeksi === 'berlangsung')
                .length,
            selesai: rows.filter((r) => r.status_inspeksi === 'selesai').length,
        }),
        [rows],
    );

    const buildings = useMemo(
        () =>
            Array.from(new Set(rows.map((r) => r.building_name))).sort((a, b) =>
                a.localeCompare(b),
            ),
        [rows],
    );

    const filteredRows = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        return rows.filter((row) => {
            if (statusFilter !== 'all' && row.status_inspeksi !== statusFilter) {
                return false;
            }
            if (
                buildingFilter !== 'all' &&
                row.building_name !== buildingFilter
            ) {
                return false;
            }
            if (!needle) {
                return true;
            }
            return (
                row.room_number.toLowerCase().includes(needle) ||
                row.building_name.toLowerCase().includes(needle) ||
                row.mahasiswa_nama.toLowerCase().includes(needle) ||
                row.status_inspeksi.toLowerCase().includes(needle)
            );
        });
    }, [rows, searchQuery, statusFilter, buildingFilter]);

    const groupedByBuilding = useMemo(() => {
        const map = new Map<string, RoomInspectionCard[]>();
        for (const item of filteredRows) {
            const list = map.get(item.building_name) ?? [];
            list.push(item);
            map.set(item.building_name, list);
        }
        return Array.from(map.entries());
    }, [filteredRows]);

    function openInspection(row: RoomInspectionCard) {
        const selectedRoom = row.placement?.kamar;
        const savedChecks = new Map(
            (row.inspection?.asset_checks ?? []).map((item) => [
                item.aset_id,
                item,
            ]),
        );
        form.clearErrors();
        setConfirmComplete(false);
        form.setData({
            status: 'selesai',
            catatan: row.inspection?.catatan ?? '',
            asset_checks: (selectedRoom?.aset ?? []).map((asset) => {
                const existing = savedChecks.get(asset.id);
                return {
                    aset_id: asset.id,
                    actual_quantity:
                        existing?.actual_quantity ?? asset.jumlah ?? 1,
                    condition: existing?.condition ?? 'baik',
                    note: existing?.note ?? '',
                };
            }),
            findings: [],
        });
        setSelectedId(row.id);
    }

    function closeInspection() {
        setConfirmComplete(false);
        setSelectedId(null);
        form.clearErrors();
    }

    function updateCheck(
        index: number,
        key: 'actual_quantity' | 'condition' | 'note',
        value: number | string,
    ) {
        form.setData(
            'asset_checks',
            form.data.asset_checks.map((item, position) =>
                position === index ? { ...item, [key]: value } : item,
            ),
        );
    }

    function saveDraft() {
        if (!selected) {
            return;
        }

        form.transform((values) => ({ ...values, status: 'berlangsung' }));
        form.put(update.url({ checkoutRequest: selected.id }), {
            preserveScroll: true,
            onSuccess: closeInspection,
        });
    }

    function submitInspection(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (!selected) {
            return;
        }

        setConfirmComplete(true);
    }

    function confirmFinalize() {
        if (!selected) {
            return;
        }

        form.transform((values) => ({ ...values, status: 'selesai' }));
        form.put(update.url({ checkoutRequest: selected.id }), {
            onSuccess: closeInspection,
            onError: () => setConfirmComplete(false),
        });
    }

    return (
        <div className="space-y-4">
            <PageHeader
                title="Inspeksi Check-out"
                subtitle="Pilih kamar yang mengajukan check-out untuk memeriksa kondisi aset. Kerusakan otomatis menjadi tiket teknisi."
            />

            {/* Compact mobile search + quick status pills */}
            <div className="space-y-2.5">
                <label className="relative block">
                    <span className="sr-only">
                        Cari kamar, gedung, atau penghuni
                    </span>
                    <Search
                        className="text-base-content/45 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                        aria-hidden="true"
                    />
                    <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari nomor kamar, gedung, atau penghuni..."
                        className={`${inputClass} pl-9`}
                    />
                </label>

                <div
                    className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                    role="group"
                    aria-label="Filter status inspeksi"
                >
                    {[
                        {
                            key: 'all',
                            label: 'Semua',
                            count: statusCounts.all,
                        },
                        {
                            key: 'menunggu',
                            label: 'Menunggu',
                            count: statusCounts.menunggu,
                        },
                        {
                            key: 'berlangsung',
                            label: 'Berlangsung',
                            count: statusCounts.berlangsung,
                        },
                        {
                            key: 'selesai',
                            label: 'Selesai',
                            count: statusCounts.selesai,
                        },
                    ].map((tab) => {
                        const active = statusFilter === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setStatusFilter(tab.key)}
                                className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                                    active
                                        ? 'border-primary bg-primary text-primary-content'
                                        : 'border-base-300 bg-base-100 text-base-content/75 hover:bg-base-200'
                                }`}
                            >
                                <span>{tab.label}</span>
                                <span
                                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                                        active
                                            ? 'bg-primary-content/20 text-primary-content'
                                            : 'bg-base-200 text-base-content/70'
                                    }`}
                                >
                                    {tab.count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {buildings.length > 1 && (
                    <div
                        className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                        role="group"
                        aria-label="Filter gedung"
                    >
                        <button
                            type="button"
                            onClick={() => setBuildingFilter('all')}
                            className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                                buildingFilter === 'all'
                                    ? 'border-neutral bg-neutral text-neutral-content'
                                    : 'border-base-300 bg-base-100 text-base-content/70'
                            }`}
                        >
                            Semua Gedung
                        </button>
                        {buildings.map((building) => (
                            <button
                                key={building}
                                type="button"
                                onClick={() => setBuildingFilter(building)}
                                className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                                    buildingFilter === building
                                        ? 'border-neutral bg-neutral text-neutral-content'
                                        : 'border-base-300 bg-base-100 text-base-content/70'
                                }`}
                            >
                                {building}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Room map cards grouped by building */}
            {groupedByBuilding.length === 0 ? (
                <div className="border-base-300 bg-base-200/40 flex flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-10 text-center">
                    <div className="bg-base-100 border-base-300 text-base-content/45 mb-3 flex size-12 items-center justify-center rounded-2xl border">
                        <DoorOpen className="size-6" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold">
                        {rows.length === 0
                            ? 'Belum ada kamar yang mengajukan check-out'
                            : 'Tidak ada kamar sesuai filter pencarian'}
                    </p>
                    <p className="text-base-content/60 mt-1 max-w-xs text-xs">
                        {rows.length === 0
                            ? 'Kamar yang siap diperiksa akan tampil sebagai kartu kamar di halaman ini.'
                            : 'Ubah kata kunci pencarian atau pilih tab status lainnya.'}
                    </p>
                </div>
            ) : (
                <div className="space-y-5">
                    {groupedByBuilding.map(([buildingName, items]) => (
                        <section
                            key={buildingName}
                            aria-label={`Kamar inspeksi ${buildingName}`}
                            className="space-y-2.5"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-base-content flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                                    <Building2
                                        className="text-primary size-4"
                                        aria-hidden="true"
                                    />
                                    <span>{buildingName}</span>
                                </h2>
                                <span className="badge badge-ghost badge-sm">
                                    {items.length} kamar
                                </span>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                                {items.map((row) => {
                                    const isDone =
                                        row.inspection?.status === 'selesai' ||
                                        row.status === 'selesai';
                                    const isInProgress =
                                        !isDone &&
                                        row.status_inspeksi === 'berlangsung';
                                    const assetCount =
                                        row.placement?.kamar?.aset?.length ?? 0;

                                    const roomTileTone = isDone
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                        : isInProgress
                                          ? 'border-sky-300 bg-sky-50 text-sky-800'
                                          : 'border-amber-300 bg-amber-50 text-amber-800';

                                    return (
                                        <div
                                            key={row.id}
                                            className="border-base-300 bg-base-100 hover:border-primary/50 flex flex-col justify-between gap-3 rounded-2xl border p-3.5 shadow-xs transition"
                                        >
                                            <div className="space-y-2.5">
                                                <div className="flex items-start justify-between gap-2.5">
                                                    <div className="flex min-w-0 items-center gap-2.5">
                                                        <div
                                                            className={`flex h-12 min-w-12 shrink-0 flex-col items-center justify-center rounded-xl border px-2 text-center ${roomTileTone}`}
                                                        >
                                                            <span className="text-[9px] font-semibold uppercase leading-none opacity-75">
                                                                Kamar
                                                            </span>
                                                            <span className="mt-0.5 text-sm font-bold leading-tight">
                                                                {
                                                                    row.room_number
                                                                }
                                                            </span>
                                                        </div>
                                                        <div className="min-w-0">
                                                            <p className="truncate text-sm font-bold">
                                                                Kamar{' '}
                                                                {
                                                                    row.room_number
                                                                }
                                                            </p>
                                                            <p className="text-base-content/65 flex items-center gap-1 truncate text-xs">
                                                                <UserIcon
                                                                    className="size-3 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                                <span className="truncate">
                                                                    {
                                                                        row.mahasiswa_nama
                                                                    }
                                                                </span>
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <StatusBadge
                                                        status={
                                                            row.status_inspeksi
                                                        }
                                                    />
                                                </div>

                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {row.all_room_occupants_checked_out ? (
                                                        <Badge color="green">
                                                            <span className="inline-flex items-center gap-1">
                                                                <CheckCircle2 className="size-3" />
                                                                Seluruh penghuni
                                                                checkout · Siap
                                                                dicek
                                                            </span>
                                                        </Badge>
                                                    ) : (
                                                        <Badge color="yellow">
                                                            <span className="inline-flex items-center gap-1">
                                                                <Clock className="size-3" />
                                                                {row.room_pending_checkouts ??
                                                                    1}
                                                                /
                                                                {row.room_active_occupants ??
                                                                    1}{' '}
                                                                penghuni
                                                                checkout
                                                            </span>
                                                        </Badge>
                                                    )}
                                                    <span className="text-base-content/60 inline-flex items-center gap-1 rounded-full bg-base-200 px-2 py-0.5 text-[11px] font-medium">
                                                        <Package
                                                            className="size-3"
                                                            aria-hidden="true"
                                                        />
                                                        {assetCount} aset
                                                    </span>
                                                </div>
                                            </div>

                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={
                                                    isDone
                                                        ? 'secondary'
                                                        : 'primary'
                                                }
                                                className="w-full gap-1.5"
                                                onClick={() =>
                                                    openInspection(row)
                                                }
                                            >
                                                {isDone ? (
                                                    <>
                                                        <Eye
                                                            className="size-4"
                                                            aria-hidden="true"
                                                        />
                                                        Lihat Hasil Inspeksi
                                                    </>
                                                ) : isInProgress ? (
                                                    <>
                                                        <ClipboardCheck
                                                            className="size-4"
                                                            aria-hidden="true"
                                                        />
                                                        Lanjut Inspeksi
                                                    </>
                                                ) : (
                                                    <>
                                                        <ClipboardCheck
                                                            className="size-4"
                                                            aria-hidden="true"
                                                        />
                                                        Periksa Kamar
                                                    </>
                                                )}
                                            </Button>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    ))}
                </div>
            )}

            <Drawer
                open={selected !== null}
                onClose={closeInspection}
                title={done ? 'Hasil inspeksi kamar' : 'Inspeksi kamar'}
                footer={
                    !done ? (
                        <div className="flex flex-wrap justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={closeInspection}
                                disabled={form.processing}
                            >
                                Batal
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={saveDraft}
                                disabled={form.processing}
                            >
                                Simpan sementara
                            </Button>
                            <Button
                                type="submit"
                                form="inspection-form"
                                disabled={form.processing}
                            >
                                {form.processing
                                    ? 'Menyimpan...'
                                    : 'Selesaikan pemeriksaan'}
                            </Button>
                        </div>
                    ) : undefined
                }
            >
                {selected && (
                    <div className="space-y-5">
                        <div className="space-y-1 text-sm">
                            <p className="font-semibold">
                                {selected.mahasiswa_nama}
                            </p>
                            <p className="text-muted">{selected.lokasi}</p>
                            <StatusBadge status={selected.status_inspeksi} />
                        </div>

                        {done ? (
                            <div className="space-y-3">
                                <p>
                                    {selected.inspection?.catatan ??
                                        'Pemeriksaan selesai.'}
                                </p>
                                {(selected.inspection?.asset_checks ?? []).map(
                                    (check) => (
                                        <div
                                            key={check.aset_id}
                                            className="border-base-300 flex flex-wrap justify-between gap-2 border-t pt-3 text-sm"
                                        >
                                            <span>{check.name}</span>
                                            <span>
                                                Fisik {check.actual_quantity} /
                                                tercatat{' '}
                                                {check.expected_quantity}{' '}
                                                &middot; {check.condition}
                                            </span>
                                        </div>
                                    ),
                                )}
                                {savedFindings.length > 0 && (
                                    <div className="border-base-300 space-y-2 border-t pt-3">
                                        <p className="text-sm font-semibold">
                                            Temuan Kerusakan Kamar Tercatat (
                                            {savedFindings.length})
                                        </p>
                                        {savedFindings.map((finding) => (
                                            <div
                                                key={finding.id}
                                                className="border-base-300 bg-base-200/40 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                                            >
                                                <span>
                                                    {finding.description}
                                                </span>
                                                <StatusBadge
                                                    status={finding.severity}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <form
                                id="inspection-form"
                                className="space-y-5"
                                onSubmit={submitInspection}
                            >
                                <FormField label="Catatan pemeriksaan">
                                    <textarea
                                        required
                                        className={inputClass}
                                        value={form.data.catatan}
                                        onChange={(event) =>
                                            form.setData(
                                                'catatan',
                                                event.target.value,
                                            )
                                        }
                                    />
                                </FormField>

                                <section className="space-y-3">
                                    <h3 className="font-medium">
                                        Hitung aset kamar
                                    </h3>
                                    {(room?.aset ?? []).length === 0 && (
                                        <p className="text-muted text-sm">
                                            Tidak ada aset yang tercatat di
                                            kamar ini.
                                        </p>
                                    )}
                                    {(room?.aset ?? []).map((asset, index) => {
                                        const check =
                                            form.data.asset_checks[index];

                                        if (!check) {
                                            return null;
                                        }

                                        return (
                                            <div
                                                key={asset.id}
                                                className="border-base-300 grid gap-3 border-t pt-3"
                                            >
                                                <div>
                                                    <p className="font-medium">
                                                        {asset.nama_aset}
                                                    </p>
                                                    <p className="text-muted text-sm">
                                                        {asset.kode_inventaris}{' '}
                                                        &middot; tercatat{' '}
                                                        {asset.jumlah ?? 1}
                                                    </p>
                                                </div>
                                                <div className="grid gap-3 sm:grid-cols-2">
                                                    <FormField label="Jumlah fisik">
                                                        <input
                                                            required
                                                            type="number"
                                                            min={0}
                                                            max={
                                                                asset.jumlah ??
                                                                1
                                                            }
                                                            className={
                                                                inputClass
                                                            }
                                                            value={
                                                                check.actual_quantity
                                                            }
                                                            onChange={(event) =>
                                                                updateCheck(
                                                                    index,
                                                                    'actual_quantity',
                                                                    Number(
                                                                        event
                                                                            .target
                                                                            .value,
                                                                    ),
                                                                )
                                                            }
                                                        />
                                                        <p className="text-muted mt-1 text-xs">
                                                            Maksimal{' '}
                                                            {asset.jumlah ?? 1}{' '}
                                                            unit sesuai catatan.
                                                        </p>
                                                    </FormField>
                                                    <FormField label="Kondisi">
                                                        <select
                                                            className={
                                                                inputClass
                                                            }
                                                            value={
                                                                check.condition
                                                            }
                                                            onChange={(event) =>
                                                                updateCheck(
                                                                    index,
                                                                    'condition',
                                                                    event.target
                                                                        .value,
                                                                )
                                                            }
                                                        >
                                                            <option value="baik">
                                                                Baik
                                                            </option>
                                                            <option value="rusak_ringan">
                                                                Rusak ringan
                                                            </option>
                                                            <option value="rusak_berat">
                                                                Rusak berat
                                                            </option>
                                                            <option value="hilang">
                                                                Hilang
                                                            </option>
                                                        </select>
                                                    </FormField>
                                                </div>
                                                {(check.actual_quantity <
                                                    (asset.jumlah ?? 1) ||
                                                    check.condition !==
                                                        'baik') && (
                                                    <FormField label="Catatan temuan">
                                                        <textarea
                                                            required
                                                            className={
                                                                inputClass
                                                            }
                                                            placeholder="Jelaskan kerusakan atau selisih jumlah"
                                                            value={check.note}
                                                            onChange={(event) =>
                                                                updateCheck(
                                                                    index,
                                                                    'note',
                                                                    event.target
                                                                        .value,
                                                                )
                                                            }
                                                        />
                                                    </FormField>
                                                )}
                                            </div>
                                        );
                                    })}
                                </section>

                                <section className="border-base-200 space-y-3 border-t pt-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h3 className="font-semibold">
                                                Temuan Kerusakan Kamar Lainnya
                                                (Non-Aset)
                                            </h3>
                                            <p className="text-muted text-xs">
                                                Misal: dinding retak, kunci
                                                pintu rusak, lampu mati, atau
                                                keran bocor. Otomatis mengirim
                                                notifikasi ke Fasilitator &amp;
                                                Pimpinan.
                                            </p>
                                        </div>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            onClick={() =>
                                                form.setData('findings', [
                                                    ...form.data.findings,
                                                    {
                                                        aset_id: null,
                                                        description: '',
                                                        severity:
                                                            'rusak_ringan',
                                                    },
                                                ])
                                            }
                                        >
                                            <Plus className="mr-1 size-3.5" />
                                            Tambah Kerusakan
                                        </Button>
                                    </div>
                                    {savedFindings.length > 0 && (
                                        <div className="border-base-300 bg-base-200/40 space-y-2 rounded-xl border p-3">
                                            <p className="text-xs font-semibold">
                                                Temuan yang sudah tercatat (
                                                {savedFindings.length})
                                            </p>
                                            {savedFindings.map((finding) => (
                                                <div
                                                    key={finding.id}
                                                    className="bg-base-100 border-base-200 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs"
                                                >
                                                    <span>
                                                        {finding.description}
                                                    </span>
                                                    <StatusBadge
                                                        status={
                                                            finding.severity
                                                        }
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    {form.data.findings.map((finding, idx) => (
                                        <div
                                            key={idx}
                                            className="border-base-300 bg-base-200/30 space-y-2.5 rounded-xl border p-3"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-semibold">
                                                    Kerusakan #{idx + 1}
                                                </span>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-xs text-error"
                                                    onClick={() =>
                                                        form.setData(
                                                            'findings',
                                                            form.data.findings.filter(
                                                                (_, i) =>
                                                                    i !== idx,
                                                            ),
                                                        )
                                                    }
                                                >
                                                    <Trash2 className="size-3.5" />
                                                </button>
                                            </div>
                                            <FormField label="Tingkat kerusakan">
                                                <select
                                                    className={inputClass}
                                                    value={finding.severity}
                                                    onChange={(e) =>
                                                        form.setData(
                                                            'findings',
                                                            form.data.findings.map(
                                                                (item, i) =>
                                                                    i === idx
                                                                        ? {
                                                                              ...item,
                                                                              severity:
                                                                                  e
                                                                                      .target
                                                                                      .value as GeneralFinding['severity'],
                                                                          }
                                                                        : item,
                                                            ),
                                                        )
                                                    }
                                                >
                                                    <option value="rusak_ringan">
                                                        Rusak ringan
                                                    </option>
                                                    <option value="rusak_berat">
                                                        Rusak berat
                                                    </option>
                                                    <option value="hilang">
                                                        Hilang / tidak lengkap
                                                    </option>
                                                </select>
                                            </FormField>
                                            <FormField label="Deskripsi kerusakan">
                                                <textarea
                                                    required
                                                    className={inputClass}
                                                    placeholder="Jelaskan kondisi kerusakan kamar..."
                                                    value={finding.description}
                                                    onChange={(e) =>
                                                        form.setData(
                                                            'findings',
                                                            form.data.findings.map(
                                                                (item, i) =>
                                                                    i === idx
                                                                        ? {
                                                                              ...item,
                                                                              description:
                                                                                  e
                                                                                      .target
                                                                                      .value,
                                                                          }
                                                                        : item,
                                                            ),
                                                        )
                                                    }
                                                />
                                            </FormField>
                                        </div>
                                    ))}
                                </section>

                                {Object.entries(form.errors).map(
                                    ([key, error]) => (
                                        <p
                                            key={key}
                                            className="text-error text-sm"
                                        >
                                            {String(error)}
                                        </p>
                                    ),
                                )}
                            </form>
                        )}
                    </div>
                )}
            </Drawer>
            {confirmComplete && selected && (
                <ConfirmDialog
                    open={confirmComplete}
                    onClose={() =>
                        !form.processing && setConfirmComplete(false)
                    }
                    onConfirm={confirmFinalize}
                    loading={form.processing}
                    title="Selesaikan Inspeksi Checkout"
                    confirmLabel={
                        form.processing
                            ? 'Menyimpan...'
                            : 'Ya, Selesaikan Inspeksi'
                    }
                    message={`Tandai inspeksi ${selected.mahasiswa_nama} (${selected.lokasi}) sebagai selesai? Status tidak dapat diubah setelah diselesaikan dan akan diteruskan ke fasilitator.`}
                />
            )}
        </div>
    );
}
