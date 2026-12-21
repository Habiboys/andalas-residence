<?php

namespace App\Http\Requests\Settings;

use App\Concerns\ProfileValidationRules;
use App\Enums\ClientProfileCategory;
use App\Models\Prodi;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ProfileUpdateRequest extends FormRequest
{
    use ProfileValidationRules;

    protected function prepareForValidation(): void
    {
        $user = $this->user();
        if (! $user) {
            return;
        }

        if (! $user->hasPendingNim() && $this->has('nim_nip')) {
            $submittedNim = trim((string) ($this->input('nim_nip') ?? ''));
            $currentNim = trim((string) ($user->nim_nip ?? ''));
            if ($submittedNim === $currentNim || $submittedNim === '') {
                $this->request->remove('nim_nip');
                $this->query->remove('nim_nip');
                if ($this->isJson()) {
                    $this->json()->remove('nim_nip');
                }
                $this->offsetUnset('nim_nip');
            }
        }
        if ($this->filled('nik')) {
            $this->merge(['nik' => trim((string) $this->input('nik'))]);
        }
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $user = $this->user();
        $student = $user->mahasiswaProfil;
        $selectedProdiJenjang = $this->filled('prodi_id')
            ? Prodi::whereKey($this->input('prodi_id'))->value('jenjang')
            : $student?->prodi?->jenjang;
        $isInterOrPostgrad = in_array($user->client_profile_category, [
            ClientProfileCategory::InternationalStudent,
            ClientProfileCategory::InternationalFreeFacility,
        ], true)
            || in_array($selectedProdiJenjang, ['S2', 'S3'], true)
            || filter_var($this->input('is_international', $student?->is_international ?? false), FILTER_VALIDATE_BOOLEAN);

        return [
            ...$this->profileRules($user->id),
            'nim_nip' => $user->hasPendingNim()
                ? ['nullable', 'string', 'max:50', Rule::unique('users', 'nim_nip')->ignore($user->id)]
                : ['prohibited'],
            'no_hp' => ['nullable', 'string', 'max:20', 'regex:/^\+?[0-9][0-9 ()-]{6,18}[0-9]$/D'],
            'no_hp_orang_tua' => ['nullable', 'string', 'max:20', 'regex:/^\+?[0-9][0-9 ()-]{6,18}[0-9]$/D'],
            'gender' => ['nullable', Rule::in(['laki_laki', 'perempuan'])],
            'agama' => ['nullable', 'string', 'max:100'],
            'agama_lainnya' => [Rule::requiredIf($this->input('agama') === 'lainnya'), 'nullable', 'string', 'max:100'],
            'email_pribadi' => [
                'nullable',
                'string',
                'email',
                'max:255',
                Rule::unique('mahasiswa_profil', 'email_pribadi')->ignore($student?->id),
                Rule::unique('users', 'email')->ignore($user->id),
            ],
            'nik' => [
                ...($isInterOrPostgrad
                    ? ['nullable', 'string', 'min:5', 'max:50']
                    : ['nullable', 'digits:16']),
                Rule::unique('mahasiswa_profil', 'nik')->ignore($student?->id),
            ],
            'prodi_id' => ['nullable', 'uuid', 'exists:prodi,id'],
            'is_external_campus' => ['sometimes', 'boolean'],
            'is_international' => ['sometimes', 'boolean'],
            'external_campus_name' => ['nullable', 'string', 'max:150'],
            'external_program_name' => ['nullable', 'string', 'max:150'],
            'angkatan' => ['nullable', 'integer', 'min:2000', 'max:'.now()->year],
            'unit_kerja' => ['nullable', 'string', 'max:150'],
            'city_id' => ['nullable', 'uuid', 'exists:cities,id'],
            'origin_country' => ['nullable', 'string', 'max:100'],
            'origin_city' => ['nullable', 'string', 'max:120'],
            'alamat' => ['nullable', 'string', 'max:500'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'nik.unique' => 'NIK / Nomor Paspor ini sudah terdaftar pada akun lain. Periksa kembali nomor identitas Anda.',
            'email_pribadi.unique' => 'Email pribadi ini sudah terdaftar pada akun lain.',
            'nim_nip.unique' => 'NIM / NIP ini sudah terdaftar pada akun lain.',
        ];
    }
}
