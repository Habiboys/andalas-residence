<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_reminders', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tagihan_id')->constrained('tagihan')->cascadeOnDelete();
            $table->unsignedInteger('termin_ke')->nullable();
            $table->date('due_date');
            $table->string('reminder_key', 100);
            $table->decimal('amount_due', 15, 2);
            $table->timestamp('sent_at');
            $table->timestamps();

            $table->unique(['tagihan_id', 'reminder_key']);
            $table->index('due_date');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_reminders');
    }
};
