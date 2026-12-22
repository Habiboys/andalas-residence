import { useMemo, useState } from 'react';
import { Link, router, useForm } from '@inertiajs/react';
import { BedDouble, Building2, Plus } from 'lucide-react';
import { show as buildingShow } from '@/routes/andalas/gedung';
import {
    destroy as kamarDestroy,
    show as roomShow,
    store as kamarStore,
    update as kamarUpdate,
} from '@/routes/andalas/kamar';
import { useRoomTypeCatalog, roomTypeName } from '@/andalas/lib/room-types';
import {
    PhotoEditor,
    photoFields,
    photoPaths,
} from '../../components/PhotoGallery';
import {
    Badge,
    Button,
    ConfirmDialog,
    DataTable,
    Drawer,
    FormField,
    PageHeader,
    RowActions,
    StatusBadge,
    inputClass,
    selectClass,
    type DataColumn,
} from '../../components/ui';
import { formatRupiah } from '../../lib/format';
import type { Gedung } from './KelolaBangunan';

type KamarItem = NonNullable<NonNullable<Gedung['lantai']>[number]['kamar']>[number];

type KamarRow = KamarItem & {
    lantai_id: string;
    lantai_nama: string;
    nomor_lantai: number;
    gedung_id: string;
    gedung_nama: string;
    gedung_kode: string;
    gender_peruntukan: string;
};

type Props = {
    gedung: Gedung[];
    scoped_building_only?: boolean;
    assigned_building?: {
        id: string;
        kode_gedung: string;
        nama_gedung: string;
        is_asn?: boolean;
    } | null;
};

const kamarDefaults = {
    gedung_id: '',
    lantai_id: '',
    nomor_kamar: '',
    kapasitas: '2',
    tipe_kamar: 'standar',
    status: 'kosong',
    tarif_per_periode: '',
    ...photoFields(),
};

