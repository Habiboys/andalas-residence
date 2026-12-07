import { Form, Head } from '@inertiajs/react';
import SettingsNav from '@/andalas/components/SettingsNav';
import { Card } from '@/andalas/components/ui';
import { useRef } from 'react';
import SecurityController from '@/actions/App/Http/Controllers/Settings/SecurityController';
import Heading from '@/components/heading';
import InputError from '@/components/input-error';
import PasswordInput from '@/components/password-input';

// oxfmt-ignore
type Props = {
    passwordRules: string;
    isSsoAccount?: boolean;
    canSetPasswordWithoutCurrent?: boolean;
};

export default function Security(props: Props) {
    const passwordInput = useRef<HTMLInputElement>(null);
    const currentPasswordInput = useRef<HTMLInputElement>(null);
    const skipCurrentPassword = Boolean(props.canSetPasswordWithoutCurrent);

    return (
        <div className="w-full max-w-2xl">
            <Head title="Keamanan & Password" />

            <h1 className="sr-only">Keamanan & Password</h1>

            <SettingsNav />

            <Card className="space-y-6 p-5">
                <Heading
                    variant="small"
                    title={
                        skipCurrentPassword
                            ? 'Atur kata sandi lokal'
                            : 'Ubah kata sandi'
                    }
                    description="Gunakan kata sandi yang kuat dan unik untuk menjaga keamanan akun Anda."
                />

                {skipCurrentPassword && (
                    <div className="alert alert-info text-xs leading-5">
                        Anda sedang masuk melalui SSO UNAND. Anda dapat langsung
                        membuat atau memperbarui kata sandi lokal di bawah ini
                        agar juga bisa masuk menggunakan NIM/NIP, email kampus,
                        atau email pribadi tanpa SSO.
                    </div>
                )}

                {!skipCurrentPassword && props.isSsoAccount && (
                    <div className="alert alert-soft text-xs leading-5">
                        Akun ini terhubung dengan SSO UNAND. Bila Anda belum
                        pernah mengatur atau lupa kata sandi lokal, silakan
                        masuk ulang melalui tombol SSO UNAND atau gunakan menu
                        Lupa Password dengan email pribadi Anda.
                    </div>
                )}

                <Form
                    action={SecurityController.update.url()}
                    method="put"
                    options={{
                        preserveScroll: true,
                    }}
                    resetOnError={[
                        'password',
                        'password_confirmation',
                        'current_password',
                    ]}
                    resetOnSuccess
                    onError={(errors) => {
                        if (errors.password) {
                            passwordInput.current?.focus();
                        }

                        if (errors.current_password) {
                            currentPasswordInput.current?.focus();
                        }
                    }}
                    className="space-y-6"
                >
                    {({ errors, processing }) => (
                        <>
                            {!skipCurrentPassword && (
                                <div className="grid gap-2">
                                    <label
                                        className="label"
                                        htmlFor="current_password"
                                    >
                                        Kata sandi saat ini
                                    </label>

                                    <PasswordInput
                                        id="current_password"
                                        ref={currentPasswordInput}
                                        name="current_password"
                                        className="mt-1 block w-full"
                                        autoComplete="current-password"
                                        placeholder="Masukkan kata sandi saat ini"
                                    />

                                    <InputError
                                        message={errors.current_password}
                                    />
                                </div>
                            )}

                            <div className="grid gap-2">
                                <label className="label" htmlFor="password">
                                    Kata sandi baru
                                </label>

                                <PasswordInput
                                    id="password"
                                    ref={passwordInput}
                                    name="password"
                                    className="mt-1 block w-full"
                                    autoComplete="new-password"
                                    placeholder="Masukkan kata sandi baru"
                                    passwordrules={props.passwordRules}
                                />

                                <InputError message={errors.password} />
                            </div>

                            <div className="grid gap-2">
                                <label
                                    className="label"
                                    htmlFor="password_confirmation"
                                >
                                    Konfirmasi kata sandi baru
                                </label>

                                <PasswordInput
                                    id="password_confirmation"
                                    name="password_confirmation"
                                    className="mt-1 block w-full"
                                    autoComplete="new-password"
                                    placeholder="Ulangi kata sandi baru"
                                    passwordrules={props.passwordRules}
                                />

                                <InputError
                                    message={errors.password_confirmation}
                                />
                            </div>

                            <div className="flex items-center gap-4">
                                <button
                                    type="submit"
                                    className="btn btn-primary"
                                    disabled={processing}
                                    data-test="update-password-button"
                                >
                                    Simpan kata sandi
                                </button>
                            </div>
                        </>
                    )}
                </Form>
            </Card>
        </div>
    );
}
