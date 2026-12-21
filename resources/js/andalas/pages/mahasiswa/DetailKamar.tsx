import { Link } from '@inertiajs/react';
import { BedDouble, Phone, Users } from 'lucide-react';
import { registration as registrationRoute } from '@/routes/mahasiswa';
import { useRoomTypeCatalog, roomTypeName } from '@/andalas/lib/room-types';
import { PhotoCarousel, photoPaths } from '../../components/PhotoGallery';
import { PageHeader, Card, StatusBadge } from '../../components/ui';

type Roommate = {
    id: string;
    nama?: string;
    nim_nip?: string;
    no_hp?: string | null;
};

type Penempatan = {
    id?: string;
    status?: string;
    tanggal_mulai?: string;
    tanggal_selesai?: string | null;
    kamar?: {
        id?: string;
        nomor_kamar?: string;
        foto?: string | null;
        photos?: string[] | null;
        status?: string;
        kapasitas?: number;
        tipe_kamar?: string;
        lantai?: {
            nama_lantai?: string;
            nomor_lantai?: number | string;
            gedung?: { nama_gedung?: string; foto?: string | null };
        };
    };
    mahasiswa?: { user?: { nama?: string } };
    roommates?: Roommate[];
};

export default function DetailKamar({
    penempatan = [],
    can_continue_period = false,
    active_period_name = null,
    is_asn = false,
}: {
    penempatan?: Penempatan[];
    can_continue_period?: boolean;
    active_period_name?: string | null;
    is_asn?: boolean;
}) {
    const catalog = useRoomTypeCatalog();
    const mine = penempatan?.[0];
    const roommates = mine?.roommates ?? [];
    const roomPhotos = photoPaths(mine?.kamar ?? {});
    const displayPhotos =
        roomPhotos.length > 0
            ? roomPhotos
            : mine?.kamar?.lantai?.gedung?.foto
              ? [mine.kamar.lantai.gedung.foto]
              : [];

    return (
        <div className="space-y-4">
            <PageHeader
                title={is_asn ? 'Detail Unit Hunian' : 'Detail Kamar'}
                subtitle={
                    is_asn
                        ? 'Informasi unit Rusun ASN yang sedang Anda tempati'
                        : 'Informasi kamar hunian dan teman sekamar Anda'
                }
            />
            {can_continue_period && (
                <div className="border-primary/35 bg-primary/5 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm">
                    <div>
                        <p className="text-primary font-semibold">
                            {is_asn
                                ? `Periode Hunian Baru (${active_period_name ?? 'Aktif'}) Telah Dibuka`
                                : `Tahun Ajaran Baru (${active_period_name ?? 'Aktif'}) Telah Dibuka`}
                        </p>
                        <p className="text-base-content/75 text-xs">
                            {is_asn
                                ? 'Ingin memperpanjang hunian di Rusun ASN? Anda dapat tetap di unit ini atau memilih unit lain tanpa perlu check-out terlebih dahulu.'
                                : 'Ingin melanjutkan tinggal di asrama sebagai Mahasiswa Hunian? Anda bisa tetap di kamar ini atau pindah gedung/tipe kamar tanpa perlu check-out terlebih dahulu.'}
                        </p>
                    </div>
                    <Link
                        href={registrationRoute.url()}
                        className="btn btn-primary btn-sm shrink-0"
                    >
                        Lanjut Hunian Sekarang →
                    </Link>
                </div>
            )}
            {!mine ? (
                <Card className="flex flex-col items-center justify-center gap-3 p-8 text-center">
                    <div className="bg-base-200 text-base-content/60 flex size-14 items-center justify-center rounded-2xl">
                        <BedDouble className="size-7" />
                    </div>
                    <div className="max-w-md space-y-1">
                        <h2 className="text-base font-bold">
                            {is_asn
                                ? 'Anda belum terdaftar sebagai penghuni aktif Rusun ASN'
                                : 'Anda belum terdaftar sebagai penghuni aktif'}
                        </h2>
                        <p className="text-muted text-sm">
                            {is_asn
                                ? 'Saat ini akun Anda tidak memiliki penempatan unit aktif atau telah menyelesaikan check-out. Silakan lakukan pendaftaran untuk mengajukan unit Rusun ASN.'
                                : 'Saat ini akun Anda belum memiliki penempatan kamar aktif atau telah menyelesaikan proses check-out. Silakan lakukan pendaftaran untuk mendapatkan kamar hunian.'}
                        </p>
                    </div>
                    <Link
                        href={registrationRoute.url()}
                        className="btn btn-primary btn-sm mt-1"
                    >
                        {is_asn
                            ? 'Daftar Rusun ASN Sekarang'
                            : 'Daftar Asrama Sekarang'}
                    </Link>
                </Card>
            ) : (
                <div className="space-y-4">
                    <Card className="overflow-hidden">
                        <div className="grid items-start gap-6 p-5 lg:grid-cols-2">
                            <PhotoCarousel
                                photos={displayPhotos}
                                title={`${is_asn ? 'Unit' : 'Kamar'} ${mine.kamar?.nomor_kamar ?? ''}`}
                            />
                            <div className="space-y-4">
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div>
                                        <span className="text-base-content/60 block text-xs">
                                            {is_asn
                                                ? 'Gedung Hunian'
                                                : 'Gedung Asrama'}
                                        </span>
                                        <strong className="text-base">
                                            {mine.kamar?.lantai?.gedung
                                                ?.nama_gedung ?? '-'}
                                        </strong>
                                    </div>
                                    <div>
                                        <span className="text-base-content/60 block text-xs">
                                            {is_asn
                                                ? 'Lantai Unit'
                                                : 'Lantai Kamar'}
                                        </span>
                                        <strong className="text-base">
                                            {mine.kamar?.lantai?.nama_lantai ??
                                                (mine.kamar?.lantai
                                                    ?.nomor_lantai
                                                    ? `Lantai ${mine.kamar.lantai.nomor_lantai}`
                                                    : '-')}
                                        </strong>
                                    </div>
                                    <div>
                                        <span className="text-base-content/60 block text-xs">
                                            {is_asn
                                                ? 'Nomor Unit'
                                                : 'Nomor Kamar'}
                                        </span>
                                        <strong className="text-base">
                                            {mine.kamar?.nomor_kamar ?? '-'}
                                        </strong>
                                    </div>
                                    <div>
                                        <span className="text-base-content/60 block text-xs">
                                            Tipe &amp; Kapasitas
                                        </span>
                                        <strong className="text-base">
                                            {mine.kamar?.tipe_kamar
                                                ? roomTypeName(
                                                      catalog,
                                                      mine.kamar.tipe_kamar,
                                                  )
                                                : '-'}
                                            {mine.kamar?.kapasitas
                                                ? is_asn
                                                    ? ` (${mine.kamar.kapasitas} keluarga)`
                                                    : ` (${mine.kamar.kapasitas} orang)`
                                                : ''}
                                        </strong>
                                    </div>
                                    {mine.status && (
                                        <div>
                                            <span className="text-base-content/60 mb-1 block text-xs">
                                                Status Hunian
                                            </span>
                                            <StatusBadge
                                                status={mine.status}
                                                label={
                                                    mine.status ===
                                                    'belum_checkin'
                                                        ? 'Terdaftar · Menunggu Check-in'
                                                        : undefined
                                                }
                                            />
                                        </div>
                                    )}
                                </div>

                                {!is_asn && (
                                    <div className="border-base-300 space-y-3 border-t pt-4">
                                        <div className="flex items-center gap-2">
                                            <Users className="text-primary size-4" />
                                            <h3 className="text-sm font-semibold">
                                                Teman Sekamar ({roommates.length})
                                            </h3>
                                        </div>
                                        {roommates.length === 0 ? (
                                            <p className="text-base-content/70 text-sm">
                                                Belum ada teman sekamar lain
                                                yang terdaftar di kamar ini.
                                            </p>
                                        ) : (
                                            <div className="grid gap-2.5 sm:grid-cols-2">
                                                {roommates.map((friend) => (
                                                    <div
                                                        key={friend.id}
                                                        className="border-base-300 bg-base-200/40 space-y-1 rounded-xl border p-3 text-sm"
                                                    >
                                                        <p className="font-semibold">
                                                            {friend.nama ?? '-'}
                                                        </p>
                                                        <p className="text-base-content/75 flex items-center gap-1.5 text-xs">
                                                            <Phone className="size-3.5 shrink-0" />
                                                            <span>
                                                                No. HP:{' '}
                                                                <strong>
                                                                    {friend.no_hp ||
                                                                        'Belum diisi'}
                                                                </strong>
                                                            </span>
                                                        </p>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    </Card>
                </div>
            )}
        </div>
    );
}
