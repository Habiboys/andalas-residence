<?php

namespace App\Http\Controllers\Admin;

use App\Actions\Dev\ResetResidentAccounts;
use App\Http\Controllers\Controller;
use App\Http\Controllers\RolePageController;
use App\Http\Requests\Admin\ResetAccountsRequest;
use App\Models\User;
use App\Services\AuditLogService;
use Database\Seeders\BuildingStaffAccountSeeder;
use Database\Seeders\DocumentSystemSeeder;
use Database\Seeders\FullBusinessUatSeeder;
use Database\Seeders\LandingContentSeeder;
use Database\Seeders\Residence2026StudentSeeder;
use Database\Seeders\Residence2027PricingSeeder;
use Database\Seeders\ResidenceMasterSeeder;
use Database\Seeders\ResidencePhotoSeeder;
use Database\Seeders\ResidencePolicySeeder;
use Database\Seeders\ResidenceRegistrationUatSeeder;
use Database\Seeders\RolePermissionSeeder;
use Database\Seeders\SuperadminSeeder;
use Database\Seeders\UnandAcademicSeeder;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

class DevToolsController extends Controller
{
    /**
     * Strictly allowlisted idempotent seeders runnable from Superadmin Dev Tools,
     * ordered in safe dependency order.
     *
     * @return array<string, array{
     *     class: class-string,
     *     name: string,
     *     group: string,
     *     description: string,
     *     updated_recently: bool,
     *     safe_in_production: bool
     * }>
     */
    public static function allowedSeeders(): array
    {
        return [
            'role_permission' => [
                'class' => RolePermissionSeeder::class,
                'name' => 'RolePermissionSeeder',
                'group' => 'Akses & Role',
                'description' => 'Sinkronkan seluruh role dan permission aplikasi tanpa menghapus akun yang ada.',
                'updated_recently' => false,
                'safe_in_production' => true,
            ],
            'superadmin' => [
                'class' => SuperadminSeeder::class,
                'name' => 'SuperadminSeeder',
                'group' => 'Akses & Role',
                'description' => 'Pastikan akun Superadmin dasar tersedia.',
                'updated_recently' => false,
                'safe_in_production' => true,
            ],
            'unand_academic' => [
                'class' => UnandAcademicSeeder::class,
                'name' => 'UnandAcademicSeeder',
                'group' => 'Master Data',
                'description' => 'Sinkronkan master Fakultas, Departemen, dan Program Studi Universitas Andalas.',
                'updated_recently' => false,
                'safe_in_production' => true,
            ],
            'residence_master' => [
                'class' => ResidenceMasterSeeder::class,
                'name' => 'ResidenceMasterSeeder',
                'group' => 'Master Data',
                'description' => 'Sinkronkan 10 gedung, seluruh 799 kamar, tarif terbaru 2027, kebijakan aktif, dan foto gedung + kamar.',
                'updated_recently' => true,
                'safe_in_production' => true,
            ],
            'pricing_2027' => [
                'class' => Residence2027PricingSeeder::class,
                'name' => 'Residence2027PricingSeeder',
                'group' => 'Master Data',
                'description' => 'Sinkronkan daftar harga kamar terbaru 2027 (seluruh 10 gedung sesuai PDF Pak Zul) serta perbarui snapshot kebijakan aktif.',
                'updated_recently' => true,
                'safe_in_production' => true,
            ],
            'residence_photo' => [
                'class' => ResidencePhotoSeeder::class,
                'name' => 'ResidencePhotoSeeder',
                'group' => 'Master Data',
                'description' => 'Pasang foto gedung dan 20 foto kamar terbaru per gedung tanpa menimpa foto kustom yang sudah diunggah admin.',
                'updated_recently' => true,
                'safe_in_production' => true,
            ],
            'residence_policy' => [
                'class' => ResidencePolicySeeder::class,
                'name' => 'ResidencePolicySeeder',
                'group' => 'Master Data',
                'description' => 'Siapkan kebijakan pendaftaran default (termasuk jalur selalu terbuka untuk Internasional, Summer Course, dan Umum).',
                'updated_recently' => false,
                'safe_in_production' => true,
            ],
            'building_staff' => [
                'class' => BuildingStaffAccountSeeder::class,
                'name' => 'BuildingStaffAccountSeeder',
                'group' => 'Akun & Akses',
                'description' => 'Pastikan akun Fasilitator dan GO untuk seluruh 10 gedung tersedia dan tertaut ke gedung masing-masing.',
                'updated_recently' => false,
                'safe_in_production' => true,
            ],
            'landing_content' => [
                'class' => LandingContentSeeder::class,
                'name' => 'LandingContentSeeder',
                'group' => 'Konten',
                'description' => 'Sinkronkan konten awal profil, program, regulasi, dan testimoni landing page.',
                'updated_recently' => false,
                'safe_in_production' => true,
            ],
            'document_system' => [
                'class' => DocumentSystemSeeder::class,
                'name' => 'DocumentSystemSeeder',
                'group' => 'Konten',
                'description' => 'Siapkan master penandatangan dokumen resmi asrama.',
                'updated_recently' => false,
                'safe_in_production' => true,
            ],
            'registration_uat' => [
                'class' => ResidenceRegistrationUatSeeder::class,
                'name' => 'ResidenceRegistrationUatSeeder',
                'group' => 'UAT / Pengujian',
                'description' => 'Buat/reset 19 akun UAT pendaftaran termasuk akun UAT ASN (uat.asn@unand.ac.id, password: password).',
                'updated_recently' => false,
                'safe_in_production' => true,
            ],
            'full_business_uat' => [
                'class' => FullBusinessUatSeeder::class,
                'name' => 'FullBusinessUatSeeder',
                'group' => 'UAT / Pengujian',
                'description' => 'Buat akun UAT siap pakai untuk SELURUH proses bisnis (absensi muslim/non-muslim, perizinan, pelaporan kerusakan, check-out binaan/hunian, antrean inspeksi GO, verifikasi bayar normal & lebih bayar/refund, serta bebas asrama — password: password).',
                'updated_recently' => true,
                'safe_in_production' => true,
            ],
            'students_2026' => [
                'class' => Residence2026StudentSeeder::class,
                'name' => 'Residence2026StudentSeeder',
                'group' => 'Impor Penghuni',
                'description' => 'Impor / sinkronisasi data mahasiswa check-in 2026/2027 dari berkas Excel (idempotent).',
                'updated_recently' => false,
                'safe_in_production' => true,
            ],
        ];
    }

