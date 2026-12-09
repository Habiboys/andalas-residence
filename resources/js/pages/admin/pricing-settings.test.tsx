import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import PricingSettings from './pricing-settings';

vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@inertiajs/react')>()),
    Head: () => null,
}));

it('renders the building rate matrix without showing the 4-unit editor form inline until opened', () => {
    const html = renderToStaticMarkup(
        <PricingSettings
            buildings={[
                {
                    id: 'b1',
                    kode_gedung: 'A',
                    nama_gedung: '(A) RPX',
                    gender: 'perempuan',
                    room_types: [{ code: 'standar', name: 'Standar' }],
                },
            ]}
            roomTypes={[{ code: 'standar', name: 'Standar' }]}
            categories={[
                { value: 'default', label: 'Default (Semua Kategori)' },
            ]}
            rates={[
                {
                    id: 'r1',
                    gedung_id: 'b1',
                    kode_gedung: 'A',
                    nama_gedung: '(A) RPX',
                    category: 'default',
                    tipe_kamar: 'standar',
                    unit: 'year',
                    amount: 2500000,
                    room_amount: 5000000,
                    student_amount: null,
                },
            ]}
        />,
    );

    expect(html).toContain('Matriks Harga per Gedung');
    expect(html).toContain('(A) RPX');
    expect(html).toContain('Atur Harga');
    expect(html).toContain('Tambah Tarif');
    expect(html).not.toContain('Simpan Harga Gedung');
    expect(html).not.toContain('Tarif Per 6 Bulan (Non-Maba)');
});
