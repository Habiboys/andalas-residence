import { useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    Ban,
    Calendar,
    Info,
    RefreshCw,
    SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
    schemeAdjust,
    cancelStay,
} from '@/routes/andalas/mahasiswa';
import { formatRupiah } from '../lib/format';
import { Badge, Button, FormField, Modal, inputClass } from './ui';

export type ResidentSchemeContext = {
    has_active_stay: boolean;
    registration_id?: string | null;
    registration_status?: string | null;
    rate_unit: string;
    billing_basis: string;
    starts_at?: string | null;
    ends_at?: string | null;
    stay_kind?: string | null;
    is_kipk?: boolean;
    is_asn?: boolean;
    room_id?: string | null;
    room_nomor?: string | null;
    room_type?: string | null;
    gedung_nama?: string | null;
    kapasitas?: number;
    group_member_count?: number;
    tagihan?: {
        id: string;
        nomor: string;
        total: number;
        total_dibayar: number;
        pending_total: number;
        status: string;
    } | null;
    due_refund_total?: number;
    estimates?: Record<string, number>;
};

type ResidentSummary = {
    id: string;
    user?: { nama?: string; nim_nip?: string };
    scheme_context?: ResidentSchemeContext | null;
};

const UNIT_OPTIONS = [
    { value: 'year', label: 'Per Tahun (1 Tahun Akademik)' },
    { value: 'semester', label: 'Per 6 Bulan (1 Semester)' },
    { value: 'month', label: 'Per Bulan' },
    { value: 'day', label: 'Per Hari' },
];

const BASIS_OPTIONS = [
    { value: 'person', label: 'Per Orang (Sharing)' },
    { value: 'room', label: 'Per Kamar (Eksklusif)' },
    { value: 'group', label: 'Per Grup (Sekamar)' },
];

function diffDaysInclusive(start: string, end: string): number {
    if (!start || !end) {
        return 1;
    }
    const ms = Date.parse(end) - Date.parse(start);

    return Math.max(1, Math.ceil(ms / 86_400_000));
}

