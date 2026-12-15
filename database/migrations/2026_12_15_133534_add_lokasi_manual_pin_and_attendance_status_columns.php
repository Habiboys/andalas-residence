<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('kegiatan', 'lokasi')) {
            Schema::table('kegiatan', function (Blueprint $table): void {
                $table->string('lokasi', 255)->nullable()->after('judul');
            });
        }

        if (! Schema::hasColumn('attendance_sessions', 'manual_location')) {
            Schema::table('attendance_sessions', function (Blueprint $table): void {
                $table->boolean('manual_location')->default(false)->after('maximum_accuracy_meters');
            });
        }

        if (! Schema::hasColumn('activity_attendances', 'attendance_status')) {
            Schema::table('activity_attendances', function (Blueprint $table): void {
                $table->string('attendance_status', 20)->nullable()->after('is_present');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('activity_attendances', 'attendance_status')) {
            Schema::table('activity_attendances', function (Blueprint $table): void {
                $table->dropColumn('attendance_status');
            });
        }

        if (Schema::hasColumn('attendance_sessions', 'manual_location')) {
            Schema::table('attendance_sessions', function (Blueprint $table): void {
                $table->dropColumn('manual_location');
            });
        }

        if (Schema::hasColumn('kegiatan', 'lokasi')) {
            Schema::table('kegiatan', function (Blueprint $table): void {
                $table->dropColumn('lokasi');
            });
        }
    }
};