    /**
     * Strictly allowlisted Artisan maintenance commands.
     *
     * @return array<string, array{
     *     command: string,
     *     parameters: array<string, mixed>,
     *     label: string,
     *     group: string,
     *     description: string
     * }>
     */
    public static function allowedCommands(): array
    {
        return [
            'migrate' => [
                'command' => 'migrate',
                'parameters' => ['--force' => true],
                'label' => 'php artisan migrate --force',
                'group' => 'Database',
                'description' => 'Jalankan seluruh migrasi database yang belum tereksekusi tanpa menghapus data lama.',
            ],
            'seed_master_dry_run' => [
                'command' => 'asrama:seed-master',
                'parameters' => ['--dry-run' => true],
                'label' => 'php artisan asrama:seed-master --dry-run',
                'group' => 'Database',
                'description' => 'Validasi isi Data Asrama.xlsx dan tampilkan ringkasan tanpa mengubah database.',
            ],
            'seed_master' => [
                'command' => 'asrama:seed-master',
                'parameters' => [],
                'label' => 'php artisan asrama:seed-master',
                'group' => 'Database',
                'description' => 'Sinkronkan gedung, kamar, tarif 8 kolom, dan kebijakan aktif langsung dari Data Asrama.xlsx.',
            ],
            'optimize_clear' => [
                'command' => 'optimize:clear',
                'parameters' => [],
                'label' => 'php artisan optimize:clear',
                'group' => 'Cache & Runtime',
                'description' => 'Bersihkan seluruh cache (config, route, view, event, compiled).',
            ],
            'config_cache' => [
                'command' => 'config:cache',
                'parameters' => [],
                'label' => 'php artisan config:cache',
                'group' => 'Cache & Runtime',
                'description' => 'Bangun ulang cache konfigurasi aplikasi dari file .env terbaru.',
            ],
            'route_cache' => [
                'command' => 'route:cache',
                'parameters' => [],
                'label' => 'php artisan route:cache',
                'group' => 'Cache & Runtime',
                'description' => 'Bangun ulang cache daftar route aplikasi.',
            ],
            'view_cache' => [
                'command' => 'view:cache',
                'parameters' => [],
                'label' => 'php artisan view:cache',
                'group' => 'Cache & Runtime',
                'description' => 'Pre-kompilasi seluruh template Blade (termasuk PDF & E-Receipt).',
            ],
            'storage_link' => [
                'command' => 'storage:link',
                'parameters' => [],
                'label' => 'php artisan storage:link',
                'group' => 'Cache & Runtime',
                'description' => 'Pastikan symlink public/storage terhubung ke storage/app/public.',
            ],
            'wilayah_sync' => [
                'command' => 'wilayah:sync',
                'parameters' => [],
                'label' => 'php artisan wilayah:sync',
                'group' => 'Sinkronisasi',
                'description' => 'Sinkronkan data provinsi dan kota/kabupaten Indonesia dari wilayah.id.',
            ],
            'documents_backfill' => [
                'command' => 'documents:backfill-verification',
                'parameters' => [],
                'label' => 'php artisan documents:backfill-verification',
                'group' => 'Dokumen',
                'description' => 'Lengkapi token dan QR verifikasi pada dokumen resmi yang sudah terbit.',
            ],
            'documents_refresh_pdf' => [
                'command' => 'documents:refresh-pdfs',
                'parameters' => [],
                'label' => 'php artisan documents:refresh-pdfs',
                'group' => 'Dokumen',
                'description' => 'Render ulang berkas PDF tagihan/kwitansi dengan template terbaru.',
            ],
            'billing_send_reminders' => [
                'command' => 'billing:send-payment-reminders',
                'parameters' => [],
                'label' => 'php artisan billing:send-payment-reminders',
                'group' => 'Tagihan & Notifikasi',
                'description' => 'Kirim pengingat email pembayaran/pelunasan asrama bagi penghuni yang mencapai tenggat (Non-bulanan: H-30, H-15, H-7, H-3, H-2, H-1, Hari H; Bulanan: H-3, H-2, H-1, Hari H) dan belum membayar.',
            ],
        ];
    }

