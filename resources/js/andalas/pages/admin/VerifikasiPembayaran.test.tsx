import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import VerifikasiPembayaran from './VerifikasiPembayaran';

it('shows payments in a table and opens verification only on demand', () => {
    const html = renderToStaticMarkup(
        <VerifikasiPembayaran
            pembayaran={{
                data: [
                    {
                        id: 'payment-1',
                        kode_transaksi: 'TRX-001',
                        nominal: 250000,
                        status: 'menunggu_verifikasi',
                        mahasiswa: {
                            user: {
                                nama: 'Mahasiswa Contoh',
                                nim_nip: '22001001',
                            },
                        },
                        tagihan: { nomor: 'INV-001' },
                    },
                ],
                current_page: 1,
                per_page: 10,
                last_page: 1,
                total: 1,
            }}
        />,
    );

    expect(html).toContain('<table');
    expect(html).toContain('No.');
    expect(html).toContain('TRX-001');
    expect(html).toContain('Mahasiswa Contoh');
    expect(html).toContain('Verifikasi');
    expect(html).not.toContain('Simpan verifikasi');
});

it('removes the DPUB manual bank statement section and exposes Excel export with KPI cards', () => {
    const html = renderToStaticMarkup(
        <VerifikasiPembayaran
            summary={{
                menunggu_verifikasi: 3,
                lunas: 12,
                ditolak: 1,
                total_nominal_lunas: 15000000,
            }}
            table_state={{
                search: 'TRX',
                status: 'menunggu_verifikasi',
                sort_by: 'created_at',
                sort_direction: 'desc',
            }}
            pembayaran={{
                data: [],
                current_page: 1,
                per_page: 10,
                last_page: 1,
                total: 0,
            }}
        />,
    );

    expect(html).not.toContain('Arsip Rekening Koran DPUB');
    expect(html).toContain('Export Excel');
    expect(html).toContain('/andalas/pembayaran/export');
    expect(html).toContain('Menunggu Verifikasi');
    expect(html).toContain('Total Dana Lunas');
    expect(html).toContain('15.000.000');
    expect(html).toContain('Pendapatan bersih');
    expect(html).toContain('Pengembalian Dana (Refund)');
});
