import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import ForgotPassword from './forgot-password';

vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@inertiajs/react')>()),
    Head: () => null,
    Link: ({ children, href }: { children: React.ReactNode; href: unknown }) => (
        <a href={String(href)}>{children}</a>
    ),
}));

it('shows spam, important, and all mail guidance and disables submit button while reset link is still valid', () => {
    const futureEpoch = Math.floor(Date.now() / 1000) + 3600;
    const html = renderToStaticMarkup(
        <ForgotPassword
            status="Tautan pemulihan kata sandi telah dikirim ke email Anda."
            resetLinkExpireMinutes={60}
            resetLinkSentUntil={futureEpoch}
            resetLinkSentEmail="mahasiswa@gmail.com"
        />,
    );

    expect(html).toContain('Tautan reset kata sandi telah dikirim');
    expect(html).toContain('mahasiswa@gmail.com');
    expect(html).toContain('Spam');
    expect(html).toContain('Penting');
    expect(html).toContain('Semua Kotak Masuk');
    expect(html).toContain('Tautan Terkirim · Tunggu');
    expect(html).toMatch(
        /<button[^>]*disabled=""[^>]*data-test="email-password-reset-link-button"/,
    );
});

it('keeps submit button enabled before any reset link is sent', () => {
    const html = renderToStaticMarkup(<ForgotPassword />);

    expect(html).toContain('Kirim Tautan Reset');
    expect(html).not.toContain('Tautan Terkirim · Tunggu');
    expect(html).not.toMatch(
        /<button[^>]*disabled=""[^>]*data-test="email-password-reset-link-button"/,
    );
});
