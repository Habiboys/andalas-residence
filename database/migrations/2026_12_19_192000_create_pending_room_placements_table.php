<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pending_room_placements', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('gedung_id')->constrained('gedung')->cascadeOnDelete();
            $table->foreignUuid('kamar_id')->constrained('kamar')->cascadeOnDelete();
            $table->foreignUuid('periode_id')->nullable()->constrained('periode')->nullOnDelete();
            $table->string('identifier', 190);
            $table->string('normalized_identifier', 190)->index();
            $table->string('identifier_type', 20)->default('nim');
            $table->string('status', 20)->default('menunggu')->index();
            $table->text('catatan')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignUuid('matched_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignUuid('penempatan_kamar_id')->nullable()->constrained('penempatan_kamar')->nullOnDelete();
            $table->timestamp('applied_at')->nullable();
            $table->timestamps();
            $table->index(['gedung_id', 'status']);
            $table->index(['kamar_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pending_room_placements');
    }
};
