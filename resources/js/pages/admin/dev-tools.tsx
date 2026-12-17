import { Head, router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    Database,
    Mail,
    Play,
    RefreshCw,
    Send,
    Server,
    Sparkles,
    Terminal,
    XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import DevToolsController from '@/actions/App/Http/Controllers/Admin/DevToolsController';
import { Button, ConfirmDialog, inputClass } from '@/andalas/components/ui';
import ResetAccountsSection, {
    type ResetCandidate,
    type ResetPreview,
    type ResetSummary,
} from './dev-tools/ResetAccountsSection';

type SystemInfo = {
    app_env: string;
    app_debug: boolean;
    php_version: string;
    laravel_version: string;
    db_connection: string;
    queue_connection: string;
};

type MailStatus = {
    mailer: string;
    host: string;
    port: string;
    scheme: string;
    username_set: boolean;
    password_set: boolean;
    from_address: string;
    from_name: string;
    ready: boolean;
};

type MigrationSummary = {
    total: number;
    ran: number;
    pending: number;
    pending_names: string[];
};

type SeederItem = {
    key: string;
    name: string;
    group: string;
    description: string;
    updated_recently: boolean;
};

type CommandItem = {
    key: string;
    label: string;
    group: string;
    description: string;
};

type ExecutionResult = {
    title: string;
    success: boolean;
    duration_ms: number;
    executed_at: string;
    output: string;
};

type Props = {
    system: SystemInfo;
    mailStatus: MailStatus;
    migrations: MigrationSummary;
    seeders: SeederItem[];
    commands: CommandItem[];
    lastResult?: ExecutionResult | null;
    resetAllowed?: boolean;
    resetSummary?: ResetSummary;
    resetCandidates?: ResetCandidate[];
    resetPreview?: ResetPreview | null;
};

export default function DevTools({
    system,
    mailStatus,
    migrations,
    seeders,
    commands,
    lastResult,
    resetAllowed = false,
    resetSummary = { total_residents: 0, uat_residents: 0 },
    resetCandidates = [],
    resetPreview = null,
}: Props) {
    const [selectedSeeders, setSelectedSeeders] = useState<string[]>(() =>
        seeders.filter((s) => s.updated_recently).map((s) => s.key),
    );
    const [runningAction, setRunningAction] = useState<string | null>(null);
    const [pendingConfirm, setPendingConfirm] = useState<{
        title: string;
        message: string;
        onConfirm: () => void;
    } | null>(null);

    const testMailForm = useForm({
        recipient: '',
    });

    const updatedSeederKeys = useMemo(
        () => seeders.filter((s) => s.updated_recently).map((s) => s.key),
        [seeders],
    );

    const groupedCommands = useMemo(() => {
        const map = new Map<string, CommandItem[]>();
        for (const cmd of commands) {
            const list = map.get(cmd.group) ?? [];
            list.push(cmd);
            map.set(cmd.group, list);
        }
        return Array.from(map.entries());
    }, [commands]);

    const toggleSeeder = (key: string) => {
        setSelectedSeeders((prev) =>
            prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
        );
    };

    const executeSeeders = (keys: string[], label: string) => {
        if (keys.length === 0) return;
        setPendingConfirm({
            title: `Jalankan ${label}?`,
            message: `Sistem akan menjalankan ${keys.length} seeder idempotent terpilih secara berurutan tanpa menghapus data transaksi yang sudah ada.`,
            onConfirm: () => {
                setPendingConfirm(null);
                setRunningAction(label);
                router.post(
                    DevToolsController.runSeeders.url(),
                    { seeders: keys },
                    {
                        preserveScroll: true,
                        onFinish: () => setRunningAction(null),
                    },
                );
            },
        });
    };

    const executeCommand = (cmd: CommandItem) => {
        setPendingConfirm({
            title: `Jalankan ${cmd.label}?`,
            message: cmd.description,
            onConfirm: () => {
                setPendingConfirm(null);
                setRunningAction(cmd.key);
                router.post(
                    DevToolsController.runCommand.url(),
                    { command_key: cmd.key },
                    {
                        preserveScroll: true,
                        onFinish: () => setRunningAction(null),
                    },
                );
            },
        });
    };

    const submitTestMail = (e: React.FormEvent) => {
        e.preventDefault();
        testMailForm.post(DevToolsController.sendTestMail.url(), {
            preserveScroll: true,
        });
    };

    const isBusy = runningAction !== null || testMailForm.processing;

    return (
        <div className="space-y-6">
            <Head title="Dev Tools & Seeder" />

            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2">
                        <Terminal className="text-primary size-6" />
                        <h1 className="text-xl font-bold">
                            Dev Tools &amp; Pemeliharaan Sistem
                        </h1>
                        <span className="badge badge-accent badge-sm">
                            Superadmin Only
                        </span>
                    </div>
                    <p className="text-base-content/70 mt-1 text-sm">
                        Jalankan migrasi database, pilih seeder satuan maupun
                        massal, jalankan perintah pemeliharaan Artisan yang
                        aman, serta uji koneksi SMTP langsung dari panel ini.
                    </p>
                </div>

                <Button
                    variant="secondary"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => router.reload({ preserveUrl: true })}
                >
                    <RefreshCw className="size-4" />
                    Muat Ulang Status
                </Button>
            </div>

            {/* Live Console Output */}
            {lastResult && (
                <section className="rounded-xl border border-slate-700 bg-slate-950 p-4 text-slate-100 shadow-sm">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                        <div className="flex items-center gap-2">
                            {lastResult.success ? (
                                <CheckCircle2 className="size-4 text-emerald-400" />
                            ) : (
                                <XCircle className="size-4 text-rose-400" />
                            )}
                            <span className="font-mono text-xs font-semibold text-white">
                                {lastResult.title}
                            </span>
                            <span
                                className={`badge badge-xs ${
                                    lastResult.success
                                        ? 'badge-success'
                                        : 'badge-error'
                                }`}
                            >
                                {lastResult.success ? 'BERHASIL' : 'GAGAL'}
                            </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">
                            {lastResult.executed_at} · {lastResult.duration_ms}{' '}
                            ms
                        </span>
                    </div>
                    <pre className="max-h-72 overflow-auto font-mono text-xs leading-relaxed whitespace-pre-wrap text-emerald-200">
                        {lastResult.output}
                    </pre>
                </section>
            )}

            {/* Status Cards Row: System + Migrations + SMTP */}
            <div className="grid gap-4 lg:grid-cols-3">
                {/* Runtime Card */}
                <div className="bg-base-100 border-base-300 rounded-xl border p-4">
                    <div className="mb-3 flex items-center gap-2 font-semibold">
                        <Server className="text-primary size-4" />
                        <span>Status Runtime</span>
                    </div>
                    <dl className="grid grid-cols-2 gap-y-2 text-xs">
                        <dt className="text-base-content/60">Environment</dt>
                        <dd className="font-mono font-semibold">
                            {system.app_env}
                            {system.app_debug ? ' (debug)' : ''}
                        </dd>
                        <dt className="text-base-content/60">PHP / Laravel</dt>
                        <dd className="font-mono">
                            {system.php_version} / {system.laravel_version}
                        </dd>
                        <dt className="text-base-content/60">Database</dt>
                        <dd className="font-mono">{system.db_connection}</dd>
                        <dt className="text-base-content/60">Queue Driver</dt>
                        <dd className="font-mono">{system.queue_connection}</dd>
                    </dl>
                </div>

                {/* Migrations Card */}
                <div className="bg-base-100 border-base-300 flex flex-col justify-between rounded-xl border p-4">
                    <div>
                        <div className="mb-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-semibold">
                                <Database className="text-primary size-4" />
                                <span>Migrasi Database</span>
                            </div>
                            <span
                                className={`badge badge-sm ${
                                    migrations.pending > 0
                                        ? 'badge-warning'
                                        : 'badge-success'
                                }`}
                            >
                                {migrations.pending > 0
                                    ? `${migrations.pending} Pending`
                                    : 'Terkini'}
                            </span>
                        </div>
                        <p className="text-base-content/70 text-xs">
                            Tereksekusi: <strong>{migrations.ran}</strong> /{' '}
                            {migrations.total} berkas migrasi.
                        </p>
                        {migrations.pending_names.length > 0 && (
                            <ul className="bg-warning/10 text-warning-content mt-2 max-h-24 list-disc overflow-auto rounded-lg p-2 pl-6 font-mono text-[11px]">
                                {migrations.pending_names.map((name) => (
                                    <li key={name}>{name}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                    <div className="mt-3">
                        <Button
                            size="sm"
                            variant={
                                migrations.pending > 0 ? 'primary' : 'secondary'
                            }
                            className="w-full"
                            disabled={isBusy}
                            onClick={() => {
                                const migrateCmd = commands.find(
                                    (c) => c.key === 'migrate',
                                );
                                if (migrateCmd) {
                                    executeCommand(migrateCmd);
                                }
                            }}
                        >
                            <Play className="size-3.5" />
                            Jalankan Migrate (--force)
                        </Button>
                    </div>
                </div>

                {/* SMTP & Mail Diagnostics Card */}
                <div className="bg-base-100 border-base-300 flex flex-col justify-between rounded-xl border p-4">
                    <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-semibold">
                                <Mail className="text-primary size-4" />
                                <span>Status SMTP &amp; Email</span>
                            </div>
                            <span
                                className={`badge badge-sm ${
                                    mailStatus.ready
                                        ? 'badge-success'
                                        : 'badge-warning'
                                }`}
                            >
                                {mailStatus.ready
                                    ? 'SMTP Aktif'
                                    : `Mailer: ${mailStatus.mailer}`}
                            </span>
                        </div>
                        {!mailStatus.ready && (
                            <div className="alert alert-warning mb-2 px-3 py-2 text-xs">
                                <AlertTriangle className="size-4 shrink-0" />
                                <span>
                                    {mailStatus.mailer === 'log'
                                        ? 'MAIL_MAILER masih "log". Email reset password & E-Receipt belum terkirim ke inbox.'
                                        : 'Kredensial SMTP (host/username/password) belum lengkap di .env.'}
                                </span>
                            </div>
                        )}
                        <dl className="grid grid-cols-2 gap-y-1 text-xs">
                            <dt className="text-base-content/60">
                                Host / Port
                            </dt>
                            <dd className="truncate font-mono">
                                {mailStatus.host || '-'}:
                                {mailStatus.port || '-'}
                            </dd>
                            <dt className="text-base-content/60">From</dt>
                            <dd className="truncate font-mono">
                                {mailStatus.from_address || '-'}
                            </dd>
                            <dt className="text-base-content/60">Kredensial</dt>
                            <dd className="font-mono">
                                {mailStatus.username_set &&
                                mailStatus.password_set
                                    ? 'Terisi'
                                    : 'Belum lengkap'}
                            </dd>
                        </dl>
                    </div>

                    <form
                        onSubmit={submitTestMail}
                        className="mt-3 flex items-center gap-2"
                    >
                        <input
                            type="email"
                            required
                            value={testMailForm.data.recipient}
                            onChange={(e) =>
                                testMailForm.setData(
                                    'recipient',
                                    e.target.value,
                                )
                            }
                            placeholder="email.uji@gmail.com"
                            className={`${inputClass} input-sm flex-1`}
                        />
                        <Button type="submit" size="sm" disabled={isBusy}>
                            <Send className="size-3.5" />
                            {testMailForm.processing ? 'Mengirim…' : 'Uji'}
                        </Button>
                    </form>
                    {testMailForm.errors.recipient && (
                        <p className="text-error mt-1 text-xs">
                            {testMailForm.errors.recipient}
                        </p>
                    )}
                </div>
            </div>

            {/* Seeder Runner Section */}
            <section className="bg-base-100 border-base-300 rounded-xl border p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-base font-bold">
                            Database Seeders (Idempotent &amp; Aman Dijalankan
                            Ulang)
                        </h2>
                        <p className="text-base-content/65 text-xs">
                            Pilih satu, beberapa, atau seluruh seeder di bawah.
                            Seeder yang bertanda{' '}
                            <span className="badge badge-primary badge-xs">
                                Diperbarui
                            </span>{' '}
                            memuat pembaruan data terbaru (kamar, harga 8 kolom,
                            foto kamar, akun UAT ASN).
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            size="sm"
                            variant="secondary"
                            disabled={isBusy}
                            onClick={() =>
                                setSelectedSeeders(updatedSeederKeys)
                            }
                        >
                            <Sparkles className="size-3.5" />
                            Pilih Diperbarui ({updatedSeederKeys.length})
                        </Button>
                        <Button
                            size="sm"
                            variant="secondary"
                            disabled={isBusy}
                            onClick={() =>
                                setSelectedSeeders(seeders.map((s) => s.key))
                            }
                        >
                            Pilih Semua
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            disabled={isBusy || selectedSeeders.length === 0}
                            onClick={() => setSelectedSeeders([])}
                        >
                            Kosongkan
                        </Button>
                        <Button
                            size="sm"
                            variant="primary"
                            disabled={isBusy || selectedSeeders.length === 0}
                            onClick={() =>
                                executeSeeders(
                                    selectedSeeders,
                                    'seeder terpilih',
                                )
                            }
                        >
                            <Play className="size-3.5" />
                            {runningAction === 'seeder terpilih'
                                ? 'Menjalankan…'
                                : `Jalankan Terpilih (${selectedSeeders.length})`}
                        </Button>
                    </div>
                </div>

                <div className="divide-base-200 divide-y rounded-lg border">
                    {seeders.map((seeder) => {
                        const checked = selectedSeeders.includes(seeder.key);
                        return (
                            <div
                                key={seeder.key}
                                className={`flex flex-wrap items-center justify-between gap-3 p-3.5 transition-colors ${
                                    checked ? 'bg-primary/5' : ''
                                }`}
                            >
                                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                                    <input
                                        type="checkbox"
                                        className="checkbox checkbox-primary checkbox-sm mt-0.5"
                                        checked={checked}
                                        disabled={isBusy}
                                        onChange={() =>
                                            toggleSeeder(seeder.key)
                                        }
                                    />
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-mono text-sm font-semibold">
                                                {seeder.name}
                                            </span>
                                            <span className="badge badge-ghost badge-xs">
                                                {seeder.group}
                                            </span>
                                            {seeder.updated_recently && (
                                                <span className="badge badge-primary badge-xs">
                                                    Diperbarui
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-base-content/70 mt-0.5 text-xs">
                                            {seeder.description}
                                        </p>
                                    </div>
                                </label>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={isBusy}
                                    onClick={() =>
                                        executeSeeders(
                                            [seeder.key],
                                            seeder.name,
                                        )
                                    }
                                >
                                    <Play className="size-3.5" />
                                    {runningAction === seeder.name
                                        ? 'Berjalan…'
                                        : 'Jalankan'}
                                </Button>
                            </div>
                        );
                    })}
                </div>
            </section>

            {/* Allowlisted Artisan Maintenance Commands */}
            <section className="bg-base-100 border-base-300 rounded-xl border p-5">
                <div className="mb-4">
                    <h2 className="text-base font-bold">
                        Perintah Artisan Pemeliharaan (Allowlist Aman)
                    </h2>
                    <p className="text-base-content/65 text-xs">
                        Hanya perintah terverifikasi non-destruktif yang
                        diizinkan. Setiap eksekusi dicatat otomatis ke Audit
                        Log.
                    </p>
                </div>

                <div className="space-y-4">
                    {groupedCommands.map(([group, groupItems]) => (
                        <div key={group}>
                            <h3 className="text-base-content/60 mb-2 text-xs font-bold tracking-wider uppercase">
                                {group}
                            </h3>
                            <div className="grid gap-3 md:grid-cols-2">
                                {groupItems.map((cmd) => (
                                    <div
                                        key={cmd.key}
                                        className="border-base-300 flex items-start justify-between gap-3 rounded-lg border p-3.5"
                                    >
                                        <div className="min-w-0">
                                            <p className="font-mono text-xs font-semibold">
                                                {cmd.label}
                                            </p>
                                            <p className="text-base-content/70 mt-1 text-xs">
                                                {cmd.description}
                                            </p>
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            disabled={isBusy}
                                            onClick={() => executeCommand(cmd)}
                                        >
                                            <Play className="size-3.5" />
                                            {runningAction === cmd.key
                                                ? 'Berjalan…'
                                                : 'Jalankan'}
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            <ResetAccountsSection
                appEnv={system.app_env}
                resetAllowed={resetAllowed}
                summary={resetSummary}
                candidates={resetCandidates}
                preview={resetPreview}
                disabled={isBusy}
            />

            <ConfirmDialog
                open={pendingConfirm !== null}
                onClose={() => setPendingConfirm(null)}
                title={pendingConfirm?.title ?? ''}
                message={pendingConfirm?.message ?? ''}
                confirmLabel="Ya, Jalankan"
                onConfirm={() => pendingConfirm?.onConfirm()}
            />
        </div>
    );
}
