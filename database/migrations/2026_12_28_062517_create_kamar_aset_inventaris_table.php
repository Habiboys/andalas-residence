<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kamar_aset_inventaris', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('kamar_id')->unique()->constrained('kamar')->cascadeOnDelete();

            $table->unsignedInteger('kasur_jumlah')->default(0);
            $table->string('kasur_jenis', 80)->nullable();
            $table->unsignedInteger('kasur_kurang')->default(0);
            $table->text('kasur_catatan')->nullable();

            $table->unsignedInteger('dipan_jumlah')->default(0);
            $table->string('dipan_jenis', 80)->nullable();
            $table->unsignedInteger('dipan_kurang')->default(0);
            $table->text('dipan_catatan')->nullable();

            $table->unsignedInteger('meja_jumlah')->default(0);
            $table->unsignedInteger('meja_kurang')->default(0);
            $table->text('meja_catatan')->nullable();

            $table->unsignedInteger('kursi_jumlah')->default(0);
            $table->unsignedInteger('kursi_kurang')->default(0);
            $table->text('kursi_catatan')->nullable();

            $table->unsignedInteger('lemari_jumlah')->default(0);
            $table->unsignedInteger('lemari_kurang')->default(0);
            $table->text('lemari_catatan')->nullable();

            $table->unsignedInteger('lampu_jumlah')->default(0);
            $table->unsignedInteger('lampu_kurang')->default(0);
            $table->text('lampu_catatan')->nullable();

            $table->foreignUuid('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kamar_aset_inventaris');
    }
};