    public function index(Request $request, ResetResidentAccounts $resetAction): Response
    {
        abort_unless($request->user()->hasRole('superadmin'), 403);

        $migrations = $this->migrationSummary();
        $defaultMailer = (string) config('mail.default', 'log');
        $smtpConfig = config('mail.mailers.smtp', []);
        $resetAllowed = ! app()->isProduction();
        $resetCandidates = [];
        $resetSummary = ['total_residents' => 0, 'uat_residents' => 0];

        if ($resetAllowed) {
            $baseQuery = $resetAction->eligibleUsersQuery();
            $resetSummary = [
                'total_residents' => (clone $baseQuery)->count(),
                'uat_residents' => (clone $baseQuery)->whereRaw('LOWER(email) LIKE ?', ['uat.%'])->count(),
            ];
            $resetCandidates = (clone $baseQuery)
                ->with(['mahasiswaProfil' => static function ($query): void {
                    $query->select(['id', 'user_id', 'status_huni'])
                        ->withCount(['residenceRegistrations', 'tagihan', 'pembayaran']);
                }])
                ->orderByRaw('CASE WHEN LOWER(email) LIKE ? THEN 0 ELSE 1 END', ['uat.%'])
                ->orderBy('email')
                ->limit(500)
                ->get(['id', 'nama', 'email', 'nim_nip', 'status', 'email_verified_at'])
                ->map(static fn (User $candidate): array => [
                    'id' => (string) $candidate->id,
                    'nama' => (string) $candidate->nama,
                    'email' => (string) $candidate->email,
                    'nim_nip' => $candidate->nim_nip,
                    'is_uat' => ResetResidentAccounts::isUatEmail((string) $candidate->email),
                    'status_huni' => $candidate->mahasiswaProfil?->status_huni ?? 'calon',
                    'registrations_count' => (int) ($candidate->mahasiswaProfil?->residence_registrations_count ?? 0),
                    'invoices_count' => (int) ($candidate->mahasiswaProfil?->tagihan_count ?? 0),
                    'payments_count' => (int) ($candidate->mahasiswaProfil?->pembayaran_count ?? 0),
                ])
                ->all();
        }

        return Inertia::render('admin/dev-tools', [
            'role' => 'superadmin',
            'page' => 'dev-tools',
            'initialUser' => app(RolePageController::class)->userPayload($request),
            'system' => [
                'app_env' => (string) config('app.env'),
                'app_debug' => (bool) config('app.debug'),
                'php_version' => PHP_VERSION,
                'laravel_version' => app()->version(),
                'db_connection' => (string) config('database.default'),
                'queue_connection' => (string) config('queue.default'),
            ],
            'mailStatus' => [
                'mailer' => $defaultMailer,
                'host' => (string) ($smtpConfig['host'] ?? ''),
                'port' => (string) ($smtpConfig['port'] ?? ''),
                'scheme' => (string) ($smtpConfig['scheme'] ?? ''),
                'username_set' => filled($smtpConfig['username'] ?? null),
                'password_set' => filled($smtpConfig['password'] ?? null),
                'from_address' => (string) config('mail.from.address', ''),
                'from_name' => (string) config('mail.from.name', ''),
                'ready' => $defaultMailer === 'smtp'
                    && filled($smtpConfig['host'] ?? null)
                    && filled($smtpConfig['username'] ?? null)
                    && filled($smtpConfig['password'] ?? null),
            ],
            'migrations' => $migrations,
            'seeders' => collect(self::allowedSeeders())
                ->map(fn (array $item, string $key): array => [
                    'key' => $key,
                    'name' => $item['name'],
                    'group' => $item['group'],
                    'description' => $item['description'],
                    'updated_recently' => $item['updated_recently'],
                ])
                ->values()
                ->all(),
            'commands' => collect(self::allowedCommands())
                ->map(fn (array $item, string $key): array => [
                    'key' => $key,
                    'label' => $item['label'],
                    'group' => $item['group'],
                    'description' => $item['description'],
                ])
                ->values()
                ->all(),
            'lastResult' => $request->session()->get('dev_tools_result'),
            'resetAllowed' => $resetAllowed,
            'resetSummary' => $resetSummary,
            'resetCandidates' => $resetCandidates,
            'resetPreview' => $resetAllowed ? $request->session()->get('dev_tools_reset_preview') : null,
        ]);
    }

