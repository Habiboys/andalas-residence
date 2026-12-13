<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('residence_cash_refunds')) {
            return;
        }

        Schema::table('residence_cash_refunds', function (Blueprint $table): void {
            $table->uuid('residence_registration_id')->nullable()->change();
            if (! Schema::hasColumn('residence_cash_refunds', 'pembayaran_id')) {
                $table->foreignUuid('pembayaran_id')
                    ->nullable()
                    ->after('tagihan_id')
                    ->constrained('pembayaran')
                    ->nullOnDelete();
            }
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('residence_cash_refunds')) {
            return;
        }

        Schema::table('residence_cash_refunds', function (Blueprint $table): void {
            if (Schema::hasColumn('residence_cash_refunds', 'pembayaran_id')) {
                $table->dropConstrainedForeignId('pembayaran_id');
            }
        });
    }
};
