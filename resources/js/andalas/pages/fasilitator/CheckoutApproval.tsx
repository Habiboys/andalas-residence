import { useMemo, useState } from 'react';
import { router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    ClipboardCheck,
    DoorOpen,
    Eye,
    Info,
    LogOut,
    User,
    Users,
    Wrench,
} from 'lucide-react';
import { complete } from '@/routes/andalas/checkout';
import {
    Badge,
    Button,
    ConfirmDialog,
    DataTable,
    Modal,
    PageHeader,
    StatusBadge,
    type DataColumn,
} from '../../components/ui';
import {
    InspectionResultView,
    type InspectionRecord,
} from '../../components/organisms/InspectionResultView';
import { formatDate, formatRupiah } from '../../lib/format';

type RoomOccupant = {
    mahasiswa_id: string;
    name: string;
    nim_nip: string;
    remaining_debt: number;
    is_paid: boolean;
    is_target: boolean;
};

type Row = {
    id: string;
    status: string;
    scope?: 'individual' | 'room';
    room_checkout_group_id?: string | null;
    diajukan_at?: string | null;
    alasan?: string | null;
    requires_go_inspection?: boolean;
    occupant_names?: string[];
    occupant_debt?: number;
    room_occupants?: RoomOccupant[];
    room_active_occupants?: number;
    room_pending_checkouts?: number;
    all_room_occupants_checked_out?: boolean;
    requested_by?: { id?: string; nama?: string } | null;
    mahasiswa?: { user?: { nama: string; nim_nip?: string } };
    placement?: {
        kamar?: {
            id?: string;
            nomor_kamar: string;
            status?: string;
            lantai?: {
                gedung?: { kode_gedung?: string; nama_gedung: string };
            };
        };
    };
    inspection?: InspectionRecord | null;
    finalization_checklist?: {
        keys_returned?: boolean;
        room_empty?: boolean;
        admin_complete?: boolean;
        room_status_choice?: string | null;
        bypassed_go_inspection?: boolean;
    } | null;
};

type ActivePlacementRow = {
    id: string;
    mahasiswa_nama: string;
    nim_nip: string;
    lokasi: string;
    tanggal_mulai: string;
    requires_go_inspection?: boolean;
};

type TableRow = Row & {
    mahasiswa_nama: string;
    lokasi: string;
    status_inspeksi: string;
    display_occupants: RoomOccupant[];
    member_count: number;
};

