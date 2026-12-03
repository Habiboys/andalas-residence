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
                $category === 'local_kipk' => ['ktp', 'perjanjian'],
                default => ['ktp'],
            };
            $this->merge([
                'settings' => [
                    'open' => ResidencePolicyService::isAlwaysOpenCategory($category) ? true : $this->boolean('open'),
                    'documents' => $defaultDocs,
                    'month_days' => 30,
                    'day_basis' => 'nights',
                    'monthly_allowed' => true,
                    'registration_deadline' => null,
                ],
            ]);

            return;
        }

        if (is_array($this->input('settings'))) {
            $settings = $this->input('settings');
            if (ResidencePolicyService::isAlwaysOpenCategory($category)) {
                $settings['registration_deadline'] = null;
            }
            if (ResidencePolicyService::isDocumentExemptCategory($category)) {
                $settings['documents'] = [];
            }
            $this->merge(['settings' => $settings]);
        }
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $category = (string) $this->input('category');
        $docExempt = ResidencePolicyService::isDocumentExemptCategory($category);

        return [
            'category' => ['required', Rule::in(ResidencePolicyService::CATEGORIES)],
            'settings' => ['required', 'array:open,documents,building_ids,month_days,day_basis,monthly_allowed,registration_deadline'],
            'settings.open' => ['required', 'boolean'],
            'settings.documents' => $docExempt ? ['present', 'array'] : ['required', 'array', 'min:1'],
            'settings.documents.*' => ['required', 'string', 'regex:/^[a-z0-9_]{1,80}$/', 'distinct'],
            'settings.building_ids' => ['sometimes', 'array', 'min:1'],
            'settings.building_ids.*' => ['required', 'uuid', 'exists:gedung,id', 'distinct'],
            'settings.month_days' => ['required', 'integer', 'min:1', 'max:31'],
            'settings.day_basis' => ['required', 'in:nights,inclusive_days'],
            'settings.monthly_allowed' => ['required', 'boolean'],
            'settings.registration_deadline' => ['nullable', 'date'],
        ];
    }

    /** @return list<\Closure> */
    public function after(): array
    {
        return [function ($validator): void {
            $category = (string) $this->input('category');
            if ($validator->errors()->isEmpty() && $category === 'local_kipk'
                && ! in_array('perjanjian', (array) $this->input('settings.documents', []), true)) {
                $validator->errors()->add('settings.documents', 'KIP-K wajib memiliki dokumen perjanjian pembayaran setelah pencairan.');
            }
            $deadline = $this->input('settings.registration_deadline');
            if ($validator->errors()->isEmpty() && ! ResidencePolicyService::isAlwaysOpenCategory($category) && $this->boolean('settings.open') && ! empty($deadline)
                && app(ResidencePolicyService::class)->parseDeadline((string) $deadline)?->isPast()) {
                $validator->errors()->add('settings.registration_deadline', 'Batas waktu pendaftaran jalur ini harus di masa mendatang.');
            }
        }];
    }
}
