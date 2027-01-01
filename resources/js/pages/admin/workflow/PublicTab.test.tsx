import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import PublicTab from './PublicTab';

vi.mock('@inertiajs/react', () => ({
    Link: ({
        href,
        children,
        className,
    }: {
        href: string;
        children: ReactNode;
        className?: string;
    }) => (
        <a href={href} className={className}>
            {children}
        </a>
    ),
}));

it('renders Sewa Umum and Summer Course monitoring table without officer creation buttons or tabs', () => {
    const html = renderToStaticMarkup(
        <PublicTab
            stays={[
                {
                    id: 'stay-1',
                    stay_kind: 'non_student',
                    starts_at: '2026-12-20',
                    ends_at: '2026-12-22',
                    ended_at: '2026-12-22T00:05:00Z',
                    status: 'accepted',
                    student_profile: {
                        user: {
                            nama: 'Nuha',
                            nim_nip: '1231312',
                        },
                    },
                    application: {
                        institution: 'Perorangan / Umum',
                    },
                },
            ]}
        />,
    );

    expect(html).toContain('Daftar Sewa Umum &amp; Summer Course (1)');
    expect(html).toContain('Masa sewa selesai');
    expect(html).not.toContain('Tambah Pengajuan Sewa');
    expect(html).not.toContain('Form Tambah Pengajuan');
});
