import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import MasterData from './MasterData';

it.each([
    ['jenis-kegiatan', 'Jenis Kegiatan'],
    ['penugasan', 'Penugasan Fasilitator'],
    ['fakultas', 'Fakultas'],
    ['departemen', 'Departemen'],
    ['prodi', 'Program Studi'],
    ['periode', 'Periode'],
    ['rekening-pembayaran', 'Rekening Pembayaran'],
    ['provinsi', 'Provinsi'],
    ['kota', 'Kota / Kabupaten'],
    ['kategori', 'Kategori Transaksi'],
])(
    'shows only the selected %s master section without tabs',
    (section, label) => {
        const html = renderToStaticMarkup(<MasterData section={section} />);
        expect(html).not.toContain('Data Master —');
        expect(html.match(/<h1/g)).toHaveLength(1);
        if (['provinsi', 'kota'].includes(section)) {
            expect(html).toContain('Sinkronkan dari wilayah.id');
            expect(html).not.toContain(`Tambah ${label}`);
        } else if (section === 'rekening-pembayaran') {
            expect(html).toContain('Tambah Rekening');
        } else {
            expect(html).toContain(`Tambah ${label}`);
        }
        expect(html).not.toContain('>Tambah</button>');
        expect(html).not.toContain('role="tab');
        expect(html.match(/<table/g)).toHaveLength(1);
    },
);

it('formats Periode start and end dates instead of showing raw ISO timestamps', () => {
    const html = renderToStaticMarkup(
        <MasterData
            section="periode"
            periode={[
                {
                    id: 'per-1',
                    nama_periode: '2026/2027',
                    tanggal_mulai: '2026-08-01T00:00:00.000000Z',
                    tanggal_selesai: '2027-07-31T00:00:00.000000Z',
                    status: 'aktif',
                },
            ]}
        />,
    );

    expect(html).not.toContain('2026-08-01T00:00:00.000000Z');
    expect(html).not.toContain('2027-07-31T00:00:00.000000Z');
    expect(html).toContain('2026/2027');
});
