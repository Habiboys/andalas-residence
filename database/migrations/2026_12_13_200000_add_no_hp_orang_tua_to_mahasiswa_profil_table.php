<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('mahasiswa_profil') || Schema::hasColumn('mahasiswa_profil', 'no_hp_orang_tua')) {
            return;
        }

        Schema::table('mahasiswa_profil', function (Blueprint $table): void {
            $table->string('no_hp_orang_tua', 30)->nullable()->after('alamat');
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('mahasiswa_profil') || ! Schema::hasColumn('mahasiswa_profil', 'no_hp_orang_tua')) {
            return;
        }

        Schema::table('mahasiswa_profil', function (Blueprint $table): void {
            $table->dropColumn('no_hp_orang_tua');
        });
    }
};
