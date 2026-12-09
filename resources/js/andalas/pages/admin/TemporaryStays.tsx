import { Link, usePoll } from '@inertiajs/react';
import { workflow } from '@/routes/residence';
import { show as showRegistration } from '@/routes/residence/registrations';
import { OfficerPublicStayForm } from '../../components/OfficerPublicStayForm';
import type { PublicBookingCatalog } from '../../components/PublicStayBookingSection';
import {
    Badge,
    Card,
    DataTable,
    PageHeader,
    StatusBadge,
} from '../../components/ui';
import { formatDate, formatRupiah } from '../../lib/format';

type Room = {
    id: string;
    nomor_kamar: string;
    tipe_kamar: string;
    lantai?: { gedung?: { nama_gedung: string } };
};
type Stay = {
    id: string;
    stay_kind: string;
    starts_at: string;
    ends_at: string;
    ended_at?: string;
    student_profile?: { user?: { nama: string; nim_nip: string } };
    application?: { institution?: string | null } | null;
    reserved_room?: Room;
    placement?: { status: string; kamar?: Room };
    tagihan?: { nomor: string; total: string; total_dibayar: string };
};

export default function TemporaryStays({
    facilitator = false,
    publicBookingCatalog = {},
    stays = [],
    notifications = [],
}: {
    facilitator?: boolean;
    rooms?: Room[];
    publicBookingCatalog?: PublicBookingCatalog;
    stays?: Stay[];
    notifications?: { id: string; data: { message: string } }[];
}) {
    usePoll(10000, { only: ['stays', 'notifications'] });

    return (
        <div className="space-y-5">
            <PageHeader
                title="Sewa Umum & Summer Course"
                subtitle={
                    facilitator
                        ? 'Catat penyewaan umum kamar kosong pada gedung penugasan Anda serta pantau daftar penghuni.'
                        : 'Catat penyewaan umum maupun kegiatan Summer Course dengan pemilihan satu atau banyak kamar kosong.'
                }
                actions={
                    <Link className="btn btn-outline btn-sm" href={workflow.url()}>
                        Buka Daftar Pengajuan
                    </Link>
                }
            />

            <Card className="space-y-4 p-5">
                <div>
                    <h2 className="text-base font-semibold">
                        Input Pendaftaran Sewa Umum
                        {!facilitator ? ' & Summer Course' : ''}
                    </h2>
                    <p className="text-muted text-xs">
                        Hanya menampilkan kamar kosong tanpa penghuni. Anda
                        dapat menambahkan lebih dari satu kamar dalam satu kali
                        pendaftaran.
                    </p>
                </div>
                <OfficerPublicStayForm
                    catalog={publicBookingCatalog}
                    allowSummerCourse={!facilitator}
                />
            </Card>

            {!!notifications.length && (
                <Card className="space-y-2 p-5">
                    <h2 className="font-semibold">
                        Pemberitahuan masa tinggal berakhir
                    </h2>
                    {notifications.map((item) => (
                        <p key={item.id} className="text-sm">
                            {item.data.message}
                        </p>
                    ))}
                </Card>
            )}

            <DataTable
                data={stays}
                columns={[
                    {
                        key: 'nama',
                        label: 'Penghuni',
                        value: (row) =>
                            `${row.student_profile?.user?.nama ?? ''} ${row.application?.institution ?? ''}`,
                        render: (row) => (
                            <div>
                                <p className="font-medium">
                                    {row.student_profile?.user?.nama ?? '-'}
                                </p>
                                {row.application?.institution && (
                                    <p className="text-muted text-xs">
                                        {row.application.institution}
                                    </p>
                                )}
                            </div>
                        ),
                    },
                    {
                        key: 'identity',
                        label: 'NIM / Identitas',
                        value: (row) =>
                            row.student_profile?.user?.nim_nip ?? '',
                        render: (row) => row.student_profile?.user?.nim_nip,
                    },
                    {
                        key: 'stay_kind',
                        label: 'Jenis',
                        render: (row) => (
                            <Badge
                                color={
                                    row.stay_kind === 'summer_course'
                                        ? 'blue'
                                        : 'green'
                                }
                            >
                                {row.stay_kind === 'summer_course'
                                    ? 'Summer Course'
                                    : 'Sewa Umum'}
                            </Badge>
                        ),
                    },
                    {
                        key: 'room',
                        label: 'Kamar',
                        render: (row) =>
                            `${(row.placement?.kamar ?? row.reserved_room)?.lantai?.gedung?.nama_gedung ?? '-'} · Kamar ${(row.placement?.kamar ?? row.reserved_room)?.nomor_kamar ?? '-'}`,
                    },
                    {
                        key: 'starts_at',
                        label: 'Masuk',
                        render: (row) => formatDate(row.starts_at),
                    },
                    {
                        key: 'ends_at',
                        label: 'Keluar',
                        render: (row) => formatDate(row.ends_at),
                    },
                    {
                        key: 'status',
                        label: 'Status',
                        render: (row) => (
                            <StatusBadge
                                status={
                                    row.placement?.status === 'aktif'
                                        ? 'checkin_fisik'
                                        : row.ended_at
                                          ? 'kunci_dikembalikan'
                                          : 'pending'
                                }
                                label={
                                    row.placement?.status === 'aktif'
                                        ? 'Menghuni'
                                        : row.ended_at
                                          ? 'Kunci kembali'
                                          : 'Belum check-in'
                                }
                            />
                        ),
                    },
                    {
                        key: 'invoice',
                        label: 'Invoice',
                        render: (row) => row.tagihan?.nomor ?? '-',
                    },
                    {
                        key: 'balance',
                        label: 'Sisa Tagihan',
                        render: (row) =>
                            formatRupiah(
                                Math.max(
                                    0,
                                    Number(row.tagihan?.total ?? 0) -
                                        Number(row.tagihan?.total_dibayar ?? 0),
                                ),
                            ),
                    },
                    {
                        key: 'aksi',
                        label: 'Aksi',
                        action: true,
                        render: (row) => (
                            <Link
                                className="btn btn-xs btn-primary"
                                href={showRegistration.url(row.id)}
                            >
                                Kelola
                            </Link>
                        ),
                    },
                ]}
                searchKeys={['nama', 'identity', 'stay_kind']}
            />
        </div>
    );
}
