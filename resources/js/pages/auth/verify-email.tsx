import { Head, Link, router, useForm } from '@inertiajs/react';
import { Clock, MailCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import EmailVerificationCodeController from '@/actions/App/Http/Controllers/Auth/EmailVerificationCodeController';
import {
    AndalasAuthShell,
    AuthField,
    AuthSubmitButton,
    authInputClass,
} from '@/andalas/components/AndalasAuthShell';
import { AndalasLogo } from '@/andalas/components/AndalasLogo';
import { logout } from '@/routes';

type Props = {
    status?: string;
    email?: string;
    codeTtlMinutes?: number;
    resendCooldownSeconds?: number;
    resendRetryAfter?: number;
    maxAttempts?: number;
};

export default function VerifyEmail({
    status,
    email = '',
    codeTtlMinutes = 15,
    resendCooldownSeconds = 60,
    resendRetryAfter = 0,
    maxAttempts = 5,
}: Props) {
    const form = useForm({ code: '' });
    const [resending, setResending] = useState(false);
    const [resendError, setResendError] = useState<string | null>(null);
    const [cooldown, setCooldown] = useState<number>(() =>
        Math.max(0, Math.floor(resendRetryAfter)),
    );

    useEffect(() => {
        setCooldown(Math.max(0, Math.floor(resendRetryAfter)));
    }, [resendRetryAfter]);

    useEffect(() => {
        if (cooldown <= 0) {
            return;
        }
        const timer = window.setInterval(() => {
            setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [cooldown]);

    const statusMessage =
        status === 'verification-code-sent' ||
        status === 'verification-link-sent'
            ? 'Kode verifikasi baru telah dikirim ke alamat email Anda.'
            : undefined;

    function handleVerify(event: React.FormEvent) {
        event.preventDefault();
        setResendError(null);
        form.post(EmailVerificationCodeController.verify.url(), {
            preserveScroll: true,
        });
    }

    function handleResend() {
        if (resending || cooldown > 0) {
            return;
        }
        setResending(true);
        setResendError(null);
        router.post(
            EmailVerificationCodeController.resend.url(),
            {},
            {
                preserveScroll: true,
                onSuccess: () => {
                    setCooldown(resendCooldownSeconds);
                    form.clearErrors();
                },
                onError: (errors) => {
                    const message = String(
                        errors.resend ??
                            Object.values(errors)[0] ??
                            'Gagal mengirim ulang kode verifikasi.',
                    );
                    setResendError(message);
                },
                onFinish: () => setResending(false),
            },
        );
    }

    return (
        <>
            <Head title="Verifikasi Email" />
            <AndalasAuthShell status={statusMessage}>
                <div className="mb-8 hidden justify-center md:flex">
                    <AndalasLogo size="md" />
                </div>

                <div className="mb-6 text-center">
                    <h1 className="text-base-content mb-1 font-sans text-2xl font-bold md:text-3xl">
                        Verifikasi Alamat Email
                    </h1>
                    <p className="text-muted text-sm">
                        Masukkan kode verifikasi <strong>6 digit</strong> yang
                        telah kami kirimkan ke{' '}
                        {email ? (
                            <strong className="text-base-content break-all">
                                {email}
                            </strong>
                        ) : (
                            'alamat email Anda'
                        )}
                        .
                    </p>
                </div>

                <div className="bg-base-200/60 border-base-300 text-base-content/80 mb-5 flex items-start gap-2.5 rounded-xl border p-3 text-xs leading-relaxed">
                    <MailCheck className="text-primary mt-0.5 size-4 shrink-0" />
                    <span>
                        Belum melihat email? Periksa folder{' '}
                        <strong>Spam / Junk</strong>, <strong>Penting</strong>,
                        atau <strong>Semua Email</strong>. Kode berlaku{' '}
                        <strong>{codeTtlMinutes} menit</strong> (maks.{' '}
                        {maxAttempts}× salah).
                    </span>
                </div>

                <form onSubmit={handleVerify} className="flex flex-col gap-4">
                    <AuthField
                        label="Kode Verifikasi (6 Digit)"
                        error={form.errors.code}
                    >
                        <input
                            id="verification-code"
                            name="code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            autoFocus
                            maxLength={6}
                            placeholder="000000"
                            value={form.data.code}
                            onChange={(event) => {
                                const digits = event.target.value
                                    .replace(/\D+/g, '')
                                    .slice(0, 6);
                                form.setData('code', digits);
                            }}
                            className={`${authInputClass} text-center font-mono text-2xl font-bold tracking-[0.55em]`}
                            required
                        />
                    </AuthField>

                    <AuthSubmitButton
                        processing={form.processing}
                        disabled={form.data.code.length !== 6}
                    >
                        Verifikasi Email
                    </AuthSubmitButton>
                </form>

                <div className="mt-4 space-y-2 text-center">
                    {resendError && (
                        <p
                            role="alert"
                            className="text-error text-xs font-medium"
                        >
                            {resendError}
                        </p>
                    )}
                    <button
                        type="button"
                        onClick={handleResend}
                        disabled={resending || cooldown > 0}
                        className="btn btn-outline btn-sm w-full gap-1.5"
                    >
                        {cooldown > 0 ? (
                            <>
                                <Clock className="size-3.5" />
                                <span>
                                    Kirim ulang kode dalam {cooldown} detik
                                </span>
                            </>
                        ) : (
                            <span>
                                {resending
                                    ? 'Mengirim kode…'
                                    : 'Kirim Ulang Kode'}
                            </span>
                        )}
                    </button>
                </div>

                <div className="mt-5 text-center">
                    <Link
                        href={logout()}
                        method="post"
                        as="button"
                        className="btn btn-ghost btn-sm text-base-content/70"
                    >
                        Keluar dari akun
                    </Link>
                </div>
            </AndalasAuthShell>
        </>
    );
}
