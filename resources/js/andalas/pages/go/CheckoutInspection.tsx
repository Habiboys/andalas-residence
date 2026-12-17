import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    Building2,
    CheckCircle2,
    ClipboardCheck,
    Clock,
    DoorOpen,
    Eye,
    Info,
    Plus,
    Search,
    Sparkles,
    Trash2,
    User as UserIcon,
    Users,
    Wrench,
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
import {
    InspectionResultView,
    type BuildingChecklistTemplate,
    type ChecklistItemAnswer,
    type ChecklistItemCondition,
    type CleanlinessAnswer,
    type InspectionRecord,
} from '../../components/organisms/InspectionResultView';

type GeneralFinding = {
    aset_id: null;
    description: string;
    severity: 'rusak_ringan' | 'rusak_berat' | 'hilang';
};

type Row = {
    id: string;
    status: string;
    scope?: 'individual' | 'room';
    room_checkout_group_id?: string | null;
    occupant_names?: string[];
    room_active_occupants?: number;
    room_pending_checkouts?: number;
    all_room_occupants_checked_out?: boolean;
    requires_go_inspection?: boolean;
    mahasiswa?: { user?: { nama: string } };
    placement?: {
        kamar?: {
            nomor_kamar: string;
            lantai?: {
                gedung?: { kode_gedung?: string; nama_gedung: string };
            };
        };
    };
    inspection?: InspectionRecord | null;
};

type RoomInspectionCard = Row & {
    mahasiswa_nama: string;
    building_code: string;
    building_name: string;
    room_number: string;
    lokasi: string;
    status_inspeksi: string;
};

const FALLBACK_TEMPLATE: BuildingChecklistTemplate = {
    code: 'A',
    label: '(A) RPX',
    items: [
        { key: 'item_kunci_pintu', label: 'Kunci Pintu' },
        { key: 'item_kunci_lemari', label: 'Kunci Lemari' },
        { key: 'item_lampu_kamar', label: 'Lampu Kamar' },
        { key: 'item_kursi', label: 'Kursi' },
        { key: 'item_kasur', label: 'Kasur' },
        { key: 'item_jemuran', label: 'Jemuran' },
    ],
    cleanliness: [
        { key: 'clean_kamar_mandi_umum', label: 'Kamar Mandi Umum' },
        { key: 'clean_westafel', label: 'Westafel' },
        { key: 'clean_kamar_penghuni', label: 'Kamar Penghuni' },
        { key: 'clean_jendela', label: 'Jendela' },
        { key: 'clean_lemari_dan_laci', label: 'Lemari dan Laci' },
        { key: 'clean_meja_belajar', label: 'Meja Belajar' },
        { key: 'clean_kasur', label: 'Kasur' },
        { key: 'clean_lantai', label: 'Lantai' },
        { key: 'clean_plafon', label: 'Plafon' },
    ],
};

const CONDITION_OPTIONS: Array<{
    value: ChecklistItemCondition;
    label: string;
    activeClass: string;
}> = [
    {
        value: 'lengkap',
        label: 'Lengkap',
        activeClass: 'border-emerald-500 bg-emerald-50 text-emerald-800',
    },
    {
        value: 'kurang',
        label: 'Kurang',
        activeClass: 'border-amber-500 bg-amber-50 text-amber-800',
    },
    {
        value: 'rusak',
        label: 'Rusak',
        activeClass: 'border-rose-500 bg-rose-50 text-rose-800',
    },
    {
        value: 'tidak_punya',
        label: 'Tidak Punya',
        activeClass: 'border-base-content/50 bg-base-200 text-base-content',
    },
];