    public function runSeeders(Request $request): RedirectResponse
    {
        abort_unless($request->user()->hasRole('superadmin'), 403);

        $allowed = self::allowedSeeders();
        $validated = $request->validate([
            'seeders' => ['required', 'array', 'min:1'],
            'seeders.*' => ['required', 'string', Rule::in(array_keys($allowed))],
        ]);

        // Execute in canonical dependency order regardless of checkbox order.
        $orderedKeys = array_values(array_intersect(array_keys($allowed), $validated['seeders']));

        $startedAt = microtime(true);
        $logs = [];
        $failed = false;

        foreach ($orderedKeys as $key) {
            $spec = $allowed[$key];
            $stepStart = microtime(true);
            try {
                $exitCode = Artisan::call('db:seed', [
                    '--class' => $spec['class'],
                    '--force' => true,
                ]);
                $output = trim(Artisan::output());
                $elapsedMs = (int) round((microtime(true) - $stepStart) * 1000);
                $logs[] = sprintf(
                    '[%s] %s (exit=%d, %d ms)%s',
                    $exitCode === 0 ? 'OK' : 'ERR',
                    $spec['name'],
                    $exitCode,
                    $elapsedMs,
                    $output !== '' ? "\n".$output : ''
                );
                if ($exitCode !== 0) {
                    $failed = true;
                    break;
                }
            } catch (Throwable $exception) {
                $failed = true;
                $logs[] = sprintf('[ERR] %s: %s', $spec['name'], $exception->getMessage());
                break;
            }
        }

        $totalMs = (int) round((microtime(true) - $startedAt) * 1000);
        $summary = [
            'title' => 'Eksekusi Seeder ('.count($orderedKeys).' terpilih)',
            'success' => ! $failed,
            'duration_ms' => $totalMs,
            'executed_at' => now()->timezone(config('residence.timezone', 'Asia/Jakarta'))->format('d M Y H:i:s').' WIB',
            'output' => implode("\n\n", $logs),
        ];

        AuditLogService::log($request->user(), 'dev_tools_seeders_run', $request->user(), null, [
            'seeders' => $orderedKeys,
            'success' => ! $failed,
            'duration_ms' => $totalMs,
        ], $request);

        return redirect()
            ->route('admin.dev-tools')
            ->with('dev_tools_result', $summary)
            ->with('toast', [
                'type' => $failed ? 'error' : 'success',
                'message' => $failed
                    ? 'Sebagian seeder gagal dijalankan. Periksa output konsol di bawah.'
                    : count($orderedKeys).' seeder berhasil dijalankan.',
            ]);
    }

