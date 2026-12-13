import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import CheckoutInspection from './CheckoutInspection';

it('renders mobile room cards instead of a table for GO checkout inspection', () => {
    const html = renderToStaticMarkup(
        <CheckoutInspection
            checkout={[
                {
                    id: 'co-1',
                    status: 'diajukan',
                    room_active_occupants: 1,
                    room_pending_checkouts: 1,
                    all_room_occupants_checked_out: true,
                    mahasiswa: { user: { nama: 'Aulia Rahma' } },
                    placement: {
                        kamar: {
                            nomor_kamar: '2A.05',
                            aset: [
                                {
                                    id: 'ast-1',
                                    nama_aset: 'Dipan',
                                    kode_inventaris: 'DPN-01',
                                    jumlah: 1,
                                },
                            ],
                            lantai: { gedung: { nama_gedung: 'RPX (A)' } },
                        },
                    },
                    inspection: { status: 'menunggu' },
                },
            ]}
        />,
    );

    expect(html).not.toContain('<table');
    expect(html).toContain('Inspeksi Check-out');
    expect(html).toContain('Kamar 2A.05');
    expect(html).toContain('RPX (A)');
    expect(html).toContain('Aulia Rahma');
    expect(html).toContain('Periksa Kamar');
    expect(html).toContain('Menunggu');
});