export default function CheckoutInspection({
    checkout = [],
    checklists = {},
    go_building_exempt = false,
}: {
    checkout?: Row[];
    checklists?: Record<string, BuildingChecklistTemplate>;
    go_building_exempt?: boolean;
}) {
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [confirmComplete, setConfirmComplete] = useState(false);
    const [validationHint, setValidationHint] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [buildingFilter, setBuildingFilter] = useState<string>('all');

    const form = useForm<{
        status: 'selesai';
        ready_for_checkin: boolean | null;
        catatan: string;
        checklist_data: {
            items: ChecklistItemAnswer[];
            cleanliness: CleanlinessAnswer[];
        };
        findings: GeneralFinding[];
    }>({
        status: 'selesai',
        ready_for_checkin: null,
        catatan: '',
        checklist_data: { items: [], cleanliness: [] },
        findings: [],
    });

    const rows: RoomInspectionCard[] = useMemo(
        () =>
            checkout.map((row) => {
                const selectedRoom = row.placement?.kamar;
                const building =
                    selectedRoom?.lantai?.gedung?.nama_gedung ??
                    'Gedung Belum Ditentukan';
                const buildingCode = (
                    selectedRoom?.lantai?.gedung?.kode_gedung ?? 'A'
                )
                    .trim()
                    .toUpperCase();
                const roomNumber = selectedRoom?.nomor_kamar ?? '-';
                const names =
                    row.occupant_names && row.occupant_names.length > 0
                        ? row.occupant_names.join(', ')
                        : (row.mahasiswa?.user?.nama ?? '-');

                return {
                    ...row,
                    mahasiswa_nama: names,
                    building_code: buildingCode,
                    building_name: building,
                    room_number: roomNumber,
                    lokasi: [building, roomNumber !== '-' && `Kamar ${roomNumber}`]
                        .filter(Boolean)
                        .join(' · '),
                    status_inspeksi: row.inspection?.status ?? 'menunggu',
                };
            }),
        [checkout],
    );

    const selected = rows.find((item) => item.id === selectedId) ?? null;
    const done =
        selected?.inspection?.status === 'selesai' ||
        selected?.status === 'selesai';

    function templateFor(buildingCode: string): BuildingChecklistTemplate {
        return checklists[buildingCode] ?? checklists.A ?? FALLBACK_TEMPLATE;
    }

    const activeTemplate = selected
        ? templateFor(selected.building_code)
        : FALLBACK_TEMPLATE;

    const statusCounts = useMemo(
        () => ({
            all: rows.length,
            menunggu: rows.filter((r) => r.status_inspeksi !== 'selesai')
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
            if (
                statusFilter === 'menunggu' &&
                row.status_inspeksi === 'selesai'
            ) {
                return false;
            }
            if (
                statusFilter === 'selesai' &&
                row.status_inspeksi !== 'selesai'
            ) {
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
                row.mahasiswa_nama.toLowerCase().includes(needle)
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
        const template = templateFor(row.building_code);
        const savedItems = new Map(
            (row.inspection?.checklist_data?.items ?? []).map((item) => [
                item.key,
                item,
            ]),
        );
        const savedClean = new Map(
            (row.inspection?.checklist_data?.cleanliness ?? []).map((item) => [
                item.key,
                item,
            ]),
        );

        form.clearErrors();
        setValidationHint(null);
        setConfirmComplete(false);
        form.setData({
            status: 'selesai',
            ready_for_checkin: row.inspection?.ready_for_checkin ?? null,
            catatan: row.inspection?.catatan ?? '',
            checklist_data: {
                items: template.items.map((entry) => {
                    const existing = savedItems.get(entry.key);
                    return {
                        key: entry.key,
                        label: entry.label,
                        condition: existing?.condition ?? 'lengkap',
                        missing_qty: existing?.missing_qty ?? null,
                        note: existing?.note ?? '',
                    };
                }),
                cleanliness: template.cleanliness.map((entry) => {
                    const existing = savedClean.get(entry.key);
                    return {
                        key: entry.key,
                        label: entry.label,
                        status: existing?.status ?? 'bersih',
                        note: existing?.note ?? '',
                    };
                }),
            },
            findings: [],
        });
        setSelectedId(row.id);
    }

    useEffect(() => {
        if (typeof window === 'undefined' || selectedId !== null) {
            return;
        }
        const targetId = new URLSearchParams(window.location.search).get(
            'checkout',
        );
        if (!targetId) {
            return;
        }
        const match = rows.find((row) => row.id === targetId);
        if (match) {
            openInspection(match);
        }
    }, [rows.length]);

    function closeInspection() {
        setConfirmComplete(false);
        setValidationHint(null);
        setSelectedId(null);
        form.clearErrors();
    }

    function updateItem(
        index: number,
        patch: Partial<ChecklistItemAnswer>,
    ) {
        form.setData('checklist_data', {
            ...form.data.checklist_data,
            items: form.data.checklist_data.items.map((item, idx) =>
                idx === index ? { ...item, ...patch } : item,
            ),
        });
    }

    function updateCleanliness(
        index: number,
        status: CleanlinessAnswer['status'],
    ) {
        form.setData('checklist_data', {
            ...form.data.checklist_data,
            cleanliness: form.data.checklist_data.cleanliness.map((entry, idx) =>
                idx === index ? { ...entry, status } : entry,
            ),
        });
    }

    function addFindingFromItem(label: string) {
        form.setData('findings', [
            ...form.data.findings,
            {
                aset_id: null,
                description: `${label} rusak - `,
                severity: 'rusak_ringan',
            },
        ]);
    }

    function submitInspection(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setValidationHint(null);
        if (!selected) {
            return;
        }
        const missingQtyItem = form.data.checklist_data.items.find(
            (item) =>
                item.condition === 'kurang' &&
                (!item.missing_qty || item.missing_qty < 1),
        );
        if (missingQtyItem) {
            setValidationHint(
                `Isi jumlah kurang untuk "${missingQtyItem.label ?? missingQtyItem.key}".`,
            );
            return;
        }
        if (form.data.ready_for_checkin === null) {
            setValidationHint(
                'Pilih status "Ready" atau "Tidak Ready" untuk check-in terlebih dahulu.',
            );
            return;
        }
        setConfirmComplete(true);
    }

    function confirmFinalize() {
        if (!selected) {
            return;
        }
        form.transform((values) => ({
            ...values,
            status: 'selesai',
            checklist_data: {
                items: values.checklist_data.items.map((item) => ({
                    key: item.key,
                    condition: item.condition,
                    missing_qty:
                        item.condition === 'kurang'
                            ? Number(item.missing_qty ?? 1)
                            : null,
                    note: item.note?.trim() || null,
                })),
                cleanliness: values.checklist_data.cleanliness.map((entry) => ({
                    key: entry.key,
                    status: entry.status,
                    note: entry.note?.trim() || null,
                })),
            },
        }));
        form.put(update.url({ checkoutRequest: selected.id }), {
            onSuccess: closeInspection,
            onError: () => setConfirmComplete(false),
        });
    }

    return (
        <div className="space-y-4">
            <PageHeader
                title="Inspeksi Check-out"
                subtitle="Periksa kelengkapan barang dan kebersihan kamar check-out (khusus Asrama A–H)."
            />

            {go_building_exempt && (
                <div className="border-info/40 bg-info/10 flex items-start gap-2.5 rounded-2xl border p-4 text-xs sm:text-sm">
                    <Info className="text-info mt-0.5 size-4 shrink-0" />
                    <p>
                        Inspeksi kamar oleh GO hanya berlaku untuk{' '}
                        <strong>Asrama A sampai H</strong>. Asrama Nakes dan ASN
                        tidak memerlukan pemeriksaan GO saat check-out.
                    </p>
                </div>
            )}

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
                            label: 'Belum Diinspeksi',
                            count: statusCounts.menunggu,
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
                            ? 'Kamar Asrama A–H yang siap diperiksa akan tampil di halaman ini.'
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
                                    const isRoomScope = row.scope === 'room';
                                    const readyFlag =
                                        row.inspection?.ready_for_checkin;
                                    const tpl = templateFor(row.building_code);

                                    const roomTileTone = isDone
                                        ? readyFlag === false
                                            ? 'border-rose-300 bg-rose-50 text-rose-800'
                                            : 'border-emerald-300 bg-emerald-50 text-emerald-800'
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
                                                            <span className="text-[9px] leading-none font-semibold uppercase opacity-75">
                                                                Kamar
                                                            </span>
                                                            <span className="mt-0.5 text-sm leading-tight font-bold">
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
                                                                {isRoomScope ? (
                                                                    <Users
                                                                        className="size-3 shrink-0"
                                                                        aria-hidden="true"
                                                                    />
                                                                ) : (
                                                                    <UserIcon
                                                                        className="size-3 shrink-0"
                                                                        aria-hidden="true"
                                                                    />
                                                                )}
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
                                                    {isRoomScope ? (
                                                        <Badge color="blue">
                                                            Check-Out Sekamar
                                                        </Badge>
                                                    ) : (
                                                        <Badge color="gray">
                                                            Check-Out Sendiri
                                                        </Badge>
                                                    )}
                                                    {isDone &&
                                                        readyFlag === true && (
                                                            <Badge color="green">
                                                                Ready Check-in
                                                            </Badge>
                                                        )}
                                                    {isDone &&
                                                        readyFlag === false && (
                                                            <Badge color="red">
                                                                Tidak Ready
                                                            </Badge>
                                                        )}
                                                    {!isDone && (
                                                        <Badge color="yellow">
                                                            <span className="inline-flex items-center gap-1">
                                                                <Clock className="size-3" />
                                                                {
                                                                    tpl.items
                                                                        .length
                                                                }{' '}
                                                                barang &middot;{' '}
                                                                {
                                                                    tpl
                                                                        .cleanliness
                                                                        .length
                                                                }{' '}
                                                                kebersihan
                                                            </span>
                                                        </Badge>
                                                    )}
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
                width="max-w-lg"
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
                    <div className="space-y-4">
                        <div className="border-base-300 bg-base-200/40 flex flex-wrap items-start justify-between gap-2 rounded-xl border p-3 text-sm">
                            <div className="min-w-0">
                                <p className="font-semibold">
                                    {selected.lokasi}
                                </p>
                                <p className="text-muted text-xs">
                                    {selected.mahasiswa_nama}
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                    color={
                                        selected.scope === 'room'
                                            ? 'blue'
                                            : 'gray'
                                    }
                                >
                                    {selected.scope === 'room'
                                        ? 'Sekamar'
                                        : 'Per Orang'}
                                </Badge>
                                <StatusBadge
                                    status={selected.status_inspeksi}
                                />
                            </div>
                        </div>

                        {done ? (
                            <InspectionResultView
                                inspection={selected.inspection}
                            />
                        ) : (
                            <form
                                id="inspection-form"
                                className="space-y-5"
                                onSubmit={submitInspection}
                            >
                                {/* Section 1: Pengecekan Barang */}
                                <section className="space-y-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className="flex items-center gap-1.5 text-sm font-bold">
                                            <ClipboardCheck className="text-primary size-4" />
                                            Pengecekan Barang (
                                            {activeTemplate.label})
                                        </h3>
                                        <span className="text-muted text-xs">
                                            {
                                                form.data.checklist_data.items
                                                    .length
                                            }{' '}
                                            item
                                        </span>
                                    </div>
                                    <div className="space-y-2.5">
                                        {form.data.checklist_data.items.map(
                                            (item, index) => (
                                                <div
                                                    key={item.key}
                                                    className="border-base-300 bg-base-100 space-y-2 rounded-xl border p-3"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-xs font-semibold sm:text-sm">
                                                            {index + 1}.{' '}
                                                            {item.label}
                                                        </span>
                                                        {item.condition ===
                                                            'rusak' && (
                                                            <button
                                                                type="button"
                                                                className="btn btn-ghost btn-xs text-error gap-1"
                                                                onClick={() =>
                                                                    addFindingFromItem(
                                                                        item.label ??
                                                                            item.key,
                                                                    )
                                                                }
                                                            >
                                                                <Plus className="size-3" />
                                                                Lapor Teknisi
                                                            </button>
                                                        )}
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                                                        {CONDITION_OPTIONS.map(
                                                            (opt) => {
                                                                const active =
                                                                    item.condition ===
                                                                    opt.value;
                                                                return (
                                                                    <button
                                                                        key={
                                                                            opt.value
                                                                        }
                                                                        type="button"
                                                                        onClick={() =>
                                                                            updateItem(
                                                                                index,
                                                                                {
                                                                                    condition:
                                                                                        opt.value,
                                                                                    missing_qty:
                                                                                        opt.value ===
                                                                                        'kurang'
                                                                                            ? (item.missing_qty ??
                                                                                              1)
                                                                                            : null,
                                                                                },
                                                                            )
                                                                        }
                                                                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                                                                            active
                                                                                ? opt.activeClass
                                                                                : 'border-base-300 bg-base-100 text-base-content/70 hover:bg-base-200/60'
                                                                        }`}
                                                                    >
                                                                        {
                                                                            opt.label
                                                                        }
                                                                    </button>
                                                                );
                                                            },
                                                        )}
                                                    </div>
                                                    {item.condition ===
                                                        'kurang' && (
                                                        <div className="grid gap-2 sm:grid-cols-2">
                                                            <label className="space-y-1 text-xs">
                                                                <span className="font-medium">
                                                                    Jumlah
                                                                    kurang *
                                                                </span>
                                                                <input
                                                                    type="number"
                                                                    min={1}
                                                                    max={100}
                                                                    required
                                                                    className={
                                                                        inputClass
                                                                    }
                                                                    value={
                                                                        item.missing_qty ??
                                                                        ''
                                                                    }
                                                                    onChange={(
                                                                        e,
                                                                    ) =>
                                                                        updateItem(
                                                                            index,
                                                                            {
                                                                                missing_qty:
                                                                                    e
                                                                                        .target
                                                                                        .value ===
                                                                                    ''
                                                                                        ? null
                                                                                        : Number(
                                                                                              e
                                                                                                  .target
                                                                                                  .value,
                                                                                          ),
                                                                            },
                                                                        )
                                                                    }
                                                                />
                                                            </label>
                                                            <label className="space-y-1 text-xs">
                                                                <span className="font-medium">
                                                                    Keterangan
                                                                    (opsional)
                                                                </span>
                                                                <input
                                                                    type="text"
                                                                    className={
                                                                        inputClass
                                                                    }
                                                                    placeholder="Contoh: 1 kunci hilang"
                                                                    value={
                                                                        item.note ??
                                                                        ''
                                                                    }
                                                                    onChange={(
                                                                        e,
                                                                    ) =>
                                                                        updateItem(
                                                                            index,
                                                                            {
                                                                                note: e
                                                                                    .target
                                                                                    .value,
                                                                            },
                                                                        )
                                                                    }
                                                                />
                                                            </label>
                                                        </div>
                                                    )}
                                                    {item.condition ===
                                                        'rusak' && (
                                                        <input
                                                            type="text"
                                                            className={
                                                                inputClass
                                                            }
                                                            placeholder="Keterangan kerusakan (opsional)"
                                                            value={
                                                                item.note ?? ''
                                                            }
                                                            onChange={(e) =>
                                                                updateItem(
                                                                    index,
                                                                    {
                                                                        note: e
                                                                            .target
                                                                            .value,
                                                                    },
                                                                )
                                                            }
                                                        />
                                                    )}
                                                </div>
                                            ),
                                        )}
                                    </div>
                                </section>

                                {/* Section 2: Pengecekan Kebersihan */}
                                <section className="border-base-200 space-y-2.5 border-t pt-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className="flex items-center gap-1.5 text-sm font-bold">
                                            <Sparkles className="text-primary size-4" />
                                            Pengecekan Kebersihan
                                        </h3>
                                        <span className="text-muted text-xs">
                                            {
                                                form.data.checklist_data.cleanliness.filter(
                                                    (c) =>
                                                        c.status === 'bersih',
                                                ).length
                                            }
                                            /
                                            {
                                                form.data.checklist_data
                                                    .cleanliness.length
                                            }{' '}
                                            bersih
                                        </span>
                                    </div>
                                    <div className="border-base-300 bg-base-100 divide-base-200 divide-y overflow-hidden rounded-xl border">
                                        {form.data.checklist_data.cleanliness.map(
                                            (entry, index) => (
                                                <div
                                                    key={entry.key}
                                                    className="flex items-center justify-between gap-2 px-3 py-2.5"
                                                >
                                                    <span className="text-xs font-medium sm:text-sm">
                                                        {entry.label}
                                                    </span>
                                                    <div className="flex shrink-0 items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                updateCleanliness(
                                                                    index,
                                                                    'bersih',
                                                                )
                                                            }
                                                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                                                entry.status ===
                                                                'bersih'
                                                                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                                                                    : 'border-base-300 bg-base-100 text-base-content/70'
                                                            }`}
                                                        >
                                                            Bersih
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                updateCleanliness(
                                                                    index,
                                                                    'tidak_bersih',
                                                                )
                                                            }
                                                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                                                entry.status ===
                                                                'tidak_bersih'
                                                                    ? 'border-rose-500 bg-rose-50 text-rose-800'
                                                                    : 'border-base-300 bg-base-100 text-base-content/70'
                                                            }`}
                                                        >
                                                            Tidak Bersih
                                                        </button>
                                                    </div>
                                                </div>
                                            ),
                                        )}
                                    </div>
                                </section>

                                {/* Section 3: Ready untuk Check-in? */}
                                <section className="border-base-200 space-y-2 border-t pt-4">
                                    <h3 className="text-sm font-bold">
                                        Ready untuk check-in? *
                                    </h3>
                                    <p className="text-muted text-xs">
                                        Status ini menjadi acuan fasilitator
                                        saat memperbarui status kamar.
                                    </p>
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                form.setData(
                                                    'ready_for_checkin',
                                                    true,
                                                )
                                            }
                                            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold transition ${
                                                form.data.ready_for_checkin ===
                                                true
                                                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500/20'
                                                    : 'border-base-300 bg-base-100 text-base-content/75 hover:bg-base-200/50'
                                            }`}
                                        >
                                            <CheckCircle2 className="size-4" />
                                            Ready
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                form.setData(
                                                    'ready_for_checkin',
                                                    false,
                                                )
                                            }
                                            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold transition ${
                                                form.data.ready_for_checkin ===
                                                false
                                                    ? 'border-rose-500 bg-rose-50 text-rose-800 ring-2 ring-rose-500/20'
                                                    : 'border-base-300 bg-base-100 text-base-content/75 hover:bg-base-200/50'
                                            }`}
                                        >
                                            <AlertTriangle className="size-4" />
                                            Tidak Ready
                                        </button>
                                    </div>
                                </section>

                                {/* Section 4: Optional Damage Report to Technician */}
                                <section className="border-base-200 space-y-3 border-t pt-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h3 className="flex items-center gap-1.5 text-sm font-bold">
                                                <Wrench className="text-primary size-4" />
                                                Laporan Kerusakan ke Teknisi
                                                (Opsional)
                                            </h3>
                                            <p className="text-muted text-xs">
                                                Terhubung langsung ke daftar
                                                Laporan GO pada akun teknisi.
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
                                            Tambah Laporan
                                        </Button>
                                    </div>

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

                                {/* Section 5: Optional Note to Facilitator */}
                                <section className="border-base-200 border-t pt-4">
                                    <FormField label="Catatan untuk Fasilitator (opsional)">
                                        <textarea
                                            className={inputClass}
                                            placeholder="Tambahkan catatan bila diperlukan untuk fasilitator..."
                                            value={form.data.catatan}
                                            onChange={(event) =>
                                                form.setData(
                                                    'catatan',
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </FormField>
                                </section>

                                {validationHint && (
                                    <p
                                        className="text-error text-xs font-medium"
                                        role="alert"
                                    >
                                        {validationHint}
                                    </p>
                                )}

                                {Object.entries(form.errors).map(
                                    ([key, error]) => (
                                        <p
                                            key={key}
                                            className="text-error text-xs"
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
                    title="Selesaikan Inspeksi Check-out"
                    confirmLabel={
                        form.processing
                            ? 'Menyimpan...'
                            : 'Ya, Selesaikan Inspeksi'
                    }
                    message={`Simpan hasil inspeksi ${selected.lokasi} dengan status "${form.data.ready_for_checkin ? 'Ready' : 'Tidak Ready'}"? Hasil tidak dapat diubah setelah diselesaikan dan akan diteruskan ke fasilitator.`}
                />
            )}
        </div>
    );
}