    public function runCommand(Request $request): RedirectResponse
    {
        abort_unless($request->user()->hasRole('superadmin'), 403);

        $allowed = self::allowedCommands();
        $validated = $request->validate([
            'command_key' => ['required', 'string', Rule::in(array_keys($allowed))],
        ]);

        $spec = $allowed[$validated['command_key']];
        $startedAt = microtime(true);
        $success = true;
        $output = '';

        try {
            $exitCode = Artisan::call($spec['command'], $spec['parameters']);
            $output = trim(Artisan::output());
            $success = $exitCode === 0;
            if ($success && in_array($validated['command_key'], ['optimize_clear', 'config_cache', 'route_cache', 'view_cache'], true) && function_exists('opcache_reset')) {
                @opcache_reset();
            }
            if ($output === '') {
                $output = $success ? 'Perintah selesai tanpa output tambahan.' : 'Perintah berakhir dengan kode '.$exitCode.'.';
            }
        } catch (Throwable $exception) {
            $success = false;
            $output = $exception->getMessage();
        }

        $totalMs = (int) round((microtime(true) - $startedAt) * 1000);
        $summary = [
            'title' => $spec['label'],
            'success' => $success,
            'duration_ms' => $totalMs,
            'executed_at' => now()->timezone(config('residence.timezone', 'Asia/Jakarta'))->format('d M Y H:i:s').' WIB',
            'output' => $output,
        ];

        AuditLogService::log($request->user(), 'dev_tools_command_run', $request->user(), null, [
            'command_key' => $validated['command_key'],
            'command' => $spec['command'],
            'success' => $success,
            'duration_ms' => $totalMs,
        ], $request);

        return redirect()
            ->route('admin.dev-tools')
            ->with('dev_tools_result', $summary)
            ->with('toast', [
                'type' => $success ? 'success' : 'error',
                'message' => $success
                    ? $spec['label'].' berhasil dijalankan.'
                    : $spec['label'].' gagal dijalankan. Periksa output konsol.',
            ]);
    }

