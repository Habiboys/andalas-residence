<?php

namespace App\Console\Commands;

use App\Actions\Billing\SendPaymentDueReminders;
use Illuminate\Console\Command;

class SendPaymentDueRemindersCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'billing:send-payment-reminders';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Kirim pengingat email pembayaran pelunasan asrama bagi penghuni yang belum membayar saat tenggat.';

    public function handle(SendPaymentDueReminders $action): int
    {
        $result = $action->handle();
        $this->info("Pengingat pembayaran selesai: {$result['sent']} terkirim, {$result['skipped']} dilewati.");

        return self::SUCCESS;
    }
}
