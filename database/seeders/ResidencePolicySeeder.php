<?php

namespace Database\Seeders;

use App\Models\Gedung;
use App\Models\ResidencePolicy;
use App\Services\ResidencePolicyService;
use Illuminate\Database\Seeder;

class ResidencePolicySeeder extends Seeder
{
    public function run(): void
    {
        $defaults = [
            'local_kipk' => ['A', 'D', 'G'],
            'local_non_kipk' => ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
            'international' => ['B', 'F', 'H'],
            'summer_course' => ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'Nakes'],
            'non_student' => ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'Nakes'],
            'asn' => ['ASN'],
        ];
        $service = app(ResidencePolicyService::class);
        foreach (ResidencePolicyService::CATEGORIES as $category) {
            $alwaysOpen = ResidencePolicyService::isAlwaysOpenCategory($category);
            $docExempt = ResidencePolicyService::isDocumentExemptCategory($category);
            $buildingIds = Gedung::whereIn('kode_gedung', $defaults[$category])->orderBy('kode_gedung')->pluck('id')->all();
            $rates = [];
            if ($alwaysOpen) {
                $ready = $service->masterCatalog($category)->whereNull('issue')->values();
                if ($ready->isNotEmpty()) {
                    $buildingIds = $ready->pluck('id')->all();
                    foreach ($ready as $building) {
                        foreach ($building['rates'] as $rate) {
                            unset($rate['type_name']);
                            $rates[] = $rate;
                        }
                    }
                }
            }
            ResidencePolicy::firstOrCreate(['category' => $category, 'version' => 1], [
                'published_at' => $alwaysOpen && $rates !== [] ? now() : null,
                'settings' => [
                    'open' => $alwaysOpen && $rates !== [],
                    'documents' => $docExempt ? [] : ['perjanjian'],
                    'building_ids' => $buildingIds,
                    'rates' => $rates,
                    'month_days' => 30,
                    'day_basis' => 'nights',
                    'monthly_allowed' => $category === 'asn' || $category === 'international',
                    'registration_deadline' => null,
                ],
            ]);
        }
    }
}
