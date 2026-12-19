import { Link } from '@inertiajs/react';
import { useState, type ReactNode } from 'react';
import { ArrowLeft, Eye, EyeOff, MapPin } from 'lucide-react';
import { AndalasLogo } from '@/andalas/components/AndalasLogo';

type Props = {
    status?: string;
    wide?: boolean;
    children: ReactNode;
};

export function AndalasAuthShell({ status, children, wide = false }: Props) {
    return (
        <div className="bg-base-100 flex min-h-svh flex-col md:flex-row">
            {/* Desktop Hero Panel — Official Aerial Photo of Asrama UNAND */}
            <div className="relative hidden flex-col justify-between overflow-hidden bg-emerald-950 p-10 text-white md:flex md:w-1/2 lg:w-[46%] lg:p-12">
                <img
                    src="/images/asrama-unand-view-langit.jpg"
                    alt="Pemandangan udara kawasan Asrama Universitas Andalas, Limau Manis"
                    className="pointer-events-none absolute inset-0 size-full object-cover object-center select-none"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-emerald-950/92 via-emerald-950/45 to-emerald-950/40"
                />

                <div className="relative z-10 flex items-center justify-between gap-3">
                    <Link
                        href="/"
                        className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/25 px-3.5 py-1.5 text-xs font-medium text-white/95 backdrop-blur-md transition hover:bg-black/40"
                    >
                        <ArrowLeft className="size-3.5" aria-hidden="true" />
                        Kembali ke Beranda
                    </Link>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] font-medium text-white/90 backdrop-blur-md">
                        <MapPin className="size-3" aria-hidden="true" />
                        Kampus Limau Manis, Padang
                    </span>
                </div>

                <div className="relative z-10 space-y-4">
                    <div className="inline-flex items-center rounded-2xl bg-white/95 px-3.5 py-2 shadow-md">
                        <AndalasLogo size="md" />
                    </div>
                    <div className="space-y-2">
                        <h2 className="font-sans text-3xl leading-tight font-bold tracking-tight text-white drop-shadow-xs lg:text-[2rem]">
                            Asrama Mahasiswa Universitas Andalas
                        </h2>
                        <p className="max-w-md text-sm leading-relaxed text-white/85">
                            Satu portal terpadu untuk pendaftaran hunian,
                            pembayaran, absensi binaan, perizinan, dan layanan
                            kamar selama masa tinggal di Andalas Residence.
                        </p>
                    </div>
                </div>

                <div className="relative z-10 flex items-center justify-between border-t border-white/15 pt-4 text-xs text-white/75">
                    <span>
                        © {new Date().getFullYear()} Andalas Residence,
                        Universitas Andalas
                    </span>
                </div>
            </div>

            {/* Right Auth Content Panel */}
            <div className="bg-base-200/35 md:bg-base-100 flex min-h-svh flex-1 flex-col items-center justify-center px-4 py-6 sm:px-6 md:min-h-0 md:px-10 md:py-10">
                {/* Mobile Compact Aerial Header */}
                <div className="relative mb-5 h-32 w-full max-w-md overflow-hidden rounded-2xl shadow-sm md:hidden">
                    <img
                        src="/images/asrama-unand-view-langit.jpg"
                        alt="Asrama Universitas Andalas"
                        className="size-full object-cover object-center"
                    />
                    <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-emerald-950/85 via-emerald-950/35 to-black/25"
                    />
                    <div className="absolute inset-x-3.5 top-3 flex items-center justify-between">
                        <Link
                            href="/"
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/30 px-3 py-1 text-xs font-medium text-white backdrop-blur-md"
                        >
                            <ArrowLeft className="size-3.5" aria-hidden="true" />
                            Beranda
                        </Link>
                        <div className="rounded-lg bg-white/95 px-2 py-1 shadow-xs">
                            <AndalasLogo size="sm" variant="icon" />
                        </div>
                    </div>
                    <div className="absolute inset-x-3.5 bottom-3 text-white">
                        <p className="text-sm leading-tight font-bold">
                            Andalas Residence
                        </p>
                        <p className="text-[11px] text-white/80">
                            Universitas Andalas · Limau Manis
                        </p>
                    </div>
                </div>

                <div className={wide ? 'w-full max-w-3xl' : 'w-full max-w-md'}>
                    {status && (
                        <div
                            role="status"
                            className="alert alert-success mb-4 text-sm"
                        >
                            {status}
                        </div>
                    )}

                    <div className="bg-base-100 border-base-200 md:border-transparent rounded-2xl border p-6 shadow-xs md:rounded-none md:p-0 md:shadow-none">
                        {children}
                    </div>

                    <p className="text-base-content/50 mt-5 text-center text-xs md:hidden">
                        © {new Date().getFullYear()} Andalas Residence,
                        Universitas Andalas
                    </p>
                </div>
            </div>
        </div>
    );
}

export const authInputClass = 'input input-bordered w-full';

export const authLabelClass = 'text-sm font-medium text-base-content';

export function AuthField({
    label,
    error,
    children,
}: {
    label: string;
    error?: string;
    children: ReactNode;
}) {
    return (
        <fieldset className="fieldset">
            <legend className="fieldset-legend text-sm font-medium">
                {label}
            </legend>
            {children}
            {error && (
                <p role="alert" className="text-error text-xs">
                    {error}
                </p>
            )}
        </fieldset>
    );
}

export function AuthSubmitButton({
    processing,
    disabled = false,
    children,
    'data-test': dataTest,
}: {
    processing?: boolean;
    disabled?: boolean;
    children: ReactNode;
    'data-test'?: string;
}) {
    return (
        <button
            type="submit"
            disabled={processing || disabled}
            data-test={dataTest}
            className="btn btn-primary w-full"
        >
            {processing && (
                <span
                    className="loading loading-spinner loading-sm"
                    aria-hidden="true"
                />
            )}
            {processing ? 'Memproses…' : children}
        </button>
    );
}

export function PasswordInput({
    value,
    onChange,
    error,
    name = 'password',
    label = 'Password',
    id,
    autoComplete = 'current-password',
}: {
    value: string;
    onChange: (value: string) => void;
    error?: string;
    name?: string;
    label?: string;
    id?: string;
    autoComplete?: string;
}) {
    const [visible, setVisible] = useState(false);

    return (
        <AuthField label={label} error={error}>
            <div className="relative">
                <input
                    id={id}
                    type={visible ? 'text' : 'password'}
                    name={name}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder="Masukkan password"
                    className={`${authInputClass} pr-11`}
                    autoComplete={autoComplete}
                    required
                />
                <button
                    type="button"
                    onClick={() => setVisible((v) => !v)}
                    className="btn btn-ghost btn-sm absolute top-1/2 right-1 -translate-y-1/2"
                    aria-label={
                        visible ? 'Sembunyikan password' : 'Tampilkan password'
                    }
                    aria-pressed={visible}
                >
                    {visible ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                        <Eye className="size-4" aria-hidden="true" />
                    )}
                </button>
            </div>
        </AuthField>
    );
}
