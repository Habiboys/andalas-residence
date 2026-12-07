<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('non_muslim_worship_attendances', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('mahasiswa_id')->constrained('mahasiswa_profil')->cascadeOnDelete();
            $table->foreignUuid('gedung_id')->constrained('gedung')->cascadeOnDelete();
            $table->date('weekend_saturday');
            $table->date('weekend_sunday');
            $table->date('worship_date');
            $table->string('worship_time', 20)->nullable();
            $table->string('selfie_path', 255)->nullable();
            $table->text('ringkasan_ibadah')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->boolean('is_present')->default(true);
            $table->text('correction_reason')->nullable();
            $table->foreignUuid('corrected_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('corrected_at')->nullable();
            $table->timestamps();

            $table->unique(['mahasiswa_id', 'weekend_sunday'], 'nm_worship_student_weekend_unique');
            $table->index(['gedung_id', 'weekend_sunday'], 'nm_worship_building_weekend_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('non_muslim_worship_attendances');
    }
};
