<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('mahasiswa_profil')) {
            return;
        }

        Schema::table('mahasiswa_profil', function (Blueprint $table): void {
            if (! Schema::hasColumn('mahasiswa_profil', 'is_international')) {
                $table->boolean('is_international')->default(false)->after('is_external_campus');
            }
            if (! Schema::hasColumn('mahasiswa_profil', 'origin_country')) {
                $table->string('origin_country', 100)->nullable()->after('city_id');
            }
            if (! Schema::hasColumn('mahasiswa_profil', 'origin_city')) {
                $table->string('origin_city', 120)->nullable()->after('origin_country');
            }
            if (Schema::hasColumn('mahasiswa_profil', 'nik')) {
                $table->string('nik', 50)->nullable()->change();
            }
            if (Schema::hasColumn('mahasiswa_profil', 'agama')) {
                $table->string('agama', 100)->default('islam')->change();
            }
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('mahasiswa_profil')) {
            return;
        }

        Schema::table('mahasiswa_profil', function (Blueprint $table): void {
            $columns = array_values(array_filter(
                ['is_international', 'origin_country', 'origin_city'],
                fn (string $col): bool => Schema::hasColumn('mahasiswa_profil', $col),
            ));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};
