import { useState, type FormEvent } from 'react';
import { useForm } from '@inertiajs/react';
import { ClipboardCheck, Eye, Plus, Trash2 } from 'lucide-react';
import { update } from '@/routes/andalas/checkout/inspection';
import {
    Badge,
    Button,
    ConfirmDialog,
    DataTable,
    Drawer,
    FormField,
    IconButton,
    inputClass,
    PageHeader,
    StatusBadge,
    type DataColumn,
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

type TableRow = Row & {
    mahasiswa_nama: string;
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
    const form = useForm({
        status: 'selesai',
        catatan: '',
        asset_checks: [] as AssetCheck[],
        findings: [] as GeneralFinding[],
    });
    const rows: TableRow[] = checkout.map((row) => {
        const selectedRoom = row.placement?.kamar;
        const building = selectedRoom?.lantai?.gedung?.nama_gedung;

        return {
            ...row,
            mahasiswa_nama: row.mahasiswa?.user?.nama ?? '-',
            lokasi: [
                building,
                selectedRoom?.nomor_kamar &&
                    `Kamar ${selectedRoom.nomor_kamar}`,
            ]
                .filter(Boolean)
                .join(' / '),
            status_inspeksi: row.inspection?.status ?? 'menunggu',
        };
    });
    const selected = rows.find((item) => item.id === selectedId) ?? null;
    const room = selected?.placement?.kamar;
    const done =
        selected?.inspection?.status === 'selesai' ||
        selected?.status === 'selesai';
    const savedFindings = (selected?.inspection?.findings ?? []).filter(
        (item) => !item.aset_id,
    );

    function openInspection(row: TableRow) {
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

    const columns: DataColumn<TableRow>[] = [
        { key: 'mahasiswa_nama', label: 'Mahasiswa' },
        { key: 'lokasi', label: 'Gedung / kamar' },
        {
            key: 'status_kamar_checkout',
            label: 'Status Kamar',
            render: (row) =>
                row.all_room_occupants_checked_out ? (
                    <Badge color="green">
                        Seluruh penghuni checkout · Siap dicek
                    </Badge>
                ) : (
                    <Badge color="yellow">
                        {row.room_pending_checkouts ?? 1}/
                        {row.room_active_occupants ?? 1} penghuni checkout
                    </Badge>
                ),
        },
        {
            key: 'status_inspeksi',
            label: 'Status inspeksi',
            render: (row) => <StatusBadge status={row.status_inspeksi} />,
            filter: {
                type: 'select',
                options: ['menunggu', 'berlangsung', 'selesai'],
            },
        },
        {
            key: 'status',
            label: 'Status checkout',
            render: (row) => <StatusBadge status={row.status} />,
        },
        {
            key: 'aksi',
            label: 'Aksi',
            action: true,
            render: (row) => {
                const isDone =
                    row.inspection?.status === 'selesai' ||
                    row.status === 'selesai';

                return (
                    <IconButton
                        label={
                            isDone ? 'Lihat hasil inspeksi' : 'Periksa kamar'
                        }
                        icon={isDone ? Eye : ClipboardCheck}
                        tone={
                            isDone
                                ? 'text-info hover:bg-info/10'
                                : 'text-primary hover:bg-primary/10'
                        }
                        onClick={() => openInspection(row)}
                    />
                );
            },
        },
    ];

    return (
        <div className="space-y-4">
            <PageHeader
                title="Inspeksi Check-out"
                subtitle="Hitung aset dan catat kondisinya. Selisih atau kerusakan otomatis menjadi tiket teknisi."
            />

            <DataTable
                columns={columns}
                data={rows}
                searchKeys={[
                    'mahasiswa_nama',
                    'lokasi',
                    'status_inspeksi',
                    'status',
                ]}
                searchPlaceholder="Cari mahasiswa, kamar, atau status..."
                emptyMessage="Belum ada pengajuan checkout untuk diperiksa."
            />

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
