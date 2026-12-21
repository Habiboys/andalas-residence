import { Link, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    ExternalLink,
    Users,
    Wrench,
} from 'lucide-react';
import { useEffect } from 'react';
import {
    show as roomShow,
    status as roomStatusRoute,
} from '@/routes/andalas/kamar';
import { Modal } from '../atoms/Modal';
import { StatusBadge } from '../atoms/Badge';
import {
    PaymentStatusBadge,
    type ResidentPayment,
    type PlacementPayment,
} from '../atoms/PaymentStatusBadge';
import { inputClass } from '../ui';
import { formatDate } from '../../lib/format';

export type RoomAsset = {
    id: string;
    nama_aset: string;
    kode_inventaris: string;
    jumlah: number;
    kondisi: string;
};

export type RoomResident = PlacementPayment & {
    mahasiswa?: {
        user?: {
            nama?: string;
            nim_nip?: string;
            email?: string | null;
            no_hp?: string | null;
            gender?: string;
            client_profile_category?: string;
        };
        prodi?: { name?: string } | null;
        unit_kerja?: string | null;
        angkatan?: number | string | null;
        status_huni?: string;
        tanggal_masuk?: string | null;
        pembayaran?: ResidentPayment[];
    };
    status?: string;
    tanggal_mulai?: string | null;
    tanggal_selesai?: string | null;
};

export type RoomDamageReportItem = {
    id: string;
    description: string;
    location_label?: string | null;
    completed?: boolean;
};

export type RoomDamageReport = {
    id: string;
    nomor_tiket: string;
    status: string;
    deskripsi: string;
    aset_nama?: string | null;
    pelapor_nama?: string | null;
    teknisi_nama?: string | null;
    tanggal_lapor?: string | null;
    items?: RoomDamageReportItem[];
};

export type RoomTemporaryStayHold = {
    stay_kind: string;
    guest_name?: string | null;
    institution?: string | null;
    starts_at?: string | null;
    ends_at?: string | null;
};

export type RoomGridItem = {
    id: string;
    nomor_kamar: string;
    kapasitas: number;
    status: string;
    tipe_kamar?: string;
    okupansi?: number;
    pending_checkout_count?: number;
    needs_go_inspection?: boolean;
    open_damage_count?: number;
    open_damage_reports?: RoomDamageReport[];
    temporary_stay_hold?: RoomTemporaryStayHold | null;
    aset?: RoomAsset[];
    penempatan_kamar?: RoomResident[];
};

const cardStyleMap: Record<
    string,
    {
        surface: string;
        bar: string;
        dot: string;
        label: string;
        badge: string;
    }
> = {
    kosong: {
        surface:
            'border-base-300 border-l-4 border-l-success bg-base-100 hover:border-success/60 hover:bg-base-200/40',
        bar: 'bg-success',
        dot: 'bg-success',
        label: 'Kosong',
        badge: 'bg-success/15 text-success',
    },
    terisi_sebagian: {
        surface:
            'border-base-300 border-l-4 border-l-warning bg-base-100 hover:border-warning/60 hover:bg-base-200/40',
        bar: 'bg-warning',
        dot: 'bg-warning',
        label: 'Sebagian',
        badge: 'bg-warning/15 text-warning',
    },
    penuh: {
        surface:
            'border-base-300 border-l-4 border-l-error bg-base-100 hover:border-error/60 hover:bg-base-200/40',
        bar: 'bg-error',
        dot: 'bg-error',
        label: 'Penuh',
        badge: 'bg-error/15 text-error',
    },
    maintenance: {
        surface:
            'border-base-300 border-l-4 border-l-base-content/40 bg-base-200/60 hover:border-base-content/50',
        bar: 'bg-base-content/40',
        dot: 'bg-base-content/50',
        label: 'Perbaikan',
        badge: 'bg-base-300 text-base-content/80',
    },
};

type Props = {
    rooms: RoomGridItem[];
    onSelect?: (room: RoomGridItem) => void;
    isAsnBuilding?: boolean;
};

