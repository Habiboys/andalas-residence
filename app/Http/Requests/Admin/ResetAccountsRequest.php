<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ResetAccountsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return ! app()->isProduction() && ($this->user()?->hasRole('superadmin') ?? false);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $scope = (string) $this->input('scope');
        $expectedPhrase = $scope === 'all_residents' ? 'RESET SEMUA' : 'RESET';

        return [
            'scope' => ['required', Rule::in(['selected', 'uat', 'all_residents'])],
            'user_ids' => [Rule::requiredIf($scope === 'selected'), 'array'],
            'user_ids.*' => ['required', 'uuid'],
            'delete_accounts' => ['sometimes', 'boolean'],
            'clear_attendance_sessions' => ['sometimes', 'boolean'],
            'reseed' => ['nullable', Rule::in(['none', 'registration', 'full'])],
            'confirmation' => ['required', 'string', Rule::in([$expectedPhrase])],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        $expectedPhrase = $this->input('scope') === 'all_residents' ? 'RESET SEMUA' : 'RESET';

        return [
            'user_ids.required' => 'Pilih minimal satu akun penghuni yang akan di-reset.',
            'confirmation.in' => "Ketik persis \"{$expectedPhrase}\" untuk mengonfirmasi reset.",
            'confirmation.required' => "Ketik persis \"{$expectedPhrase}\" untuk mengonfirmasi reset.",
        ];
    }
}
