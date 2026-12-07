<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('mahasiswa_profil', 'agama')) {
            Schema::table('mahasiswa_profil', function (Blueprint $table): void {
                $table->string('agama', 30)->default('islam')->after('alamat');
                $table->index('agama');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('mahasiswa_profil', 'agama')) {
            Schema::table('mahasiswa_profil', function (Blueprint $table): void {
                $table->dropIndex(['agama']);
                $table->dropColumn('agama');
            });
        }
    }
};
