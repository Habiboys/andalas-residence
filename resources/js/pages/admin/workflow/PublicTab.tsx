import { Link } from '@inertiajs/react';
import { OfficerPublicStayForm } from '@/andalas/components/OfficerPublicStayForm';
import type { PublicBookingCatalog } from '@/andalas/components/PublicStayBookingSection';
import {
    Badge,
    DataTable,
    StatusBadge,
    type DataColumn,
} from '@/andalas/components/ui';
import { formatDate, formatRupiah } from '@/andalas/lib/format';
import { WorkflowPanel } from './shared';
import type { PublicStay } from './types';

export default function PublicTab({
    catalog = {},
    stays = [],
}: {
    catalog?: PublicBookingCatalog;
    stays?: PublicStay[];
}) {
    const columns: DataColumn<PublicStay>[] = [
        {
            key: 'nama',
            label: 'Penyewa / Peserta',
            value: (row) =>
                `${row.student_profile?.user?.nama ?? ''} ${row.student_profile?.user?.nim_nip ?? ''} ${row.application?.institution ?? ''}`,
            render: (row) => (
                <div>
                    <p className="font-medium">
                        {row.student_profile?.user?.nama ?? '-'}
                    </p>
                    <p className="text-base-content/60 text-xs">
                        {row.student_profile?.user?.nim_nip ?? '-'}
                        {row.application?.institution
                            ? ` · ${row.application.institution}`
                            : ''}
                    </p>
                </div>
            ),
        },
        {
            key: 'stay_kind',
            label: 'Jalur',
            render: (row) => (
                <Badge
                    color={
                        row.stay_kind === 'summer_course' ? 'blue' : 'green'
                    }
                >
                    {row.stay_kind === 'summer_course'
                        ? 'Summer Course'
                        : 'Sewa Umum'}
                </Badge>
            ),
            filter: {
                type: 'select',
                options: [
                    { value: 'non_student', label: 'Sewa Umum' },
                    { value: 'summer_course', label: 'Summer Course' },
                ],
            },
        },
        {
            key: 'room',
            label: 'Kamar',
            value: (row) => {
                const room = row.placement?.kamar ?? row.reserved_room;
                return room
                    ? `${room.lantai.gedung.nama_gedung} ${room.nomor_kamar}`
                    : '';
            },
            render: (row) => {
                const room = row.placement?.kamar ?? row.reserved_room;
                return room
                    ? `${room.lantai.gedung.nama_gedung} · Kamar ${room.nomor_kamar}`
                    : '-';
            },
        },
        {
            key: 'period',
            label: 'Masa Tinggal',
            render: (row) =>
                `${formatDate(row.starts_at)} s.d. ${formatDate(row.ends_at)}`,
        },
        {
            key: 'status',
            label: 'Status',
            render: (row) => (
                <StatusBadge
                    status={
                        row.keys_returned_at
                            ? 'selesai'
                            : row.checked_in_at
                              ? 'aktif'
                              : 'menunggu'
                    }
                    label={
                        row.keys_returned_at
                            ? 'Kunci kembali'
                            : row.checked_in_at
                              ? 'Menghuni'
                              : 'Belum check-in'
                    }
                />
            ),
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
                    href={`/residence-process/registrations/${row.id}`}
                    className="btn btn-primary btn-xs"
                >
                    Kelola / Check-in
                </Link>
            ),
        },
    ];

    return (
        <div className="space-y-5">
            <WorkflowPanel
                title="Form Pengajuan Sewa Umum & Summer Course"
                subtitle="Pilih kategori hunian, lengkapi data pemohon, lalu pilih satu atau beberapa kamar kosong yang tersedia (tampilan dan alur sama seperti Landing Page)."
            >
                <OfficerPublicStayForm catalog={catalog} allowSummerCourse />
            </WorkflowPanel>

            <WorkflowPanel
                title={`Daftar Sewa Umum & Summer Course (${stays.length})`}
            >
                <DataTable
                    columns={columns}
                    data={stays}
                    searchKeys={['nama', 'room']}
                    searchPlaceholder="Cari nama, identitas, instansi, atau kamar..."
                    emptyMessage="Belum ada data Sewa Umum maupun Summer Course tercatat."
                />
            </WorkflowPanel>
        </div>
    );
}
