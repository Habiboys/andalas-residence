<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('attendance_monthly_status_overrides', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('gedung_id')->constrained('gedung')->cascadeOnDelete();
            $table->foreignUuid('mahasiswa_id')->constrained('mahasiswa_profil')->cascadeOnDelete();
            $table->string('month', 7);
            $table->string('mode', 20)->default('muslim');
            $table->string('status_key', 30);
            $table->foreignUuid('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['gedung_id', 'mahasiswa_id', 'month', 'mode'], 'att_monthly_status_unique');
            $table->index(['mahasiswa_id', 'month', 'mode'], 'att_monthly_status_student_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attendance_monthly_status_overrides');
    }
};
