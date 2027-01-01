import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import { RoomDetailModal, RoomQuickActionModal } from './RoomGridMap';

it('opens the room detail with assets, residents and their payment status', () => {
    const html = renderToStaticMarkup(
        <RoomDetailModal
            onClose={() => {}}
            room={{
                id: 'room-1',
                nomor_kamar: '101',
                kapasitas: 2,
                status: 'terisi_sebagian',
                aset: [
                    {
                        id: 'a1',
                        nama_aset: 'Meja Belajar',
                        kode_inventaris: 'INV-MJR-01',
                        jumlah: 1,
                        kondisi: 'baik',
                    },
                ],
                penempatan_kamar: [
                    {
                        mahasiswa: {
                            user: { nama: 'Siti A', nim_nip: '2599000001' },
                            prodi: { name: 'Teknik Informatika' },
                            angkatan: '2025',
                            status_huni: 'aktif',
                            tanggal_masuk: '2026-08-01',
                            pembayaran: [{ status: 'lunas', nominal: 900000 }],
                        },
                    },
                ],
            }}
        />,
    );

    for (const text of [
        'Detail Kamar 101',
        'Aset Kamar',
        'Meja Belajar',
        'INV-MJR-01',
        'Siti A',
        '2599000001',
        'Teknik Informatika',
        'Angkatan 2025',
        'Pembayaran tercatat',
        '900.000',
    ]) {
        expect(html).toContain(text);
    }
});

it('shows an empty state when the room has no assets or residents yet', () => {
    const html = renderToStaticMarkup(
        <RoomDetailModal
            onClose={() => {}}
            room={{
                id: 'room-2',
                nomor_kamar: '202',
                kapasitas: 2,
                status: 'kosong',
            }}
        />,
    );

    expect(html).toContain('Belum ada aset terdaftar di kamar ini.');
    expect(html).toContain('Kamar ini belum berpenghuni.');
});

it('uses the placement import confirmation in the room resident detail', () => {
    const html = renderToStaticMarkup(
        <RoomDetailModal
            onClose={() => {}}
            room={{
                id: 'import',
                nomor_kamar: '101',
                kapasitas: 2,
                status: 'terisi_sebagian',
                penempatan_kamar: [
                    {
                        import_payment_confirmation: {
                            status: 'confirmed_paid',
                            reconciliation_status: 'pending',
                        },
                        mahasiswa: { user: { nama: 'Penghuni Impor' } },
                    },
                ],
            }}
        />,
    );
    expect(html).toContain('Sudah membayar - konfirmasi impor');
    expect(html).toContain('Rincian transaksi belum direkonsiliasi');
    expect(html).not.toContain('Belum bayar');
});

it('displays kotor status option, saved condition photos, notes, and max-5 photo uploader in RoomQuickActionModal', () => {
    const html = renderToStaticMarkup(
        <RoomQuickActionModal
            canUpdateStatus
            onClose={() => {}}
            room={{
                id: 'room-kotor',
                nomor_kamar: '1A.09',
                kapasitas: 2,
                status: 'kotor',
                condition_notes: 'Lantai belum dipel',
                condition_photos: [
                    'room-conditions/room-kotor/photo1.jpg',
                    'room-conditions/room-kotor/photo2.jpg',
                ],
                penempatan_kamar: [],
            }}
        />,
    );

    expect(html).toContain('Kotor / Perlu Dibersihkan');
    expect(html).toContain('Maintenance / Perbaikan');
    expect(html).toContain('Kondisi Kamar Kotor');
    expect(html).toContain('Lantai belum dipel');
    expect(html).toContain('/storage/room-conditions/room-kotor/photo1.jpg');
    expect(html).toContain('2/5 gambar');
    expect(html).toContain('maks. 5 gambar');
});
