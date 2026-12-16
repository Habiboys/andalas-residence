import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import Activities from './JadwalKegiatan';
import BuatKegiatan from './BuatKegiatan';

it('shows the assigned building and navigates to the dedicated create activity page', () => {
    const html = renderToStaticMarkup(
        <Activities
            kegiatan={[]}
            gedung={[{ id: 'w', kode_gedung: 'A', nama_gedung: '(A) RPX' }]}
            assigned_building={{
                id: 'w',
                kode_gedung: 'A',
                nama_gedung: '(A) RPX',
            }}
            role="fasilitator"
            can_manage
            jenis_kegiatan={[
                { id: 'subuh', nama: 'Sholat Subuh', is_other: false },
                { id: 'other', nama: 'Lainnya', is_other: true },
            ]}
        />,
    );
    expect(html).toContain('Gedung penugasan: (A) RPX');
    expect(html).not.toContain('(A) RPX (A)');
    expect(html).toContain('Buat kegiatan &amp; QR');
    expect(html).toContain('/fasilitator/jadwal-kegiatan/buat');
});

it('explains missing assignments and disables activity creation for an unassigned facilitator', () => {
    const html = renderToStaticMarkup(
        <Activities
            kegiatan={[]}
            gedung={[]}
            jenis_kegiatan={[]}
            role="fasilitator"
            can_manage
            assigned_building={null}
        />,
    );
    expect(html).toContain('Belum ada penugasan gedung');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Buat kegiatan &amp; QR/);
});

it('renders SIMBIMA-style dedicated Buat Kegiatan form with duration chips and manual map selection', () => {
    const html = renderToStaticMarkup(
        <BuatKegiatan
            gedung={[{ id: 'w', kode_gedung: 'A', nama_gedung: '(A) RPX' }]}
            assigned_building={{
                id: 'w',
                kode_gedung: 'A',
                nama_gedung: '(A) RPX',
            }}
            role="fasilitator"
            jenis_kegiatan={[
                { id: 'subuh', nama: 'Sholat Subuh', is_other: false },
                { id: 'other', nama: 'Lainnya', is_other: true },
            ]}
        />,
    );
    expect(html).toContain('Absensi via QR Code');
    expect(html).toContain('Info Kegiatan');
    expect(html).toContain('Sholat Subuh');
    expect(html).not.toContain('Lainnya');
    expect(html).toContain('15 mnt');
    expect(html).toContain('30 mnt');
    expect(html).toContain('Gunakan Lokasi Perangkat Saat Ini');
    expect(html).toContain('Simpan &amp; Buat QR');
    expect(html).not.toContain('(A) RPX (A)');
});
