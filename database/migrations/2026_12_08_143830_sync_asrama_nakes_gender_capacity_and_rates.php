<?php

use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Services\ResidencePolicyService;
use App\Services\RoomReservations;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('gedung') || ! Schema::hasTable('kamar') || ! Schema::hasTable('residence_rates')) {
            return;
        }

        $nakes = Gedung::query()
            ->whereRaw('UPPER(TRIM(kode_gedung)) = ?', ['NAKES'])
            ->first();

        if (! $nakes) {
            return;
        }

        $existingRoomTypes = collect(is_array($nakes->room_types) ? $nakes->room_types : [])
            ->keyBy('type');

        $canonicalTypes = [
            'premium' => [
                'type' => 'premium',
                'enabled' => true,
                'max_capacity' => 4,
                'capacity_unit' => 'orang',
                'gender' => 'perempuan',
                'facilities' => (string) ($existingRoomTypes->get('premium')['facilities'] ?? 'Kamar Mandi Luar, AC, Full Furniture'),
            ],
            'medium' => [
                'type' => 'medium',
                'enabled' => true,
                'max_capacity' => 4,
                'capacity_unit' => 'orang',
                'gender' => 'perempuan',
                'facilities' => (string) ($existingRoomTypes->get('medium')['facilities'] ?? 'Kamar Mandi Luar, Full Furniture'),
            ],
            'standar' => [
                'type' => 'standar',
                'enabled' => false,
                'max_capacity' => null,
                'capacity_unit' => 'orang',
                'gender' => 'perempuan',
                'facilities' => (string) ($existingRoomTypes->get('standar')['facilities'] ?? ''),
            ],
            'umum' => [
                'type' => 'umum',
                'enabled' => true,
                'max_capacity' => 1,
                'capacity_unit' => 'keluarga',
                'gender' => 'campur',
                'facilities' => (string) ($existingRoomTypes->get('umum')['facilities'] ?? 'Kamar Mandi Luar, AC, Full Furniture'),
            ],
            'umum_vip' => [
                'type' => 'umum_vip',
                'enabled' => true,
                'max_capacity' => 1,
                'capacity_unit' => 'keluarga',
                'gender' => 'campur',
                'facilities' => (string) ($existingRoomTypes->get('umum_vip')['facilities'] ?? 'Kamar Mandi Dalam, AC, Full Furniture'),
            ],
        ];

        foreach ($existingRoomTypes as $type => $definition) {
            if (! isset($canonicalTypes[$type])) {
                $canonicalTypes[$type] = $definition;
            }
        }

        $nakes->update([
            'gender_peruntukan' => 'campur',
            'room_types' => array_values($canonicalTypes),
        ]);

        $familyRooms = Kamar::query()
            ->whereHas('lantai', fn ($query) => $query->where('gedung_id', $nakes->id))
            ->whereIn('tipe_kamar', ['umum', 'umum_vip'])
            ->get();

        $reservations = app(RoomReservations::class);
        foreach ($familyRooms as $room) {
            $active = $room->penempatanKamar()->where('status', 'aktif')->count();
            $held = $reservations->count($room);
            $capacity = max(1, $active + $held);
            $status = $room->status === 'maintenance'
                ? 'maintenance'
                : ($active === 0 ? 'kosong' : ($active + $held >= $capacity ? 'penuh' : 'terisi_sebagian'));

            $room->update([
                'kapasitas' => $capacity,
                'status' => $status,
            ]);
        }

        $canonicalRates = [
            ['tipe_kamar' => 'premium', 'unit' => 'year', 'amount' => 3750000, 'room_amount' => 15000000, 'student_amount' => null, 'facilities' => $canonicalTypes['premium']['facilities']],
            ['tipe_kamar' => 'premium', 'unit' => 'semester', 'amount' => 1875000, 'room_amount' => 7500000, 'student_amount' => null, 'facilities' => $canonicalTypes['premium']['facilities']],
            ['tipe_kamar' => 'premium', 'unit' => 'month', 'amount' => 350000, 'room_amount' => 1250000, 'student_amount' => null, 'facilities' => $canonicalTypes['premium']['facilities']],
            ['tipe_kamar' => 'premium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 200000, 'facilities' => $canonicalTypes['premium']['facilities']],
            ['tipe_kamar' => 'medium', 'unit' => 'year', 'amount' => 3000000, 'room_amount' => 12000000, 'student_amount' => null, 'facilities' => $canonicalTypes['medium']['facilities']],
            ['tipe_kamar' => 'medium', 'unit' => 'semester', 'amount' => 1500000, 'room_amount' => 6000000, 'student_amount' => null, 'facilities' => $canonicalTypes['medium']['facilities']],
            ['tipe_kamar' => 'medium', 'unit' => 'month', 'amount' => 250000, 'room_amount' => 1000000, 'student_amount' => null, 'facilities' => $canonicalTypes['medium']['facilities']],
            ['tipe_kamar' => 'medium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 150000, 'facilities' => $canonicalTypes['medium']['facilities']],
            ['tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 250000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => $canonicalTypes['umum']['facilities']],
            ['tipe_kamar' => 'umum_vip', 'unit' => 'day', 'amount' => 300000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => $canonicalTypes['umum_vip']['facilities']],
        ];

        foreach ($canonicalRates as $rate) {
            ResidenceRate::updateOrCreate(
                [
                    'gedung_id' => $nakes->id,
                    'category' => ResidenceRate::DEFAULT_CATEGORY,
                    'tipe_kamar' => $rate['tipe_kamar'],
                    'unit' => $rate['unit'],
                ],
                $rate,
            );
        }

        if (Schema::hasTable('residence_policies')) {
            $policyService = app(ResidencePolicyService::class);

            foreach (['local_non_kipk', 'non_student', 'summer_course'] as $cat) {
                $latest = ResidencePolicy::where('category', $cat)
                    ->whereNotNull('published_at')
                    ->latest('version')
                    ->first();

                if ($latest && ! in_array($nakes->id, $latest->settings['building_ids'] ?? [], true)) {
                    $entry = $policyService->masterCatalog($cat)->firstWhere('id', $nakes->id);
                    if ($entry && $entry['issue'] === null) {
                        $settings = $latest->settings;
                        $settings['building_ids'] = [...($settings['building_ids'] ?? []), $nakes->id];
                        $latest->update(['settings' => $settings]);
                    }
                }
            }

            $policyService->syncPublishedPolicyRates();
        }
    }

    public function down(): void
    {
        // Intentionally left non-destructive to preserve active resident room capacity and published policy history.
    }
};
