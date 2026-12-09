import { useForm } from '@inertiajs/react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useEffect } from 'react';
import { Button, Modal, StatusBadge, inputClass } from '@/andalas/components/ui';
import { WORKFLOW_STATUS_LABELS, type Registration } from './types';

const STATUS_OPTIONS = [
    {
        value: 'submitted',
        label: 'Diajukan',
        description: 'Kembalikan ke tahap peninjauan pengelola.',
    },
    {
        value: 'accepted',
        label: 'Diterima',
        description: 'Setujui pengajuan untuk melanjutkan proses hunian.',
    },
    {
        value: 'rejected',
        label: 'Ditolak',
        description:
            'Tolak pengajuan, lepaskan reservasi kamar, dan batalkan tagihan yang belum dibayar.',
    },
    {
        value: 'cancelled',
        label: 'Dibatalkan',
        description:
            'Batalkan pengajuan secara administratif dan lepaskan slot kamar.',
    },
] as const;

export default function ChangeRegistrationStatusModal({
    registration,
    onClose,
}: {
    registration: Registration | null;
    onClose: () => void;
}) {
    const form = useForm({
        status: 'accepted',
        notes: '',
    });

    useEffect(() => {
        if (registration) {
            form.clearErrors();
            form.setData({
                status: ['submitted', 'accepted', 'rejected', 'cancelled'].includes(
                    registration.status,
                )
                    ? registration.status
                    : 'accepted',
                notes: '',
            });
        }
        // Reset modal fields whenever target registration changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [registration?.id]);

    const isDestructive = ['rejected', 'cancelled'].includes(form.data.status);

    function submit(event: React.FormEvent) {
        event.preventDefault();
        if (!registration) {
            return;
        }
        form.post(`/residence-process/registrations/${registration.id}/status`, {
            preserveScroll: true,
            onSuccess: onClose,
        });
    }

    return (
        <Modal
            open={registration !== null}
            onClose={onClose}
            title="Ubah Status Pengajuan"
            width="max-w-lg"
        >
            {registration && (
                <form onSubmit={submit} className="space-y-4">
                    <div className="bg-base-200/50 border-base-300 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
                        <div>
                            <p className="font-semibold">
                                {registration.student_profile.user.nama}
                            </p>
                            <p className="text-base-content/65 text-xs">
                                {registration.student_profile.user.nim_nip}
                                {registration.reserved_room
                                    ? ` · ${registration.reserved_room.lantai.gedung.nama_gedung} · Kamar ${registration.reserved_room.nomor_kamar}`
                                    : ''}
                            </p>
                        </div>
                        <StatusBadge
                            status={registration.status}
                            label={
                                WORKFLOW_STATUS_LABELS[registration.status] ??
                                registration.status
                            }
                        />
                    </div>

                    <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wide opacity-70">
                            Pilih Status Baru
                        </p>
                        <div className="grid gap-2">
                            {STATUS_OPTIONS.map((opt) => {
                                const selected = form.data.status === opt.value;
                                const danger = ['rejected', 'cancelled'].includes(
                                    opt.value,
                                );
                                return (
                                    <label
                                        key={opt.value}
                                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                                            selected
                                                ? danger
                                                    ? 'border-error bg-error/5'
                                                    : 'border-primary bg-primary/5'
                                                : 'border-base-300 hover:border-base-content/30'
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name="registration_status_option"
                                            className={`radio radio-sm mt-0.5 ${danger ? 'radio-error' : 'radio-primary'}`}
                                            checked={selected}
                                            onChange={() =>
                                                form.setData(
                                                    'status',
                                                    opt.value,
                                                )
                                            }
                                        />
                                        <span className="space-y-0.5">
                                            <span className="block text-sm font-semibold">
                                                {opt.label}
                                            </span>
                                            <span className="text-base-content/70 block text-xs">
                                                {opt.description}
                                            </span>
                                        </span>
                                    </label>
                                );
                            })}
                        </div>
                        {form.errors.status && (
                            <p role="alert" className="text-error text-xs">
                                {form.errors.status}
                            </p>
                        )}
                    </div>

                    {isDestructive && (
                        <div className="alert alert-warning py-2.5 text-xs">
                            <AlertTriangle className="size-4 shrink-0" />
                            <span>
                                Kamar yang ditahan akan otomatis dilepas dan
                                tagihan yang belum dibayar dibatalkan.
                            </span>
                        </div>
                    )}

                    <label className="block space-y-1 text-sm">
                        <span className="font-medium">
                            {isDestructive
                                ? 'Alasan Penolakan / Pembatalan (Wajib)'
                                : 'Catatan Perubahan Status (Opsional)'}
                        </span>
                        <textarea
                            rows={3}
                            className={inputClass}
                            required={isDestructive}
                            placeholder={
                                isDestructive
                                    ? 'Tuliskan alasan penolakan atau pembatalan pengajuan...'
                                    : 'Catatan tambahan bila diperlukan...'
                            }
                            value={form.data.notes}
                            onChange={(e) =>
                                form.setData('notes', e.target.value)
                            }
                        />
                        {form.errors.notes && (
                            <p role="alert" className="text-error text-xs">
                                {form.errors.notes}
                            </p>
                        )}
                    </label>

                    <div className="flex justify-end gap-2 pt-2">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={onClose}
                            disabled={form.processing}
                        >
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            variant={isDestructive ? 'danger' : 'primary'}
                            disabled={form.processing}
                        >
                            <CheckCircle2 className="size-4" aria-hidden="true" />
                            {form.processing
                                ? 'Menyimpan…'
                                : 'Simpan Perubahan Status'}
                        </Button>
                    </div>
                </form>
            )}
        </Modal>
    );
}