    public function sendTestMail(Request $request): RedirectResponse
    {
        abort_unless($request->user()->hasRole('superadmin'), 403);

        $validated = $request->validate([
            'recipient' => ['required', 'string', 'email', 'max:255'],
        ]);

        $startedAt = microtime(true);
        $success = true;
        $output = '';

        try {
            Mail::raw(
                "Halo,\n\nIni adalah email uji coba konfigurasi SMTP dari Andalas Residence (Superadmin Dev Tools).\nWaktu kirim: ".now()->timezone('Asia/Jakarta')->format('d M Y H:i:s')." WIB\nMailer aktif: ".config('mail.default'),
                function ($message) use ($validated): void {
                    $message->to($validated['recipient'])
                        ->subject('[Uji Coba SMTP] Andalas Residence');
                },
            );
            $mailer = (string) config('mail.default', 'log');
            $output = $mailer === 'log'
                ? 'Email diproses oleh mailer "log" (ditulis ke storage/logs/laravel.log, TIDAK dikirim ke inbox). Ubah MAIL_MAILER=smtp pada .env untuk mengirim email sungguhan.'
                : 'Email uji coba berhasil diserahkan ke mailer "'.$mailer.'" untuk '.$validated['recipient'].'. Periksa kotak masuk atau folder Spam.';
        } catch (Throwable $exception) {
            $success = false;
            $output = 'Gagal mengirim email uji coba: '.$exception->getMessage();
        }

        $totalMs = (int) round((microtime(true) - $startedAt) * 1000);
        $summary = [
            'title' => 'Uji Coba SMTP ke '.$validated['recipient'],
            'success' => $success,
            'duration_ms' => $totalMs,
            'executed_at' => now()->timezone(config('residence.timezone', 'Asia/Jakarta'))->format('d M Y H:i:s').' WIB',
            'output' => $output,
        ];

        AuditLogService::log($request->user(), 'dev_tools_test_mail', $request->user(), null, [
            'recipient' => $validated['recipient'],
            'mailer' => (string) config('mail.default', 'log'),
            'success' => $success,
        ], $request);

        return redirect()
            ->route('admin.dev-tools')
            ->with('dev_tools_result', $summary)
            ->with('toast', [
                'type' => $success ? 'success' : 'error',
                'message' => $success
                    ? 'Permintaan kirim email uji coba selesai diproses.'
                    : 'Gagal mengirim email uji coba. Lihat detail error pada konsol.',
            ]);
    }

    public function previewReset(Request $request, ResetResidentAccounts $resetAction): RedirectResponse
    {
        abort_unless($request->user()->hasRole('superadmin') && ! app()->isProduction(), 403);

        $validated = $request->validate([
            'scope' => ['required', Rule::in(['selected', 'uat', 'all_residents'])],
            'user_ids' => ['nullable', 'array'],
            'user_ids.*' => ['required', 'uuid'],
            'delete_accounts' => ['sometimes', 'boolean'],
            'clear_attendance_sessions' => ['sometimes', 'boolean'],
        ]);

        $preview = $resetAction->preview(
            scope: (string) $validated['scope'],
            userIds: array_values(array_map('strval', $validated['user_ids'] ?? [])),
            deleteAccounts: (bool) ($validated['delete_accounts'] ?? false),
            clearAttendanceSessions: (bool) ($validated['clear_attendance_sessions'] ?? false),
        );

        return redirect()
            ->route('admin.dev-tools')
            ->with('dev_tools_reset_preview', $preview);
    }

