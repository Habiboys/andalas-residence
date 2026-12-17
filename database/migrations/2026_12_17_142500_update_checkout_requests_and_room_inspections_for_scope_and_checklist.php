<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('checkout_requests', function (Blueprint $table): void {
            $table->string('scope', 20)->default('individual')->after('status');
            $table->foreignUuid('requested_by')->nullable()->after('scope')->constrained('users')->nullOnDelete();
            $table->uuid('room_checkout_group_id')->nullable()->after('requested_by')->index();
            $table->json('finalization_checklist')->nullable()->after('diproses_oleh');
        });

        Schema::table('room_inspections', function (Blueprint $table): void {
            $table->boolean('ready_for_checkin')->nullable()->after('status');
            $table->json('checklist_data')->nullable()->after('catatan');
        });
    }

    public function down(): void
    {
        Schema::table('room_inspections', function (Blueprint $table): void {
            $table->dropColumn(['ready_for_checkin', 'checklist_data']);
        });

        Schema::table('checkout_requests', function (Blueprint $table): void {
            $table->dropForeign(['requested_by']);
            $table->dropColumn(['scope', 'requested_by', 'room_checkout_group_id', 'finalization_checklist']);
        });
    }
};
