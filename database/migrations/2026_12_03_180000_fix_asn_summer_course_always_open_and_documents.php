<?php

use App\Models\Gedung;
use App\Models\ResidencePolicy;
use App\Services\ResidencePolicyService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('gedung')) {
            Gedung::query()->get()->each(function (Gedung $building): void {
                if (strtoupper(trim((string) $building->kode_gedung)) !== 'ASN') {
                    return;
                }
                $categories = is_array($building->allowed_categories) ? $building->allowed_categories : [];
                if (! in_array('asn', $categories, true)) {
                    $categories[] = 'asn';
                    $building->update(['allowed_categories' => array_values(array_unique($categories))]);
                }
            });
        }

        if (! app()->runningUnitTests() && Schema::hasTable('residence_policies')) {
            $service = app(ResidencePolicyService::class);

            foreach (ResidencePolicyService::ALWAYS_OPEN_CATEGORIES as $category) {
                $latest = ResidencePolicy::where('category', $category)
                    ->whereNotNull('published_at')
                    ->latest('version')
                    ->first();

                $ready = $service->masterCatalog($category)->whereNull('issue')->values();
                if ($ready->isEmpty()) {
                    continue;
                }

                $buildingIds = $ready->pluck('id')->all();
                $rates = [];
                foreach ($ready as $building) {
                    foreach ($building['rates'] as $rate) {
                        unset($rate['type_name']);
                        $rates[] = $rate;
                    }
                }

                $settings = [
                    'open' => true,
                    'documents' => ResidencePolicyService::isDocumentExemptCategory($category)
                        ? []
                        : ($latest?->settings['documents'] ?? ['perjanjian']),
                    'building_ids' => $buildingIds,
                    'rates' => $rates,
                    'month_days' => (int) ($latest?->settings['month_days'] ?? 30),
                    'day_basis' => (string) ($latest?->settings['day_basis'] ?? 'nights'),
                    'monthly_allowed' => (bool) ($latest?->settings['monthly_allowed'] ?? ($category !== 'summer_course')),
                    'registration_deadline' => null,
                ];

                if ($latest !== null) {
                    $latest->update(['settings' => $settings]);
                } else {
                    $version = (int) ResidencePolicy::where('category', $category)->max('version') + 1;
                    ResidencePolicy::create([
                        'category' => $category,
                        'version' => $version,
                        'settings' => $settings,
                        'published_at' => now(),
                    ]);
                }
            }

            $service->syncPublishedPolicyRates();
        }
    }

    public function down(): void
    {
        // Non-destructive operational backfill migration.
    }
};
