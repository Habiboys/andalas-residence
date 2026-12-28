import { useMemo, useState } from 'react';
import { Link, router, useForm } from '@inertiajs/react';
import { BedDouble, Building2, Plus, Sparkles, Tag, X } from 'lucide-react';
import { show as buildingShow } from '@/routes/andalas/gedung';
import {
    destroy as kamarDestroy,
    show as roomShow,
    store as kamarStore,
    update as kamarUpdate,
} from '@/routes/andalas/kamar';
import { store as storeBuildingRoomType } from '@/routes/andalas/kamar/room-types';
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

const QUICK_FACILITY_SUGGESTIONS = [
    'Dipan',
    'Kasur',
    'Lemari',
    'Meja Belajar',
    'Kursi Belajar',
    'AC',
    'Kamar Mandi Dalam',
    'Wi-Fi',
    'Lampu Kamar',
];

function parseFacilitiesList(raw?: string | null): string[] {
    if (!raw) {
        return [];
    }
    const seen = new Set<string>();
    const result: string[] = [];
    for (const part of raw.split(',')) {
        const trimmed = part.trim();
        if (!trimmed) {
            continue;
        }
        const key = trimmed.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            result.push(trimmed);
        }
    }
    return result;
}

function slugifyRoomTypeCode(name: string): string {
    let slug = name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    if (!slug) {
        return '';
    }
    if (!/^[a-z]/.test(slug)) {
        slug = `tipe_${slug}`;
    }
    return slug.slice(0, 50);
}

const kamarDefaults = {
    gedung_id: '',
    lantai_id: '',
    nomor_kamar: '',
    kapasitas: '2',
    tipe_kamar: 'standar',
    status: 'kosong',
    tarif_per_periode: '',
    fasilitas_items: [] as string[],
    ...photoFields(),
};

