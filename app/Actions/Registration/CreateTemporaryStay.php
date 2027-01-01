<?php

namespace App\Actions\Registration;

use App\Models\Kamar;
use App\Models\MahasiswaProfil;
use App\Models\Periode;
use App\Models\ResidenceApplication;
use App\Models\ResidenceRegistration;
use App\Models\User;
use App\Services\ResidenceBuildingAccess;
use App\Services\ResidenceLifecycle;
use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflowAccess;
use App\Services\RoomReservations;
use App\Services\StudentCohort;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CreateTemporaryStay
{
    /**
     * Hunian sementara (Summer Course & non-mahasiswa) tidak punya akun aplikasi.
     * Identitas tetap disimpan sebagai User agar relasi penempatan & tagihan tetap utuh,
     * tetapi role-nya non-login sehingga tidak masuk rekap mahasiswa.
     */
    public const OCCUPANT_ROLE = 'tamu';

    /** @param array<string, mixed> $data */
    public function handle(array $data, User $officer): ResidenceRegistration
    {
        return $this->handleMultiple($data, [(string) ($data['kamar_id'] ?? '')], $officer, requireEmptyRooms: false)->firstOrFail();
    }

    /**
     * Create one or multiple temporary stay registrations (Sewa Umum / Summer Course)
     * in one atomic transaction, optionally enforcing strictly empty rooms.
     *
     * @param  array<string, mixed>  $data
     * @param  list<string>  $roomIds
     * @return Collection<int, ResidenceRegistration>
     */
    public function handleMultiple(array $data, array $roomIds, User $officer, bool $requireEmptyRooms = true): Collection
    {
        return DB::transaction(function () use ($data, $roomIds, $officer, $requireEmptyRooms): Collection {
            $roomIds = array_values(array_unique(array_filter($roomIds, fn (string $id): bool => $id !== '')));
            if ($roomIds === []) {
                throw ValidationException::withMessages(['kamar_ids' => 'Pilih minimal satu kamar terlebih dahulu.']);
            }

            $lockedRooms = Kamar::with('lantai.gedung')->whereIn('id', $roomIds)->lockForUpdate()->get()->keyBy('id');
            $isManager = ResidenceWorkflowAccess::manager($officer);
            foreach ($roomIds as $roomId) {
                $room = $lockedRooms->get($roomId);
                $canCreateForRoom = $isManager
                    || ($officer->hasRole('fasilitator')
                        && ($data['stay_kind'] ?? '') === 'non_student'
                        && $room !== null
                        && ResidenceBuildingAccess::allows($officer, $room->lantai->gedung_id));
                abort_unless($canCreateForRoom, 403);

                if ($room !== null && $requireEmptyRooms) {
                    $occupied = $room->penempatanKamar()->where('status', 'aktif')->count();
                    $held = app(RoomReservations::class)->count($room);
                    if ($occupied > 0 || $held > 0) {
                        throw ValidationException::withMessages([
                            'kamar_ids' => 'Kamar '.$room->nomor_kamar.' tidak kosong sepenuhnya. Hanya kamar yang benar-benar kosong dapat dipilih untuk Sewa Umum & Summer Course.',
                        ]);
                    }
                } elseif ($room !== null && in_array($data['stay_kind'] ?? '', ['non_student', 'summer_course'], true)) {
                    $hasRegularStudent = $room->penempatanKamar()
                        ->where('status', 'aktif')
                        ->whereHas('registration', fn ($q) => $q->where('stay_kind', 'regular'))
                        ->exists();
                    if ($hasRegularStudent) {
                        throw ValidationException::withMessages([
                            'kamar_id' => 'Kamar '.$room->nomor_kamar.' sedang dihuni mahasiswa aktif dan tidak dapat digunakan untuk Sewa Umum / Summer Course.',
                        ]);
                    }
                }
            }

            $period = Periode::where('status', 'aktif')->lockForUpdate()->first();
            if (! $period) {
                $year = (int) now()->format('Y');
                $period = Periode::firstOrCreate(
                    ['nama_periode' => $year.'/'.($year + 1)],
                    [
                        'status' => 'aktif',
                        'angkatan_maba' => $year,
                        'tanggal_mulai' => today()->toDateString(),
                        'tanggal_selesai' => today()->addYear()->toDateString(),
                    ],
                );
                if ($period->status !== 'aktif') {
                    $period->update(['status' => 'aktif']);
                }
            }
            $user = User::where('nim_nip', $data['nim_nip'])->lockForUpdate()->first();
            if ($user) {
                $isLoginable = $user->hasRole('mahasiswa') || $user->hasRole(self::OCCUPANT_ROLE);
                if (! $isLoginable || ! $user->mahasiswaProfil || $user->status !== 'aktif') {
                    throw ValidationException::withMessages(['nim_nip' => 'Identitas sudah digunakan akun yang tidak dapat didaftarkan.']);
                }
                if ((! empty($data['email']) && $user->email !== $data['email']) || $user->nama !== $data['nama'] || $user->gender !== $data['gender']) {
                    throw ValidationException::withMessages(['nim_nip' => 'Identitas sudah terdaftar. Gunakan data akun yang sesuai atau minta admin memperbaikinya.']);
                }
                $student = $user->mahasiswaProfil;
                if (($data['client_profile_category'] ?? '') === 'local_non_kipk' && (! in_array($student->prodi?->jenjang, ['S2', 'S3'], true) || $student->prodi_id !== ($data['prodi_id'] ?? null))) {
                    throw ValidationException::withMessages(['prodi_id' => 'Program studi harus sesuai profil S2/S3 yang terdaftar.']);
                }
                if ($data['stay_kind'] === 'regular' && app(ResidenceLifecycle::class)->isLocal($student)) {
                    throw ValidationException::withMessages(['nim_nip' => 'Akun lokal S1 menggunakan jalur pendaftaran mahasiswa.']);
                }
                MahasiswaProfil::whereKey($student->id)->lockForUpdate()->firstOrFail();
                if ($student->penempatanKamar()->where('status', 'aktif')->exists()
                    || $student->residenceRegistrations()->whereNull('completed_at')->whereNull('ended_at')->whereNotIn('status', ['draft', 'rejected', 'cancelled'])->exists()) {
                    throw ValidationException::withMessages(['nim_nip' => 'Penghuni masih mempunyai hunian atau pendaftaran berjalan.']);
                }
            } else {
                if (! empty($data['email']) && User::where('email', $data['email'])->exists()) {
                    throw ValidationException::withMessages(['email' => 'Email sudah digunakan oleh identitas lain.']);
                }
                $user = User::create([
                    'nama' => $data['nama'], 'nim_nip' => $data['nim_nip'], 'email' => $data['email'] ?? ('guest-'.Str::uuid().'@guest.invalid'),
                    'no_hp' => $data['no_hp'] ?? null,
                    'password' => Str::password(32), 'gender' => $data['gender'],
                    'status' => 'aktif', 'client_profile_category' => $data['client_profile_category'],
                ]);
                $user->forceFill(['email_verified_at' => now()])->save();
                $user->assignRole(($data['stay_kind'] ?? '') === 'regular' ? 'mahasiswa' : self::OCCUPANT_ROLE);
                $student = MahasiswaProfil::create([
                    'user_id' => $user->id, 'barcode_code' => 'BC-'.Str::uuid(), 'status_huni' => 'calon',
                    'prodi_id' => $data['prodi_id'] ?? null,
                    'angkatan' => preg_match('/^\d{10}$/', $data['nim_nip']) ? StudentCohort::fromNim($data['nim_nip']) : null,
                ]);
            }

            $applicationId = $data['residence_application_id'] ?? null;
            if (! $applicationId && (($data['stay_kind'] ?? '') === 'summer_course' || count($roomIds) > 1)) {
                if (($data['stay_kind'] ?? '') === 'regular') {
                    throw ValidationException::withMessages(['application' => 'Permohonan institusi atau kegiatan wajib dicatat terlebih dahulu.']);
                }
                $application = ResidenceApplication::create([
                    'number' => (($data['stay_kind'] ?? '') === 'summer_course' ? 'SC-' : 'PUB-').now()->format('Ymd').'-'.strtoupper(Str::random(5)),
                    'kind' => $data['stay_kind'],
                    'institution' => filled($data['institution'] ?? null)
                        ? trim((string) $data['institution'])
                        : (($data['stay_kind'] ?? '') === 'summer_course' ? 'Kegiatan Summer Course' : 'Perorangan / Umum'),
                    'recipient_email' => filled($data['email'] ?? null) ? strtolower(trim((string) $data['email'])) : $user->email,
                    'applicant_phone' => filled($data['no_hp'] ?? null) ? trim((string) $data['no_hp']) : null,
                    'booking_token' => Str::random(40),
                    'letter_path' => '',
                    'starts_at' => $data['starts_at'],
                    'ends_at' => $data['ends_at'],
                    'funding' => $data['funding'] ?? 'personal',
                    'approved_at' => now(),
                    'approved_by' => $officer->id,
                    'created_by' => $officer->id,
                ]);
                $applicationId = $application->id;
            } elseif ($data['stay_kind'] !== 'non_student' && ! $applicationId) {
                throw ValidationException::withMessages(['application' => 'Permohonan institusi atau kegiatan wajib dicatat terlebih dahulu.']);
            }

            $policy = app(ResidencePolicyService::class)->current($data['stay_kind'] === 'regular' ? 'international' : $data['stay_kind']);
            $funding = array_key_exists('funding', $data)
                ? (string) $data['funding']
                : (($data['stay_kind'] ?? '') === 'summer_course' && ! empty($data['residence_application_id']) ? 'sponsor' : 'personal');

            $created = collect();
            foreach ($roomIds as $roomId) {
                $registration = ResidenceRegistration::create([
                    'workflow_version' => 2, 'residence_policy_id' => $policy->id, 'allocation_status' => 'waiting',
                    'residence_application_id' => $applicationId,
                    'student_profile_id' => $student->id, 'periode_id' => $period->id,
                    'stay_kind' => $data['stay_kind'], 'status' => 'accepted', 'is_kipk' => false,
                    'guest_count' => max(1, (int) ($data['guest_count'] ?? 1)),
                    'submitted_at' => now(), 'reviewed_at' => now(), 'reviewed_by' => $officer->id,
                    'starts_at' => $data['starts_at'], 'ends_at' => $data['ends_at'],
                    'sponsor_limit' => $data['sponsor_limit'] ?? null,
                    'rate_unit' => $data['rate_unit'] ?? 'day',
                    'funding' => $funding,
                    'sponsor_name' => $data['sponsor_name'] ?? ($funding === 'sponsor' ? ($data['institution'] ?? null) : null),
                    'sponsor_approved_at' => $funding === 'sponsor' ? now() : null,
                    'notes' => $data['notes'] ?? null,
                ]);
                $registration->roomPreferences()->create(['kamar_id' => $roomId, 'priority' => 1]);
                app(AllocateResidenceRoom::class)->handle($registration, $roomId);
                $registration->statusHistories()->create(['to_status' => 'accepted', 'changed_by' => $officer->id]);
                $created->push($registration);
            }

            return $created;
        });
    }
}
