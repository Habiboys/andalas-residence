import { Link, router } from '@inertiajs/react';
import {
    AlertTriangle,
    Camera,
    CheckCircle2,
    ExternalLink,
    ImagePlus,
    Sparkles,
    Trash2,
    Users,
    Wrench,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
    condition_photos?: string[] | null;
    condition_notes?: string | null;
    aset?: RoomAsset[];
    penempatan_kamar?: RoomResident[];
};

const MAX_CONDITION_PHOTOS = 5;

function toStorageUrl(path: string): string {
    if (
        path.startsWith('http://') ||
        path.startsWith('https://') ||
        path.startsWith('/')
    ) {
        return path;
    }
    return `/storage/${path.replace(/^\/+/, '')}`;
}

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
    kotor: {
        surface:
            'border-base-300 border-l-4 border-l-orange-500 bg-orange-50/40 hover:border-orange-500/60 dark:bg-orange-950/15',
        bar: 'bg-orange-500',
        dot: 'bg-orange-500',
        label: 'Kotor',
        badge: 'bg-orange-500/15 text-orange-700 dark:text-orange-300',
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
                                    ) : kamar.status === 'kotor' ? (
                                        <Sparkles className="size-3" />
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
                                ((kamar.status === 'maintenance' ||
                                    kamar.status === 'kotor') &&
                                    (kamar.condition_photos?.length ?? 0) >
                                        0) ||
                                Boolean(kamar.temporary_stay_hold)) && (
                                <div className="flex flex-wrap gap-1">
                                    {(kamar.status === 'maintenance' ||
                                        kamar.status === 'kotor') &&
                                        (kamar.condition_photos?.length ?? 0) >
                                            0 && (
                                            <span className="badge badge-outline badge-xs gap-0.5 font-medium">
                                                <Camera className="size-2.5" />
                                                {kamar.condition_photos?.length}
                                            </span>
                                        )}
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
    const currentMode: 'normal' | 'maintenance' | 'kotor' =
        room?.status === 'maintenance'
            ? 'maintenance'
            : room?.status === 'kotor'
              ? 'kotor'
              : 'normal';

    const existingPhotos = useMemo(
        () =>
            (room?.condition_photos ?? []).filter(
                (p): p is string => typeof p === 'string' && p.trim() !== '',
            ),
        [room?.condition_photos],
    );

    const [statusChoice, setStatusChoice] = useState<
        'normal' | 'maintenance' | 'kotor'
    >(currentMode);
    const [catatan, setCatatan] = useState(room?.condition_notes ?? '');
    const [removedPhotos, setRemovedPhotos] = useState<string[]>([]);
    const [newUploads, setNewUploads] = useState<
        Array<{ file: File; previewUrl: string }>
    >([]);
    const [photoError, setPhotoError] = useState<string | null>(null);
    const [serverErrors, setServerErrors] = useState<Record<string, string>>(
        {},
    );
    const [processing, setProcessing] = useState(false);
    const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (room) {
            const nextMode: 'normal' | 'maintenance' | 'kotor' =
                room.status === 'maintenance'
                    ? 'maintenance'
                    : room.status === 'kotor'
                      ? 'kotor'
                      : 'normal';
            setStatusChoice(nextMode);
            setCatatan(room.condition_notes ?? '');
            setRemovedPhotos([]);
            setNewUploads((prev) => {
                prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
                return [];
            });
            setPhotoError(null);
            setServerErrors({});
            setLightboxUrl(null);
        }
    }, [room?.id, room?.status, room?.condition_notes]);

    useEffect(() => {
        return () => {
            newUploads.forEach((item) => URL.revokeObjectURL(item.previewUrl));
        };
    }, [newUploads]);

    const keptExistingPhotos = useMemo(
        () => existingPhotos.filter((p) => !removedPhotos.includes(p)),
        [existingPhotos, removedPhotos],
    );
    const totalSelectedPhotos = keptExistingPhotos.length + newUploads.length;
    const remainingPhotoSlots = Math.max(
        0,
        MAX_CONDITION_PHOTOS - totalSelectedPhotos,
    );
    const isConditionStatus =
        statusChoice === 'maintenance' || statusChoice === 'kotor';

    const normalPreviewLabel =
        penghuni.length === 0
            ? 'Kosong (Tersedia)'
            : penghuni.length >= (room?.kapasitas ?? 1)
              ? 'Penuh'
              : 'Terisi Sebagian';

    const initialNotes = room?.condition_notes ?? '';
    const hasChanges =
        statusChoice !== currentMode ||
        (isConditionStatus &&
            (catatan.trim() !== initialNotes.trim() ||
                removedPhotos.length > 0 ||
                newUploads.length > 0));

    function handlePickPhotos(event: React.ChangeEvent<HTMLInputElement>) {
        const files = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (files.length === 0) {
            return;
        }
        if (files.length > remainingPhotoSlots) {
            setPhotoError(
                `Maksimal ${MAX_CONDITION_PHOTOS} gambar kondisi kamar. Tersisa ${remainingPhotoSlots} slot lagi.`,
            );
        } else {
            setPhotoError(null);
        }
        const accepted = files.slice(0, remainingPhotoSlots).map((file) => ({
            file,
            previewUrl: URL.createObjectURL(file),
        }));
        if (accepted.length > 0) {
            setNewUploads((prev) => [...prev, ...accepted]);
        }
    }

    function removeNewUpload(index: number) {
        setPhotoError(null);
        setNewUploads((prev) => {
            const target = prev[index];
            if (target) {
                URL.revokeObjectURL(target.previewUrl);
            }
            return prev.filter((_, idx) => idx !== index);
        });
    }

    function toggleRemoveExistingPhoto(path: string) {
        setPhotoError(null);
        setRemovedPhotos((prev) =>
            prev.includes(path)
                ? prev.filter((p) => p !== path)
                : [...prev, path],
        );
    }

    function handleSaveStatus(event: React.FormEvent) {
        event.preventDefault();
        if (!room) {
            return;
        }
        setProcessing(true);
        setServerErrors({});
        setPhotoError(null);

        const formData = new FormData();
        formData.append('_method', 'PATCH');
        formData.append('status', statusChoice);
        formData.append('catatan', isConditionStatus ? catatan : '');

        if (isConditionStatus) {
            removedPhotos.forEach((path) => {
                formData.append('remove_condition_photos[]', path);
            });
            newUploads.forEach((item) => {
                formData.append('condition_photos[]', item.file);
            });
        }

        router.post(roomStatusRoute.url({ kamar: room.id }), formData, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                setNewUploads((prev) => {
                    prev.forEach((item) =>
                        URL.revokeObjectURL(item.previewUrl),
                    );
                    return [];
                });
                onClose();
            },
            onError: (errors) => {
                setServerErrors(errors as Record<string, string>);
            },
            onFinish: () => setProcessing(false),
        });
    }

    const showConditionDisplay =
        room !== null &&
        (room.status === 'maintenance' || room.status === 'kotor') &&
        (Boolean(room.condition_notes) || existingPhotos.length > 0);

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

                    {showConditionDisplay && (
                        <div
                            className={`space-y-3 rounded-2xl border p-4 ${
                                room.status === 'kotor'
                                    ? 'border-orange-400/50 bg-orange-50/60 dark:bg-orange-950/20'
                                    : 'border-warning/50 bg-warning/10'
                            }`}
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    {room.status === 'kotor' ? (
                                        <Sparkles className="size-4 shrink-0 text-orange-600" />
                                    ) : (
                                        <Wrench className="text-warning size-4 shrink-0" />
                                    )}
                                    <h3 className="text-sm font-semibold">
                                        {room.status === 'kotor'
                                            ? 'Kondisi Kamar Kotor'
                                            : 'Kondisi Maintenance / Perbaikan'}
                                    </h3>
                                </div>
                                {existingPhotos.length > 0 && (
                                    <span className="badge badge-sm badge-ghost gap-1">
                                        <Camera className="size-3" />
                                        {existingPhotos.length} foto
                                    </span>
                                )}
                            </div>

                            {room.condition_notes && (
                                <p className="text-base-content/80 text-xs">
                                    <strong>Catatan:</strong>{' '}
                                    {room.condition_notes}
                                </p>
                            )}

                            {existingPhotos.length > 0 && (
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                                    {existingPhotos.map((path, idx) => {
                                        const url = toStorageUrl(path);
                                        return (
                                            <button
                                                key={path}
                                                type="button"
                                                onClick={() =>
                                                    setLightboxUrl(url)
                                                }
                                                className="border-base-300 bg-base-100 group relative overflow-hidden rounded-xl border"
                                            >
                                                <img
                                                    src={url}
                                                    alt={`Foto kondisi kamar ${room.nomor_kamar} #${idx + 1}`}
                                                    className="h-28 w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                                />
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {lightboxUrl && (
                        <div className="border-base-300 bg-base-200/80 relative overflow-hidden rounded-2xl border p-2">
                            <button
                                type="button"
                                onClick={() => setLightboxUrl(null)}
                                className="btn btn-circle btn-xs btn-neutral absolute top-3 right-3 z-10"
                                aria-label="Tutup pratinjau gambar"
                            >
                                <X className="size-3.5" />
                            </button>
                            <img
                                src={lightboxUrl}
                                alt="Pratinjau foto kondisi kamar"
                                className="max-h-96 w-full rounded-xl object-contain"
                            />
                        </div>
                    )}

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
                                    Ubah Status Kondisi {unitTitle}
                                </h3>
                                <p className="text-base-content/60 text-xs">
                                    Tandai {unitTitle.toLowerCase()} sebagai
                                    kotor atau sedang diperbaiki (maintenance)
                                    agar tidak dipilih pendaftar baru, atau
                                    kembalikan ke normal setelah siap dihuni.
                                </p>
                            </div>

                            <div className="grid gap-2.5 sm:grid-cols-3">
                                <button
                                    type="button"
                                    onClick={() => setStatusChoice('normal')}
                                    className={`flex items-start gap-2 rounded-xl border p-3 text-left transition-all ${
                                        statusChoice === 'normal'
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
                                    onClick={() => setStatusChoice('kotor')}
                                    className={`flex items-start gap-2 rounded-xl border p-3 text-left transition-all ${
                                        statusChoice === 'kotor'
                                            ? 'border-orange-500 bg-orange-500/10 ring-2 ring-orange-500/25'
                                            : 'border-base-300 hover:border-orange-500/60'
                                    }`}
                                >
                                    <Sparkles className="mt-0.5 size-4 shrink-0 text-orange-600" />
                                    <div className="space-y-0.5">
                                        <p className="text-xs font-semibold">
                                            Kotor / Perlu Dibersihkan
                                        </p>
                                        <p className="text-base-content/65 text-[11px]">
                                            Kamar belum bersih (dikunci dari
                                            pemesanan baru).
                                        </p>
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setStatusChoice('maintenance')
                                    }
                                    className={`flex items-start gap-2 rounded-xl border p-3 text-left transition-all ${
                                        statusChoice === 'maintenance'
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

                            {serverErrors.status && (
                                <p className="text-error text-xs">
                                    {serverErrors.status}
                                </p>
                            )}

                            {statusChoice === 'normal' &&
                                existingPhotos.length > 0 && (
                                    <div className="alert alert-info py-2 text-xs">
                                        <span>
                                            Mengembalikan status ke Normal akan
                                            otomatis menghapus{' '}
                                            <strong>
                                                {existingPhotos.length} foto
                                                kondisi
                                            </strong>{' '}
                                            yang tersimpan.
                                        </span>
                                    </div>
                                )}

                            {isConditionStatus && (
                                <div className="border-base-300 bg-base-200/35 space-y-3 rounded-xl border p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <p className="text-xs font-semibold">
                                                Foto Kondisi {unitTitle}{' '}
                                                (Opsional, maks.{' '}
                                                {MAX_CONDITION_PHOTOS} gambar)
                                            </p>
                                            <p className="text-base-content/60 text-[11px]">
                                                Unggah foto kondisi{' '}
                                                {statusChoice === 'kotor'
                                                    ? 'kamar kotor'
                                                    : 'kerusakan / perbaikan'}{' '}
                                                (JPG, PNG, WebP · maks. 4 MB per
                                                foto).
                                            </p>
                                        </div>
                                        <span className="badge badge-sm badge-outline">
                                            {totalSelectedPhotos}/
                                            {MAX_CONDITION_PHOTOS} gambar
                                        </span>
                                    </div>

                                    {existingPhotos.length > 0 && (
                                        <div className="space-y-1.5">
                                            <p className="text-base-content/65 text-[11px] font-medium">
                                                Foto tersimpan saat ini:
                                            </p>
                                            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                                                {existingPhotos.map(
                                                    (path, idx) => {
                                                        const markedDelete =
                                                            removedPhotos.includes(
                                                                path,
                                                            );
                                                        return (
                                                            <div
                                                                key={path}
                                                                className={`relative overflow-hidden rounded-lg border ${
                                                                    markedDelete
                                                                        ? 'border-error opacity-45'
                                                                        : 'border-base-300'
                                                                }`}
                                                            >
                                                                <img
                                                                    src={toStorageUrl(
                                                                        path,
                                                                    )}
                                                                    alt={`Foto tersimpan ${idx + 1}`}
                                                                    className="h-16 w-full object-cover"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        toggleRemoveExistingPhoto(
                                                                            path,
                                                                        )
                                                                    }
                                                                    title={
                                                                        markedDelete
                                                                            ? 'Batalkan hapus foto'
                                                                            : 'Hapus foto ini'
                                                                    }
                                                                    className={`btn btn-circle btn-xs absolute top-1 right-1 ${
                                                                        markedDelete
                                                                            ? 'btn-neutral'
                                                                            : 'btn-error'
                                                                    }`}
                                                                >
                                                                    {markedDelete ? (
                                                                        <X className="size-3" />
                                                                    ) : (
                                                                        <Trash2 className="size-3" />
                                                                    )}
                                                                </button>
                                                            </div>
                                                        );
                                                    },
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {newUploads.length > 0 && (
                                        <div className="space-y-1.5">
                                            <p className="text-base-content/65 text-[11px] font-medium">
                                                Foto baru siap diunggah:
                                            </p>
                                            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                                                {newUploads.map((item, idx) => (
                                                    <div
                                                        key={item.previewUrl}
                                                        className="border-primary/40 relative overflow-hidden rounded-lg border"
                                                    >
                                                        <img
                                                            src={
                                                                item.previewUrl
                                                            }
                                                            alt={`Foto baru ${idx + 1}`}
                                                            className="h-16 w-full object-cover"
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                removeNewUpload(
                                                                    idx,
                                                                )
                                                            }
                                                            aria-label="Hapus foto pilihan"
                                                            className="btn btn-circle btn-xs btn-error absolute top-1 right-1"
                                                        >
                                                            <X className="size-3" />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    <div className="flex flex-wrap items-center gap-2">
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            multiple
                                            disabled={remainingPhotoSlots === 0}
                                            onChange={handlePickPhotos}
                                            className="hidden"
                                        />
                                        <button
                                            type="button"
                                            disabled={remainingPhotoSlots === 0}
                                            onClick={() =>
                                                fileInputRef.current?.click()
                                            }
                                            className="btn btn-outline btn-xs gap-1.5"
                                        >
                                            <ImagePlus className="size-3.5" />
                                            {remainingPhotoSlots === 0
                                                ? 'Batas 5 foto tercapai'
                                                : `Tambah Foto Kondisi (sisa ${remainingPhotoSlots})`}
                                        </button>
                                    </div>

                                    {(photoError ||
                                        serverErrors.condition_photos ||
                                        Object.keys(serverErrors).some((k) =>
                                            k.startsWith('condition_photos.'),
                                        )) && (
                                        <p className="text-error text-xs">
                                            {photoError ??
                                                serverErrors.condition_photos ??
                                                Object.entries(
                                                    serverErrors,
                                                ).find(([k]) =>
                                                    k.startsWith(
                                                        'condition_photos.',
                                                    ),
                                                )?.[1]}
                                        </p>
                                    )}
                                </div>
                            )}

                            {isConditionStatus && (
                                <label className="block space-y-1 text-xs">
                                    <span className="font-medium">
                                        Catatan kondisi /{' '}
                                        {statusChoice === 'kotor'
                                            ? 'kebersihan'
                                            : 'perbaikan'}{' '}
                                        (opsional)
                                    </span>
                                    <input
                                        type="text"
                                        className={inputClass}
                                        placeholder={
                                            statusChoice === 'kotor'
                                                ? 'Contoh: Lantai kotor dan ada sisa sampah penghuni lama...'
                                                : 'Contoh: Pintu kamar mandi rusak, sedang perbaikan AC...'
                                        }
                                        value={catatan}
                                        onChange={(event) =>
                                            setCatatan(event.target.value)
                                        }
                                    />
                                </label>
                            )}

                            <div className="flex justify-end gap-2">
                                <button
                                    type="submit"
                                    className="btn btn-primary btn-sm"
                                    disabled={processing || !hasChanges}
                                >
                                    {processing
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
