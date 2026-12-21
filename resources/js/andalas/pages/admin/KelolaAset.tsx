import { useState } from 'react';
import { Link, useForm, router } from '@inertiajs/react';
import { show as assetShow } from '@/routes/andalas/aset';
import { show as roomShow } from '@/routes/andalas/kamar';
import { show as buildingShow } from '@/routes/andalas/gedung';
import {
    PageHeader,
    DataTable,
    StatusBadge,
    Button,
    Drawer,
    FormField,
    inputClass,
    ConfirmDialog,
    RowActions,
    Modal,
} from '../../components/ui';
import { FileUp, Plus } from 'lucide-react';
import {
    store as asetStore,
    update as asetUpdate,
    destroy as asetDestroy,
    importMethod as importAssets,
    template,
} from '@/routes/andalas/aset';

type Stock = {
    id: string;
    kode: string;
    nama: string;
    kategori: string;
    jumlah_total: number;
    jumlah_ditempatkan: number | null;
};
type AsetRow = {
    stok_aset_id?: string;
    jumlah?: number;
    id: string;
    kode_inventaris?: string;
    nama_aset?: string;
    kategori?: string;
    kondisi?: string;
    nilai_aset?: string;
    fasilitas_umum_id?: string;
    fasilitas_umum?: {
        id?: string;
        nama_fasilitas?: string;
        gedung_id?: string;
        gedung?: { id?: string; nama_gedung?: string };
    };
    kamar?: {
        id?: string;
        nomor_kamar?: string;
        lantai?: { gedung?: { id?: string; nama_gedung?: string } };
    };
};
type KamarOption = {
    id: string;
    nomor_kamar?: string;
    lantai?: { gedung?: { kode_gedung?: string } };
};
type LantaiOption = {
    id?: string;
    nomor_lantai?: number;
    nama_lantai?: string;
    kamar?: KamarOption[];
};
type GedungRow = {
    id: string;
    kode_gedung?: string;
    nama_gedung?: string;
    lantai?: LantaiOption[];
};

type Props = {
    stok?: Stock[];
    aset: AsetRow[];
    gedung: GedungRow[];
    fasilitas_umum?: Array<{
        id: string;
        nama_fasilitas: string;
        gedung_id?: string;
        gedung?: { nama_gedung?: string };
    }>;
};

const emptyForm = {
    gedung_id: '',
    stok_aset_id: '',
    jumlah: 1,
    kode_inventaris: '',
    nama_aset: '',
    kategori: '',
    kondisi: 'baik',
    kamar_id: '',
    fasilitas_umum_id: '',
    nilai_aset: '',
};

