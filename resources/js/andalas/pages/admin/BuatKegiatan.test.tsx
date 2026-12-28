import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import BuatKegiatan from './BuatKegiatan';

it('renders optional Inisiasi Kegiatan yang Lampau checkbox in BuatKegiatan', () => {
    const html = renderToStaticMarkup(
        <BuatKegiatan
            role="fasilitator"
            assigned_building={{
                id: 'b-1',
                kode_gedung: 'A',
                nama_gedung: '(A) RPX',
            }}
            jenis_kegiatan={[
                { id: 't-1', nama: 'Sholat Subuh', is_other: false },
            ]}
        />,
    );

    expect(html).toContain('Inisiasi Kegiatan yang Lampau');
    expect(html).toContain('Kelola Rekap');
    expect(html).toContain('Simpan &amp; Buat QR');
    expect(html).not.toContain('Tanggal Kegiatan Lampau *');
});
