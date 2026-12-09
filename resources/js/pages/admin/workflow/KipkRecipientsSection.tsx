import { useState } from 'react';
import { router, useForm } from '@inertiajs/react';
import { Download, FileUp, Pencil, Plus, Trash2, Users } from 'lucide-react';
import {
    importMethod as importKipk,
    template as kipkTemplate,
} from '@/routes/andalas/kipk-recipients';
import {
    destroy as destroyResidenceManagement,
    save as saveResidenceManagement,
} from '@/routes/andalas/residence-management';
import {
    ConfirmDialog,
    DataTable,
    Modal,
    inputClass,
    type DataColumn,
} from '@/andalas/components/ui';
import type { KipkRecipientItem } from './types';

export default function KipkRecipientsSection({
    recipients,
}: {
    recipients: KipkRecipientItem[];
}) {
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<KipkRecipientItem | null>(null);
    const [importOpen, setImportOpen] = useState(false);
    const [deleteTarget, setDeleteTarget] =
        useState<KipkRecipientItem | null>(null);
    const [deleting, setDeleting] = useState(false);

    const form = useForm({
        nim: '',
        nama: '',
    });

    const uploadForm = useForm({
        file: null as File | null,
    });

    function openCreate() {
        form.reset();
        form.clearErrors();
        setEditing(null);
        setFormOpen(true);
    }

    function openEdit(item: KipkRecipientItem) {
        form.clearErrors();
        form.setData({
            nim: item.nim,
            nama: item.nama,
        });
        setEditing(item);
        setFormOpen(true);
    }

    function closeForm() {
        setFormOpen(false);
        setEditing(null);
        form.reset();
        form.clearErrors();
    }

    function submitRecipient(event: React.FormEvent) {
        event.preventDefault();
        form.post(saveResidenceManagement.url({ kind: 'kipk' }), {
            preserveScroll: true,
            onSuccess: closeForm,
        });
    }

    function submitImport(event: React.FormEvent) {
        event.preventDefault();
        uploadForm.post(importKipk.url(), {
            preserveScroll: true,
            forceFormData: true,
            onSuccess: () => {
                setImportOpen(false);
                uploadForm.reset();
            },
        });
    }

    function confirmDelete() {
        if (!deleteTarget) {
            return;
        }
        setDeleting(true);
        router.delete(destroyResidenceManagement.url({ kind: 'kipk' }), {
            data: { nim: deleteTarget.nim },
            preserveScroll: true,
            onSuccess: () => setDeleteTarget(null),
            onFinish: () => setDeleting(false),
        });
    }

    const columns: DataColumn<KipkRecipientItem>[] = [
        {
            key: 'nim',
            label: 'NIM',
            render: (row) => (
                <span className="font-mono text-xs font-semibold">
                    {row.nim}
                </span>
            ),
        },
        {
            key: 'nama',
            label: 'Nama Mahasiswa',
            render: (row) => <span className="font-medium">{row.nama}</span>,
        },
        {
            key: 'angkatan',
            label: 'Angkatan',
            render: (row) => (
                <span className="text-base-content/70">
                    {row.angkatan ?? '—'}
                </span>
            ),
        },
        {
            key: 'aksi',
            label: 'Aksi',
            action: true,
            render: (row) => (
                <div className="flex items-center justify-end gap-1">
                    <button
                        type="button"
                        className="btn btn-ghost btn-xs btn-square"
                        onClick={() => openEdit(row)}
                        aria-label={`Ubah penerima ${row.nim}`}
                        title="Ubah"
                    >
                        <Pencil className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        className="btn btn-ghost btn-xs btn-square text-error"
                        onClick={() => setDeleteTarget(row)}
                        aria-label={`Hapus penerima ${row.nim}`}
                        title="Hapus"
                    >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                </div>
            ),
        },
    ];

    return (
        <section className="border-primary/25 bg-base-100 space-y-4 rounded-xl border p-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-0.5">
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                        <Users
                            className="text-primary size-4 shrink-0"
                            aria-hidden="true"
                        />
                        <span>Data Penerima KIP-K</span>
                        <span className="badge badge-sm badge-primary badge-outline">
                            {recipients.length} mahasiswa
                        </span>
                    </h3>
                    <p className="text-base-content/70 text-xs">
                        Mahasiswa dengan NIM terdaftar di bawah ini otomatis
                        dikenali pada jalur pendaftaran Lokal KIP-K tanpa perlu
                        verifikasi manual.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <a
                        href={kipkTemplate.url()}
                        className="btn btn-ghost btn-xs gap-1"
                    >
                        <Download className="size-3.5" aria-hidden="true" />
                        Unduh Template
                    </a>
                    <button
                        type="button"
                        className="btn btn-outline btn-xs gap-1"
                        onClick={() => {
                            uploadForm.reset();
                            uploadForm.clearErrors();
                            setImportOpen(true);
                        }}
                    >
                        <FileUp className="size-3.5" aria-hidden="true" />
                        Impor Excel
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary btn-xs gap-1"
                        onClick={openCreate}
                    >
                        <Plus className="size-3.5" aria-hidden="true" />
                        Tambah Penerima
                    </button>
                </div>
            </div>

            <DataTable<KipkRecipientItem>
                columns={columns}
                data={recipients}
                searchKeys={['nim', 'nama']}
                searchPlaceholder="Cari NIM atau nama penerima KIP-K…"
                defaultPerPage={10}
                emptyMessage="Belum ada data penerima KIP-K. Tambahkan secara manual atau impor melalui file Excel."
            />

            <Modal
                open={formOpen}
                onClose={closeForm}
                title={
                    editing
                        ? 'Ubah Data Penerima KIP-K'
                        : 'Tambah Penerima KIP-K'
                }
            >
                <form className="space-y-3" onSubmit={submitRecipient}>
                    <label className="block space-y-1 text-sm">
                        <span className="font-medium">NIM</span>
                        <input
                            className={inputClass}
                            value={form.data.nim}
                            onChange={(e) => form.setData('nim', e.target.value)}
                            placeholder="Contoh: 2610112001"
                            required
                            readOnly={Boolean(editing)}
                        />
                        {form.errors.nim && (
                            <span role="alert" className="text-error text-xs">
                                {form.errors.nim}
                            </span>
                        )}
                    </label>
                    <label className="block space-y-1 text-sm">
                        <span className="font-medium">Nama Lengkap</span>
                        <input
                            className={inputClass}
                            value={form.data.nama}
                            onChange={(e) =>
                                form.setData('nama', e.target.value)
                            }
                            placeholder="Nama lengkap mahasiswa"
                            required
                        />
                        {form.errors.nama && (
                            <span role="alert" className="text-error text-xs">
                                {form.errors.nama}
                            </span>
                        )}
                    </label>
                    <div className="flex justify-end gap-2 pt-2">
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={closeForm}
                            disabled={form.processing}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            className="btn btn-primary btn-sm"
                            disabled={form.processing}
                        >
                            {form.processing ? 'Menyimpan…' : 'Simpan'}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                open={importOpen}
                onClose={() => {
                    setImportOpen(false);
                    uploadForm.reset();
                    uploadForm.clearErrors();
                }}
                title="Impor Data Penerima KIP-K"
            >
                <form className="space-y-4" onSubmit={submitImport}>
                    <p className="text-base-content/75 text-sm">
                        Gunakan dua kolom <strong>nama</strong> dan{' '}
                        <strong>nim</strong> dalam satu sheet (maksimal 500
                        baris). Impor ulang akan memperbarui nama berdasarkan
                        NIM.
                    </p>
                    <a
                        className="link link-primary inline-flex items-center gap-1.5 text-sm font-medium"
                        href={kipkTemplate.url()}
                    >
                        <Download className="size-4" aria-hidden="true" />
                        Unduh template Excel (.xlsx)
                    </a>
                    <input
                        className="file-input file-input-bordered w-full"
                        type="file"
                        required
                        accept=".xlsx,.xls,.csv"
                        onChange={(e) =>
                            uploadForm.setData(
                                'file',
                                e.target.files?.[0] ?? null,
                            )
                        }
                    />
                    {uploadForm.errors.file && (
                        <p role="alert" className="text-error text-xs">
                            {uploadForm.errors.file}
                        </p>
                    )}
                    <div className="flex justify-end gap-2 pt-2">
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setImportOpen(false)}
                            disabled={uploadForm.processing}
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            className="btn btn-primary btn-sm"
                            disabled={
                                uploadForm.processing || !uploadForm.data.file
                            }
                        >
                            {uploadForm.processing ? 'Mengimpor…' : 'Impor'}
                        </button>
                    </div>
                </form>
            </Modal>

            <ConfirmDialog
                open={deleteTarget !== null}
                onClose={() => setDeleteTarget(null)}
                onConfirm={confirmDelete}
                loading={deleting}
                title="Hapus Penerima KIP-K?"
                message={
                    deleteTarget
                        ? `Hapus ${deleteTarget.nama} (${deleteTarget.nim}) dari daftar penerima KIP-K?`
                        : ''
                }
                confirmLabel="Hapus"
            />
        </section>
    );
}
