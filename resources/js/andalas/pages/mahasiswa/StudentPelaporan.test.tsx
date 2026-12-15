import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import StudentPelaporan from './StudentPelaporan';

vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@inertiajs/react')>()),
    Head: () => null,
}));

const baseProps = {
    summary: {},
    can_report: true,
    can_complain: true,
    resident_name: 'Rahmat Al Halim',
    room: {
        id: 'room-1',
        nomor_kamar: '3A.22',
        lantai: { gedung: { nama_gedung: '(F) Oren' } },
    },
    assets: [],
    facilities: [],
    notifications: [],
};

it('removes Saya mengalami kejadian ini and separates Beri Rating from Ajukan Komplain with a highlighted rating prompt', () => {
    const html = renderToStaticMarkup(
        <StudentPelaporan
            {...baseProps}
            reports={{
                total: 2,
                last_page: 1,
                links: [],
                data: [
                    {
                        id: 'rep-open',
                        nomor_tiket: '0006/A/1A.04/2026',
                        deskripsi: 'macet',
                        status: 'menunggu_triage',
                        tanggal_lapor: '2026-12-15',
                        photos: [],
                        items: [],
                        progress: [],
                        status_histories: [],
                        abilities: { confirm: true },
                    },
                    {
                        id: 'rep-done',
                        nomor_tiket: '0001/F/3A.22/2026',
                        deskripsi: 'air netes',
                        catatan_penyelesaian: 'sudah diperbaiki',
                        status: 'selesai',
                        tanggal_lapor: '2026-12-08',
                        teknisi: { id: 'tek-1', nama: 'UAT Teknisi' },
                        penilaian: null,
                        photos: [],
                        items: [],
                        progress: [],
                        status_histories: [],
                        abilities: {},
                    },
                ],
            }}
        />,
    );

    expect(html).not.toContain('Saya mengalami kejadian ini');
    expect(html).not.toContain('Komplain &amp; Beri Rating');
    expect(html).toContain('Beri Rating');
    expect(html).toContain('Beri Rating Sekarang');
    expect(html).toContain('Ajukan Komplain');
    expect(html).toContain('Yuk beri rating teknisi');
});

it('shows submitted rating badge instead of unrated prompt once technician has been rated', () => {
    const html = renderToStaticMarkup(
        <StudentPelaporan
            {...baseProps}
            reports={{
                total: 1,
                last_page: 1,
                links: [],
                data: [
                    {
                        id: 'rep-rated',
                        nomor_tiket: '0002/F/3A.22/2026',
                        deskripsi: 'lampu redup',
                        catatan_penyelesaian: 'lampu diganti',
                        status: 'selesai',
                        tanggal_lapor: '2026-12-08',
                        teknisi: { id: 'tek-1', nama: 'UAT Teknisi' },
                        penilaian: {
                            id: 'pen-1',
                            total_skor: 5,
                            catatan_umum: 'Cepat dan rapi',
                            tanggal_penilaian: '2026-12-09',
                        },
                        photos: [],
                        items: [],
                        progress: [],
                        status_histories: [],
                        abilities: {},
                    },
                ],
            }}
        />,
    );

    expect(html).toContain('5/5 · Sudah Dinilai');
    expect(html).toContain('Cepat dan rapi');
    expect(html).not.toContain('Beri Rating Sekarang');
    expect(html).toContain('Ajukan Komplain');
});
