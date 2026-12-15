<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('laporan_kerusakan') || ! Schema::hasTable('damage_report_items')) {
            return;
        }

        $openStatuses = ['menunggu_triage', 'didisposisikan', 'sedang_dikerjakan'];
        $priority = [
            'sedang_dikerjakan' => 0,
            'didisposisikan' => 1,
            'menunggu_triage' => 2,
        ];

        $roomIds = DB::table('laporan_kerusakan')
            ->select('kamar_id')
            ->whereNotNull('kamar_id')
            ->whereNull('fasilitas_umum_id')
            ->whereIn('status', $openStatuses)
            ->groupBy('kamar_id')
            ->havingRaw('COUNT(*) > 1')
            ->pluck('kamar_id');

        foreach ($roomIds as $roomId) {
            DB::transaction(function () use ($roomId, $openStatuses, $priority): void {
                $reports = DB::table('laporan_kerusakan')
                    ->where('kamar_id', $roomId)
                    ->whereNull('fasilitas_umum_id')
                    ->whereIn('status', $openStatuses)
                    ->orderBy('tanggal_lapor')
                    ->get()
                    ->sortBy(fn (object $row): string => sprintf(
                        '%d-%s',
                        $priority[$row->status] ?? 9,
                        (string) ($row->tanggal_lapor ?? $row->created_at ?? '')
                    ))
                    ->values();

                if ($reports->count() < 2) {
                    return;
                }

                $canonical = $reports->first();
                $duplicates = $reports->slice(1);

                foreach ($duplicates as $duplicate) {
                    DB::table('damage_report_items')
                        ->where('laporan_kerusakan_id', $duplicate->id)
                        ->update([
                            'laporan_kerusakan_id' => $canonical->id,
                            'is_new' => true,
                            'updated_at' => now(),
                        ]);

                    if (Schema::hasTable('laporan_kerusakan_photos')) {
                        DB::table('laporan_kerusakan_photos')
                            ->where('laporan_kerusakan_id', $duplicate->id)
                            ->update([
                                'laporan_kerusakan_id' => $canonical->id,
                                'updated_at' => now(),
                            ]);
                    }

                    if (Schema::hasTable('damage_report_complaints') && Schema::hasColumn('damage_report_complaints', 'rework_report_id')) {
                        DB::table('damage_report_complaints')
                            ->where('rework_report_id', $duplicate->id)
                            ->update([
                                'rework_report_id' => $canonical->id,
                                'updated_at' => now(),
                            ]);
                    }

                    DB::table('laporan_kerusakan')
                        ->where('id', $duplicate->id)
                        ->update([
                            'status' => 'dibatalkan',
                            'cancellation_reason' => 'Digabungkan ke permohonan aktif kamar '.$canonical->nomor_tiket.'.',
                            'updated_at' => now(),
                        ]);
                }

                DB::table('laporan_kerusakan')
                    ->where('id', $canonical->id)
                    ->update(['updated_at' => now()]);
            });
        }
    }

    public function down(): void
    {
        // Data deduplication migration; no destructive schema change to roll back.
    }
};
