<?php

namespace App\Http\Requests;

use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflowAccess;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class PublishResidencePolicyRequest extends FormRequest
{
    public function authorize(): bool
    {
        return ResidenceWorkflowAccess::manager($this->user());
    }

    protected function prepareForValidation(): void
    {
        $category = (string) $this->input('category');
        if (! $this->has('settings') && $this->has('open')) {
            $defaultDocs = match (true) {
                ResidencePolicyService::isDocumentExemptCategory($category) => [],
                default => ['ktp'],
            };
            $defaultAlwaysOpen = ResidencePolicyService::isAlwaysOpenCategory($category);
            $this->merge([
                'settings' => [
                    'open' => $defaultAlwaysOpen ? true : $this->boolean('open'),
                    'always_open' => $defaultAlwaysOpen,
                    'documents' => $defaultDocs,
                    'agreement_clauses' => ResidencePolicyService::defaultAgreementClauses($category),
                    'month_days' => 30,
                    'day_basis' => 'nights',
                    'monthly_allowed' => true,
                    'registration_deadline' => null,
                    'whatsapp_group_url' => null,
                ],
            ]);

            return;
        }

        if (is_array($this->input('settings'))) {
            $settings = $this->input('settings');
            if (array_key_exists('whatsapp_group_url', $settings)) {
                $rawUrl = is_string($settings['whatsapp_group_url'])
                    ? trim($settings['whatsapp_group_url'])
                    : '';
                $settings['whatsapp_group_url'] = $rawUrl !== '' ? $rawUrl : null;
            }
            $effectiveAlwaysOpen = ResidencePolicyService::isAlwaysOpenCategory($category)
                || filter_var($settings['always_open'] ?? false, FILTER_VALIDATE_BOOLEAN);
            if ($effectiveAlwaysOpen) {
                $settings['always_open'] = true;
                $settings['open'] = true;
                $settings['registration_deadline'] = null;
            } elseif (array_key_exists('always_open', $settings)) {
                $settings['always_open'] = false;
            }
            if (ResidencePolicyService::isDocumentExemptCategory($category)) {
                $settings['documents'] = [];
            } elseif (isset($settings['documents']) && is_array($settings['documents'])) {
                $settings['documents'] = array_values(array_filter(
                    $settings['documents'],
                    fn (mixed $kind): bool => is_string($kind) && trim($kind) !== '' && $kind !== 'perjanjian',
                ));
            }
            if (isset($settings['agreement_clauses']) && is_array($settings['agreement_clauses'])) {
                $settings['agreement_clauses'] = array_values(array_filter(
                    array_map(fn (mixed $clause): string => trim((string) $clause), $settings['agreement_clauses']),
                    fn (string $clause): bool => $clause !== '',
                ));
            }
            $this->merge(['settings' => $settings]);
        }
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'category' => ['required', Rule::in(ResidencePolicyService::CATEGORIES)],
            'settings' => ['required', 'array:open,always_open,documents,agreement_clauses,building_ids,month_days,day_basis,monthly_allowed,registration_deadline,whatsapp_group_url'],
            'settings.open' => ['required', 'boolean'],
            'settings.always_open' => ['sometimes', 'boolean'],
            'settings.documents' => ['present', 'array'],
            'settings.documents.*' => ['required', 'string', 'regex:/^[a-z0-9_]{1,80}$/', 'distinct'],
            'settings.agreement_clauses' => ['sometimes', 'array'],
            'settings.agreement_clauses.*' => ['required', 'string', 'max:500'],
            'settings.building_ids' => ['sometimes', 'array', 'min:1'],
            'settings.building_ids.*' => ['required', 'uuid', 'exists:gedung,id', 'distinct'],
            'settings.month_days' => ['required', 'integer', 'min:1', 'max:31'],
            'settings.day_basis' => ['required', 'in:nights,inclusive_days'],
            'settings.monthly_allowed' => ['required', 'boolean'],
            'settings.registration_deadline' => ['nullable', 'date'],
            'settings.whatsapp_group_url' => ['nullable', 'url', 'max:500'],
        ];
    }

    /** @return list<\Closure> */
    public function after(): array
    {
        return [function ($validator): void {
            $category = (string) $this->input('category');
            $effectiveAlwaysOpen = ResidencePolicyService::isAlwaysOpenCategory($category)
                || $this->boolean('settings.always_open');
            if ($validator->errors()->isEmpty()
                && $category === 'local_kipk'
                && $this->has('settings.agreement_clauses')
                && (array) $this->input('settings.agreement_clauses', []) === []) {
                $validator->errors()->add('settings.agreement_clauses', 'KIP-K wajib memiliki minimal satu butir pernyataan perjanjian.');
            }
            $deadline = $this->input('settings.registration_deadline');
            if ($validator->errors()->isEmpty() && ! $effectiveAlwaysOpen && $this->boolean('settings.open') && ! empty($deadline)
                && app(ResidencePolicyService::class)->parseDeadline((string) $deadline)?->isPast()) {
                $validator->errors()->add('settings.registration_deadline', 'Batas waktu pendaftaran jalur ini harus di masa mendatang.');
            }
        }];
    }
}
