import { router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    Eye,
    Lock,
    RotateCcw,
    Search,
    Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import DevToolsController from '@/actions/App/Http/Controllers/Admin/DevToolsController';
import { Button, Modal, inputClass } from '@/andalas/components/ui';

export type ResetCandidate = {
    id: string;
    nama: string;
    email: string;
    nim_nip: string | null;
    is_uat: boolean;
    status_huni: string;
    registrations_count: number;
    invoices_count: number;
    payments_count: number;
};

export type ResetSummary = {
    total_residents: number;
    uat_residents: number;
};

export type ResetPreview = {
    scope: 'selected' | 'uat' | 'all_residents';
    users_count: number;
    uat_users_count: number;
    profiles_count: number;
    counts: Record<string, number>;
    total_records: number;
    affected_rooms: number;
    delete_accounts: boolean;
    clear_attendance_sessions: boolean;
    sample_users: Array<{
        id: string;
        nama: string;
        email: string;
        nim_nip: string | null;
        is_uat: boolean;
    }>;
};

const COUNT_LABELS: Record<string, string> = {
    pendaftaran: 'Pendaftaran',
    penempatan_kamar: 'Penempatan kamar',
    tagihan: 'Tagihan / invoice',
    pembayaran: 'Pembayaran',
    dokumen_pendaftaran: 'Dokumen pendaftaran',
    absensi: 'Catatan absensi',
    perizinan: 'Pengajuan izin',
    laporan_kerusakan: 'Laporan kerusakan',
    checkout: 'Pengajuan check-out',
    notifikasi: 'Notifikasi',
};

export default function ResetAccountsSection({
    appEnv,
    resetAllowed,
    summary,
    candidates,
    preview,
    disabled = false,
}: {
    appEnv: string;
    resetAllowed: boolean;
    summary: ResetSummary;
    candidates: ResetCandidate[];
    preview: ResetPreview | null;
    disabled?: boolean;
}) {
    const [scope, setScope] = useState<'selected' | 'uat' | 'all_residents'>(
        'uat',
    );
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [search, setSearch] = useState('');
    const [onlyUatFilter, setOnlyUatFilter] = useState(false);
    const [deleteAccounts, setDeleteAccounts] = useState(false);
    const [clearSessions, setClearSessions] = useState(false);
    const [reseed, setReseed] = useState<'none' | 'registration' | 'full'>(
        'none',
    );
    const [previewing, setPreviewing] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [confirmationText, setConfirmationText] = useState('');

    const resetForm = useForm({
        scope: 'uat' as 'selected' | 'uat' | 'all_residents',
        user_ids: [] as string[],
        delete_accounts: false,
        clear_attendance_sessions: false,
        reseed: 'none' as 'none' | 'registration' | 'full',
        confirmation: '',
    });

    const filteredCandidates = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return candidates.filter((item) => {
            if (onlyUatFilter && !item.is_uat) {
                return false;
            }
            if (!needle) {
                return true;
            }
            return (
                item.nama.toLowerCase().includes(needle) ||
                item.email.toLowerCase().includes(needle) ||
                (item.nim_nip ?? '').toLowerCase().includes(needle)
            );
        });
    }, [candidates, search, onlyUatFilter]);

    const expectedPhrase =
        scope === 'all_residents' ? 'RESET SEMUA' : 'RESET';
    const isBusy = disabled || previewing || resetForm.processing;
    const canSubmitScope = scope !== 'selected' || selectedIds.length > 0;

    function toggleCandidate(id: string) {
        setSelectedIds((prev) =>
            prev.includes(id)
                ? prev.filter((item) => item !== id)
                : [...prev, id],
        );
    }

    function requestPreview() {
        if (!resetAllowed || !canSubmitScope || isBusy) {
            return;
        }
        setPreviewing(true);
        router.post(
            DevToolsController.previewReset.url(),
            {
                scope,
                user_ids: scope === 'selected' ? selectedIds : [],
                delete_accounts: deleteAccounts,
                clear_attendance_sessions:
                    scope === 'all_residents' ? clearSessions : false,
            },
            {
                preserveScroll: true,
                onFinish: () => setPreviewing(false),
            },
        );
    }

    function openConfirmModal() {
        if (!resetAllowed || !canSubmitScope || isBusy) {
            return;
        }
        setConfirmationText('');
        resetForm.clearErrors();
        setConfirmOpen(true);
    }

    function executeReset() {
        resetForm.transform(() => ({
            scope,
            user_ids: scope === 'selected' ? selectedIds : [],
            delete_accounts: deleteAccounts,
            clear_attendance_sessions:
                scope === 'all_residents' ? clearSessions : false,
            reseed,
            confirmation: confirmationText.trim(),
        }));
        resetForm.post(DevToolsController.resetAccounts.url(), {
            preserveScroll: true,
            onSuccess: () => {
                setConfirmOpen(false);
                setConfirmationText('');
                setSelectedIds([]);
            },
        });
    }

    const previewErrors = Object.values(resetForm.errors).filter(Boolean);

    return (
        <section className="bg-base-100 border-error/35 rounded-xl border p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold">
                            Reset Data Akun UAT / Transaksi
                        </h2>
                        <span
                            className={`badge badge-xs ${
                                resetAllowed ? 'badge-warning' : 'badge-ghost'
                            }`}
                        >
                            {resetAllowed
                                ? `Aktif (APP_ENV=${appEnv})`
                                : 'Dinonaktifkan di production'}
                        </span>
                    </div>
                    <p className="text-base-content/65 text-xs">
                        Bersihkan record transaksi (pendaftaran, penempatan
                        kamar, tagihan, pembayaran, absensi, izin, laporan
                        kerusakan, check-out, notifikasi) agar akun bisa dipakai
                        UAT ulang.{' '}
                        <strong>
                            Data gedung, kamar, tarif, kebijakan, konten web
                            (CMS), master akademik/wilayah, dan akun staf tetap
                            aman.
                        </strong>
                    </p>
                </div>
            </div>

            {!resetAllowed ? (
                <div className="bg-base-200/60 border-base-300 text-base-content/75 flex items-start gap-3 rounded-lg border p-4 text-xs">
                    <Lock className="mt-0.5 size-4 shrink-0" />
                    <div>
                        <p className="font-semibold">
                            Fitur ini terkunci di lingkungan production.
                        </p>
                        <p className="mt-0.5">
                            Reset akun hanya tersedia saat{' '}
                            <code>APP_ENV</code> bukan <code>production</code>{' '}
                            (misalnya <code>local</code>,{' '}
                            <code>development</code>, atau{' '}
                            <code>staging</code>).
                        </p>
                    </div>
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="grid gap-2.5 md:grid-cols-3">
                        <button
                            type="button"
                            onClick={() => setScope('uat')}
                            className={`rounded-xl border p-3.5 text-left transition ${
                                scope === 'uat'
                                    ? 'border-primary bg-primary/5 ring-primary/20 ring-2'
                                    : 'border-base-300 hover:border-primary/40'
                            }`}
                        >
                            <p className="text-sm font-semibold">
                                Semua Akun UAT
                            </p>
                            <p className="text-base-content/65 mt-1 text-xs">
                                {summary.uat_residents} akun penghuni berawalan{' '}
                                <code>uat.</code> (staf UAT tetap aman).
                            </p>
                        </button>
                        <button
                            type="button"
                            onClick={() => setScope('selected')}
                            className={`rounded-xl border p-3.5 text-left transition ${
                                scope === 'selected'
                                    ? 'border-primary bg-primary/5 ring-primary/20 ring-2'
                                    : 'border-base-300 hover:border-primary/40'
                            }`}
                        >
                            <p className="text-sm font-semibold">
                                Pilih Akun Tertentu
                            </p>
                            <p className="text-base-content/65 mt-1 text-xs">
                                {selectedIds.length} akun dipilih dari{' '}
                                {summary.total_residents} penghuni.
                            </p>
                        </button>
                        <button
                            type="button"
                            onClick={() => setScope('all_residents')}
                            className={`rounded-xl border p-3.5 text-left transition ${
                                scope === 'all_residents'
                                    ? 'border-error bg-error/5 ring-error/20 ring-2'
                                    : 'border-base-300 hover:border-error/40'
                            }`}
                        >
                            <p className="text-error text-sm font-semibold">
                                Semua Akun Penghuni
                            </p>
                            <p className="text-base-content/65 mt-1 text-xs">
                                {summary.total_residents} akun mahasiswa &amp;
                                tamu (staf &amp; master tetap aman).
                            </p>
                        </button>
                    </div>

                    {scope === 'selected' && (
                        <div className="border-base-300 bg-base-200/30 space-y-2.5 rounded-xl border p-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                                <label className="relative flex min-w-[200px] flex-1 items-center">
                                    <Search className="text-base-content/50 pointer-events-none absolute left-3 size-4" />
                                    <input
                                        type="text"
                                        className={`${inputClass} input-sm pl-9`}
                                        placeholder="Cari nama, email, atau NIM..."
                                        value={search}
                                        onChange={(e) =>
                                            setSearch(e.target.value)
                                        }
                                    />
                                </label>
                                <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                                    <input
                                        type="checkbox"
                                        className="checkbox checkbox-xs"
                                        checked={onlyUatFilter}
                                        onChange={(e) =>
                                            setOnlyUatFilter(e.target.checked)
                                        }
                                    />
                                    <span>Hanya UAT</span>
                                </label>
                                {selectedIds.length > 0 && (
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-xs"
                                        onClick={() => setSelectedIds([])}
                                    >
                                        Kosongkan ({selectedIds.length})
                                    </button>
                                )}
                            </div>
                            <div className="bg-base-100 border-base-300 max-h-60 divide-y overflow-y-auto rounded-lg border">
                                {filteredCandidates.length === 0 ? (
                                    <p className="text-base-content/60 p-4 text-center text-xs">
                                        Tidak ada akun yang cocok.
                                    </p>
                                ) : (
                                    filteredCandidates.map((item) => {
                                        const checked = selectedIds.includes(
                                            item.id,
                                        );
                                        return (
                                            <label
                                                key={item.id}
                                                className="hover:bg-base-200/40 flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs"
                                            >
                                                <div className="flex min-w-0 items-center gap-2.5">
                                                    <input
                                                        type="checkbox"
                                                        className="checkbox checkbox-xs shrink-0"
                                                        checked={checked}
                                                        onChange={() =>
                                                            toggleCandidate(
                                                                item.id,
                                                            )
                                                        }
                                                    />
                                                    <div className="min-w-0">
                                                        <p className="flex flex-wrap items-center gap-1.5 truncate font-semibold">
                                                            <span className="truncate">
                                                                {item.nama}
                                                            </span>
                                                            {item.is_uat && (
                                                                <span className="badge badge-info badge-outline badge-xs">
                                                                    UAT
                                                                </span>
                                                            )}
                                                        </p>
                                                        <p className="text-base-content/65 truncate">
                                                            {item.email}
                                                            {item.nim_nip
                                                                ? ` · ${item.nim_nip}`
                                                                : ''}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="text-base-content/60 shrink-0 text-right text-[11px]">
                                                    <div>
                                                        {
                                                            item.registrations_count
                                                        }{' '}
                                                        daftar ·{' '}
                                                        {item.invoices_count}{' '}
                                                        tagihan ·{' '}
                                                        {item.payments_count}{' '}
                                                        bayar
                                                    </div>
                                                    <div>
                                                        Status:{' '}
                                                        {item.status_huni}
                                                    </div>
                                                </div>
                                            </label>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    )}

                    <div className="grid gap-3 md:grid-cols-2">
                        <div className="border-base-300 space-y-2 rounded-lg border p-3 text-xs">
                            <p className="font-semibold">Opsi Pembersihan</p>
                            <label className="flex cursor-pointer items-start gap-2">
                                <input
                                    type="checkbox"
                                    className="checkbox checkbox-xs mt-0.5 shrink-0"
                                    checked={deleteAccounts}
                                    onChange={(e) =>
                                        setDeleteAccounts(e.target.checked)
                                    }
                                />
                                <span>
                                    <strong>
                                        Hapus akun permanen sekalian
                                    </strong>{' '}
                                    (biarkan tidak dicentang agar akun tetap
                                    bisa login dengan record kosong).
                                </span>
                            </label>
                            {scope === 'all_residents' && (
                                <label className="flex cursor-pointer items-start gap-2">
                                    <input
                                        type="checkbox"
                                        className="checkbox checkbox-xs mt-0.5 shrink-0"
                                        checked={clearSessions}
                                        onChange={(e) =>
                                            setClearSessions(e.target.checked)
                                        }
                                    />
                                    <span>
                                        Ikut hapus seluruh jadwal kegiatan &amp;
                                        sesi absensi QR uji coba.
                                    </span>
                                </label>
                            )}
                        </div>

                        <div className="border-base-300 space-y-2 rounded-lg border p-3 text-xs">
                            <label
                                htmlFor="reset-reseed-select"
                                className="block font-semibold"
                            >
                                Setelah Reset (Seeder UAT Ulang)
                            </label>
                            <select
                                id="reset-reseed-select"
                                className="select select-bordered select-sm w-full text-xs"
                                value={reseed}
                                onChange={(e) =>
                                    setReseed(
                                        e.target.value as
                                            | 'none'
                                            | 'registration'
                                            | 'full',
                                    )
                                }
                            >
                                <option value="none">
                                    Tidak usah seed ulang (biarkan kosong)
                                </option>
                                <option value="registration">
                                    Jalankan ResidenceRegistrationUatSeeder (19
                                    akun siap daftar)
                                </option>
                                <option value="full">
                                    Jalankan FullBusinessUatSeeder (semua
                                    skenario siap uji)
                                </option>
                            </select>
                        </div>
                    </div>

                    {preview && (
                        <div className="border-warning/50 bg-warning/5 space-y-2.5 rounded-xl border p-4 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-bold">
                                    Preview Dampak ({preview.scope})
                                </p>
                                <span className="badge badge-warning badge-xs">
                                    {preview.users_count} akun ·{' '}
                                    {preview.total_records} record ringkasan ·{' '}
                                    {preview.affected_rooms} kamar terpengaruh
                                </span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-5">
                                {Object.entries(preview.counts).map(
                                    ([key, count]) => (
                                        <div
                                            key={key}
                                            className="bg-base-100 border-base-300 rounded-md border px-2.5 py-1.5"
                                        >
                                            <p className="text-base-content/60 text-[11px]">
                                                {COUNT_LABELS[key] ?? key}
                                            </p>
                                            <p className="text-sm font-bold tabular-nums">
                                                {count}
                                            </p>
                                        </div>
                                    ),
                                )}
                            </div>
                            {preview.sample_users.length > 0 && (
                                <p className="text-base-content/70">
                                    Contoh akun terdampak:{' '}
                                    {preview.sample_users
                                        .map((u) => u.email)
                                        .join(', ')}
                                    {preview.users_count >
                                    preview.sample_users.length
                                        ? ` (+${preview.users_count - preview.sample_users.length} lainnya)`
                                        : ''}
                                    .
                                </p>
                            )}
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                            size="sm"
                            variant="secondary"
                            disabled={isBusy || !canSubmitScope}
                            onClick={requestPreview}
                        >
                            <Eye className="size-3.5" />
                            {previewing ? 'Menghitung…' : 'Preview Dampak'}
                        </Button>
                        <button
                            type="button"
                            className="btn btn-error btn-sm gap-1.5"
                            disabled={isBusy || !canSubmitScope}
                            onClick={openConfirmModal}
                        >
                            {deleteAccounts ? (
                                <Trash2 className="size-3.5" />
                            ) : (
                                <RotateCcw className="size-3.5" />
                            )}
                            <span>
                                {deleteAccounts
                                    ? 'Reset & Hapus Akun'
                                    : 'Reset Data Akun'}
                            </span>
                        </button>
                    </div>
                </div>
            )}

            <Modal
                open={confirmOpen}
                onClose={() => {
                    if (!resetForm.processing) {
                        setConfirmOpen(false);
                    }
                }}
                title="Konfirmasi Reset Data Akun"
            >
                <div className="space-y-4 text-sm">
                    <div className="alert alert-warning text-xs">
                        <AlertTriangle className="size-4 shrink-0" />
                        <span>
                            Tindakan ini akan menghapus permanen record
                            transaksi untuk scope{' '}
                            <strong>{scope}</strong>
                            {scope === 'selected'
                                ? ` (${selectedIds.length} akun)`
                                : ''}
                            {deleteAccounts
                                ? ' beserta akun user targetnya'
                                : ' (akun tetap dipertahankan dengan status calon)'}
                            . Data gedung, kamar, tarif, kebijakan, CMS, dan
                            staf <strong>tidak</strong> dihapus.
                        </span>
                    </div>

                    {previewErrors.length > 0 && (
                        <div role="alert" className="alert alert-error text-xs">
                            <span>{previewErrors[0]}</span>
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <label
                            htmlFor="reset-confirmation-input"
                            className="block text-xs font-medium"
                        >
                            Ketik persis{' '}
                            <code className="bg-base-200 rounded px-1.5 py-0.5 font-bold">
                                {expectedPhrase}
                            </code>{' '}
                            untuk melanjutkan:
                        </label>
                        <input
                            id="reset-confirmation-input"
                            type="text"
                            className={inputClass}
                            placeholder={expectedPhrase}
                            value={confirmationText}
                            onChange={(e) =>
                                setConfirmationText(e.target.value)
                            }
                            autoComplete="off"
                        />
                    </div>

                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={resetForm.processing}
                            onClick={() => setConfirmOpen(false)}
                        >
                            Batal
                        </button>
                        <button
                            type="button"
                            className="btn btn-error btn-sm"
                            disabled={
                                resetForm.processing ||
                                confirmationText.trim() !== expectedPhrase
                            }
                            onClick={executeReset}
                        >
                            {resetForm.processing
                                ? 'Memproses…'
                                : 'Ya, Jalankan Reset'}
                        </button>
                    </div>
                </div>
            </Modal>
        </section>
    );
}