export default function KelolaKamar({
    gedung,
    scoped_building_only = false,
    assigned_building = null,
}: Props) {
    const isAsnBuilding = Boolean(assigned_building?.is_asn);
    const roomWord = isAsnBuilding ? 'Unit' : 'Kamar';
    const catalog = useRoomTypeCatalog();
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editingKamar, setEditingKamar] = useState<KamarRow | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<KamarRow | null>(null);
    const [deletingBusy, setDeletingBusy] = useState(false);

    const kamarForm = useForm(kamarDefaults);

    const rows = useMemo<KamarRow[]>(() => {
        const list: KamarRow[] = [];
        for (const building of gedung ?? []) {
            for (const floor of building.lantai ?? []) {
                const floorLabel =
                    floor.nama_lantai?.trim() ||
                    `Lantai ${floor.nomor_lantai ?? 1}`;
                for (const room of floor.kamar ?? []) {
                    list.push({
                        ...room,
                        lantai_id: floor.id,
                        lantai_nama: floorLabel,
                        nomor_lantai: Number(floor.nomor_lantai ?? 0),
                        gedung_id: building.id,
                        gedung_nama: building.nama_gedung ?? '—',
                        gedung_kode: building.kode_gedung ?? '—',
                        gender_peruntukan: building.gender_peruntukan ?? '',
                    });
                }
            }
        }
        return list.sort((a, b) => {
            const buildingCmp = a.gedung_nama.localeCompare(b.gedung_nama);
            if (buildingCmp !== 0) {
                return buildingCmp;
            }
            if (a.nomor_lantai !== b.nomor_lantai) {
                return a.nomor_lantai - b.nomor_lantai;
            }
            return (a.nomor_kamar ?? '').localeCompare(
                b.nomor_kamar ?? '',
                undefined,
                { numeric: true },
            );
        });
    }, [gedung]);

    const summary = useMemo(() => {
        let kosong = 0;
        let terisi = 0;
        let maintenance = 0;
        for (const row of rows) {
            if (row.status === 'kosong') {
                kosong += 1;
            } else if (row.status === 'maintenance') {
                maintenance += 1;
            } else {
                terisi += 1;
            }
        }
        return { total: rows.length, kosong, terisi, maintenance };
    }, [rows]);

    const selectedBuilding = useMemo(
        () =>
            (gedung ?? []).find(
                (building) => building.id === kamarForm.data.gedung_id,
            ) ?? null,
        [gedung, kamarForm.data.gedung_id],
    );

    const availableFloors = selectedBuilding?.lantai ?? [];

    const allowedRoomTypes = useMemo(() => {
        const activeTypes = catalog
            .filter((type) => type.active)
            .map((type) => type.code);
        if (!selectedBuilding?.room_types) {
            return activeTypes;
        }
        return activeTypes.filter((code) =>
            selectedBuilding.room_types?.some(
                (definition) =>
                    definition.type === code && definition.enabled,
            ),
        );
    }, [catalog, selectedBuilding]);

    function openCreateDrawer() {
        kamarForm.resetAndClearErrors();
        const firstBuildingWithFloor =
            gedung.find((item) => (item.lantai?.length ?? 0) > 0) ??
            gedung[0] ??
            null;
        const firstFloor = firstBuildingWithFloor?.lantai?.[0] ?? null;
        const firstType = firstBuildingWithFloor?.room_types?.find(
            (definition) => definition.enabled,
        );

        kamarForm.setData({
            ...kamarDefaults,
            gedung_id: firstBuildingWithFloor?.id ?? '',
            lantai_id: firstFloor?.id ?? '',
            tipe_kamar:
                firstBuildingWithFloor?.room_types == null
                    ? 'standar'
                    : (firstType?.type ?? ''),
            kapasitas: String(Math.min(2, firstType?.max_capacity ?? 2)),
        });
        setEditingKamar(null);
        setDrawerOpen(true);
    }

    function openEditDrawer(row: KamarRow) {
        kamarForm.resetAndClearErrors();
        kamarForm.setData({
            ...photoFields(photoPaths(row)),
            gedung_id: row.gedung_id,
            lantai_id: row.lantai_id,
            nomor_kamar: row.nomor_kamar ?? '',
            kapasitas: String(row.kapasitas ?? '2'),
            tipe_kamar: row.tipe_kamar ?? 'standar',
            status: row.status ?? 'kosong',
            tarif_per_periode:
                row.tarif_per_periode != null
                    ? String(row.tarif_per_periode)
                    : '',
        });
        setEditingKamar(row);
        setDrawerOpen(true);
    }

    function handleBuildingChange(gedungId: string) {
        const building =
            gedung.find((item) => item.id === gedungId) ?? null;
        const firstFloor = building?.lantai?.[0] ?? null;
        const firstType = building?.room_types?.find(
            (definition) => definition.enabled,
        );
        kamarForm.setData((current) => ({
            ...current,
            gedung_id: gedungId,
            lantai_id: firstFloor?.id ?? '',
            tipe_kamar:
                building?.room_types == null
                    ? current.tipe_kamar || 'standar'
                    : (firstType?.type ?? ''),
        }));
    }

    function saveKamar(event: React.FormEvent) {
        event.preventDefault();
        kamarForm.transform((form) => {
            const base = {
                photos: form.photos,
                retained_photos: form.retained_photos,
                photo_order: form.photo_order,
                manage_gallery: true,
                ...(editingKamar ? { _method: 'put' } : {}),
                nomor_kamar: form.nomor_kamar,
                kapasitas: Number(form.kapasitas),
                tipe_kamar: form.tipe_kamar,
                status: form.status,
                tarif_per_periode:
                    form.tarif_per_periode === ''
                        ? null
                        : Number(form.tarif_per_periode),
            };
            return editingKamar
                ? base
                : { ...base, lantai_id: form.lantai_id };
        });

        const onSuccess = () => {
            setDrawerOpen(false);
            setEditingKamar(null);
        };

        if (editingKamar) {
            kamarForm.post(kamarUpdate.url({ id: editingKamar.id }), {
                onSuccess,
                forceFormData: true,
            });
        } else {
            kamarForm.post(kamarStore.url(), {
                onSuccess,
                forceFormData: true,
            });
        }
    }

    function confirmDelete() {
        if (!deleteTarget) {
            return;
        }
        setDeletingBusy(true);
        router.delete(kamarDestroy.url({ id: deleteTarget.id }), {
            onSuccess: () => setDeleteTarget(null),
            onFinish: () => setDeletingBusy(false),
        });
    }

    const buildingOptions = useMemo(
        () =>
            (gedung ?? []).map((building) => ({
                value: building.id,
                label: building.nama_gedung ?? building.kode_gedung ?? building.id,
            })),
        [gedung],
    );

    const roomTypeOptions = useMemo(() => {
        const seen = new Set<string>();
        const opts: Array<{ value: string; label: string }> = [];
        for (const row of rows) {
            if (row.tipe_kamar && !seen.has(row.tipe_kamar)) {
                seen.add(row.tipe_kamar);
                opts.push({
                    value: row.tipe_kamar,
                    label: roomTypeName(catalog, row.tipe_kamar),
                });
            }
        }
        return opts;
    }, [rows, catalog]);

    const columns: DataColumn<KamarRow>[] = [
        {
            key: 'nomor_kamar',
            label: 'Kamar',
            render: (row) => (
                <div className="flex items-center gap-2.5">
                    {row.foto ? (
                        <img
                            src={`/storage/${row.foto}`}
                            alt={`Kamar ${row.nomor_kamar}`}
                            className="size-10 rounded-lg object-cover"
                        />
                    ) : (
                        <div className="bg-base-200 text-base-content/40 flex size-10 items-center justify-center rounded-lg">
                            <BedDouble className="size-4" aria-hidden="true" />
                        </div>
                    )}
                    <div>
                        <Link
                            className="link link-primary font-semibold"
                            href={roomShow.url(row.id)}
                        >
                            Kamar {row.nomor_kamar}
                        </Link>
                        <div className="text-muted text-xs">
                            {row.lantai_nama}
                        </div>
                    </div>
                </div>
            ),
        },
        ...(buildingOptions.length > 1
            ? [
                  {
                      key: 'gedung_id',
                      label: 'Gedung',
                      render: (row: KamarRow) => (
                          <div>
                              <Link
                                  className="link link-hover font-medium"
                                  href={buildingShow.url(row.gedung_id)}
                              >
                                  {row.gedung_nama}
                              </Link>
                              <div className="text-muted text-xs">
                                  {row.gedung_kode}
                              </div>
                          </div>
                      ),
                      filter: {
                          type: 'select' as const,
                          options: buildingOptions,
                      },
                  },
              ]
            : []),
        {
            key: 'tipe_kamar',
            label: 'Tipe Kamar',
            render: (row) => (
                <Badge>
                    {row.tipe_kamar
                        ? roomTypeName(catalog, row.tipe_kamar)
                        : '—'}
                </Badge>
            ),
            filter: {
                type: 'select',
                options: roomTypeOptions,
            },
        },
        {
            key: 'kapasitas',
            label: 'Kapasitas',
            render: (row) => <span>{row.kapasitas ?? 0} slot</span>,
        },
        {
            key: 'status',
            label: 'Status',
            render: (row) => <StatusBadge status={row.status ?? ''} />,
            filter: {
                type: 'select',
                options: [
                    { value: 'kosong', label: 'Kosong' },
                    { value: 'terisi_sebagian', label: 'Terisi Sebagian' },
                    { value: 'penuh', label: 'Penuh' },
                    { value: 'maintenance', label: 'Maintenance' },
                ],
            },
        },
        {
            key: 'tarif_per_periode',
            label: 'Tarif Khusus / Tahun',
            render: (row) =>
                row.tarif_per_periode == null
                    ? 'Mengikuti gedung'
                    : formatRupiah(Number(row.tarif_per_periode)),
        },
        {
            key: 'aksi',
            label: 'Aksi',
            action: true,
            render: (row) => (
                <div className="flex justify-end">
                    <RowActions
                        onDetail={() => router.visit(roomShow.url(row.id))}
                        onEdit={() => openEditDrawer(row)}
                        onDelete={() => setDeleteTarget(row)}
                    />
                </div>
            ),
        },
    ];

    return (
        <div className="space-y-5">
            <PageHeader
                title={`Kelola ${roomWord}`}
                subtitle={
                    scoped_building_only
                        ? `Kelola daftar ${roomWord.toLowerCase()} pada ${assigned_building?.nama_gedung ?? 'gedung penugasan Anda'} beserta tipe, kapasitas, foto, dan status ketersediaan.`
                        : 'Daftar seluruh kamar pada semua gedung asrama beserta tipe, kapasitas, foto, dan status ketersediaan.'
                }
                actions={
                    <Button type="button" onClick={openCreateDrawer}>
                        <Plus className="size-4" aria-hidden="true" />
                        Tambah {roomWord}
                    </Button>
                }
            />

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="border-base-300 bg-base-100 rounded-xl border p-4">
                    <p className="text-muted text-xs font-medium uppercase">
                        Total Kamar
                    </p>
                    <p className="mt-1 text-2xl font-bold">{summary.total}</p>
                </div>
                <div className="border-base-300 bg-base-100 rounded-xl border p-4">
                    <p className="text-muted text-xs font-medium uppercase">
                        Kosong
                    </p>
                    <p className="text-success mt-1 text-2xl font-bold">
                        {summary.kosong}
                    </p>
                </div>
                <div className="border-base-300 bg-base-100 rounded-xl border p-4">
                    <p className="text-muted text-xs font-medium uppercase">
                        Terisi / Penuh
                    </p>
                    <p className="text-info mt-1 text-2xl font-bold">
                        {summary.terisi}
                    </p>
                </div>
                <div className="border-base-300 bg-base-100 rounded-xl border p-4">
                    <p className="text-muted text-xs font-medium uppercase">
                        Maintenance
                    </p>
                    <p className="text-warning mt-1 text-2xl font-bold">
                        {summary.maintenance}
                    </p>
                </div>
            </div>

            <DataTable<KamarRow>
                columns={columns}
                data={rows}
                searchKeys={[
                    'nomor_kamar',
                    'gedung_nama',
                    'gedung_kode',
                    'lantai_nama',
                    'tipe_kamar',
                ]}
                searchPlaceholder="Cari nomor kamar, gedung, atau lantai…"
                defaultPerPage={15}
                emptyMessage="Belum ada data kamar. Klik Tambah Kamar untuk menambahkan kamar baru."
            />

            {drawerOpen && (
                <Drawer
                    open={drawerOpen}
                    onClose={() => {
                        setDrawerOpen(false);
                        setEditingKamar(null);
                    }}
                    title={editingKamar ? 'Edit Kamar' : 'Tambah Kamar'}
                    width="w-full max-w-xl"
                    footer={
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => {
                                    setDrawerOpen(false);
                                    setEditingKamar(null);
                                }}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                form="kelola-kamar-form"
                                disabled={
                                    kamarForm.processing ||
                                    (!editingKamar && !kamarForm.data.lantai_id)
                                }
                            >
                                {kamarForm.processing
                                    ? 'Menyimpan…'
                                    : 'Simpan'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id="kelola-kamar-form"
                        onSubmit={saveKamar}
                        className="space-y-3"
                    >
                        {!editingKamar ? (
                            <div className="grid gap-3 sm:grid-cols-2">
                                <FormField label="Gedung">
                                    <select
                                        className={selectClass}
                                        value={kamarForm.data.gedung_id}
                                        onChange={(event) =>
                                            handleBuildingChange(
                                                event.target.value,
                                            )
                                        }
                                        required
                                    >
                                        <option value="">Pilih gedung</option>
                                        {(gedung ?? []).map((building) => (
                                            <option
                                                key={building.id}
                                                value={building.id}
                                            >
                                                {building.nama_gedung}
                                            </option>
                                        ))}
                                    </select>
                                </FormField>
                                <FormField label="Lantai">
                                    <select
                                        className={selectClass}
                                        value={kamarForm.data.lantai_id}
                                        onChange={(event) =>
                                            kamarForm.setData(
                                                'lantai_id',
                                                event.target.value,
                                            )
                                        }
                                        required
                                        disabled={availableFloors.length === 0}
                                    >
                                        <option value="">
                                            {availableFloors.length > 0
                                                ? 'Pilih lantai'
                                                : 'Belum ada lantai'}
                                        </option>
                                        {availableFloors.map((floor) => (
                                            <option
                                                key={floor.id}
                                                value={floor.id}
                                            >
                                                {floor.nama_lantai ||
                                                    `Lantai ${floor.nomor_lantai}`}
                                            </option>
                                        ))}
                                    </select>
                                    {kamarForm.errors.lantai_id && (
                                        <p className="text-error text-sm">
                                            {kamarForm.errors.lantai_id}
                                        </p>
                                    )}
                                </FormField>
                            </div>
                        ) : (
                            <div className="bg-base-200/70 flex items-center gap-2 rounded-lg px-3 py-2 text-xs">
                                <Building2
                                    className="text-primary size-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <span>
                                    <strong>{editingKamar.gedung_nama}</strong>{' '}
                                    · {editingKamar.lantai_nama}
                                </span>
                            </div>
                        )}

                        {!editingKamar &&
                            selectedBuilding &&
                            availableFloors.length === 0 && (
                                <div className="alert alert-warning text-xs">
                                    <span>
                                        Gedung{' '}
                                        <strong>
                                            {selectedBuilding.nama_gedung}
                                        </strong>{' '}
                                        belum memiliki lantai. Tambahkan lantai
                                        terlebih dahulu di halaman detail
                                        gedung.
                                    </span>
                                    <Link
                                        href={buildingShow.url(
                                            selectedBuilding.id,
                                        )}
                                        className="btn btn-xs btn-neutral"
                                    >
                                        Buka Gedung
                                    </Link>
                                </div>
                            )}

                        <FormField label="Foto Kamar">
                            <PhotoEditor
                                value={kamarForm.data}
                                onChange={(next) =>
                                    kamarForm.setData((current) => ({
                                        ...current,
                                        ...next,
                                    }))
                                }
                                error={Object.entries(kamarForm.errors)
                                    .filter(
                                        ([key]) =>
                                            key.startsWith('photos') ||
                                            key.startsWith('photo_order') ||
                                            key.startsWith('retained_photos'),
                                    )
                                    .map(([, message]) => message)
                                    .join(' ')}
                            />
                        </FormField>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <FormField label="Nomor Kamar">
                                <input
                                    className={inputClass}
                                    value={kamarForm.data.nomor_kamar}
                                    onChange={(event) =>
                                        kamarForm.setData(
                                            'nomor_kamar',
                                            event.target.value,
                                        )
                                    }
                                    placeholder="mis. 101"
                                    required
                                />
                                {kamarForm.errors.nomor_kamar && (
                                    <p className="text-error text-sm">
                                        {kamarForm.errors.nomor_kamar}
                                    </p>
                                )}
                            </FormField>
                            <FormField label="Kapasitas">
                                <input
                                    type="number"
                                    className={inputClass}
                                    value={kamarForm.data.kapasitas}
                                    onChange={(event) =>
                                        kamarForm.setData(
                                            'kapasitas',
                                            event.target.value,
                                        )
                                    }
                                    min={1}
                                    max={10}
                                    required
                                />
                                {kamarForm.errors.kapasitas && (
                                    <p className="text-error text-sm">
                                        {kamarForm.errors.kapasitas}
                                    </p>
                                )}
                            </FormField>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <FormField label="Tipe Kamar">
                                <select
                                    className={selectClass}
                                    value={kamarForm.data.tipe_kamar}
                                    onChange={(event) =>
                                        kamarForm.setData(
                                            'tipe_kamar',
                                            event.target.value,
                                        )
                                    }
                                    required
                                >
                                    <option value="">Pilih tipe aktif</option>
                                    {allowedRoomTypes.map((type) => (
                                        <option key={type} value={type}>
                                            {roomTypeName(catalog, type)}
                                        </option>
                                    ))}
                                </select>
                                {kamarForm.errors.tipe_kamar && (
                                    <p className="text-error text-sm">
                                        {kamarForm.errors.tipe_kamar}
                                    </p>
                                )}
                            </FormField>
                            <FormField label="Status">
                                <select
                                    className={selectClass}
                                    value={kamarForm.data.status}
                                    onChange={(event) =>
                                        kamarForm.setData(
                                            'status',
                                            event.target.value,
                                        )
                                    }
                                >
                                    <option value="kosong">Kosong</option>
                                    <option value="terisi_sebagian">
                                        Terisi Sebagian
                                    </option>
                                    <option value="penuh">Penuh</option>
                                    <option value="maintenance">
                                        Maintenance
                                    </option>
                                </select>
                                {kamarForm.errors.status && (
                                    <p className="text-error text-sm">
                                        {kamarForm.errors.status}
                                    </p>
                                )}
                            </FormField>
                        </div>

                        <FormField
                            label="Tarif khusus kamar per tahun (opsional)"
                            hint="Kosongkan untuk memakai tarif master tipe gedung. Isi hanya bila kamar ini memiliki tarif khusus."
                        >
                            <input
                                type="number"
                                className={inputClass}
                                value={kamarForm.data.tarif_per_periode}
                                onChange={(event) =>
                                    kamarForm.setData(
                                        'tarif_per_periode',
                                        event.target.value,
                                    )
                                }
                                min={0}
                            />
                            {kamarForm.errors.tarif_per_periode && (
                                <p className="text-error text-sm">
                                    {kamarForm.errors.tarif_per_periode}
                                </p>
                            )}
                        </FormField>
                    </form>
                </Drawer>
            )}

            <ConfirmDialog
                open={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                onConfirm={confirmDelete}
                loading={deletingBusy}
                title="Hapus Kamar"
                message={
                    deleteTarget
                        ? `Hapus kamar "${deleteTarget.nomor_kamar}" pada ${deleteTarget.gedung_nama}? Tindakan ini tidak dapat dibatalkan.`
                        : ''
                }
            />
        </div>
    );
}
