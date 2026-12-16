import { Form, Head, Link } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { Clock, MailCheck } from 'lucide-react';
import {
    AndalasAuthShell,
    AuthField,
    AuthSubmitButton,
    authInputClass,
} from '@/andalas/components/AndalasAuthShell';
import { AndalasLogo } from '@/andalas/components/AndalasLogo';
import { login } from '@/routes';
import { email } from '@/routes/password';

const STORAGE_UNTIL_KEY = 'ar_password_reset_cooldown_until';
const STORAGE_EMAIL_KEY = 'ar_password_reset_cooldown_email';

type Props = {
    status?: string;
    resetLinkExpireMinutes?: number;
    resetLinkSentUntil?: number | null;
    resetLinkSentEmail?: string | null;
};

function formatRemaining(seconds: number): string {
    const safe = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;

    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function ForgotPassword({
    status,
    resetLinkExpireMinutes = 60,
    resetLinkSentUntil = null,
    resetLinkSentEmail = null,
}: Props) {
    const computeInitialUntilMs = (): number | null => {
        const now = Date.now();
        if (resetLinkSentUntil && resetLinkSentUntil * 1000 > now) {
            return resetLinkSentUntil * 1000;
        }
        if (status) {
            return now + resetLinkExpireMinutes * 60 * 1000;
        }
        if (typeof window !== 'undefined') {
            try {
                const stored = Number(
                    window.sessionStorage.getItem(STORAGE_UNTIL_KEY) ?? '',
                );
                if (Number.isFinite(stored) && stored > now) {
                    return stored;
                }
            } catch {
                // Ignore storage errors in restricted contexts.
            }
        }
        return null;
    };

    const [cooldownUntilMs, setCooldownUntilMs] = useState<number | null>(
        computeInitialUntilMs,
    );
    const [lockedEmail, setLockedEmail] = useState<string | null>(() => {
        if (resetLinkSentEmail) {
            return resetLinkSentEmail;
        }
        if (typeof window !== 'undefined') {
            try {
                return window.sessionStorage.getItem(STORAGE_EMAIL_KEY);
            } catch {
                return null;
            }
        }
        return null;
    });
    const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
        cooldownUntilMs
            ? Math.max(0, Math.ceil((cooldownUntilMs - Date.now()) / 1000))
            : 0,
    );

    useEffect(() => {
        const now = Date.now();
        let nextUntil: number | null = null;
        if (resetLinkSentUntil && resetLinkSentUntil * 1000 > now) {
            nextUntil = resetLinkSentUntil * 1000;
        } else if (status) {
            nextUntil = now + resetLinkExpireMinutes * 60 * 1000;
        }

        if (nextUntil) {
            setCooldownUntilMs(nextUntil);
            setRemainingSeconds(Math.max(0, Math.ceil((nextUntil - now) / 1000)));
            if (resetLinkSentEmail) {
                setLockedEmail(resetLinkSentEmail);
            }
            try {
                window.sessionStorage.setItem(
                    STORAGE_UNTIL_KEY,
                    String(nextUntil),
                );
                if (resetLinkSentEmail) {
                    window.sessionStorage.setItem(
                        STORAGE_EMAIL_KEY,
                        resetLinkSentEmail,
                    );
                }
            } catch {
                // Ignore storage errors in restricted contexts.
            }
        }
    }, [status, resetLinkSentUntil, resetLinkSentEmail, resetLinkExpireMinutes]);

    useEffect(() => {
        if (!cooldownUntilMs) {
            setRemainingSeconds(0);
            return;
        }

        const tick = () => {
            const left = Math.max(
                0,
                Math.ceil((cooldownUntilMs - Date.now()) / 1000),
            );
            setRemainingSeconds(left);
            if (left <= 0) {
                setCooldownUntilMs(null);
                setLockedEmail(null);
                try {
                    window.sessionStorage.removeItem(STORAGE_UNTIL_KEY);
                    window.sessionStorage.removeItem(STORAGE_EMAIL_KEY);
                } catch {
                    // Ignore storage errors.
                }
            }
        };

        tick();
        const timer = window.setInterval(tick, 1000);
        return () => window.clearInterval(timer);
    }, [cooldownUntilMs]);

    const isLocked = remainingSeconds > 0;
    const showSentGuidance = Boolean(status) || isLocked;

    return (
        <>
            <Head title="Lupa Kata Sandi" />
            <AndalasAuthShell>
                <div className="mb-8 hidden justify-center md:flex">
                    <AndalasLogo size="md" />
                </div>

                <div className="mb-6 text-center">
                    <h1 className="text-base-content mb-1 font-sans text-2xl font-bold md:text-3xl">
                        Lupa Kata Sandi
                    </h1>
                    <p className="text-muted text-sm">
                        Masukkan alamat email kampus atau email pribadi yang
                        terdaftar pada profil Anda untuk menerima tautan
                        pemulihan atau pembuatan kata sandi lokal.
                    </p>
                </div>

                {showSentGuidance && (
                    <div
                        role="status"
                        className="mb-5 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950"
                    >
                        <div className="flex items-start gap-2.5">
                            <MailCheck
                                className="mt-0.5 size-5 shrink-0 text-emerald-700"
                                aria-hidden="true"
                            />
                            <div className="space-y-1">
                                <p className="font-semibold text-emerald-950">
                                    Tautan reset kata sandi telah dikirim
                                    {lockedEmail ? ` ke ${lockedEmail}` : ''}.
                                </p>
                                <p className="text-xs leading-relaxed text-emerald-900">
                                    Silakan periksa email Anda pada bagian{' '}
                                    <strong>Kotak Masuk</strong>,{' '}
                                    <strong>Spam</strong>,{' '}
                                    <strong>Penting</strong>, atau{' '}
                                    <strong>Semua Kotak Masuk</strong>.
                                </p>
                                {isLocked && (
                                    <p className="inline-flex items-center gap-1.5 pt-1 text-xs font-medium text-emerald-800">
                                        <Clock
                                            className="size-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Tautan masih berlaku selama{' '}
                                            {resetLinkExpireMinutes} menit.
                                            Tombol kirim ulang dinonaktifkan
                                            sementara (sisa{' '}
                                            {formatRemaining(remainingSeconds)}
                                            ).
                                        </span>
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <Form
                    action={email.url()}
                    method="post"
                    className="flex flex-col gap-4"
                >
                    {({ processing, errors }) => (
                        <>
                            <AuthField
                                label="Alamat email"
                                error={errors.email}
                            >
                                <input
                                    id="email"
                                    type="email"
                                    name="email"
                                    autoComplete="email"
                                    autoFocus={!isLocked}
                                    required
                                    disabled={isLocked}
                                    defaultValue={lockedEmail ?? ''}
                                    placeholder="nama@unand.ac.id atau nama@gmail.com"
                                    className={authInputClass}
                                />
                            </AuthField>

                            <p className="text-muted text-xs leading-5">
                                Tautan pemulihan dikirim ke email akun dan email
                                pribadi yang terdaftar (berlaku{' '}
                                {resetLinkExpireMinutes} menit). Untuk akun SSO
                                UNAND, Anda juga dapat memakai halaman ini untuk
                                membuat kata sandi lokal agar bisa login dengan
                                email pribadi. Bila belum terlihat di Kotak
                                Masuk, periksa bagian{' '}
                                <strong>Spam</strong>,{' '}
                                <strong>Penting</strong>, atau{' '}
                                <strong>Semua Kotak Masuk</strong>.
                            </p>

                            <AuthSubmitButton
                                processing={processing}
                                disabled={isLocked}
                                data-test="email-password-reset-link-button"
                            >
                                {isLocked
                                    ? `Tautan Terkirim · Tunggu ${formatRemaining(remainingSeconds)}`
                                    : 'Kirim Tautan Reset'}
                            </AuthSubmitButton>
                        </>
                    )}
                </Form>

                <p className="text-muted mt-6 text-center text-sm">
                    Ingat kata sandi Anda?{' '}
                    <Link
                        href={login()}
                        className="text-primary font-medium hover:underline"
                    >
                        Kembali ke halaman masuk
                    </Link>
                </p>
            </AndalasAuthShell>
        </>
    );
}