export function ResidentSchemeModal({
    resident,
    onClose,
}: {
    resident: ResidentSummary | null;
    onClose: () => void;
}) {
    const ctx = resident?.scheme_context ?? null;
    const [tab, setTab] = useState<'scheme' | 'cancel'>('scheme');

    const schemeForm = useForm({
        rate_unit: 'year',
        billing_basis: 'person',
        starts_at: '',
        ends_at: '',
        custom_total: '',
        reason: '',
        create_refund_if_overpaid: true,
    });

    const cancelForm = useForm({
        reason: '',
        record_refund: true,
        refund_amount: '',
    });

    useEffect(() => {
        if (resident && ctx) {
            setTab('scheme');
            schemeForm.clearErrors();
            schemeForm.setData({
                rate_unit:
                    ctx.rate_unit === 'period' ? 'year' : ctx.rate_unit || 'year',
                billing_basis: ctx.billing_basis || 'person',
                starts_at: ctx.starts_at ?? '',
                ends_at: ctx.ends_at ?? '',
                custom_total: '',
                reason: '',
                create_refund_if_overpaid: true,
            });
            cancelForm.clearErrors();
            cancelForm.setData({
                reason: '',
                record_refund: true,
                refund_amount:
                    ctx.tagihan && ctx.tagihan.total_dibayar > 0
                        ? String(Math.round(ctx.tagihan.total_dibayar))
                        : '',
            });
        }
    }, [resident?.id]);

    const estimatedOfficial = useMemo(() => {
        if (!ctx?.estimates) {
            return 0;
        }
        const unit = schemeForm.data.rate_unit;
        const basis = ctx.is_asn ? 'person' : schemeForm.data.billing_basis;
        const isFullRoom = basis === 'room' || basis === 'group';
        const key = `${unit}_${isFullRoom ? 'room' : 'person'}`;
        const base = Number(ctx.estimates[key] ?? 0);
        if (base <= 0) {
            return 0;
        }
        const days = diffDaysInclusive(
            schemeForm.data.starts_at,
            schemeForm.data.ends_at,
        );
        if (unit === 'month') {
            return base * Math.max(1, Math.ceil(days / 30));
        }
        if (unit === 'day') {
            if (!isFullRoom && ctx.stay_kind !== 'non_student') {
                if (days <= 3) return base * days;
                const fullMonths = Math.floor(days / 30);
                const rem = days % 30;
                const remCost =
                    rem === 0 ? 0 : rem <= 3 ? rem * base : 250000;
                return fullMonths * 250000 + remCost;
            }
            return base * days;
        }

        return base;
    }, [
        ctx,
        schemeForm.data.rate_unit,
        schemeForm.data.billing_basis,
        schemeForm.data.starts_at,
        schemeForm.data.ends_at,
    ]);

    const effectiveTarget =
        schemeForm.data.custom_total.trim() !== ''
            ? Math.max(0, Number(schemeForm.data.custom_total) || 0)
            : estimatedOfficial;
    const paidAmount = Number(ctx?.tagihan?.total_dibayar ?? 0);
    const pendingAmount = Number(ctx?.tagihan?.pending_total ?? 0);
    const estimatedOverpay =
        effectiveTarget > 0 || schemeForm.data.custom_total.trim() !== ''
            ? Math.max(0, paidAmount - effectiveTarget)
            : 0;
    const estimatedRemaining =
        effectiveTarget > 0 || schemeForm.data.custom_total.trim() !== ''
            ? Math.max(0, effectiveTarget - paidAmount)
            : 0;

    function handleSchemeSubmit(event: FormEvent) {
        event.preventDefault();
        if (!resident) {
            return;
        }
        schemeForm.post(schemeAdjust.url({ mahasiswa: resident.id }), {
            preserveScroll: true,
            onSuccess: onClose,
        });
    }

    function handleCancelSubmit(event: FormEvent) {
        event.preventDefault();
        if (!resident) {
            return;
        }
        cancelForm.post(cancelStay.url({ mahasiswa: resident.id }), {
            preserveScroll: true,
            onSuccess: onClose,
        });
    }

    return (
        <Modal
            open={resident !== null}
            onClose={() =>
                !schemeForm.processing && !cancelForm.processing && onClose()
            }
            title={
                resident
                    ? `Kelola Skema Tarif & Pembatalan — ${resident.user?.nama ?? 'Penghuni'}`
                    : 'Kelola Skema Tarif & Pembatalan'
            }
            width="w-11/12 max-w-2xl"
        >
            {resident && ctx && (
                <div className="space-y-4 text-sm">
                    {/* Resident & Billing Summary */}
                    <div className="border-base-300 bg-base-200/45 space-y-2 rounded-2xl border p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <p className="text-sm font-bold">
                                    {resident.user?.nama ?? '-'}
                                </p>
                                <p className="text-base-content/65">
                                    {resident.user?.nim_nip || '-'}
                                    {ctx.gedung_nama
                                        ? ` · ${ctx.gedung_nama} · ${ctx.is_asn ? 'Unit' : 'Kamar'} ${ctx.room_nomor ?? '-'}`
                                        : ' · Belum ada kamar terpasang'}
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                <Badge color="blue">
                                    {BASIS_OPTIONS.find(
                                        (b) => b.value === ctx.billing_basis,
                                    )?.label ?? ctx.billing_basis}
                                </Badge>
                                <Badge color="green">
                                    {UNIT_OPTIONS.find(
                                        (u) =>
                                            u.value ===
                                            (ctx.rate_unit === 'period'
                                                ? 'year'
                                                : ctx.rate_unit),
                                    )?.label ?? ctx.rate_unit}
                                </Badge>
                            </div>
                        </div>
                        {ctx.tagihan ? (
                            <div className="border-base-300 grid grid-cols-3 gap-2 border-t pt-2.5">
                                <div>
                                    <span className="text-base-content/60 block text-[11px]">
                                        Tagihan ({ctx.tagihan.nomor})
                                    </span>
                                    <strong className="text-sm">
                                        {formatRupiah(ctx.tagihan.total)}
                                    </strong>
                                </div>
                                <div>
                                    <span className="text-base-content/60 block text-[11px]">
                                        Sudah Terverifikasi
                                    </span>
                                    <strong className="text-success text-sm">
                                        {formatRupiah(
                                            ctx.tagihan.total_dibayar,
                                        )}
                                    </strong>
                                </div>
                                <div>
                                    <span className="text-base-content/60 block text-[11px]">
                                        Menunggu Verifikasi
                                    </span>
                                    <strong className="text-warning text-sm">
                                        {formatRupiah(
                                            ctx.tagihan.pending_total,
                                        )}
                                    </strong>
                                </div>
                            </div>
                        ) : (
                            <p className="text-base-content/60 border-base-300 border-t pt-2">
                                Belum ada tagihan aktif tercatat untuk penghuni
                                ini.
                            </p>
                        )}
                    </div>

                    {/* Action Mode Switcher */}
                    <div className="bg-base-200/70 grid grid-cols-2 gap-1.5 rounded-xl p-1">
                        <button
                            type="button"
                            onClick={() => setTab('scheme')}
                            className={`btn btn-sm gap-1.5 rounded-lg border-0 ${
                                tab === 'scheme'
                                    ? 'btn-primary shadow-xs'
                                    : 'btn-ghost'
                            }`}
                        >
                            <SlidersHorizontal className="size-3.5" />
                            Ubah Dasar &amp; Satuan Tarif
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('cancel')}
                            className={`btn btn-sm gap-1.5 rounded-lg border-0 ${
                                tab === 'cancel'
                                    ? 'btn-error text-error-content shadow-xs'
                                    : 'btn-ghost text-error'
                            }`}
                        >
                            <Ban className="size-3.5" />
                            Batalkan Hunian &amp; Refund
                        </button>
                    </div>

                    {tab === 'scheme' ? (
                        <form
                            onSubmit={handleSchemeSubmit}
                            className="space-y-4"
                        >
                            <div className="grid gap-3 sm:grid-cols-2">
                                <FormField
                                    label="Satuan Tarif Baru *"
                                    error={schemeForm.errors.rate_unit}
                                >
                                    <select
                                        className={inputClass}
                                        value={schemeForm.data.rate_unit}
                                        onChange={(e) =>
                                            schemeForm.setData(
                                                'rate_unit',
                                                e.target.value,
                                            )
                                        }
                                    >
                                        {UNIT_OPTIONS.map((opt) => (
                                            <option
                                                key={opt.value}
                                                value={opt.value}
                                            >
                                                {opt.label}
                                            </option>
                                        ))}
                                    </select>
                                </FormField>

                                {!ctx.is_asn && (
                                    <FormField
                                        label="Dasar Tarif Baru *"
                                        error={schemeForm.errors.billing_basis}
                                    >
                                        <select
                                            className={inputClass}
                                            value={
                                                schemeForm.data.billing_basis
                                            }
                                            onChange={(e) =>
                                                schemeForm.setData(
                                                    'billing_basis',
                                                    e.target.value,
                                                )
                                            }
                                        >
                                            {BASIS_OPTIONS.map((opt) => (
                                                <option
                                                    key={opt.value}
                                                    value={opt.value}
                                                >
                                                    {opt.label}
                                                </option>
                                            ))}
                                        </select>
                                    </FormField>
                                )}
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                                <FormField
                                    label="Tanggal Mulai Hunian"
                                    error={schemeForm.errors.starts_at}
                                >
                                    <input
                                        type="date"
                                        className={inputClass}
                                        value={schemeForm.data.starts_at}
                                        onChange={(e) =>
                                            schemeForm.setData(
                                                'starts_at',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                                <FormField
                                    label="Tanggal Selesai Hunian"
                                    error={schemeForm.errors.ends_at}
                                >
                                    <input
                                        type="date"
                                        className={inputClass}
                                        value={schemeForm.data.ends_at}
                                        onChange={(e) =>
                                            schemeForm.setData(
                                                'ends_at',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                            </div>

                            <FormField
                                label="Nominal Tagihan Khusus / Override (Opsional)"
                                error={schemeForm.errors.custom_total}
                                hint={
                                    estimatedOfficial > 0
                                        ? `Kosongkan untuk memakai tarif resmi otomatis: ${formatRupiah(estimatedOfficial)}.`
                                        : 'Tarif otomatis belum tersedia untuk kombinasi ini — isi nominal tagihan final secara manual.'
                                }
                            >
                                <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    className={inputClass}
                                    placeholder={
                                        estimatedOfficial > 0
                                            ? `Otomatis: ${Math.round(estimatedOfficial)}`
                                            : 'Contoh: 2500000'
                                    }
                                    value={schemeForm.data.custom_total}
                                    onChange={(e) =>
                                        schemeForm.setData(
                                            'custom_total',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>

                            {/* Live Financial Impact Preview */}
                            {(effectiveTarget > 0 ||
                                schemeForm.data.custom_total.trim() !== '') && (
                                <div className="border-primary/30 bg-primary/5 space-y-2 rounded-xl border p-3.5 text-xs">
                                    <p className="flex items-center gap-1.5 font-semibold">
                                        <Calendar className="text-primary size-3.5" />
                                        Simulasi Perubahan Tagihan &amp; Refund
                                    </p>
                                    <div className="grid grid-cols-3 gap-2">
                                        <div>
                                            <span className="text-base-content/60 block text-[11px]">
                                                Tagihan Baru
                                            </span>
                                            <strong className="text-sm">
                                                {formatRupiah(effectiveTarget)}
                                            </strong>
                                        </div>
                                        <div>
                                            <span className="text-base-content/60 block text-[11px]">
                                                Sisa Harus Dibayar
                                            </span>
                                            <strong className="text-sm">
                                                {formatRupiah(
                                                    estimatedRemaining,
                                                )}
                                            </strong>
                                        </div>
                                        <div>
                                            <span className="text-base-content/60 block text-[11px]">
                                                Estimasi Refund
                                            </span>
                                            <strong
                                                className={`text-sm ${
                                                    estimatedOverpay > 0
                                                        ? 'text-error'
                                                        : 'text-base-content/50'
                                                }`}
                                            >
                                                {formatRupiah(estimatedOverpay)}
                                            </strong>
                                        </div>
                                    </div>
                                    {pendingAmount > 0 && (
                                        <p className="text-base-content/75 flex items-start gap-1.5 pt-1 text-[11px]">
                                            <Info className="text-info mt-0.5 size-3.5 shrink-0" />
                                            Terdapat pembayaran menunggu
                                            verifikasi sebesar{' '}
                                            <strong>
                                                {formatRupiah(pendingAmount)}
                                            </strong>
                                            . Jika melebihi tagihan baru,
                                            kelebihan akan tercatat otomatis
                                            saat verifikasi keuangan disahkan.
                                        </p>
                                    )}
                                </div>
                            )}

                            <label className="flex cursor-pointer items-center gap-2.5 text-xs">
                                <input
                                    type="checkbox"
                                    className="checkbox checkbox-primary checkbox-sm"
                                    checked={
                                        schemeForm.data
                                            .create_refund_if_overpaid
                                    }
                                    onChange={(e) =>
                                        schemeForm.setData(
                                            'create_refund_if_overpaid',
                                            e.target.checked,
                                        )
                                    }
                                />
                                <span>
                                    Otomatis catat{' '}
                                    <strong>Pengembalian Dana (Refund)</strong>{' '}
                                    jika pembayaran terverifikasi melebihi
                                    tagihan baru.
                                </span>
                            </label>

                            <FormField
                                label="Alasan / Dasar Perubahan *"
                                error={schemeForm.errors.reason}
                            >
                                <textarea
                                    required
                                    rows={2}
                                    className={inputClass}
                                    placeholder="Contoh: Penghuni berubah dari Per Kamar ke Sharing / perubahan durasi ke per 6 bulan..."
                                    value={schemeForm.data.reason}
                                    onChange={(e) =>
                                        schemeForm.setData(
                                            'reason',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>

                            <div className="flex justify-end gap-2 pt-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={schemeForm.processing}
                                    onClick={onClose}
                                >
                                    Batal
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={
                                        schemeForm.processing ||
                                        schemeForm.data.reason.trim().length < 3
                                    }
                                    className="gap-1.5"
                                >
                                    <RefreshCw className="size-4" />
                                    {schemeForm.processing
                                        ? 'Memperbarui...'
                                        : 'Simpan Perubahan Tarif'}
                                </Button>
                            </div>
                        </form>
                    ) : (
                        <form
                            onSubmit={handleCancelSubmit}
                            className="space-y-4"
                        >
                            <div className="border-error/40 bg-error/10 flex items-start gap-2.5 rounded-xl border p-3.5 text-xs">
                                <AlertTriangle className="text-error mt-0.5 size-4 shrink-0" />
                                <div className="space-y-1">
                                    <p className="text-error font-semibold">
                                        Pembatalan Pendaftaran / Hunian &amp;
                                        Pelepasan Kamar
                                    </p>
                                    <p className="text-base-content/80">
                                        Tindakan ini akan membatalkan
                                        pendaftaran/penempatan aktif,
                                        mengembalikan status kamar menjadi
                                        tersedia, membatalkan tagihan, dan
                                        mencatat pengembalian dana (refund) ke
                                        bagian keuangan jika penghuni sudah
                                        membayar.
                                    </p>
                                </div>
                            </div>

                            {!ctx.has_active_stay && (
                                <div className="border-warning/40 bg-warning/10 rounded-xl border p-3 text-xs">
                                    Penghuni ini tidak memiliki pendaftaran atau
                                    kamar aktif yang berjalan saat ini.
                                </div>
                            )}

                            <label className="flex cursor-pointer items-center gap-2.5 text-xs">
                                <input
                                    type="checkbox"
                                    className="checkbox checkbox-error checkbox-sm"
                                    checked={cancelForm.data.record_refund}
                                    onChange={(e) =>
                                        cancelForm.setData(
                                            'record_refund',
                                            e.target.checked,
                                        )
                                    }
                                />
                                <span>
                                    Catat pengembalian dana (Refund) ke daftar
                                    keuangan jika ada dana yang harus
                                    dikembalikan.
                                </span>
                            </label>

                            {cancelForm.data.record_refund && (
                                <FormField
                                    label="Nominal Refund yang Dikembalikan (Rp)"
                                    error={cancelForm.errors.refund_amount}
                                    hint={
                                        paidAmount > 0
                                            ? `Pembayaran terverifikasi saat ini: ${formatRupiah(paidAmount)}. Anda dapat menyesuaikan nominal refund (misal jika ada potongan administrasi).`
                                            : 'Pembayaran terverifikasi saat ini Rp 0. Kosongkan jika tidak ada refund tunai.'
                                    }
                                >
                                    <input
                                        type="number"
                                        min={0}
                                        step={1000}
                                        className={inputClass}
                                        placeholder="0"
                                        value={cancelForm.data.refund_amount}
                                        onChange={(e) =>
                                            cancelForm.setData(
                                                'refund_amount',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                            )}

                            <FormField
                                label="Alasan Pembatalan *"
                                error={cancelForm.errors.reason}
                            >
                                <textarea
                                    required
                                    rows={3}
                                    className={inputClass}
                                    placeholder="Contoh: Penghuni mengundurkan diri / batal tinggal di asrama setelah membayar..."
                                    value={cancelForm.data.reason}
                                    onChange={(e) =>
                                        cancelForm.setData(
                                            'reason',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>

                            <div className="flex justify-end gap-2 pt-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={cancelForm.processing}
                                    onClick={onClose}
                                >
                                    Tutup
                                </Button>
                                <Button
                                    type="submit"
                                    variant="danger"
                                    disabled={
                                        cancelForm.processing ||
                                        !ctx.has_active_stay ||
                                        cancelForm.data.reason.trim().length < 3
                                    }
                                    className="gap-1.5"
                                >
                                    <Ban className="size-4" />
                                    {cancelForm.processing
                                        ? 'Membatalkan...'
                                        : 'Konfirmasi Batalkan Hunian'}
                                </Button>
                            </div>
                        </form>
                    )}
                </div>
            )}
        </Modal>
    );
}
