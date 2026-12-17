import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import VerifyEmail from './verify-email';

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    Link: ({ children, href }: { children: ReactNode; href: unknown }) => (
        <a href={String(href)}>{children}</a>
    ),
    router: { post: vi.fn() },
    useForm: (initial: Record<string, unknown>) => ({
        data: initial,
        errors: {},
        processing: false,
        setData: vi.fn(),
        post: vi.fn(),
        clearErrors: vi.fn(),
    }),
}));

vi.mock('@/actions/App/Http/Controllers/Auth/EmailVerificationCodeController', () => ({
    default: {
        verify: { url: () => '/email/verify-code' },
        resend: { url: () => '/email/verification-code/resend' },
    },
}));

it('renders 6-digit code input, spam guidance, target email, and resend cooldown', () => {
    const html = renderToStaticMarkup(
        <VerifyEmail
            email="baru@student.unand.ac.id"
            status="verification-code-sent"
            codeTtlMinutes={15}
            resendRetryAfter={42}
            maxAttempts={5}
        />,
    );

    expect(html).toContain('baru@student.unand.ac.id');
    expect(html).toContain('Kode verifikasi baru telah dikirim');
    expect(html).toContain('Spam / Junk');
    expect(html).toContain('15 menit');
    expect(html).toContain('maxLength="6"');
    expect(html).toContain('Kirim ulang kode dalam 42 detik');
});