export default function KelolaAset({
    aset,
    gedung,
    fasilitas_umum = [],
    stok = [],
}: Props) {
    const [open, setOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const importForm = useForm({ file: null as File | null });
    const [editing, setEditing] = useState<AsetRow | null>(null);
    const [deleting, setDeleting] = useState<AsetRow | null>(null);
    const [deletingBusy, setDeletingBusy] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const {
        data,
        setData,
        post,
        put,
        transform,
        errors,
        processing,
        resetAndClearErrors,
        clearErrors,
    } = useForm(emptyForm);

    const selectedGedung = (gedung ?? []).find((g) => g.id === data.gedung_id);
    const floorLabel = (lantai: LantaiOption) =>
        lantai.nama_lantai ?? `Lantai ${lantai.nomor_lantai}`;
    const facilityOptions =
        (data.gedung_id
            ? fasilitas_umum.filter((f) => f.gedung_id === data.gedung_id)
            : []) ?? [];

    const buildingId = (row: AsetRow) =>
        row.kamar?.lantai?.gedung?.id ?? row.fasilitas_umum?.gedung?.id ?? '';

    function openCreate() {
        setEditing(null);
        resetAndClearErrors();
        setOpen(true);
    }

    function openEdit(row: AsetRow) {
        setEditing(row);
        setData({
            gedung_id: buildingId(row),
            stok_aset_id: row.stok_aset_id ?? '',
            jumlah: row.jumlah ?? 1,
            kode_inventaris: row.kode_inventaris ?? '',
            nama_aset: row.nama_aset ?? '',
            kategori: row.kategori ?? '',
            kondisi: row.kondisi ?? 'baik',
            kamar_id: row.kamar?.id ?? '',
            fasilitas_umum_id: row.fasilitas_umum_id ?? '',
            nilai_aset: row.nilai_aset ?? '',
        });
        clearErrors();
        setOpen(true);
    }

    function save(e: React.FormEvent) {
        e.preventDefault();
        transform((form) => {
            const { gedung_id: _gedungId, ...rest } = form;
            return {
                ...rest,
                kamar_id: rest.kamar_id || null,
                fasilitas_umum_id: rest.fasilitas_umum_id || null,
                nilai_aset: rest.nilai_aset ? Number(rest.nilai_aset) : null,
            };
        });
        if (editing) {
            put(asetUpdate.url({ id: editing.id }), {
                onSuccess: () => setOpen(false),
            });
        } else {
            post(asetStore.url(), { onSuccess: () => setOpen(false) });
        }
    }

    function confirmDelete() {
        if (!deleting) return;
        setDeletingBusy(true);
        setDeleteError(null);
        router.delete(asetDestroy.url({ id: deleting.id }), {
            onSuccess: () => {
                setDeleting(null);
                setDeleteError(null);
            },
            onError: (errs) =>
                setDeleteError(
                    Object.values(errs).find(Boolean) ??
                        'Aset tidak dapat dihapus karena masih memiliki riwayat.',
                ),
            onFinish: () => setDeletingBusy(false),
        });
    }

    const columns = [
        { key: 'kode_inventaris', label: 'Kode' },
        {
            key: 'nama_aset',
            label: 'Nama Aset',
            render: (r: AsetRow) => (
                <Link className="link link-primary" href={assetShow.url(r.id)}>
                    {r.nama_aset}
                </Link>
            ),
        },
        { key: 'kategori', label: 'Kategori' },
        {
            key: 'gedung',
            label: 'Gedung',
            value: (r: AsetRow) =>
                r.kamar?.lantai?.gedung?.nama_gedung ??
                r.fasilitas_umum?.gedung?.nama_gedung ??
                '',
            filter: {
                type: 'select' as const,
                options: Array.from(
                    new Set(
                        (gedung ?? [])
                            .map((g) => g.nama_gedung)
                            .filter(Boolean),
                    ),
                ),
            },
            render: (r: AsetRow) =>
                r.kamar?.lantai?.gedung?.nama_gedung ??
                r.fasilitas_umum?.gedung?.nama_gedung ??
                '-',
        },
        {
            key: 'kamar',
            label: 'Lokasi',
            render: (r: AsetRow) =>
                r.kamar?.id ? (
                    <Link
                        className="link link-primary"
                        href={roomShow.url(r.kamar.id)}
                    >
                        {r.kamar.lantai?.gedung?.nama_gedung} / Kamar{' '}
                        {r.kamar.nomor_kamar}
                    </Link>
                ) : r.fasilitas_umum?.gedung?.id ? (
                    <Link
                        className="link link-primary"
                        href={buildingShow.url(r.fasilitas_umum.gedung.id)}
                    >
                        {r.fasilitas_umum.gedung.nama_gedung} /{' '}
                        {r.fasilitas_umum.nama_fasilitas}
                    </Link>
                ) : (
                    'Belum ditentukan'
                ),
        },
        {
            key: 'jumlah',
            label: 'Jumlah',
            render: (r: AsetRow) => r.jumlah ?? 1,
        },
        {
            key: 'kondisi',
            label: 'Kondisi',
            render: (r: AsetRow) => (
                <StatusBadge status={r.kondisi ?? 'baik'} />
            ),
            filter: {
                type: 'select',
                options: ['baik', 'rusak_ringan', 'rusak_berat', 'hilang'],
            },
        },
        {
            key: 'aksi',
            label: '',
            render: (r: AsetRow) => (
                <RowActions
                    onEdit={() => openEdit(r)}
                    onDelete={() => {
                        setDeleteError(null);
                        setDeleting(r);
                    }}
                />
            ),
        },
    ];

    const isAsnOnly =
        gedung.length > 0 &&
        gedung.every((g) => g.kode_gedung?.toUpperCase() === 'ASN');

    return (
        <div className="space-y-4">
            <PageHeader
                title={isAsnOnly ? 'Aset per Unit' : 'Kelola Aset'}
                subtitle={
                    isAsnOnly
                        ? 'Inventaris aset unit Rusun ASN'
                        : 'Inventaris aset gedung & kamar'
                }
                actions={
                    <div className="flex items-center gap-2">
                        <Button
                            variant="secondary"
                            onClick={() => setImportOpen(true)}
                        >
                            <FileUp className="size-4" aria-hidden="true" />
                            Impor aset
                        </Button>
                        <Button onClick={openCreate}>
                            <Plus className="size-4" aria-hidden="true" />
                            Tambah Aset
                        </Button>
                    </div>
                }
            />
            <Modal
                open={importOpen}
                onClose={() => {
                    setImportOpen(false);
                    importForm.reset();
                    importForm.clearErrors();
                }}
                title="Impor aset per kamar"
                width="max-w-xl"
            >
                <div className="space-y-4">
                    <p className="text-base-content/70 text-sm">
                        Excel/CSV, satu sheet, maksimal 500 baris atau 5 MB. Isi
                        kode gedung, nomor lantai, nomor kamar, kode stok,
                        jumlah, kode inventaris, dan kondisi. Seluruh impor
                        dibatalkan jika ada baris tidak valid.
                    </p>
                    <a
                        className="link link-primary text-sm"
                        href={template.url()}
                    >
                        Unduh template CSV
                    </a>
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            importForm.post(importAssets.url(), {
                                forceFormData: true,
                                preserveScroll: true,
                                onSuccess: () => {
                                    importForm.reset();
                                    setImportOpen(false);
                                },
                            });
                        }}
                    >
                        <FormField label="Berkas Excel / CSV">
                            <input
                                required
                                type="file"
                                accept=".xlsx,.xls,.csv"
                                className="file-input file-input-bordered w-full"
                                onChange={(event) =>
                                    importForm.setData(
                                        'file',
                                        event.target.files?.[0] ?? null,
                                    )
                                }
                            />
                        </FormField>
                        {importForm.errors.file && (
                            <p role="alert" className="text-error text-sm">
                                {importForm.errors.file}
                            </p>
                        )}
                        <div className="modal-action mt-0">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => {
                                    setImportOpen(false);
                                    importForm.reset();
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
                            >
                                {importForm.processing
                                    ? 'Mengimpor...'
                                    : 'Impor'}
                            </Button>
                        </div>
                    </form>
                </div>
            </Modal>
            <DataTable
                columns={columns as never}
                data={(aset ?? []) as never}
            />

            <Drawer
                open={open}
                onClose={() => {
                    clearErrors();
                    setOpen(false);
                }}
                title={editing ? 'Edit Aset' : 'Tambah Aset'}
                width="w-full max-w-xl"
                footer={
                    <div className="flex justify-end gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                                clearErrors();
                                setOpen(false);
                            }}
                        >
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            form="kelola-aset-form"
                            disabled={processing}
                        >
                            {processing ? 'Menyimpan...' : 'Simpan'}
                        </Button>
                    </div>
                }
            >
                <form
                    id="kelola-aset-form"
                    onSubmit={save}
                    className="space-y-3"
                >
                    <FormField label="Kode Inventaris">
                        <input
                            className={inputClass}
                            value={data.kode_inventaris}
                            onChange={(e) =>
                                setData('kode_inventaris', e.target.value)
                            }
                            required
                        />
                    </FormField>
                    {errors.kode_inventaris && (
                        <p className="text-error text-sm">
                            {errors.kode_inventaris}
                        </p>
                    )}
                    <FormField label="Jenis stok aset">
                        <select
                            className={inputClass}
                            required
                            disabled={!!editing?.stok_aset_id}
                            value={data.stok_aset_id}
                            onChange={(event) => {
                                const selected = stok.find(
                                    (item) => item.id === event.target.value,
                                );
                                setData((values) => ({
                                    ...values,
                                    stok_aset_id: event.target.value,
                                    nama_aset: selected?.nama ?? '',
                                    kategori: selected?.kategori ?? '',
                                }));
                            }}
                        >
                            <option value="">Pilih jenis stok</option>
                            {stok.map((item) => (
                                <option key={item.id} value={item.id}>
                                    {item.kode} — {item.nama} (tersedia:{' '}
                                    {item.jumlah_total -
                                        Number(item.jumlah_ditempatkan ?? 0)}
                                    )
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Jumlah di lokasi">
                        <input
                            required
                            type="number"
                            min={1}
                            step={1}
                            className={inputClass}
                            value={data.jumlah}
                            onChange={(event) =>
                                setData('jumlah', Number(event.target.value))
                            }
                        />
                    </FormField>
                    {Object.entries(errors)
                        .filter(([field]) =>
                            ['stok_aset_id', 'jumlah'].includes(field),
                        )
                        .map(([field, error]) => (
                            <p key={field} className="text-error text-sm">
                                {error}
                            </p>
                        ))}
                    <FormField label="Gedung">
                        <select
                            required
                            className={inputClass}
                            value={data.gedung_id}
                            onChange={(event) =>
                                setData({
                                    ...data,
                                    gedung_id: event.target.value,
                                    kamar_id: '',
                                    fasilitas_umum_id: '',
                                })
                            }
                        >
                            <option value="">Pilih gedung</option>
                            {(gedung ?? []).map((gedung) => {
                                const nama = gedung.nama_gedung ?? '';
                                return (
                                    <option key={gedung.id} value={gedung.id}>
                                        {gedung.kode_gedung &&
                                        nama.includes(`(${gedung.kode_gedung})`)
                                            ? nama
                                            : gedung.kode_gedung
                                              ? `(${gedung.kode_gedung}) ${nama}`
                                              : nama}
                                    </option>
                                );
                            })}
                        </select>
                        {errors.gedung_id && (
                            <p className="text-error text-sm">
                                {errors.gedung_id}
                            </p>
                        )}
                    </FormField>
                    <FormField label="Kamar">
                        <select
                            className={inputClass}
                            disabled={!selectedGedung}
                            value={data.kamar_id}
                            onChange={(e) => {
                                setData('kamar_id', e.target.value);
                                setData('fasilitas_umum_id', '');
                            }}
                        >
                            <option value="">Fasilitas Umum</option>
                            {(selectedGedung?.lantai ?? []).map((lantai) => (
                                <optgroup
                                    key={lantai.id}
                                    label={floorLabel(lantai)}
                                >
                                    {(lantai.kamar ?? []).map((kamar) => (
                                        <option key={kamar.id} value={kamar.id}>
                                            Kamar {kamar.nomor_kamar}
                                        </option>
                                    ))}
                                </optgroup>
                            ))}
                        </select>
                        {errors.kamar_id && (
                            <p className="text-error text-sm">
                                {errors.kamar_id}
                            </p>
                        )}
                    </FormField>
                    {!data.kamar_id && data.gedung_id && (
                        <FormField
                            label="Lokasi fasilitas umum"
                            hint={
                                facilityOptions.length === 0
                                    ? 'Belum ada fasilitas umum terdaftar di gedung ini.'
                                    : undefined
                            }
                        >
                            <select
                                required
                                disabled={facilityOptions.length === 0}
                                className={inputClass}
                                value={data.fasilitas_umum_id}
                                onChange={(e) =>
                                    setData('fasilitas_umum_id', e.target.value)
                                }
                            >
                                <option value="">Pilih fasilitas</option>
                                {facilityOptions.map((facility) => (
                                    <option
                                        key={facility.id}
                                        value={facility.id}
                                    >
                                        {facility.nama_fasilitas}
                                    </option>
                                ))}
                            </select>
                            {errors.fasilitas_umum_id && (
                                <p className="text-error text-sm">
                                    {errors.fasilitas_umum_id}
                                </p>
                            )}
                        </FormField>
                    )}
                    <FormField label="Kondisi">
                        <select
                            className={inputClass}
                            value={data.kondisi}
                            onChange={(e) => setData('kondisi', e.target.value)}
                        >
                            <option value="baik">Baik</option>
                            <option value="rusak_ringan">Rusak Ringan</option>
                            <option value="rusak_berat">Rusak Berat</option>
                            <option value="hilang">Hilang</option>
                        </select>
                        {errors.kondisi && (
                            <p className="text-error text-sm">
                                {errors.kondisi}
                            </p>
                        )}
                    </FormField>
                </form>
            </Drawer>

            {deleting && (
                <ConfirmDialog
                    open={!!deleting}
                    onClose={() => {
                        if (!deletingBusy) {
                            setDeleteError(null);
                            setDeleting(null);
                        }
                    }}
                    onConfirm={confirmDelete}
                    loading={deletingBusy}
                    title="Hapus Aset"
                    message={
                        <div className="space-y-2">
                            <p>
                                Hapus aset {deleting?.nama_aset ?? ''}? Tindakan
                                ini tidak dapat dibatalkan.
                            </p>
                            {deleteError && (
                                <p
                                    role="alert"
                                    className="text-error text-sm font-medium"
                                >
                                    {deleteError}
                                </p>
                            )}
                        </div>
                    }
                />
            )}
        </div>
    );
}
