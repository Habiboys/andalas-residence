import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import ResetAccountsSection from './ResetAccountsSection';

vi.mock('@inertiajs/react', () => ({
    router: { post: vi.fn() },
    useForm: (initial: Record<string, unknown>) => ({
        data: initial,
        errors: {},
        processing: false,
        setData: vi.fn(),
        transform: vi.fn(),
        post: vi.fn(),
        clearErrors: vi.fn(),
    }),
}));

vi.mock('@/actions/App/Http/Controllers/Admin/DevToolsController', () => ({
    default: {
        previewReset: { url: () => '/admin/dev-tools/reset-preview' },
        resetAccounts: { url: () => '/admin/dev-tools/reset-accounts' },
    },
}));

it('locks the reset section in production environment', () => {
    const html = renderToStaticMarkup(
        <ResetAccountsSection
            appEnv="production"
            resetAllowed={false}
            summary={{ total_residents: 0, uat_residents: 0 }}
            candidates={[]}
            preview={null}
        />,
    );

    expect(html).toContain('Dinonaktifkan di production');
    expect(html).toContain('Fitur ini terkunci di lingkungan production');
    expect(html).not.toContain('Preview Dampak');
});

it('shows scope options and dry-run preview counts in non-production environment', () => {
    const html = renderToStaticMarkup(
        <ResetAccountsSection
            appEnv="local"
            resetAllowed
            summary={{ total_residents: 12, uat_residents: 8 }}
            candidates={[]}
            preview={{
                scope: 'uat',
                users_count: 8,
                uat_users_count: 8,
                profiles_count: 8,
                counts: { pendaftaran: 4, tagihan: 3, pembayaran: 2 },
                total_records: 9,
                affected_rooms: 3,
                delete_accounts: false,
                clear_attendance_sessions: false,
                sample_users: [
                    {
                        id: 'u-1',
                        nama: 'UAT Lokal',
                        email: 'uat.lokal@student.unand.ac.id',
                        nim_nip: '2699880001',
                        is_uat: true,
                    },
                ],
            }}
        />,
    );

    expect(html).toContain('Aktif (APP_ENV=local)');
    expect(html).toContain('Semua Akun UAT');
    expect(html).toContain('Pilih Akun Tertentu');
    expect(html).toContain('Semua Akun Penghuni');
    expect(html).toContain('Preview Dampak (uat)');
    expect(html).toContain('uat.lokal@student.unand.ac.id');
    expect(html).toContain('Reset Data Akun');
});