export default function CheckoutApproval({
    checkout = [],
    active_placements = [],
    is_asn_building = false,
    requires_go_building = true,
}: {
    checkout?: Row[];
    active_placements?: ActivePlacementRow[];
    is_asn_building?: boolean;
    requires_go_building?: boolean;
}) {
    const unitTitle = is_asn_building ? 'Unit' : 'Kamar';
    const unitLower = is_asn_building ? 'unit' : 'kamar';
    const [selected, setSelected] = useState<TableRow | null>(null);
    const [inspectPreview, setInspectPreview] = useState<TableRow | null>(null);
    const [showInspectionInModal, setShowInspectionInModal] = useState(false);
    const [initiateTarget, setInitiateTarget] =
        useState<ActivePlacementRow | null>(null);
    const [initiating, setInitiating] = useState(false);

    const form = useForm<{
        keys_returned: boolean;
        room_empty: boolean;
        admin_complete: boolean;
        room_status: 'ready' | 'maintenance';
    }>({
        keys_returned: false,
        room_empty: false,
        admin_complete: false,
        room_status: 'ready',
    });

    const { roomRows, individualRows } = useMemo(() => {
        const groupedRooms = new Map<string, Row[]>();
        const standaloneRooms: Row[] = [];
        const individuals: Row[] = [];

        for (const row of checkout) {
            if (row.scope === 'room') {
                if (row.room_checkout_group_id) {
                    const list =
                        groupedRooms.get(row.room_checkout_group_id) ?? [];
                    list.push(row);
                    groupedRooms.set(row.room_checkout_group_id, list);
                } else {
                    standaloneRooms.push(row);
                }
            } else {
                individuals.push(row);
            }
        }

        const toTableRow = (primary: Row, groupMembers?: Row[]): TableRow => {
            const members = groupMembers ?? [primary];
            const lokasi =
                [
                    primary.placement?.kamar?.lantai?.gedung?.nama_gedung,
                    primary.placement?.kamar?.nomor_kamar &&
                        `${unitTitle} ${primary.placement.kamar.nomor_kamar}`,
                ]
                    .filter(Boolean)
                    .join(' / ') || '-';

            const names =
                primary.occupant_names && primary.occupant_names.length > 0
                    ? primary.occupant_names
                    : members.map((m) => m.mahasiswa?.user?.nama ?? '-');

            const bestInspection =
                members.find((m) => m.inspection?.status === 'selesai')
                    ?.inspection ?? primary.inspection;

            const statusInspeksi =
                primary.requires_go_inspection === false
                    ? 'tidak_perlu'
                    : (bestInspection?.status ?? 'menunggu');

            const hasPending = members.some((m) => m.status !== 'selesai');
            const effectiveStatus = hasPending
                ? (members.find((m) => m.status !== 'selesai')?.status ??
                  primary.status)
                : primary.status;

            const occupantMap = new Map<string, RoomOccupant>();
            for (const m of members) {
                for (const occ of m.room_occupants ?? []) {
                    const prev = occupantMap.get(occ.mahasiswa_id);
                    occupantMap.set(occ.mahasiswa_id, {
                        ...occ,
                        is_target: Boolean(prev?.is_target || occ.is_target),
                    });
                }
            }

            return {
                ...primary,
                status: effectiveStatus,
                inspection: bestInspection,
                mahasiswa_nama: names.join(', '),
                lokasi,
                status_inspeksi: statusInspeksi,
                display_occupants: Array.from(occupantMap.values()),
                member_count: names.length,
            };
        };

        const rooms: TableRow[] = [
            ...Array.from(groupedRooms.values()).map((members) => {
                const preferred =
                    members.find(
                        (m) =>
                            m.inspection?.status === 'selesai' ||
                            (m.inspection?.findings?.length ?? 0) > 0,
                    ) ?? members[0];
                return toTableRow(preferred, members);
            }),
            ...standaloneRooms.map((r) => toTableRow(r)),
        ];

        const indivs: TableRow[] = individuals.map((r) => toTableRow(r));

        return { roomRows: rooms, individualRows: indivs };
    }, [checkout]);

    function openFinalizeModal(row: TableRow) {
        form.clearErrors();
        form.setData({
            keys_returned: false,
            room_empty: false,
            admin_complete: false,
            room_status:
                row.inspection?.ready_for_checkin === false
                    ? 'maintenance'
                    : 'ready',
        });
        setShowInspectionInModal(false);
        setSelected(row);
    }

    function renderInspectionCell(row: TableRow) {
        if (row.requires_go_inspection === false) {
            return <Badge color="gray">Tanpa cek GO</Badge>;
        }
        if (row.status_inspeksi === 'selesai') {
            const ready = row.inspection?.ready_for_checkin;
            return (
                <div className="flex flex-wrap items-center gap-1">
                    {ready === true ? (
                        <Badge color="green">Ready</Badge>
                    ) : ready === false ? (
                        <Badge color="red">Tidak Ready</Badge>
                    ) : (
                        <Badge color="green">Selesai</Badge>
                    )}
                </div>
            );
        }
        return <Badge color="yellow">Belum dicek GO</Badge>;
    }

    function renderActionsCell(row: TableRow) {
        const isDone = row.status === 'selesai';
        const hasInspectionResult =
            row.requires_go_inspection !== false &&
            row.status_inspeksi === 'selesai' &&
            Boolean(row.inspection);

        return (
            <div className="flex flex-wrap items-center gap-1.5">
                {hasInspectionResult && (
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="gap-1"
                        onClick={() => setInspectPreview(row)}
                    >
                        <Eye className="size-3.5" />
                        Hasil GO
                    </Button>
                )}
                {isDone ? (
                    <Badge color="green">Sudah Selesai</Badge>
                ) : (
                    <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        className="gap-1"
                        onClick={() => openFinalizeModal(row)}
                    >
                        <CheckCircle2 className="size-3.5" />
                        Finalisasi Check-out
                    </Button>
                )}
            </div>
        );
    }

    const roomColumns: DataColumn<TableRow>[] = [
        { key: 'lokasi', label: `Gedung / ${unitTitle}` },
        {
            key: 'mahasiswa_nama',
            label: `Penghuni ${unitTitle}`,
            render: (row) => (
                <div className="space-y-0.5">
                    <p className="text-sm font-medium">{row.mahasiswa_nama}</p>
                    <p className="text-muted text-xs">
                        {row.member_count} penghuni
                        {row.requested_by?.nama
                            ? ` · Diajukan ${row.requested_by.nama}`
                            : ''}
                    </p>
                </div>
            ),
        },
        {
            key: 'diajukan_at',
            label: 'Tanggal Ajuan',
            render: (row) => formatDate(row.diajukan_at),
        },
        ...(requires_go_building
            ? [
                  {
                      key: 'status_inspeksi',
                      label: 'Inspeksi GO',
                      render: renderInspectionCell,
                      filter: {
                          type: 'select' as const,
                          options: [
                              'menunggu',
                              'berlangsung',
                              'selesai',
                              'tidak_perlu',
                          ],
                      },
                  },
              ]
            : []),
        {
            key: 'status',
            label: 'Status',
            render: (row) => <StatusBadge status={row.status} />,
        },
        ...(requires_go_building
            ? [
                  {
                      key: 'catatan',
                      label: 'Catatan GO',
                      render: (row: TableRow) => (
                          <span className="line-clamp-2 max-w-[200px] text-xs">
                              {row.inspection?.catatan ?? '-'}
                          </span>
                      ),
                  },
              ]
            : []),
        {
            key: 'aksi',
            label: 'Aksi',
            action: true,
            render: renderActionsCell,
        },
    ];

    const individualColumns: DataColumn<TableRow>[] = [
        {
            key: 'mahasiswa_nama',
            label: 'Penghuni',
            render: (row) => (
                <div className="space-y-0.5">
                    <p className="text-sm font-medium">{row.mahasiswa_nama}</p>
                    {row.mahasiswa?.user?.nim_nip && (
                        <p className="text-identifier text-muted text-xs">
                            {row.mahasiswa.user.nim_nip}
                        </p>
                    )}
                </div>
            ),
        },
        { key: 'lokasi', label: `Gedung / ${unitTitle}` },
        {
            key: 'diajukan_at',
            label: 'Tanggal Ajuan',
            render: (row) => formatDate(row.diajukan_at),
        },
        ...(requires_go_building
            ? [
                  {
                      key: 'status_inspeksi',
                      label: 'Inspeksi GO',
                      render: renderInspectionCell,
                      filter: {
                          type: 'select' as const,
                          options: [
                              'menunggu',
                              'berlangsung',
                              'selesai',
                              'tidak_perlu',
                          ],
                      },
                  },
              ]
            : []),
        {
            key: 'status',
            label: 'Status',
            render: (row) => <StatusBadge status={row.status} />,
        },
        ...(requires_go_building
            ? [
                  {
                      key: 'catatan',
                      label: 'Catatan GO',
                      render: (row: TableRow) => (
                          <span className="line-clamp-2 max-w-[200px] text-xs">
                              {row.inspection?.catatan ?? '-'}
                          </span>
                      ),
                  },
              ]
            : []),
        {
            key: 'aksi',
            label: 'Aksi',
            action: true,
            render: renderActionsCell,
        },
    ];

    const placementColumns: DataColumn<ActivePlacementRow>[] = [
        { key: 'mahasiswa_nama', label: 'Penghuni' },
        { key: 'nim_nip', label: is_asn_building ? 'NIP' : 'NIM / NIP' },
        { key: 'lokasi', label: `Gedung / ${unitTitle}` },
        { key: 'tanggal_mulai', label: 'Mulai Huni' },
        {
            key: 'aksi',
            label: 'Aksi',
            action: true,
            render: (row) => (
                <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setInitiateTarget(row)}
                >
                    <LogOut className="mr-1.5 size-3.5" />
                    Proses Checkout
                </Button>
            ),
        },
    ];

    function submitFinalize(event: React.FormEvent) {
        event.preventDefault();
        if (!selected) {
            return;
        }
        const emptiesRoom =
            selected.scope === 'room' ||
            (selected.room_active_occupants ?? 0) <= 1;
        form.transform((values) => ({
            keys_returned: values.keys_returned,
            room_empty: values.room_empty,
            admin_complete: values.admin_complete,
            room_status: emptiesRoom ? values.room_status : null,
        }));
        form.post(complete.url({ checkoutRequest: selected.id }), {
            preserveScroll: true,
            onSuccess: () => setSelected(null),
        });
    }

    function initiateCheckout() {
        if (!initiateTarget) {
            return;
        }
        setInitiating(true);
        router.post(
            `/andalas/checkout/initiate/${initiateTarget.id}`,
            {
                alasan: 'Checkout diproses oleh fasilitator gedung.',
                scope: 'individual',
            },
            {
                preserveScroll: true,
                onFinish: () => {
                    setInitiating(false);
                    setInitiateTarget(null);
                },
            },
        );
    }

    const selectedIsRoom = selected?.scope === 'room';
    const selectedEmptiesRoom =
        selectedIsRoom || (selected?.room_active_occupants ?? 0) <= 1;
    const selectedHasUnpaidTarget = (selected?.display_occupants ?? []).some(
        (occ) => occ.is_target && occ.remaining_debt > 0,
    );

    return (
        <div className="space-y-6">
            <PageHeader
                title="Finalisasi & Monitor Check-out"
                subtitle={
                    is_asn_building
                        ? 'Kelola dan finalisasi pengajuan check-out penghuni Rusun ASN. Finalisasi dilakukan langsung tanpa inspeksi GO.'
                        : requires_go_building
                          ? 'Kelola pengajuan check-out per kamar dan per orang. Finalisasi tetap dapat dilakukan meski pemeriksaan GO belum selesai.'
                          : 'Kelola dan finalisasi pengajuan check-out penghuni gedung penugasan Anda (tanpa inspeksi GO).'
                }
            />

            {/* Table 1: Check-out Per Kamar (hidden for ASN unless room-scoped rows exist) */}
            {(!is_asn_building || roomRows.length > 0) && (
                <section className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="flex items-center gap-2 text-base font-bold">
                                <Users className="text-primary size-4" />
                                Check-out Per {unitTitle} ({roomRows.length})
                            </h2>
                            <p className="text-muted text-xs">
                                Seluruh penghuni {unitLower} melakukan check-out
                                bersama. Finalisasi sekaligus memperbarui status{' '}
                                {unitLower} (Ready / Maintenance).
                            </p>
                        </div>
                    </div>
                    <DataTable
                        columns={roomColumns}
                        data={roomRows}
                        searchKeys={[
                            'lokasi',
                            'mahasiswa_nama',
                            'status_inspeksi',
                            'status',
                        ]}
                        searchPlaceholder={`Cari ${unitLower} atau penghuni (per ${unitLower})...`}
                        emptyMessage={`Belum ada pengajuan check-out per ${unitLower}.`}
                    />
                </section>
            )}

            {/* Table 2: Check-out Per Orang / Pengajuan Check-out Unit (ASN) */}
            <section className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="flex items-center gap-2 text-base font-bold">
                            <User className="text-primary size-4" />
                            {is_asn_building
                                ? `Pengajuan Check-out Unit (${individualRows.length})`
                                : `Check-out Per Orang (${individualRows.length})`}
                        </h2>
                        <p className="text-muted text-xs">
                            {is_asn_building
                                ? 'Pengajuan check-out penghuni Rusun ASN. Finalisasi memperbarui status penghuni dan status unit (Ready / Maintenance).'
                                : 'Pengajuan check-out individu. Finalisasi hanya mengubah status penghuni yang bersangkutan tanpa mengubah status kamar.'}
                        </p>
                    </div>
                </div>
                <DataTable
                    columns={individualColumns}
                    data={individualRows}
                    searchKeys={[
                        'mahasiswa_nama',
                        'lokasi',
                        'status_inspeksi',
                        'status',
                    ]}
                    searchPlaceholder={
                        is_asn_building
                            ? 'Cari penghuni atau nomor unit...'
                            : 'Cari penghuni atau kamar (per orang)...'
                    }
                    emptyMessage={
                        is_asn_building
                            ? 'Belum ada pengajuan check-out unit.'
                            : 'Belum ada pengajuan check-out per orang.'
                    }
                />
            </section>

            {/* Table 3: Direct Checkout Active Placements */}
            {active_placements.length > 0 && (
                <section className="space-y-2.5 pt-1">
                    <div>
                        <h2 className="text-base font-semibold">
                            Checkout Langsung Penghuni Aktif (
                            {active_placements.length})
                        </h2>
                        <p className="text-muted text-xs">
                            Fasilitator dapat langsung menginisiasi checkout
                            penghuni gedung tanpa menunggu penghuni mengajukan
                            mandiri.
                        </p>
                    </div>
                    <DataTable
                        columns={placementColumns}
                        data={active_placements}
                        searchKeys={['mahasiswa_nama', 'nim_nip', 'lokasi']}
                        searchPlaceholder={`Cari penghuni aktif atau nomor ${unitLower}...`}
                        emptyMessage="Semua penghuni aktif sudah memiliki pengajuan checkout."
                    />
                </section>
            )}

            {/* Finalisasi Check-out Popup Modal */}
            <Modal
                open={selected !== null}
                onClose={() => !form.processing && setSelected(null)}
                title={
                    is_asn_building
                        ? 'Finalisasi Check-out Unit'
                        : selectedIsRoom
                          ? 'Finalisasi Check-out Per Kamar'
                          : 'Finalisasi Check-out Per Orang'
                }
                width="w-11/12 max-w-2xl"
            >
                {selected && (
                    <form onSubmit={submitFinalize} className="space-y-5 text-sm">
                        {/* Header summary */}
                        <div className="border-base-300 bg-base-200/40 flex flex-wrap items-start justify-between gap-2 rounded-xl border p-3.5">
                            <div>
                                <p className="font-bold">{selected.lokasi}</p>
                                <p className="text-muted text-xs">
                                    {selectedIsRoom
                                        ? `${selected.member_count} penghuni · Check-out se${unitLower}`
                                        : `Penghuni: ${selected.mahasiswa_nama}`}
                                </p>
                            </div>
                            <Badge color={selectedIsRoom ? 'blue' : 'gray'}>
                                {is_asn_building
                                    ? 'Rusun ASN'
                                    : selectedIsRoom
                                      ? 'Per Kamar'
                                      : 'Per Orang'}
                            </Badge>
                        </div>

                        {/* GO Inspection Status Banner */}
                        {selected.requires_go_inspection === false ? (
                            <div className="border-info/40 bg-info/10 flex items-start gap-2 rounded-xl border p-3 text-xs">
                                <Info className="text-info mt-0.5 size-4 shrink-0" />
                                <p>
                                    {is_asn_building
                                        ? 'Pengajuan check-out Rusun ASN tidak memerlukan pemeriksaan oleh GO. Anda dapat langsung menyelesaikan finalisasi check-out unit.'
                                        : 'Pengajuan ini tidak memerlukan pemeriksaan kamar oleh GO (gedung Nakes / ASN atau masih ada penghuni lain yang menetap di kamar). Anda dapat langsung menyelesaikan finalisasi check-out.'}
                                </p>
                            </div>
                        ) : selected.status_inspeksi === 'selesai' &&
                          selected.inspection ? (
                            <div className="border-base-300 bg-base-100 space-y-2.5 rounded-xl border p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 text-xs">
                                        <ClipboardCheck className="text-primary size-4" />
                                        <span className="font-semibold">
                                            Hasil Inspeksi GO:
                                        </span>
                                        {selected.inspection
                                            .ready_for_checkin === true ? (
                                            <Badge color="green">
                                                Ready untuk Check-in
                                            </Badge>
                                        ) : selected.inspection
                                              .ready_for_checkin === false ? (
                                            <Badge color="red">
                                                Tidak Ready untuk Check-in
                                            </Badge>
                                        ) : (
                                            <Badge color="green">Selesai</Badge>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-xs gap-1"
                                        onClick={() =>
                                            setShowInspectionInModal(
                                                (prev) => !prev,
                                            )
                                        }
                                    >
                                        {showInspectionInModal
                                            ? 'Sembunyikan Detail'
                                            : 'Lihat Detail'}
                                        {showInspectionInModal ? (
                                            <ChevronUp className="size-3.5" />
                                        ) : (
                                            <ChevronDown className="size-3.5" />
                                        )}
                                    </button>
                                </div>
                                {showInspectionInModal && (
                                    <div className="border-base-200 border-t pt-2.5">
                                        <InspectionResultView
                                            inspection={selected.inspection}
                                            compact
                                        />
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                                <p>
                                    <strong>Belum diperiksa GO.</strong> Anda
                                    tetap dapat melanjutkan finalisasi check-out
                                    ini untuk kebutuhan mendesak tanpa menunggu
                                    inspeksi GO.
                                </p>
                            </div>
                        )}

                        {/* Room Occupants & Billing List */}
                        <section className="space-y-2">
                            <h3 className="text-xs font-bold uppercase tracking-wide">
                                Daftar Penghuni {unitTitle} &amp; Tagihan
                            </h3>
                            <div className="border-base-300 bg-base-100 divide-base-200 divide-y overflow-hidden rounded-xl border">
                                {selected.display_occupants.length === 0 ? (
                                    <p className="text-muted p-3 text-xs">
                                        Tidak ada data penghuni {unitLower}.
                                    </p>
                                ) : (
                                    selected.display_occupants.map((occ) => (
                                        <div
                                            key={occ.mahasiswa_id}
                                            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:text-sm"
                                        >
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="font-semibold">
                                                        {occ.name}
                                                    </span>
                                                    {occ.is_target ? (
                                                        <Badge color="blue">
                                                            Check-out
                                                        </Badge>
                                                    ) : (
                                                        <Badge color="gray">
                                                            Tetap Huni
                                                        </Badge>
                                                    )}
                                                </div>
                                                <p className="text-identifier text-muted text-xs">
                                                    {occ.nim_nip}
                                                </p>
                                            </div>
                                            <div className="text-right">
                                                {occ.is_paid ||
                                                occ.remaining_debt <= 0 ? (
                                                    <Badge color="green">
                                                        Lunas
                                                    </Badge>
                                                ) : (
                                                    <span className="text-error font-semibold">
                                                        {formatRupiah(
                                                            occ.remaining_debt,
                                                        )}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                            {selectedHasUnpaidTarget && (
                                <p className="text-muted text-xs">
                                    {is_asn_building
                                        ? 'Catatan: Sisa tagihan yang belum lunas tetap tercatat sebagai kewajiban penghuni dan perlu diselesaikan ke bagian keuangan.'
                                        : 'Catatan: Sisa tagihan yang belum lunas tetap tercatat sebagai kewajiban penghuni dan wajib dilunasi untuk penerbitan surat bebas asrama.'}
                                </p>
                            )}
                        </section>

                        {/* 3 Finalization Checkboxes */}
                        <section className="space-y-2">
                            <h3 className="text-xs font-bold uppercase tracking-wide">
                                Checklist Administrasi Check-out
                            </h3>
                            <div className="border-base-300 bg-base-100 space-y-2 rounded-xl border p-3">
                                <label className="flex cursor-pointer items-center gap-2.5 text-xs sm:text-sm">
                                    <input
                                        type="checkbox"
                                        className="checkbox checkbox-primary checkbox-sm"
                                        checked={form.data.keys_returned}
                                        onChange={(e) =>
                                            form.setData(
                                                'keys_returned',
                                                e.target.checked,
                                            )
                                        }
                                    />
                                    <span>Kunci sudah dikembalikan</span>
                                </label>
                                <label className="flex cursor-pointer items-center gap-2.5 text-xs sm:text-sm">
                                    <input
                                        type="checkbox"
                                        className="checkbox checkbox-primary checkbox-sm"
                                        checked={form.data.room_empty}
                                        onChange={(e) =>
                                            form.setData(
                                                'room_empty',
                                                e.target.checked,
                                            )
                                        }
                                    />
                                    <span>{unitTitle} sudah kosong</span>
                                </label>
                                <label className="flex cursor-pointer items-center gap-2.5 text-xs sm:text-sm">
                                    <input
                                        type="checkbox"
                                        className="checkbox checkbox-primary checkbox-sm"
                                        checked={form.data.admin_complete}
                                        onChange={(e) =>
                                            form.setData(
                                                'admin_complete',
                                                e.target.checked,
                                            )
                                        }
                                    />
                                    <span>
                                        Administrasi Check-Out sudah lengkap
                                    </span>
                                </label>
                            </div>
                        </section>

                        {/* Room Status Update (Per Kamar or Sole Occupant emptying the room) */}
                        <section className="space-y-2">
                            <h3 className="text-xs font-bold uppercase tracking-wide">
                                Status {unitTitle}
                            </h3>
                            {selectedEmptiesRoom ? (
                                <div className="grid gap-2.5 sm:grid-cols-2">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            form.setData('room_status', 'ready')
                                        }
                                        className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                                            form.data.room_status === 'ready'
                                                ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20'
                                                : 'border-base-300 hover:bg-base-200/40'
                                        }`}
                                    >
                                        <DoorOpen className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                                        <div>
                                            <p className="text-xs font-bold">
                                                Ready
                                            </p>
                                            <p className="text-[11px] opacity-75">
                                                {unitTitle} siap dihuni kembali
                                                (kosong / tersedia).
                                            </p>
                                        </div>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            form.setData(
                                                'room_status',
                                                'maintenance',
                                            )
                                        }
                                        className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                                            form.data.room_status ===
                                            'maintenance'
                                                ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20'
                                                : 'border-base-300 hover:bg-base-200/40'
                                        }`}
                                    >
                                        <Wrench className="mt-0.5 size-4 shrink-0 text-amber-600" />
                                        <div>
                                            <p className="text-xs font-bold">
                                                Maintenance
                                            </p>
                                            <p className="text-[11px] opacity-75">
                                                {unitTitle} perlu perbaikan dan
                                                dikunci dari pemesanan baru.
                                            </p>
                                        </div>
                                    </button>
                                </div>
                            ) : (
                                <div className="border-base-300 bg-base-200/40 rounded-xl border p-3 text-xs opacity-80">
                                    Check-out per orang tidak mengubah status{' '}
                                    {unitLower}. Hanya status penghuni yang
                                    check-out yang akan diperbarui menjadi{' '}
                                    <strong>Keluar</strong>.
                                </div>
                            )}
                        </section>

                        {Object.entries(form.errors).map(([key, error]) => (
                            <p
                                key={key}
                                className="text-error text-xs"
                                role="alert"
                            >
                                {String(error)}
                            </p>
                        ))}

                        <div className="border-base-200 flex flex-wrap justify-end gap-2 border-t pt-3">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={form.processing}
                                onClick={() => setSelected(null)}
                            >
                                Batal
                            </Button>
                            <Button type="submit" disabled={form.processing}>
                                {form.processing
                                    ? 'Menyimpan...'
                                    : 'Simpan & Finalisasi'}
                            </Button>
                        </div>
                    </form>
                )}
            </Modal>

            {/* Standalone GO Inspection Result Preview Modal */}
            <Modal
                open={inspectPreview !== null}
                onClose={() => setInspectPreview(null)}
                title={
                    inspectPreview
                        ? `Hasil Inspeksi · ${inspectPreview.lokasi}`
                        : 'Hasil Inspeksi'
                }
                width="w-11/12 max-w-xl"
            >
                {inspectPreview && (
                    <InspectionResultView
                        inspection={inspectPreview.inspection}
                    />
                )}
            </Modal>

            {/* Direct Checkout Confirmation */}
            {initiateTarget !== null && (
                <ConfirmDialog
                    open={initiateTarget !== null}
                    onClose={() => !initiating && setInitiateTarget(null)}
                    title="Proses Checkout Penghuni"
                    confirmLabel="Ya, Ajukan Checkout"
                    loading={initiating}
                    onConfirm={initiateCheckout}
                    message={
                        initiateTarget.requires_go_inspection === false
                            ? `Ajukan checkout untuk ${initiateTarget.mahasiswa_nama} (${initiateTarget.lokasi})? Gedung ini tidak memerlukan inspeksi GO dan akan langsung siap difinalisasi.`
                            : `Ajukan checkout untuk ${initiateTarget.mahasiswa_nama} (${initiateTarget.lokasi})? GO gedung akan mendapat notifikasi untuk memeriksa kondisi kamar.`
                    }
                />
            )}
        </div>
    );
}
