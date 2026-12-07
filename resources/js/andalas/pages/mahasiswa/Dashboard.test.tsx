import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import { AuthProvider } from '../../context/AppContext';
import Dashboard from './Dashboard';
vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@inertiajs/react')>()),
    usePage: () => ({ props: {} }),
}));

it('gives checked-out residents direct access to billing status without a housing registration stepper', () => {
    const html = renderToStaticMarkup(
        <AuthProvider
            initialUser={{
                nim: '2699000001',
                nama: 'Alumni',
                role: 'mahasiswa',
                angkatan: '2026',
                status_huni: 'keluar',
            }}
        >
            <Dashboard />
        </AuthProvider>,
    );
    expect(html).not.toContain('Layanan bebas asrama');
    expect(html).toContain('Tagihan &amp; pembayaran');
    expect(html).not.toContain('Kamar saya');
    expect(html).not.toContain('Tahapan pendaftaran');
});

it('lets legacy candidates choose housing or billing status without declaring them checked out', () => {
    const html = renderToStaticMarkup(
        <AuthProvider
            initialUser={{
                nim: '2599000001',
                nama: 'Mahasiswa lama',
                role: 'mahasiswa',
                angkatan: '2025',
                status_huni: 'calon',
                needs_service_selection: true,
            }}
        >
            <Dashboard />
        </AuthProvider>,
    );
    expect(html).toContain('Tagihan &amp; Status Lunas');
    expect(html).toContain('Pilih kamar / daftar asrama');
    expect(html).toContain('Calon Penghuni');
    expect(html).not.toContain('Tahapan pendaftaran');
});
