import { Form, Head, Link } from '@inertiajs/react';
import { useState } from 'react';
import { Building2, KeyRound } from 'lucide-react';
import { AndalasLogo } from '@/andalas/components/AndalasLogo';
import { register } from '@/routes';
import { store as loginStore } from '@/routes/login';
import { request as passwordRequest } from '@/routes/password';
import {
    AndalasAuthShell,
    AuthField,
    AuthSubmitButton,
    PasswordInput,
    authInputClass,
} from '@/andalas/components/AndalasAuthShell';

type Props = {
    status?: string;
    canResetPassword: boolean;
    ssoUrl?: string | null;
    ssoAsnUrl?: string | null;
};

export default function Login({
    status,
    canResetPassword,
    ssoUrl,
    ssoAsnUrl,
}: Props) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    return (
        <>
            <Head title="Masuk — Andalas Residence" />
            <AndalasAuthShell status={status}>
                <div className="mb-6 hidden justify-center md:flex">
                    <AndalasLogo size="md" />
                </div>

                <div className="mb-6 text-center">
                    <h1 className="text-base-content mb-1.5 font-sans text-2xl font-bold tracking-tight md:text-3xl">
                        Masuk ke Portal
                    </h1>
                    <p className="text-muted text-sm">
                        Gunakan akun SSO UNAND atau akun Andalas Residence Anda.
                    </p>
                </div>

                {ssoUrl && (
                    <>
                        <div className="mb-5 space-y-2.5">
                            <a
                                href={ssoUrl}
                                className="btn btn-accent h-11 w-full gap-2 text-sm font-semibold shadow-xs"
                            >
                                <KeyRound
                                    className="size-4"
                                    aria-hidden="true"
                                />
                                Masuk dengan SSO UNAND
                            </a>
                            {ssoAsnUrl && (
                                <a
                                    href={ssoAsnUrl}
                                    className="btn btn-outline btn-primary h-10 w-full gap-2 text-xs font-semibold sm:text-sm"
                                >
                                    <Building2
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                    Masuk Khusus Rusun ASN (SSO Dosen / ASN)
                                </a>
                            )}
                        </div>

                        <div className="divider text-muted my-5 text-xs">
                            Atau masuk dengan akun Residence
                        </div>
                    </>
                )}

                <Form
                    {...loginStore.form()}
                    resetOnSuccess={['password']}
                    className="flex flex-col gap-3.5"
                >
                    {({ processing, errors }) => (
                        <>
                            {(errors.sso ||
                                errors.email ||
                                errors.password) && (
                                <div
                                    role="alert"
                                    className="alert alert-error text-sm"
                                >
                                    {errors.sso ||
                                        errors.email ||
                                        errors.password ||
                                        'NIM/email atau password salah.'}
                                </div>
                            )}

                            <AuthField
                                label="NIM / NIP / Email"
                                error={errors.email}
                            >
                                <input
                                    type="text"
                                    name="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="NIM/NIP, email kampus, atau email pribadi"
                                    className={authInputClass}
                                    autoComplete="username"
                                    required
                                    autoFocus
                                />
                            </AuthField>

                            <PasswordInput
                                value={password}
                                onChange={setPassword}
                                error={errors.password}
                            />

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                                <label className="flex cursor-pointer items-center gap-2 text-sm">
                                    <input
                                        type="checkbox"
                                        name="remember"
                                        className="checkbox checkbox-primary checkbox-sm"
                                    />
                                    <span>Ingat saya</span>
                                </label>
                                {canResetPassword && (
                                    <Link
                                        href={passwordRequest()}
                                        className="link link-primary text-xs font-medium"
                                    >
                                        Lupa password?
                                    </Link>
                                )}
                            </div>

                            <div className="pt-1">
                                <AuthSubmitButton processing={processing}>
                                    Masuk
                                </AuthSubmitButton>
                            </div>
                        </>
                    )}
                </Form>

                <p className="border-base-200 mt-6 border-t pt-5 text-center text-sm">
                    Belum punya akun?{' '}
                    <Link
                        href={register.url()}
                        className="link link-primary font-semibold"
                    >
                        Daftar akun
                    </Link>
                </p>
            </AndalasAuthShell>
        </>
    );
}