    public function resetAccounts(ResetAccountsRequest $request, ResetResidentAccounts $resetAction): RedirectResponse
    {
        $validated = $request->validated();
        $scope = (string) $validated['scope'];
        $userIds = array_values(array_map('strval', $validated['user_ids'] ?? []));
        $deleteAccounts = (bool) ($validated['delete_accounts'] ?? false);
        $clearSessions = (bool) ($validated['clear_attendance_sessions'] ?? false);
        $reseed = (string) ($validated['reseed'] ?? 'none');

        $startedAt = microtime(true);
        $success = true;
        $outputLines = [];

        try {
            $result = $resetAction->handle($scope, $userIds, $deleteAccounts, $clearSessions);
            $outputLines[] = "Scope: {$scope}";
            $outputLines[] = "Akun diproses: {$result['users_reset']}".($result['users_deleted'] > 0 ? " ({$result['users_deleted']} akun dihapus permanen)" : ' (akun & profil dipertahankan)');
            $outputLines[] = "Status kamar diperbarui: {$result['rooms_recalculated']} kamar (status maintenance tetap aman)";
            $outputLines[] = "Berkas upload dibersihkan: {$result['files_deleted']} berkas";

            if ($result['deleted_counts'] !== []) {
                $outputLines[] = '';
                $outputLines[] = 'Rincian baris dihapus:';
                foreach ($result['deleted_counts'] as $table => $count) {
                    $outputLines[] = "  - {$table}: {$count}";
                }
            } else {
                $outputLines[] = 'Tidak ada record transaksi yang perlu dihapus.';
            }

            if ($reseed === 'registration') {
                Artisan::call('db:seed', ['--class' => ResidenceRegistrationUatSeeder::class, '--force' => true]);
                $outputLines[] = '';
                $outputLines[] = 'Seeder ulang: ResidenceRegistrationUatSeeder selesai dijalankan.';
            } elseif ($reseed === 'full') {
                Artisan::call('db:seed', ['--class' => FullBusinessUatSeeder::class, '--force' => true]);
                $outputLines[] = '';
                $outputLines[] = 'Seeder ulang: FullBusinessUatSeeder selesai dijalankan.';
            }

            AuditLogService::log($request->user(), 'dev_tools_accounts_reset', $request->user(), null, [
                'scope' => $scope,
                'users_reset' => $result['users_reset'],
                'users_deleted' => $result['users_deleted'],
                'rooms_recalculated' => $result['rooms_recalculated'],
                'files_deleted' => $result['files_deleted'],
                'reseed' => $reseed,
                'deleted_counts' => $result['deleted_counts'],
            ], $request);
        } catch (Throwable $exception) {
            $success = false;
            $outputLines[] = 'Gagal mereset akun: '.$exception->getMessage();
        }

        $totalMs = (int) round((microtime(true) - $startedAt) * 1000);
        $summary = [
            'title' => 'Reset Data Akun UAT / Penghuni ('.$scope.')',
            'success' => $success,
            'duration_ms' => $totalMs,
            'executed_at' => now()->timezone(config('residence.timezone', 'Asia/Jakarta'))->format('d M Y H:i:s').' WIB',
            'output' => implode("\n", $outputLines),
        ];

        return redirect()
            ->route('admin.dev-tools')
            ->with('dev_tools_result', $summary)
            ->with('toast', [
                'type' => $success ? 'success' : 'error',
                'message' => $success
                    ? 'Reset data akun selesai. Master gedung, tarif, dan konten web tetap aman.'
                    : 'Reset data akun gagal. Lihat detail error pada konsol.',
            ]);
    }

    /**
     * @return array{ran: int, pending: int, pending_names: list<string>, total: int}
     */
    private function migrationSummary(): array
    {
        try {
            /** @var Migrator $migrator */
            $migrator = app('migrator');
            $files = $migrator->getMigrationFiles(database_path('migrations'));
            $ran = $migrator->repositoryExists() ? $migrator->getRepository()->getRan() : [];
            $pending = array_values(array_diff(array_keys($files), $ran));

            return [
                'total' => count($files),
                'ran' => count(array_intersect(array_keys($files), $ran)),
                'pending' => count($pending),
                'pending_names' => $pending,
            ];
        } catch (Throwable) {
            return [
                'total' => 0,
                'ran' => 0,
                'pending' => 0,
                'pending_names' => [],
            ];
        }
    }
}
