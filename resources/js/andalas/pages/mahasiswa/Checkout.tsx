import { useState } from 'react';
import { useForm } from '@inertiajs/react';
import { Info, User, Users } from 'lucide-react';
import {
    Badge,
    Button,
    Card,
    ConfirmDialog,
    FormField,
    PageHeader,
    StatusBadge,
    inputClass,
} from '../../components/ui';
import { store as checkoutStore } from '@/routes/andalas/checkout';

type CheckoutRecord = {
    id: string;
    status: string;
    scope?: 'individual' | 'room';
    alasan?: string | null;
    requires_go_inspection?: boolean;
    requested_by?: { id?: string; nama?: string } | null;
    inspection?: {
        status: string;
        ready_for_checkin?: boolean | null;
        catatan?: string | null;
    } | null;
};

type ActiveRoomCheckout = {
    group_id?: string | null;
    requested_by_id?: string | null;
    requested_by_name: string;
    is_mine: boolean;
    diajukan_at?: string | null;
    status: string;
};

type Props = {
    checkout?: CheckoutRecord[];
    active_room_checkout?: ActiveRoomCheckout | null;
    roommates_count?: number;
    requires_go_inspection?: boolean;
    is_asn?: boolean;
};

export default function Checkout({
    checkout = [],
    active_room_checkout = null,
    roommates_count = 1,
    requires_go_inspection = true,
    is_asn = false,
}: Props) {
    const { data, setData, post, processing, errors, reset, transform } =
        useForm({
            alasan: '',
            scope: 'individual' as 'individual' | 'room',
        });

    const [confirmScope, setConfirmScope] = useState<
        'individual' | 'room' | null
    >(null);

    const hasActiveCheckout = checkout.some((item) =>
        [
            'diajukan',
            'diproses',
            'siap_checkout',
            'menunggu',
            'disetujui',
        ].includes(item.status),
    );

    const roomCheckoutDisabled =
        processing || hasActiveCheckout || active_room_checkout !== null;
    const soloCheckoutDisabled =
        processing || hasActiveCheckout || active_room_checkout !== null;

    function openConfirm(scope: 'individual' | 'room') {
        if (scope === 'room' && roomCheckoutDisabled) {
            return;
        }
        if (scope === 'individual' && soloCheckoutDisabled) {
            return;
        }
        setData('scope', scope);
        setConfirmScope(scope);
    }

    function submitConfirmed() {
        if (!confirmScope) {
            return;
        }
        const chosenScope = confirmScope;
        transform((values) => ({ ...values, scope: chosenScope }));
        post(checkoutStore.url(), {
            onSuccess: () => {
                reset();
                setConfirmScope(null);
            },
            onError: () => setConfirmScope(null),
        });
    }

    return (
        <div className="max-w-3xl space-y-4">
            <PageHeader
                title="Pengajuan Check-out"
                subtitle={
                    is_asn
                        ? 'Pastikan seluruh kewajiban dan kondisi unit Rusun ASN telah diselesaikan.'
                        : 'Pastikan seluruh kewajiban dan kondisi kamar telah diselesaikan.'
                }
            />

            {active_room_checkout && (
                <div
                    role="status"
                    className="border-info/40 bg-info/10 flex items-start gap-2.5 rounded-2xl border p-4 text-xs sm:text-sm"
                >
                    <Info className="text-info mt-0.5 size-4 shrink-0" />
                    <p>
                        {active_room_checkout.is_mine ? (
                            <>
                                Anda sudah mengajukan{' '}
                                <strong>Check-Out Sekamar</strong> untuk seluruh
                                penghuni kamar ini. Pengajuan sedang diproses
                                oleh pengelola gedung.
                            </>
                        ) : (
                            <>
                                <strong>Check-Out Sekamar</strong> untuk kamar
                                Anda sudah diajukan oleh{' '}
                                <strong>
                                    {active_room_checkout.requested_by_name}
                                </strong>
                                . Anda otomatis tergabung dalam pengajuan
                                tersebut sehingga tombol Check-Out Sekamar
                                dinonaktifkan.
                            </>
                        )}
                    </p>
                </div>
            )}

            <Card className="p-6">
                <h2 className="mb-2 text-lg font-semibold">
                    Syarat dan mekanisme
                </h2>
                <ul className="mb-5 list-disc space-y-1 pl-5 text-sm opacity-80">
                    <li>
                        {is_asn
                            ? 'Ajukan check-out setelah barang pribadi dan kunci unit Rusun ASN siap diserahkan.'
                            : 'Ajukan checkout setelah barang pribadi dan kunci kamar siap diserahkan.'}
                    </li>
                    {!is_asn && (
                        <li>
                            Pilih <strong>Check-Out Sendiri</strong> jika hanya
                            Anda yang keluar, atau{' '}
                            <strong>Check-Out Sekamar</strong> jika seluruh
                            penghuni kamar keluar bersamaan.
                        </li>
                    )}
                    {is_asn ? (
                        <li>
                            Rusun ASN tidak memerlukan pemeriksaan oleh GO;
                            pengajuan langsung diproses oleh fasilitator Rusun
                            ASN.
                        </li>
                    ) : requires_go_inspection ? (
                        <li>
                            Petugas GO akan memeriksa kelengkapan barang dan
                            kebersihan kamar (khusus Asrama A–H).
                            {roommates_count <= 1 && (
                                <>
                                    {' '}
                                    Karena Anda tinggal sendiri di kamar ini,
                                    baik <strong>Check-Out Sendiri</strong>{' '}
                                    maupun <strong>Check-Out Sekamar</strong>{' '}
                                    tetap melewati tahap pemeriksaan kamar oleh
                                    GO.
                                </>
                            )}
                        </li>
                    ) : (
                        <li>
                            Asrama Nakes dan Rusun ASN tidak memerlukan
                            pemeriksaan kamar oleh GO; pengajuan langsung
                            diproses oleh fasilitator.
                        </li>
                    )}
                    <li>
                        {is_asn
                            ? 'Fasilitator Rusun ASN akan memfinalisasi check-out Anda. Sisa tagihan tetap menjadi kewajiban hingga dinyatakan lunas oleh Bagian Keuangan.'
                            : 'Fasilitator akan memfinalisasi check-out Anda. Sisa tagihan tetap menjadi kewajiban dan wajib lunas pada rekap keuangan.'}
                    </li>
                </ul>

                <div className="space-y-4">
                    <FormField label="Alasan (opsional)">
                        <textarea
                            className={inputClass}
                            value={data.alasan}
                            disabled={hasActiveCheckout || active_room_checkout !== null}
                            onChange={(event) =>
                                setData('alasan', event.target.value)
                            }
                        />
                        {errors.alasan && (
                            <p className="text-error mt-1 text-sm">
                                {errors.alasan}
                            </p>
                        )}
                    </FormField>

                    {Object.entries(errors)
                        .filter(([key]) => key !== 'alasan')
                        .map(([key, error]) => (
                            <p
                                key={key}
                                className="text-error text-sm"
                                role="alert"
                            >
                                {error}
                            </p>
                        ))}

                    <div className="flex flex-wrap items-center gap-3">
                        <Button
                            type="button"
                            variant="primary"
                            className="gap-1.5"
                            disabled={soloCheckoutDisabled}
                            onClick={() => openConfirm('individual')}
                        >
                            <User className="size-4" />
                            {is_asn
                                ? 'Ajukan Check-Out Unit'
                                : 'Check-Out Sendiri'}
                        </Button>
                        {!is_asn && (
                            <Button
                                type="button"
                                variant="secondary"
                                className="gap-1.5"
                                disabled={roomCheckoutDisabled}
                                onClick={() => openConfirm('room')}
                            >
                                <Users className="size-4" />
                                Check-Out Sekamar
                            </Button>
                        )}
                    </div>

                    {hasActiveCheckout && !active_room_checkout && (
                        <p className="text-muted text-xs">
                            Anda sudah memiliki pengajuan check-out yang sedang
                            diproses.
                        </p>
                    )}
                </div>
            </Card>

            <Card className="p-6">
                <h2 className="mb-4 text-lg font-semibold">
                    Riwayat pengajuan
                </h2>
                {checkout.length === 0 ? (
                    <p className="text-sm opacity-70">
                        Belum ada pengajuan check-out.
                    </p>
                ) : (
                    <div className="space-y-3">
                        {checkout.map((item) => {
                            const isRoom = item.scope === 'room';
                            const needsGo =
                                item.requires_go_inspection ??
                                requires_go_inspection;
                            return (
                                <div
                                    key={item.id}
                                    className="rounded-box border-base-300 space-y-2 border p-4"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-medium">
                                                Pengajuan check-out
                                            </span>
                                            <Badge
                                                color={isRoom ? 'blue' : 'gray'}
                                            >
                                                {isRoom
                                                    ? 'Check-Out Sekamar'
                                                    : 'Check-Out Sendiri'}
                                            </Badge>
                                        </div>
                                        <StatusBadge status={item.status} />
                                    </div>
                                    {isRoom && item.requested_by?.nama && (
                                        <p className="text-muted text-xs">
                                            Diajukan oleh:{' '}
                                            {item.requested_by.nama}
                                        </p>
                                    )}
                                    {item.alasan && (
                                        <p className="text-muted text-xs">
                                            Alasan: {item.alasan}
                                        </p>
                                    )}
                                    <div className="flex flex-wrap items-center gap-2 text-sm">
                                        <span className="opacity-70">
                                            Inspeksi GO:
                                        </span>
                                        {!needsGo ? (
                                            <Badge color="gray">
                                                Tidak diperlukan
                                            </Badge>
                                        ) : (
                                            <>
                                                <StatusBadge
                                                    status={
                                                        item.inspection
                                                            ?.status ??
                                                        'menunggu'
                                                    }
                                                />
                                                {item.inspection?.status ===
                                                    'selesai' &&
                                                    item.inspection
                                                        .ready_for_checkin !==
                                                        null &&
                                                    item.inspection
                                                        .ready_for_checkin !==
                                                        undefined && (
                                                        <Badge
                                                            color={
                                                                item.inspection
                                                                    .ready_for_checkin
                                                                    ? 'green'
                                                                    : 'red'
                                                            }
                                                        >
                                                            {item.inspection
                                                                .ready_for_checkin
                                                                ? 'Ready'
                                                                : 'Tidak Ready'}
                                                        </Badge>
                                                    )}
                                            </>
                                        )}
                                    </div>
                                    {item.inspection?.catatan && (
                                        <p className="bg-base-200/60 rounded p-2 text-xs">
                                            Catatan inspeksi:{' '}
                                            {item.inspection.catatan}
                                        </p>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </Card>

            <ConfirmDialog
                open={confirmScope !== null}
                title={
                    is_asn
                        ? 'Konfirmasi Check-Out Unit Rusun ASN'
                        : confirmScope === 'room'
                          ? 'Konfirmasi Check-Out Sekamar'
                          : 'Konfirmasi Check-Out Sendiri'
                }
                message={
                    is_asn
                        ? 'Yakin ingin mengajukan Check-Out unit Rusun ASN? Pengajuan akan langsung diteruskan ke fasilitator Rusun ASN untuk finalisasi.'
                        : confirmScope === 'room'
                          ? `Yakin ingin mengajukan Check-Out Sekamar? Pengajuan ini akan mencakup seluruh ${roommates_count} penghuni aktif di kamar Anda, dan tombol Check-Out Sekamar pada akun rekan sekamar akan otomatis dinonaktifkan.`
                          : 'Yakin ingin mengajukan Check-Out Sendiri? Hanya status hunian Anda yang akan diproses tanpa memengaruhi rekan sekamar.'
                }
                confirmLabel={
                    processing
                        ? 'Mengirim...'
                        : is_asn
                          ? 'Ya, Ajukan Check-Out'
                          : confirmScope === 'room'
                            ? 'Ya, Check-Out Sekamar'
                            : 'Ya, Check-Out Sendiri'
                }
                loading={processing}
                onConfirm={submitConfirmed}
                onClose={() => !processing && setConfirmScope(null)}
            />
        </div>
    );
}
