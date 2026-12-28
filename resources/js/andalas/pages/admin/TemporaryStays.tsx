import { Link, usePoll } from '@inertiajs/react';
import { ArrowLeft, List, Plus } from 'lucide-react';
import { useState } from 'react';
import { workflow } from '@/routes/residence';
import { show as showRegistration } from '@/routes/residence/registrations';
import { OfficerPublicStayForm } from '../../components/OfficerPublicStayForm';
import type { PublicBookingCatalog } from '../../components/PublicStayBookingSection';
import {
    Badge,
    Button,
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
    const canCreate = !facilitator;
    const [activeView, setActiveView] = useState<'list' | 'create'>('list');
    const showCreate = canCreate && activeView === 'create';

    return (
        <div className="space-y-5">
            <PageHeader
                title="Sewa Umum & Summer Course"
                subtitle={
                    facilitator
                        ? 'Pantau daftar pengajuan dan penghuni sewa umum serta Summer Course pada gedung penugasan Anda.'
                        : 'Catat penyewaan umum maupun kegiatan Summer Course dengan pemilihan satu atau banyak kamar kosong.'
                }
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <Link
                            className="btn btn-outline btn-sm"
                            href={workflow.url()}
                        >
                            Buka Daftar Pengajuan
                        </Link>
                        {canCreate &&
                            (activeView === 'list' ? (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => setActiveView('create')}
                                    className="gap-1.5"
                                >
                                    <Plus
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                    Tambah Pengajuan Sewa
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => setActiveView('list')}
                                    className="gap-1.5"
                                >
                                    <ArrowLeft
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                    Kembali ke Daftar Sewaan
                                </Button>
                            ))}
                    </div>
                }
            />

            {canCreate && (
                <div role="tablist" className="tabs tabs-box w-fit">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeView === 'list'}
                        onClick={() => setActiveView('list')}
                        className={`tab gap-1.5 ${activeView === 'list' ? 'tab-active font-semibold' : ''}`}
                    >
                        <List className="size-3.5" aria-hidden="true" />
                        Daftar Sewaan ({stays.length})
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeView === 'create'}
                        onClick={() => setActiveView('create')}
                        className={`tab gap-1.5 ${activeView === 'create' ? 'tab-active font-semibold' : ''}`}
                    >
                        <Plus className="size-3.5" aria-hidden="true" />
                        Form Tambah Pengajuan
                    </button>
                </div>
            )}

            {showCreate ? (
                <Card className="space-y-4 p-5">
                    <div>
                        <h2 className="text-base font-semibold">
                            Input Pendaftaran Sewa Umum &amp; Summer Course
                        </h2>
                        <p className="text-muted text-xs">
                            Hanya menampilkan kamar kosong tanpa penghuni. Anda
                            dapat menambahkan lebih dari satu kamar dalam satu
                            kali pendaftaran.
                        </p>
                    </div>
                    <OfficerPublicStayForm
                        catalog={publicBookingCatalog}
                        allowSummerCourse
                        onSuccess={() => setActiveView('list')}
                    />
                </Card>
            ) : (
                <>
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
                                            {row.student_profile?.user?.nama ??
                                                '-'}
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
                                render: (row) =>
                                    row.student_profile?.user?.nim_nip,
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
                                                Number(
                                                    row.tagihan
                                                        ?.total_dibayar ?? 0,
                                                ),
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
                </>
            )}
        </div>
    );
}
