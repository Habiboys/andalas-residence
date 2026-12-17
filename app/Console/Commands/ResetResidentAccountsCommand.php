<?php

namespace App\Console\Commands;

use App\Actions\Dev\ResetResidentAccounts;
use Database\Seeders\FullBusinessUatSeeder;
use Database\Seeders\ResidenceRegistrationUatSeeder;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;

class ResetResidentAccountsCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'dev:reset-accounts
        {--scope=uat : Target scope: uat, all_residents, or selected}
        {--email=* : Email akun yang akan di-reset saat scope=selected}
        {--delete-accounts : Hapus akun non-staf target sekalian (bukan hanya record)}
        {--clear-sessions : Ikut hapus sesi absensi & kegiatan saat scope=all_residents}
        {--reseed= : Jalankan ulang seeder UAT setelah reset (registration, full)}
        {--dry-run : Hanya tampilkan preview tanpa menghapus data}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Reset record transaksi akun penghuni/UAT tanpa menghapus data master/CMS/staf (khusus non-production).';

    public function handle(ResetResidentAccounts $action): int
    {
        if (app()->isProduction()) {
            $this->error('Ditolak: dev:reset-accounts tidak boleh dijalankan di lingkungan production.');

            return self::FAILURE;
        }

        $scope = (string) $this->option('scope');
        if (! in_array($scope, ['uat', 'selected', 'all_residents'], true)) {
            $this->error('Scope tidak valid. Gunakan: uat, selected, atau all_residents.');

            return self::FAILURE;
        }

        $userIds = [];
        if ($scope === 'selected') {
            $emails = array_values(array_filter(array_map('trim', (array) $this->option('email'))));
            if ($emails === []) {
                $this->error('Sertakan minimal satu --email saat menggunakan --scope=selected.');

                return self::FAILURE;
            }
            $userIds = $action->eligibleUsersQuery()
                ->whereIn('email', $emails)
                ->pluck('id')
                ->all();
        }

        $deleteAccounts = (bool) $this->option('delete-accounts');
        $clearSessions = (bool) $this->option('clear-sessions');

        if ($this->option('dry-run')) {
            $preview = $action->preview($scope, $userIds, $deleteAccounts, $clearSessions);
            $this->info("Preview reset ({$scope}): {$preview['users_count']} akun, {$preview['total_records']} record ringkasan, {$preview['affected_rooms']} kamar terpengaruh.");

            return self::SUCCESS;
        }

        $result = $action->handle($scope, $userIds, $deleteAccounts, $clearSessions);
        $this->info("Reset selesai ({$scope}): {$result['users_reset']} akun diproses, {$result['users_deleted']} akun dihapus, {$result['rooms_recalculated']} status kamar diperbarui, {$result['files_deleted']} berkas dibersihkan.");

        $reseed = (string) ($this->option('reseed') ?? '');
        if ($reseed === 'registration') {
            Artisan::call('db:seed', ['--class' => ResidenceRegistrationUatSeeder::class, '--force' => true]);
            $this->info('ResidenceRegistrationUatSeeder selesai dijalankan ulang.');
        } elseif ($reseed === 'full') {
            Artisan::call('db:seed', ['--class' => FullBusinessUatSeeder::class, '--force' => true]);
            $this->info('FullBusinessUatSeeder selesai dijalankan ulang.');
        }

        return self::SUCCESS;
    }
}
