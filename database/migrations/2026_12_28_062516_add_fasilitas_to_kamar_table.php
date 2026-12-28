<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('kamar', function (Blueprint $table): void {
            $table->text('fasilitas')->nullable()->after('tarif_per_periode');
        });
    }

    public function down(): void
    {
        Schema::table('kamar', function (Blueprint $table): void {
            $table->dropColumn('fasilitas');
        });
    }
};
