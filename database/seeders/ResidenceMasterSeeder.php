<?php

namespace Database\Seeders;

use App\Services\Residence2026StudentImport;
use App\Services\ResidenceMasterImport;
use App\Services\ResidencePolicyService;
use Illuminate\Database\Seeder;

class ResidenceMasterSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $import = app(ResidenceMasterImport::class);
        $data = $import->read(base_path('Data Asrama.xlsx'));
        $import->apply($import->withCheckinOccupancy($data['buildings'], app(Residence2026StudentImport::class)->read()));
        app(ResidencePolicyService::class)->syncPublishedPolicyRates();
        $this->call(ResidencePhotoSeeder::class);
        foreach ($data['warnings'] as $warning) {
            $this->command?->warn($warning);
        }
    }
}
