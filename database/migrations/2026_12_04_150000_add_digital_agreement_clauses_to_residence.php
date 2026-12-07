<?php

use App\Services\ResidencePolicyService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('residence_registrations')) {
            Schema::table('residence_registrations', function (Blueprint $table): void {
                if (! Schema::hasColumn('residence_registrations', 'agreement_accepted_at')) {
                    $table->timestamp('agreement_accepted_at')->nullable()->after('submitted_at');
                }
                if (! Schema::hasColumn('residence_registrations', 'agreement_clauses')) {
                    $table->json('agreement_clauses')->nullable()->after('agreement_accepted_at');
                }
            });
        }

        if (Schema::hasTable('residence_policies')) {
            DB::table('residence_policies')
                ->orderBy('id')
                ->get(['id', 'category', 'settings'])
                ->each(function (object $policy): void {
                    $settings = is_string($policy->settings) ? json_decode($policy->settings, true) : null;
                    if (! is_array($settings)) {
                        return;
                    }

                    $changed = false;
                    $documents = is_array($settings['documents'] ?? null) ? $settings['documents'] : [];
                    $filteredDocs = array_values(array_filter(
                        $documents,
                        fn (mixed $kind): bool => $kind !== 'perjanjian',
                    ));
                    if ($filteredDocs !== $documents) {
                        $settings['documents'] = $filteredDocs;
                        $changed = true;
                    }

                    if (! array_key_exists('agreement_clauses', $settings)) {
                        $settings['agreement_clauses'] = ResidencePolicyService::defaultAgreementClauses((string) $policy->category);
                        $changed = true;
                    }

                    if ($changed) {
                        DB::table('residence_policies')
                            ->where('id', $policy->id)
                            ->update(['settings' => json_encode($settings)]);
                    }
                });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('residence_registrations')) {
            Schema::table('residence_registrations', function (Blueprint $table): void {
                if (Schema::hasColumn('residence_registrations', 'agreement_clauses')) {
                    $table->dropColumn('agreement_clauses');
                }
                if (Schema::hasColumn('residence_registrations', 'agreement_accepted_at')) {
                    $table->dropColumn('agreement_accepted_at');
                }
            });
        }
    }
};
