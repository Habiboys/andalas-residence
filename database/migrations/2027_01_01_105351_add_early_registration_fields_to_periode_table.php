<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('periode', function (Blueprint $table): void {
            if (! Schema::hasColumn('periode', 'registration_opened_at')) {
                $table->timestamp('registration_opened_at')->nullable()->after('reservation_hours');
            }
            if (! Schema::hasColumn('periode', 'binaan_notified_at')) {
                $table->timestamp('binaan_notified_at')->nullable()->after('registration_opened_at');
            }
        });
    }

    public function down(): void
    {
        Schema::table('periode', function (Blueprint $table): void {
            $columns = array_values(array_filter(
                ['registration_opened_at', 'binaan_notified_at'],
                fn (string $column): bool => Schema::hasColumn('periode', $column),
            ));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};
