<?php

namespace App\Http\Controllers\Settings;

use App\Enums\ClientProfileCategory;
use App\Http\Controllers\Controller;
use App\Http\Controllers\RolePageController;
use App\Http\Requests\Settings\ProfileUpdateRequest;
use App\Models\City;
use App\Models\Departemen;
use App\Models\Faculty;
use App\Models\MahasiswaProfil;
use App\Models\Prodi;
use App\Models\Province;
use App\Services\AuditLogService;
use App\Services\ResidenceLifecycle;
use App\Services\StudentCohort;
use App\Services\UserProfileSummary;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class ProfileController extends Controller
{
    /**
     * Show the user's profile settings page.
     */
    public function edit(Request $request): Response
    {
        $user = $request->user()->load('mahasiswaProfil.prodi.departemen.faculty', 'mahasiswaProfil.city.province');
        $student = $user->mahasiswaProfil;

        return Inertia::render('settings/profile', [
            'profileSummary' => app(UserProfileSummary::class)->forUser($user),
            'mustVerifyEmail' => $user instanceof MustVerifyEmail,
            'status' => $request->session()->get('status'),
            'role' => $user->roles->first()?->name ?? 'mahasiswa',
            'page' => 'settings-profile',
            'initialUser' => app(RolePageController::class)->userPayload($request),
            'hasStudentProfile' => $student !== null,
            'academicLocked' => $student ? $this->hasLockedAcademicProfile($student) : false,
            'canEditNim' => $user->hasPendingNim(),
            'editableProfile' => [
                'name' => $user->nama,
                'nim_nip' => $user->hasPendingNim() ? '' : $user->nim_nip,
                'email' => $user->email,
                'no_hp' => $user->no_hp ?? '',
                'gender' => $user->gender ?? '',
                ...($student ? [
                    'email_pribadi' => $student->email_pribadi ?? '',
                    'no_hp_orang_tua' => $student->no_hp_orang_tua ?? '',
                    'agama' => $student->agama ?: 'islam',
                    'nik' => $student->nik ?? '',
                    'is_external_campus' => (bool) $student->is_external_campus,
                    'is_international' => (bool) $student->is_international,
                    'is_inter_or_postgrad' => $student->isInternationalOrPostgrad(),
                    'external_campus_name' => $student->external_campus_name ?? '',
                    'external_program_name' => $student->external_program_name ?? '',
                    'angkatan' => $student->angkatan ? (string) $student->angkatan : '',
                    'unit_kerja' => $student->unit_kerja ?? '',
                    'is_asn' => $user->client_profile_category === ClientProfileCategory::Asn,
                    'faculty_id' => $student->prodi?->departemen?->faculty_id ?? '',
                    'departemen_id' => $student->prodi?->departemen_id ?? '',
                    'prodi_id' => $student->prodi_id ?? '',
                    'province_id' => $student->city?->province_id ?? '',
                    'city_id' => $student->city_id ?? '',
                    'origin_country' => $student->origin_country ?? '',
                    'origin_city' => $student->origin_city ?? '',
                    'alamat' => $student->alamat ?? '',
                ] : []),
            ],
            'academicOptions' => $student ? [
                'fakultas' => Faculty::orderBy('name')->get(['id', 'name']),
                'departemen' => Departemen::orderBy('name')->get(['id', 'name', 'faculty_id']),
                'prodi' => Prodi::orderBy('name')->get(['id', 'name', 'jenjang', 'departemen_id']),
            ] : null,
            'locationOptions' => $student ? [
                'provinces' => Province::orderBy('name')->get(['id', 'name']),
                'cities' => City::orderBy('name')->get(['id', 'name', 'province_id']),
            ] : null,
        ]);
    }

    /**
     * Update the user's profile information.
     */
    public function update(ProfileUpdateRequest $request): RedirectResponse
    {
        $validated = $request->validated();

        DB::transaction(function () use ($request, $validated): void {
            $user = $request->user();
            $student = $user->mahasiswaProfil()->lockForUpdate()->first();
            $academicLocked = $student ? $this->hasLockedAcademicProfile($student) : false;

            if ($academicLocked && $student) {
                $lockErrors = [];
                if (array_key_exists('gender', $validated) && $validated['gender'] !== null && $validated['gender'] !== $user->gender) {
                    $lockErrors['gender'] = 'Jenis kelamin tidak dapat diubah selama pendaftaran atau hunian aktif berjalan.';
                }
                if (array_key_exists('prodi_id', $validated) && $validated['prodi_id'] !== null && $validated['prodi_id'] !== $student->prodi_id) {
                    $lockErrors['prodi_id'] = 'Program studi tidak dapat diubah selama pendaftaran atau hunian aktif berjalan.';
                }
                if ($lockErrors !== []) {
                    throw ValidationException::withMessages($lockErrors);
                }
            }

            $userUpdates = [
                'nama' => $validated['name'],
                'email' => $validated['email'],
            ];
            if ($user->hasPendingNim() && filled($validated['nim_nip'] ?? null)) {
                $newNim = trim((string) $validated['nim_nip']);
                $userUpdates['nim_nip'] = $newNim;
                if ($student && ! $student->is_external_campus) {
                    $cohort = StudentCohort::fromNim($newNim);
                    $student->update(['angkatan' => $cohort]);
                    $student->refresh();
                }
            }
            if (array_key_exists('no_hp', $validated)) {
                $userUpdates['no_hp'] = $validated['no_hp'];
            }
            if (! $academicLocked && array_key_exists('gender', $validated) && $validated['gender'] !== null) {
                $userUpdates['gender'] = $validated['gender'];
            }

            if ($student) {
                $isAsn = $user->client_profile_category === ClientProfileCategory::Asn;
                $studentUpdates = Arr::only($validated, array_filter([
                    'email_pribadi',
                    $isAsn ? null : 'no_hp_orang_tua',
                    'nik',
                    'city_id',
                    'origin_country',
                    'origin_city',
                    'alamat',
                    $isAsn ? 'unit_kerja' : null,
                    $academicLocked ? null : 'prodi_id',
                    $academicLocked || $isAsn ? null : 'is_external_campus',
                    $academicLocked || $isAsn ? null : 'is_international',
                    $academicLocked || $isAsn ? null : 'external_campus_name',
                    $academicLocked || $isAsn ? null : 'external_program_name',
                    $academicLocked || $isAsn ? null : 'angkatan',
                ]));

                if (array_key_exists('agama', $validated) && filled($validated['agama'])) {
                    $studentUpdates['agama'] = MahasiswaProfil::normalizeReligion($validated['agama'], $validated['agama_lainnya'] ?? null);
                }

                if (array_key_exists('is_international', $studentUpdates) && (bool) $studentUpdates['is_international']) {
                    $studentUpdates['city_id'] = null;
                } elseif (array_key_exists('is_international', $studentUpdates) && ! (bool) $studentUpdates['is_international']) {
                    $studentUpdates['origin_country'] = null;
                    $studentUpdates['origin_city'] = null;
                }

                if (array_key_exists('is_external_campus', $studentUpdates) && (bool) $studentUpdates['is_external_campus']) {
                    $studentUpdates['prodi_id'] = null;
                } elseif (array_key_exists('is_external_campus', $studentUpdates) && ! (bool) $studentUpdates['is_external_campus']) {
                    $studentUpdates['external_campus_name'] = null;
                    $studentUpdates['external_program_name'] = null;
                }

                if (array_key_exists('email_pribadi', $studentUpdates)) {
                    $normalizedPersonal = is_string($studentUpdates['email_pribadi'])
                        ? strtolower(trim($studentUpdates['email_pribadi']))
                        : '';
                    $studentUpdates['email_pribadi'] = $normalizedPersonal !== '' ? $normalizedPersonal : null;
                }

                if ($studentUpdates !== []) {
                    $student->update($studentUpdates);
                    $student->refresh();
                }

                $effectiveNim = $userUpdates['nim_nip'] ?? $user->nim_nip;
                $effectiveProdiId = $student->prodi_id;
                if (! $academicLocked && ! $isAsn && ! $student->is_external_campus && ! str_starts_with((string) $effectiveNim, $user::PENDING_NIM_PREFIX) && filled($effectiveProdiId)
                    && in_array($user->client_profile_category, [ClientProfileCategory::Student, ClientProfileCategory::LocalKipk, ClientProfileCategory::LocalNonKipk], true)) {
                    $userUpdates['client_profile_category'] = app(ResidenceLifecycle::class)->resolveLocalCategory(
                        $effectiveNim,
                        $effectiveProdiId,
                        $student->angkatan !== null ? (int) $student->angkatan : null,
                    );
                }
            }

            $user->fill($userUpdates);
            $emailChanged = $user->isDirty('email');

            if ($emailChanged) {
                $user->email_verified_at = null;
            }

            $user->save();

            if ($emailChanged) {
                $user->sendEmailVerificationNotification();
            }

            AuditLogService::log($user, 'profile_updated', $student ?? $user, null, Arr::except($validated, ['nik', 'alamat', 'no_hp', 'email_pribadi']));
        });

        Inertia::flash('toast', ['type' => 'success', 'message' => __('Profile updated.')]);

        return to_route('profile.edit');
    }

    private function hasLockedAcademicProfile(MahasiswaProfil $student): bool
    {
        return $student->residenceRegistrations()->whereNull('completed_at')->whereNotIn('status', ['draft', 'rejected', 'cancelled'])->exists()
            || $student->penempatanKamar()->where('status', 'aktif')->exists();
    }
}
