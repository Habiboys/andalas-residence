import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import PemetaanKamar from './PemetaanKamar';

vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@inertiajs/react')>()),
    Link: ({
        children,
        href,
        className,
    }: {
        children?: React.ReactNode;
        href: string;
        className?: string;
    }) => (
        <a href={href} className={className}>
            {children}
        </a>
    ),
}));

const sampleBuilding = [
    {
        id: 'ged-a',
        kode_gedung: 'A',
        nama_gedung: '(A) RPX',
        lantai: [
            {
                id: 'lt-1',
                nomor_lantai: 1,
                nama_lantai: 'Lantai 1',
                kamar: [
                    {
                        id: 'k-1',
                        nomor_kamar: '1A.01',
                        kapasitas: 2,
                        status: 'penuh',
                        tipe_kamar: 'Standar',
                        penempatan_kamar: [],
                    },
                ],
            },
            {
                id: 'lt-2',
                nomor_lantai: 2,
                nama_lantai: 'Lantai 2',
                kamar: [
                    {
                        id: 'k-2',
                        nomor_kamar: '2A.01',
                        kapasitas: 2,
                        status: 'kosong',
                        tipe_kamar: 'Standar',
                        penempatan_kamar: [],
                    },
                ],
            },
        ],
    },
];

it('renders Monitoring Kamar heading for fasilitator and includes Semua Lantai option', () => {
    const html = renderToStaticMarkup(
        <PemetaanKamar
            role="fasilitator"
            can_update_room_status
            gedung={sampleBuilding}
        />,
    );

    expect(html).toContain('Monitoring Kamar');
    expect(html).toContain('Semua Lantai');
    expect(html).toContain('(2)');
    expect(html).toContain('Lantai 1');
    expect(html).toContain('Lantai 2');
});

it('keeps Pemetaan Kamar heading for admin roles', () => {
    const html = renderToStaticMarkup(
        <PemetaanKamar
            role="superadmin"
            can_update_room_status
            gedung={sampleBuilding}
        />,
    );

    expect(html).toContain('Pemetaan Kamar');
    expect(html).toContain('Semua Lantai');
});