const emptyNewTypeForm = {
    existing_code: '',
    name: '',
    max_capacity: '',
    amount_year: '',
    amount_semester: '',
    amount_month: '',
    amount_day: '',
    room_amount_year: '',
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
    const [facilityInput, setFacilityInput] = useState('');
    const [addTypeOpen, setAddTypeOpen] = useState(false);
    const [newTypeForm, setNewTypeForm] = useState(emptyNewTypeForm);
    const [newTypeBusy, setNewTypeBusy] = useState(false);
    const [newTypeError, setNewTypeError] = useState<string | null>(null);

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

    const inactiveBuildingCatalogTypes = useMemo(
        () =>
            catalog.filter(
                (type) => !allowedRoomTypes.includes(type.code),
            ),
        [catalog, allowedRoomTypes],
    );

    function defaultFacilitiesForType(
        building: Gedung | null,
        roomTypeCode: string,
    ): string[] {
        const definition = building?.room_types?.find(
            (item) => item.type === roomTypeCode,
        );
        return parseFacilitiesList(definition?.facilities ?? '');
    }

    function resetInlinePanels() {
        setFacilityInput('');
        setAddTypeOpen(false);
        setNewTypeForm(emptyNewTypeForm);
        setNewTypeError(null);
    }

    function openCreateDrawer() {
        kamarForm.resetAndClearErrors();
        resetInlinePanels();
        const firstBuildingWithFloor =
            gedung.find((item) => (item.lantai?.length ?? 0) > 0) ??
            gedung[0] ??
            null;
        const firstFloor = firstBuildingWithFloor?.lantai?.[0] ?? null;
        const firstType = firstBuildingWithFloor?.room_types?.find(
            (definition) => definition.enabled,
        );
        const initialType =
            firstBuildingWithFloor?.room_types == null
                ? 'standar'
                : (firstType?.type ?? '');

        kamarForm.setData({
            ...kamarDefaults,
            gedung_id: firstBuildingWithFloor?.id ?? '',
            lantai_id: firstFloor?.id ?? '',
            tipe_kamar: initialType,
            kapasitas: String(Math.min(2, firstType?.max_capacity ?? 2)),
            fasilitas_items: defaultFacilitiesForType(
                firstBuildingWithFloor,
                initialType,
            ),
        });
        setEditingKamar(null);
        setDrawerOpen(true);
    }

    function openEditDrawer(row: KamarRow) {
        kamarForm.resetAndClearErrors();
        resetInlinePanels();
        const building =
            gedung.find((item) => item.id === row.gedung_id) ?? null;
        const resolvedFacilities =
            row.fasilitas !== null && row.fasilitas !== undefined
                ? parseFacilitiesList(row.fasilitas)
                : defaultFacilitiesForType(building, row.tipe_kamar ?? 'standar');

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
            fasilitas_items: resolvedFacilities,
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
        const nextType =
            building?.room_types == null
                ? kamarForm.data.tipe_kamar || 'standar'
                : (firstType?.type ?? '');
        kamarForm.setData((current) => ({
            ...current,
            gedung_id: gedungId,
            lantai_id: firstFloor?.id ?? '',
            tipe_kamar: nextType,
            fasilitas_items: defaultFacilitiesForType(building, nextType),
        }));
    }

    function addFacilityItem(rawValue: string) {
        const incoming = parseFacilitiesList(rawValue);
        if (incoming.length === 0) {
            return;
        }
        kamarForm.setData((current) => {
            const seen = new Set(
                current.fasilitas_items.map((item) => item.toLowerCase()),
            );
            const next = [...current.fasilitas_items];
            for (const item of incoming) {
                if (!seen.has(item.toLowerCase())) {
                    seen.add(item.toLowerCase());
                    next.push(item);
                }
            }
            return { ...current, fasilitas_items: next };
        });
        setFacilityInput('');
    }

    function removeFacilityItem(label: string) {
        kamarForm.setData((current) => ({
            ...current,
            fasilitas_items: current.fasilitas_items.filter(
                (item) => item.toLowerCase() !== label.toLowerCase(),
            ),
        }));
    }

    function submitNewRoomType() {
        const targetBuildingId =
            editingKamar?.gedung_id || kamarForm.data.gedung_id;
        if (!targetBuildingId) {
            setNewTypeError('Pilih gedung terlebih dahulu.');
            return;
        }
        const trimmedName = newTypeForm.name.trim();
        if (!newTypeForm.existing_code && !trimmedName) {
            setNewTypeError('Masukkan nama tipe kamar baru atau pilih dari daftar tipe master.');
            return;
        }
        const hasAnyPrice =
            newTypeForm.amount_year !== '' ||
            newTypeForm.amount_semester !== '' ||
            newTypeForm.amount_month !== '' ||
            newTypeForm.amount_day !== '' ||
            newTypeForm.room_amount_year !== '';
        if (!hasAnyPrice) {
            setNewTypeError('Isi minimal satu tarif harga untuk tipe kamar ini.');
            return;
        }

        const expectedCode =
            newTypeForm.existing_code || slugifyRoomTypeCode(trimmedName);

        setNewTypeBusy(true);
        setNewTypeError(null);

        router.post(
            storeBuildingRoomType.url(),
            {
                gedung_id: targetBuildingId,
                existing_code: newTypeForm.existing_code || null,
                name: newTypeForm.existing_code ? null : trimmedName,
                max_capacity:
                    newTypeForm.max_capacity !== ''
                        ? Number(newTypeForm.max_capacity)
                        : null,
                facilities: kamarForm.data.fasilitas_items.join(', '),
                amount_year:
                    newTypeForm.amount_year !== ''
                        ? Number(newTypeForm.amount_year)
                        : null,
                amount_semester:
                    newTypeForm.amount_semester !== ''
                        ? Number(newTypeForm.amount_semester)
                        : null,
                amount_month:
                    newTypeForm.amount_month !== ''
                        ? Number(newTypeForm.amount_month)
                        : null,
                amount_day:
                    newTypeForm.amount_day !== ''
                        ? Number(newTypeForm.amount_day)
                        : null,
                room_amount_year:
                    newTypeForm.room_amount_year !== ''
                        ? Number(newTypeForm.room_amount_year)
                        : null,
            },
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => {
                    if (expectedCode) {
                        kamarForm.setData('tipe_kamar', expectedCode);
                    }
                    setAddTypeOpen(false);
                    setNewTypeForm(emptyNewTypeForm);
                    setNewTypeError(null);
                },
                onError: (errors) => {
                    const firstError = Object.values(errors).find(Boolean);
                    setNewTypeError(
                        firstError ??
                            'Gagal menambahkan tipe kamar baru. Periksa kembali isian Anda.',
                    );
                },
                onFinish: () => setNewTypeBusy(false),
            },
        );
    }

    function saveKamar(event: React.FormEvent) {
        event.preventDefault();
        kamarForm.transform((form) => {
            const base = {
                photos: form.photos,
                retained_photos: form.retained_photos,
                photo_order: form.photo_order,
                manage_gallery: true,
                manage_facilities: true,
                fasilitas: form.fasilitas_items.join(', '),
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
            resetInlinePanels();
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
                                <div className="space-y-2">
                                    <div className="flex items-center gap-2">
                                        <select
                                            className={selectClass}
                                            value={kamarForm.data.tipe_kamar}
                                            onChange={(event) => {
                                                const val = event.target.value;
                                                if (val === '__add_new__') {
                                                    setAddTypeOpen(true);
                                                    setNewTypeError(null);
                                                    return;
                                                }
                                                kamarForm.setData(
                                                    'tipe_kamar',
                                                    val,
                                                );
                                            }}
                                            required
                                        >
                                            <option value="">
                                                Pilih tipe aktif
                                            </option>
                                            {allowedRoomTypes.map((type) => (
                                                <option key={type} value={type}>
                                                    {roomTypeName(
                                                        catalog,
                                                        type,
                                                    )}
                                                </option>
                                            ))}
                                            <option value="__add_new__">
                                                + Tambah Tipe Kamar Baru…
                                            </option>
                                        </select>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="secondary"
                                            className="shrink-0 gap-1"
                                            onClick={() => {
                                                setAddTypeOpen((prev) => !prev);
                                                setNewTypeError(null);
                                            }}
                                        >
                                            <Plus
                                                className="size-3.5"
                                                aria-hidden="true"
                                            />
                                            Tipe
                                        </Button>
                                    </div>
                                    {kamarForm.errors.tipe_kamar && (
                                        <p className="text-error text-sm">
                                            {kamarForm.errors.tipe_kamar}
                                        </p>
                                    )}
                                </div>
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

                        {addTypeOpen && (
                            <div className="border-primary/25 bg-primary/5 space-y-3 rounded-xl border p-4">
                                <div className="flex items-start justify-between gap-2">
                                    <div>
                                        <p className="text-primary flex items-center gap-1.5 text-sm font-semibold">
                                            <Tag
                                                className="size-4"
                                                aria-hidden="true"
                                            />
                                            Tambah Tipe Kamar &amp; Harga
                                        </p>
                                        <p className="text-muted mt-0.5 text-xs">
                                            Aktifkan tipe kamar baru untuk{' '}
                                            <strong>
                                                {editingKamar?.gedung_nama ||
                                                    selectedBuilding?.nama_gedung ||
                                                    'gedung ini'}
                                            </strong>{' '}
                                            beserta tarifnya.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-xs btn-square"
                                        aria-label="Tutup panel tambah tipe"
                                        onClick={() => {
                                            setAddTypeOpen(false);
                                            setNewTypeError(null);
                                        }}
                                    >
                                        <X className="size-4" />
                                    </button>
                                </div>

                                {inactiveBuildingCatalogTypes.length > 0 && (
                                    <div className="space-y-1.5">
                                        <p className="text-xs font-medium">
                                            Pilih cepat dari tipe master yang
                                            belum aktif di gedung ini:
                                        </p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {inactiveBuildingCatalogTypes.map(
                                                (item) => {
                                                    const active =
                                                        newTypeForm.existing_code ===
                                                        item.code;
                                                    return (
                                                        <button
                                                            key={item.code}
                                                            type="button"
                                                            onClick={() =>
                                                                setNewTypeForm(
                                                                    (prev) => ({
                                                                        ...prev,
                                                                        existing_code:
                                                                            active
                                                                                ? ''
                                                                                : item.code,
                                                                        name: active
                                                                            ? ''
                                                                            : item.name,
                                                                    }),
                                                                )
                                                            }
                                                            className={`badge cursor-pointer gap-1 px-2.5 py-2.5 text-xs font-medium transition ${
                                                                active
                                                                    ? 'badge-primary'
                                                                    : 'badge-outline hover:border-primary'
                                                            }`}
                                                        >
                                                            {item.name}
                                                        </button>
                                                    );
                                                },
                                            )}
                                        </div>
                                    </div>
                                )}

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <FormField label="Nama Tipe Kamar *">
                                        <input
                                            type="text"
                                            className={inputClass}
                                            placeholder="Contoh: VIP AC / Deluxe / Premium"
                                            value={newTypeForm.name}
                                            onChange={(e) =>
                                                setNewTypeForm((prev) => ({
                                                    ...prev,
                                                    existing_code: '',
                                                    name: e.target.value,
                                                }))
                                            }
                                        />
                                    </FormField>
                                    <FormField label="Kapasitas Maksimal Tipe (opsional)">
                                        <input
                                            type="number"
                                            min={1}
                                            max={100}
                                            className={inputClass}
                                            placeholder="Kosongkan bila fleksibel"
                                            value={newTypeForm.max_capacity}
                                            onChange={(e) =>
                                                setNewTypeForm((prev) => ({
                                                    ...prev,
                                                    max_capacity:
                                                        e.target.value,
                                                }))
                                            }
                                        />
                                    </FormField>
                                </div>

                                <div className="space-y-2">
                                    <p className="text-xs font-semibold">
                                        Tarif Harga Tipe Kamar (Rp){' '}
                                        <span className="text-error">*</span>
                                        <span className="text-muted ml-1 font-normal">
                                            (isi minimal satu satuan tarif)
                                        </span>
                                    </p>
                                    <div className="grid gap-2.5 sm:grid-cols-2">
                                        <FormField label="Harga / Tahun (per orang)">
                                            <input
                                                type="number"
                                                min={0}
                                                className={inputClass}
                                                placeholder="Contoh: 4500000"
                                                value={newTypeForm.amount_year}
                                                onChange={(e) =>
                                                    setNewTypeForm((prev) => ({
                                                        ...prev,
                                                        amount_year:
                                                            e.target.value,
                                                    }))
                                                }
                                            />
                                        </FormField>
                                        <FormField label="Harga / 6 Bulan (Semester)">
                                            <input
                                                type="number"
                                                min={0}
                                                className={inputClass}
                                                placeholder="Opsional"
                                                value={
                                                    newTypeForm.amount_semester
                                                }
                                                onChange={(e) =>
                                                    setNewTypeForm((prev) => ({
                                                        ...prev,
                                                        amount_semester:
                                                            e.target.value,
                                                    }))
                                                }
                                            />
                                        </FormField>
                                        <FormField label="Harga / Bulan">
                                            <input
                                                type="number"
                                                min={0}
                                                className={inputClass}
                                                placeholder="Opsional"
                                                value={newTypeForm.amount_month}
                                                onChange={(e) =>
                                                    setNewTypeForm((prev) => ({
                                                        ...prev,
                                                        amount_month:
                                                            e.target.value,
                                                    }))
                                                }
                                            />
                                        </FormField>
                                        <FormField label="Harga / Hari">
                                            <input
                                                type="number"
                                                min={0}
                                                className={inputClass}
                                                placeholder="Opsional"
                                                value={newTypeForm.amount_day}
                                                onChange={(e) =>
                                                    setNewTypeForm((prev) => ({
                                                        ...prev,
                                                        amount_day:
                                                            e.target.value,
                                                    }))
                                                }
                                            />
                                        </FormField>
                                        <div className="sm:col-span-2">
                                            <FormField label="Harga / Kamar Eksklusif per Tahun (opsional)">
                                                <input
                                                    type="number"
                                                    min={0}
                                                    className={inputClass}
                                                    placeholder="Opsional — untuk sewa 1 kamar penuh"
                                                    value={
                                                        newTypeForm.room_amount_year
                                                    }
                                                    onChange={(e) =>
                                                        setNewTypeForm(
                                                            (prev) => ({
                                                                ...prev,
                                                                room_amount_year:
                                                                    e.target
                                                                        .value,
                                                            }),
                                                        )
                                                    }
                                                />
                                            </FormField>
                                        </div>
                                    </div>
                                </div>

                                {newTypeError && (
                                    <p
                                        role="alert"
                                        className="text-error text-xs font-medium"
                                    >
                                        {newTypeError}
                                    </p>
                                )}

                                <div className="flex justify-end gap-2 pt-1">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => {
                                            setAddTypeOpen(false);
                                            setNewTypeError(null);
                                        }}
                                    >
                                        Batal
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={newTypeBusy}
                                        onClick={submitNewRoomType}
                                    >
                                        {newTypeBusy
                                            ? 'Menyimpan Tipe…'
                                            : 'Simpan Tipe & Gunakan'}
                                    </Button>
                                </div>
                            </div>
                        )}

                        <FormField
                            label="Fasilitas Kamar"
                            hint="Tambahkan atau hapus item fasilitas yang tersedia di kamar ini (mis. Dipan, Lemari, AC, Kamar Mandi Dalam)."
                        >
                            <div className="border-base-300 bg-base-100 space-y-2.5 rounded-xl border p-3">
                                {kamarForm.data.fasilitas_items.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                        {kamarForm.data.fasilitas_items.map(
                                            (item) => (
                                                <span
                                                    key={item}
                                                    className="border-primary/20 bg-primary/10 text-primary inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium"
                                                >
                                                    {item}
                                                    <button
                                                        type="button"
                                                        aria-label={`Hapus fasilitas ${item}`}
                                                        onClick={() =>
                                                            removeFacilityItem(
                                                                item,
                                                            )
                                                        }
                                                        className="hover:bg-primary/20 rounded-full p-0.5 transition"
                                                    >
                                                        <X className="size-3" />
                                                    </button>
                                                </span>
                                            ),
                                        )}
                                    </div>
                                ) : (
                                    <p className="text-muted text-xs italic">
                                        Belum ada fasilitas tercatat untuk kamar
                                        ini.
                                    </p>
                                )}

                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        className={inputClass}
                                        placeholder="Ketik fasilitas lalu tekan Tambah (bisa dipisah koma)…"
                                        value={facilityInput}
                                        onChange={(e) =>
                                            setFacilityInput(e.target.value)
                                        }
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                addFacilityItem(facilityInput);
                                            }
                                        }}
                                    />
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        className="shrink-0 gap-1"
                                        onClick={() =>
                                            addFacilityItem(facilityInput)
                                        }
                                    >
                                        <Plus
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        Tambah
                                    </Button>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    <span className="text-muted inline-flex items-center gap-1 text-[11px]">
                                        <Sparkles
                                            className="size-3"
                                            aria-hidden="true"
                                        />
                                        Cepat:
                                    </span>
                                    {QUICK_FACILITY_SUGGESTIONS.filter(
                                        (suggestion) =>
                                            !kamarForm.data.fasilitas_items.some(
                                                (existing) =>
                                                    existing.toLowerCase() ===
                                                    suggestion.toLowerCase(),
                                            ),
                                    ).map((suggestion) => (
                                        <button
                                            key={suggestion}
                                            type="button"
                                            onClick={() =>
                                                addFacilityItem(suggestion)
                                            }
                                            className="border-base-300 hover:border-primary hover:text-primary rounded-full border px-2 py-0.5 text-[11px] transition"
                                        >
                                            + {suggestion}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            {(
                                kamarForm.errors as Record<
                                    string,
                                    string | undefined
                                >
                            ).fasilitas && (
                                <p className="text-error text-sm">
                                    {
                                        (
                                            kamarForm.errors as Record<
                                                string,
                                                string | undefined
                                            >
                                        ).fasilitas
                                    }
                                </p>
                            )}
                        </FormField>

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