export function RoomGridMap({ rooms, onSelect, isAsnBuilding = false }: Props) {
    const unitLower = isAsnBuilding ? 'unit' : 'kamar';
    if (rooms.length === 0) {
        return (
            <div className="border-base-300 bg-base-200/30 rounded-2xl border border-dashed py-12 text-center">
                <p className="text-base-content/70 text-sm font-medium">
                    Tidak ada {unitLower} yang sesuai dengan filter ini.
                </p>
                <p className="text-base-content/50 mt-1 text-xs">
                    Coba pilih lantai lain atau ubah filter status {unitLower}.
                </p>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {rooms.map((kamar) => {
                const okupansi =
                    kamar.okupansi ?? kamar.penempatan_kamar?.length ?? 0;
                const kapasitas = Math.max(1, kamar.kapasitas || 1);
                const fillPct = Math.min(
                    100,
                    Math.round((okupansi / kapasitas) * 100),
                );
                const style =
                    cardStyleMap[kamar.status] ?? cardStyleMap.maintenance;

                return (
                    <button
                        key={kamar.id}
                        type="button"
                        onClick={() => onSelect?.(kamar)}
                        className={`group flex flex-col justify-between rounded-2xl border p-3.5 text-left shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md ${style.surface}`}
                    >
                        <div>
                            <div className="flex items-start justify-between gap-2">
                                <span className="text-identifier text-base font-bold tracking-tight">
                                    {kamar.nomor_kamar}
                                </span>
                                <span
                                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${style.badge}`}
                                >
                                    {kamar.status === 'maintenance' ? (
                                        <Wrench className="size-3" />
                                    ) : (
                                        <span
                                            className={`size-1.5 rounded-full ${style.dot}`}
                                        />
                                    )}
                                    {style.label}
                                </span>
                            </div>

                            <div className="mt-3 space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-base-content/70 inline-flex items-center gap-1">
                                        <Users className="size-3.5 opacity-60" />
                                        {okupansi}/{kamar.kapasitas}{' '}
                                        {isAsnBuilding
                                            ? 'keluarga'
                                            : 'penghuni'}
                                    </span>
                                    <span className="text-base-content/50 text-[11px] font-medium">
                                        {fillPct}%
                                    </span>
                                </div>
                                <div className="bg-base-300/70 h-1.5 w-full overflow-hidden rounded-full">
                                    <div
                                        className={`h-full rounded-full transition-all ${style.bar}`}
                                        style={{ width: `${fillPct}%` }}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 pt-1">
                            {kamar.tipe_kamar && (
                                <span className="bg-base-200/80 text-base-content/70 rounded-md px-2 py-0.5 text-[11px] font-medium capitalize">
                                    {kamar.tipe_kamar.replaceAll('_', ' ')}
                                </span>
                            )}
                            {(kamar.needs_go_inspection ||
                                (kamar.pending_checkout_count ?? 0) > 0 ||
                                (kamar.open_damage_count ?? 0) > 0 ||
                                Boolean(kamar.temporary_stay_hold)) && (
                                <div className="flex flex-wrap gap-1">
                                    {kamar.temporary_stay_hold && (
                                        <span className="badge badge-secondary badge-xs font-semibold">
                                            {kamar.temporary_stay_hold
                                                .stay_kind === 'summer_course'
                                                ? 'Summer Course'
                                                : 'Sewa Umum'}
                                        </span>
                                    )}
                                    {kamar.needs_go_inspection ? (
                                        <span className="badge badge-warning badge-xs font-semibold">
                                            Cek GO
                                        </span>
                                    ) : (kamar.pending_checkout_count ?? 0) >
                                      0 ? (
                                        <span className="badge badge-info badge-xs">
                                            Checkout
                                        </span>
                                    ) : null}
                                    {(kamar.open_damage_count ?? 0) > 0 && (
                                        <span className="badge badge-error badge-xs gap-0.5 font-semibold">
                                            <AlertTriangle className="size-2.5" />
                                            {kamar.open_damage_count} Rusak
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                    </button>
                );
            })}
        </div>
    );
}

export function ResidentDetail({ resident }: { resident: RoomResident }) {
    const mahasiswa = resident.mahasiswa;
    const isAsnResident = mahasiswa?.user?.client_profile_category === 'asn';

    return (
        <li className="rounded-field bg-base-200 space-y-1.5 px-3 py-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">
                    {mahasiswa?.user?.nama ?? 'Nama tidak tersedia'}
                </span>
                <span className="text-identifier text-muted text-xs">
                    {mahasiswa?.user?.nim_nip ?? 'Identitas tidak tersedia'}
                </span>
                <StatusBadge status={mahasiswa?.status_huni ?? ''} />
            </div>
            {isAsnResident ? (
                <p className="text-muted text-xs">
                    {mahasiswa?.unit_kerja || 'ASN / Dosen UNAND'}
                </p>
            ) : mahasiswa?.prodi?.name ? (
                <p className="text-muted text-xs">
                    {mahasiswa.prodi.name}
                    {mahasiswa.angkatan
                        ? ` · Angkatan ${mahasiswa.angkatan}`
                        : ''}
                </p>
            ) : mahasiswa?.unit_kerja ? (
                <p className="text-muted text-xs">{mahasiswa.unit_kerja}</p>
            ) : null}
            <p className="text-muted text-xs">
                Mulai menghuni: {formatDate(mahasiswa?.tanggal_masuk)}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted">Pembayaran:</span>
                <PaymentStatusBadge
                    pembayaran={mahasiswa?.pembayaran}
                    invoice={resident.registration?.tagihan}
                    confirmation={resident.import_payment_confirmation}
                />
            </div>
        </li>
    );
}

export function RoomQuickActionModal({
    room,
    canUpdateStatus = false,
    isAsnBuilding = false,
    onClose,
}: {
    room: RoomGridItem | null;
    canUpdateStatus?: boolean;
    isAsnBuilding?: boolean;
    onClose: () => void;
}) {
    const unitTitle = isAsnBuilding ? 'Unit' : 'Kamar';
    const penghuni = room?.penempatan_kamar ?? [];
    const form = useForm({
        status: room?.status === 'maintenance' ? 'maintenance' : 'normal',
        catatan: '',
    });

    useEffect(() => {
        if (room) {
            form.setData({
                status: room.status === 'maintenance' ? 'maintenance' : 'normal',
                catatan: '',
            });
            form.clearErrors();
        }
    }, [room?.id, room?.status]);

    const normalPreviewLabel =
        penghuni.length === 0
            ? 'Kosong (Tersedia)'
            : penghuni.length >= (room?.kapasitas ?? 1)
              ? 'Penuh'
              : 'Terisi Sebagian';

    const currentMode =
        room?.status === 'maintenance' ? 'maintenance' : 'normal';
    const isUnchanged = form.data.status === currentMode;

    function handleSaveStatus(event: React.FormEvent) {
        event.preventDefault();
        if (!room) {
            return;
        }
        form.patch(roomStatusRoute.url({ kamar: room.id }), {
            preserveScroll: true,
            onSuccess: onClose,
        });
    }

    return (
        <Modal
            open={!!room}
            onClose={onClose}
            title={
                room ? `${unitTitle} ${room.nomor_kamar}` : `Detail ${unitTitle}`
            }
            width="w-11/12 max-w-2xl"
        >
            {room && (
                <div className="space-y-5 text-sm">
                    <div className="border-base-300 bg-base-200/35 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <StatusBadge status={room.status} />
                            <span className="text-base-content/75 font-medium">
                                {penghuni.length}/{room.kapasitas}{' '}
                                {isAsnBuilding ? 'keluarga' : 'penghuni'}
                            </span>
                            {room.tipe_kamar && (
                                <span className="badge badge-outline badge-sm capitalize">
                                    {room.tipe_kamar.replaceAll('_', ' ')}
                                </span>
                            )}
                        </div>
                        <Link
                            href={roomShow.url(room.id)}
                            className="btn btn-outline btn-xs gap-1.5"
                        >
                            Detail Lengkap Kamar
                            <ExternalLink className="size-3.5" />
                        </Link>
                    </div>

                    {room.temporary_stay_hold && (
                        <div className="border-info/40 bg-info/10 rounded-2xl border p-4 text-xs">
                            <p className="font-semibold">
                                Dikunci untuk{' '}
                                {room.temporary_stay_hold.stay_kind ===
                                'summer_course'
                                    ? 'Summer Course'
                                    : 'Sewa Umum'}
                            </p>
                            <p className="text-base-content/80 mt-1">
                                Penyewa:{' '}
                                <strong>
                                    {room.temporary_stay_hold.guest_name || '-'}
                                </strong>
                                {room.temporary_stay_hold.institution
                                    ? ` · ${room.temporary_stay_hold.institution}`
                                    : ''}
                            </p>
                            {(room.temporary_stay_hold.starts_at ||
                                room.temporary_stay_hold.ends_at) && (
                                <p className="text-base-content/70 mt-0.5">
                                    Periode:{' '}
                                    {formatDate(
                                        room.temporary_stay_hold.starts_at,
                                    )}{' '}
                                    s.d.{' '}
                                    {formatDate(
                                        room.temporary_stay_hold.ends_at,
                                    )}
                                </p>
                            )}
                        </div>
                    )}

                    {(room.open_damage_reports?.length ?? 0) > 0 && (
                        <div className="border-error/40 bg-error/5 space-y-3 rounded-2xl border p-4">
                            <div className="flex items-center gap-2">
                                <AlertTriangle className="text-error size-4 shrink-0" />
                                <h3 className="text-error text-sm font-semibold">
                                    Rincian Kerusakan Aktif (
                                    {room.open_damage_reports?.length})
                                </h3>
                            </div>
                            <ul className="space-y-2.5">
                                {(room.open_damage_reports ?? []).map((rep) => (
                                    <li
                                        key={rep.id}
                                        className="border-error/25 bg-base-100 space-y-1.5 rounded-xl border p-3 text-xs"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-identifier font-semibold">
                                                {rep.nomor_tiket}
                                            </span>
                                            <StatusBadge status={rep.status} />
                                        </div>
                                        {rep.aset_nama && (
                                            <p className="font-medium">
                                                Aset: {rep.aset_nama}
                                            </p>
                                        )}
                                        <p className="text-base-content/85">
                                            {rep.deskripsi}
                                        </p>
                                        {(rep.items?.length ?? 0) > 0 && (
                                            <ul className="border-base-200 mt-1 space-y-1 border-t pt-1.5">
                                                {rep.items?.map((item) => (
                                                    <li
                                                        key={item.id}
                                                        className="flex items-center justify-between gap-2 text-[11px]"
                                                    >
                                                        <span>
                                                            • {item.description}
                                                            {item.location_label
                                                                ? ` (${item.location_label})`
                                                                : ''}
                                                        </span>
                                                        <span
                                                            className={`badge badge-xs ${
                                                                item.completed
                                                                    ? 'badge-success'
                                                                    : 'badge-error'
                                                            }`}
                                                        >
                                                            {item.completed
                                                                ? 'Selesai'
                                                                : 'Rusak'}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        <div className="text-base-content/60 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                                            {rep.pelapor_nama && (
                                                <span>
                                                    Pelapor: {rep.pelapor_nama}
                                                </span>
                                            )}
                                            {rep.teknisi_nama && (
                                                <span>
                                                    Teknisi: {rep.teknisi_nama}
                                                </span>
                                            )}
                                            {rep.tanggal_lapor && (
                                                <span>
                                                    Lapor:{' '}
                                                    {formatDate(
                                                        rep.tanggal_lapor,
                                                    )}
                                                </span>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {canUpdateStatus && (
                        <form
                            onSubmit={handleSaveStatus}
                            className="border-base-300 bg-base-100 space-y-3.5 rounded-2xl border p-4 shadow-xs"
                        >
                            <div>
                                <h3 className="text-sm font-semibold">
                                    Ubah Status Kondisi Kamar
                                </h3>
                                <p className="text-base-content/60 text-xs">
                                    Tandai kamar sebagai sedang rusak /
                                    diperbaiki agar tidak dapat dipilih oleh
                                    pendaftar baru, atau kembalikan ke kondisi
                                    normal setelah selesai diperbaiki.
                                </p>
                            </div>

                            <div className="grid gap-2.5 sm:grid-cols-2">
                                <button
                                    type="button"
                                    onClick={() =>
                                        form.setData('status', 'normal')
                                    }
                                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                                        form.data.status === 'normal'
                                            ? 'border-success bg-success/10 ring-success/20 ring-2'
                                            : 'border-base-300 hover:border-success/50'
                                    }`}
                                >
                                    <CheckCircle2 className="text-success mt-0.5 size-4 shrink-0" />
                                    <div className="space-y-0.5">
                                        <p className="text-xs font-semibold">
                                            Normal / Dapat Dihuni
                                        </p>
                                        <p className="text-base-content/65 text-[11px]">
                                            Otomatis menjadi{' '}
                                            <strong>
                                                {normalPreviewLabel}
                                            </strong>{' '}
                                            sesuai okupansi saat ini.
                                        </p>
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        form.setData('status', 'maintenance')
                                    }
                                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                                        form.data.status === 'maintenance'
                                            ? 'border-warning bg-warning/15 ring-warning/25 ring-2'
                                            : 'border-base-300 hover:border-warning/60'
                                    }`}
                                >
                                    <Wrench className="text-warning mt-0.5 size-4 shrink-0" />
                                    <div className="space-y-0.5">
                                        <p className="text-xs font-semibold">
                                            Maintenance / Perbaikan
                                        </p>
                                        <p className="text-base-content/65 text-[11px]">
                                            Kamar rusak atau sedang diperbaiki
                                            (dikunci dari pemesanan baru).
                                        </p>
                                    </div>
                                </button>
                            </div>

                            {form.errors.status && (
                                <p className="text-error text-xs">
                                    {form.errors.status}
                                </p>
                            )}

                            <label className="block space-y-1 text-xs">
                                <span className="font-medium">
                                    Catatan kondisi / perbaikan (opsional)
                                </span>
                                <input
                                    type="text"
                                    className={inputClass}
                                    placeholder="Contoh: Pintu kamar mandi rusak, sedang perbaikan AC..."
                                    value={form.data.catatan}
                                    onChange={(event) =>
                                        form.setData(
                                            'catatan',
                                            event.target.value,
                                        )
                                    }
                                />
                            </label>

                            <div className="flex justify-end gap-2">
                                <button
                                    type="submit"
                                    className="btn btn-primary btn-sm"
                                    disabled={form.processing || isUnchanged}
                                >
                                    {form.processing
                                        ? 'Menyimpan...'
                                        : 'Simpan Status Kamar'}
                                </button>
                            </div>
                        </form>
                    )}

                    <div>
                        <h3 className="mb-2 text-sm font-semibold">
                            Penghuni Aktif ({penghuni.length})
                        </h3>
                        {penghuni.length === 0 ? (
                            <p className="text-base-content/60 rounded-xl border border-dashed p-4 text-center text-xs">
                                Kamar ini belum memiliki penghuni aktif.
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {penghuni.map((p, i) => (
                                    <ResidentDetail key={i} resident={p} />
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            )}
        </Modal>
    );
}

export function RoomDetailModal({
    room,
    onClose,
}: {
    room: RoomGridItem | null;
    onClose: () => void;
}) {
    const penghuni = room?.penempatan_kamar ?? [];
    const aset = room?.aset ?? [];

    return (
        <Modal
            open={!!room}
            onClose={onClose}
            title={room ? `Detail Kamar ${room.nomor_kamar}` : 'Detail Kamar'}
            width="max-w-xl"
        >
            {room && (
                <div className="space-y-5 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted">Status:</span>
                        <StatusBadge status={room.status} />
                        <span className="text-muted">/</span>
                        <span>
                            {penghuni.length}/{room.kapasitas} penghuni
                        </span>
                    </div>

                    <div>
                        <h3 className="mb-2 font-medium">Aset Kamar</h3>
                        {aset.length === 0 ? (
                            <p className="text-muted">
                                Belum ada aset terdaftar di kamar ini.
                            </p>
                        ) : (
                            <ul className="space-y-1.5">
                                {aset.map((a) => (
                                    <li
                                        key={a.id}
                                        className="rounded-field bg-base-200 flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2"
                                    >
                                        <span className="font-medium">
                                            {a.nama_aset}
                                        </span>
                                        <span className="text-identifier text-muted text-xs">
                                            {a.kode_inventaris}
                                        </span>
                                        <span className="text-identifier text-muted text-xs">
                                            ×{a.jumlah}
                                        </span>
                                        <StatusBadge status={a.kondisi} />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <div>
                        <h3 className="mb-2 font-medium">Penghuni</h3>
                        {penghuni.length === 0 ? (
                            <p className="text-muted">
                                Kamar ini belum berpenghuni. Penempatan
                                dilakukan dari halaman Penempatan Kamar.
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {penghuni.map((p, i) => (
                                    <ResidentDetail key={i} resident={p} />
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            )}
        </Modal>
    );
}
