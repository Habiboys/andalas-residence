<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('residence_rates', function (Blueprint $table): void {
            if (! Schema::hasColumn('residence_rates', 'unit_label')) {
                $table->string('unit_label', 80)->nullable()->after('unit');
            }
            if (! Schema::hasColumn('residence_rates', 'duration_days')) {
                $table->unsignedSmallInteger('duration_days')->nullable()->after('unit_label');
            }
        });
    }

    public function down(): void
    {
        Schema::table('residence_rates', function (Blueprint $table): void {
            $columns = array_values(array_filter(
                ['unit_label', 'duration_days'],
                fn (string $column): bool => Schema::hasColumn('residence_rates', $column),
            ));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};
