import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import KelolaAset from './KelolaAset';

it('renders the room asset matrix columns matching the official Excel template', () => {
    const html = renderToStaticMarkup(
        <KelolaAset
            scoped_building_only
            gedung={[{ id: 'g-1', kode_gedung: 'A', nama_gedung: '(A) RPX' }]}
            room_inventories={[
                {
                    kamar_id: 'r-1',
                    nomor_kamar: '1A.01',
                    kapasitas: 2,
                    lantai_id: 'f-1',
                    nomor_lantai: 1,
                    lantai_nama: 'Lantai 1',
                    gedung_id: 'g-1',
                    gedung_kode: 'A',
                    gedung_nama: '(A) RPX',
                    has_inventory: true,
                    kasur_jumlah: 2,
                    kasur_jenis: 'Spring Bed',
                    kasur_kurang: 0,
                    kasur_catatan: '',
                    dipan_jumlah: 2,
                    dipan_jenis: 'Dipan Besi',
                    dipan_kurang: 1,
                    dipan_catatan: 'Perlu las',
                    meja_jumlah: 2,
                    meja_kurang: 0,
                    meja_catatan: '',
                    kursi_jumlah: 2,
                    kursi_kurang: 0,
                    kursi_catatan: '',
                    lemari_jumlah: 2,
                    lemari_kurang: 0,
                    lemari_catatan: '',
                    lampu_jumlah: 1,
                    lampu_kurang: 1,
                    lampu_catatan: 'Mati satu',
                    total_ada: 11,
                    total_kurang: 2,
                },
            ]}
        />,
    );

    for (const label of [
        'Aset per Kamar',
        'Impor Excel',
        'Ekspor Excel',
        'Nomor Kamar',
        'Kasur',
        'Dipan',
        'Meja belajar',
        'Kursi belajar',
        'Lemari pakaian',
        'Lampu kamar',
        '1A.01',
        'Spring Bed',
        'Dipan Besi',
        'Perlu las',
    ]) {
        expect(html).toContain(label);
    }
});
