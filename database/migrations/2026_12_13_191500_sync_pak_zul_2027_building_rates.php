<?php

use Database\Seeders\Residence2027PricingSeeder;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        app(Residence2027PricingSeeder::class)->run();
    }

    public function down(): void
    {
        // Intentionally left non-destructive to preserve published pricing history.
    }
};
