<?php

namespace App\Actions\Registration;

use App\Enums\ClientProfileCategory;
use App\Models\Kamar;
use App\Models\MahasiswaProfil;
use App\Models\Periode;
use App\Models\ResidenceRegistration;
use App\Services\ResidenceLifecycle;
use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflow;
use App\Services\RoomInvitationService;
use App\Services\RoomReservations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class SubmitResidenceRegistration
{
    /** @param array<string, mixed> $data */
    public function handle(MahasiswaProfil $student, array $data): ResidenceRegistration
    {
        return DB::transaction(function () use ($student, $data): ResidenceRegistration {
            $student = MahasiswaProfil::whereKey($student->id)->lockForUpdate()->firstOrFail();
            if ($student->user->status !== 'aktif' && $student->user->inactive_reason !== 'letter_issued') {
                throw ValidationException::withMessages(['periode_id' => 'Akun tidak aktif.']);
            }
            app(ResidencePolicyService::class)->assertProfile($student);
            $life = app(ResidenceLifecycle::class);
            $isAsn = $student->user->client_profile_category === ClientProfileCategory::Asn;
            $isInternationalOrPostgrad = ! $isAsn && ! $life->isLocal($student);
            if ($isInternationalOrPostgrad && ($data['funding'] ?? 'personal') === 'sponsor') {
                throw ValidationException::withMessages(['periode_id' => 'Permohonan internasional/S2/S3 bersponsor dicatat melalui pengelola.']);
            }
            app(RoomReservations::class)->expire();
            $period = Periode::query()
                ->whereKey($data['periode_id'])
                ->where(function ($query): void {
                    $query->where('status', 'aktif')
                        ->orWhereNotNull('registration_opened_at');
                })
                ->firstOrFail();
            $hasActivePlacement = $student->penempatanKamar()->where('status', 'aktif')->exists();
            $hasPendingRegistration = $student->residenceRegistrations()->whereNull('completed_at')->whereNull('ended_at')->whereNotIn('status', ['draft', 'rejected', 'cancelled'])->exists();
            $canContinue = $hasActivePlacement && ! $hasPendingRegistration && $life->canContinueToNewPeriod($student, $period);
            if ($hasPendingRegistration || ($hasActivePlacement && ! $canContinue)) {
                throw ValidationException::withMessages(['periode_id' => 'Selesaikan hunian atau pendaftaran yang sedang berjalan.']);
            }
            $kipk = ! $isAsn && ! $isInternationalOrPostgrad && $life->isKipk($student, $period);
            $policyCategory = $isAsn ? 'asn' : ($isInternationalOrPostgrad ? 'international' : ($kipk ? 'local_kipk' : 'local_non_kipk'));
            $policy = app(ResidencePolicyService::class)->current($policyCategory);
            $deadline = app(ResidencePolicyService::class)->registrationDeadline($policy);
            $unit = $kipk ? 'year' : ($data['rate_unit'] ?? 'year');
            $unit = $unit === 'period' ? 'year' : $unit;

            $monthDays = max(1, (int) ($policy->settings['month_days'] ?? 30));
            $periodStart = Carbon::parse($period->tanggal_mulai)->startOfDay();
            $periodEnd = Carbon::parse($period->tanggal_selesai)->startOfDay();
            $startsAt = ! empty($data['starts_at'])
                ? Carbon::parse((string) $data['starts_at'])->startOfDay()
                : ($unit === 'month' ? today()->max($periodStart)->min($periodEnd) : $periodStart);
            $defaultEnd = match ($unit) {
                'semester' => $startsAt->copy()->addMonths(6)->min($periodEnd),
                'month' => $startsAt->copy()->addDays($monthDays)->min($periodEnd),
                default => $periodEnd,
            };
            $endsAt = ! empty($data['ends_at']) ? Carbon::parse((string) $data['ends_at'])->startOfDay() : $defaultEnd;
            if ($startsAt->lt($periodStart) || $endsAt->gt($periodEnd) || $endsAt->lt($startsAt)) {
                throw ValidationException::withMessages(['ends_at' => 'Masa hunian harus berada dalam rentang periode pendaftaran.']);
            }

            $isMaba = ! $isInternationalOrPostgrad && $life->isMaba($student, $period);
            $isSeniorMonthlyEligible = $life->isSeniorOverFiveYears($student, $period);
            if ($unit === 'semester' && ! $isAsn && ! $isInternationalOrPostgrad && $isMaba) {
                throw ValidationException::withMessages(['rate_unit' => 'Skema per 6 bulan hanya tersedia untuk mahasiswa hunian (non-maba).']);
            }
            if ($unit === 'month' && ! $isAsn && ! $isInternationalOrPostgrad && ! $isSeniorMonthlyEligible && ($isMaba || ! ($policy->settings['monthly_allowed'] ?? false))) {
                throw ValidationException::withMessages(['rate_unit' => 'Skema bulanan hanya tersedia untuk mahasiswa semester 9 ke atas (tahun studi > 4) atau non-maba yang diizinkan kebijakan pengelola.']);
            }
            if (($data['funding'] ?? 'personal') !== 'personal') {
                throw ValidationException::withMessages(['funding' => 'Pendaftaran jalur ini memiliki kewajiban pembayaran pribadi.']);
            }
            if (! $isAsn && ! $isInternationalOrPostgrad) {
                $student->user->update(['client_profile_category' => $kipk ? 'local_kipk' : 'local_non_kipk']);
            }
            $reservationHours = max(1, (int) ($policy->settings['reservation_hours'] ?? $period->reservation_hours ?? 168));
            if ($unit === 'day') {
                $tz = config('residence.timezone', 'Asia/Jakarta');
                $appTz = config('app.timezone', 'UTC');
                $hMinusOne = Carbon::parse($startsAt->toDateString().' 23:59:59', $tz)->subDay()->timezone($appTz);
                $expiresAt = $hMinusOne->isFuture()
                    ? $hMinusOne
                    : Carbon::parse($startsAt->toDateString().' 23:59:59', $tz)->timezone($appTz)->max(now()->addHours(2));
            } else {
                $expiresAt = $deadline ?? now()->addHours($reservationHours);
            }

            $billingBasis = ($kipk || $isAsn) ? 'person' : ($data['billing_basis'] ?? 'person');
            $inviteeNims = array_values(array_filter(array_map(
                fn (mixed $nim): string => trim((string) $nim),
                is_array($data['invitee_nims'] ?? null) ? $data['invitee_nims'] : [],
            ), fn (string $nim): bool => $nim !== ''));

            if ($billingBasis === 'group' && $inviteeNims === []) {
                throw ValidationException::withMessages(['invitee_nims' => 'Kategori Per Grup wajib mengundang minimal 1 teman sekamar.']);
            }

            $agreementClauses = ResidencePolicyService::agreementClausesFor($policy, $policyCategory);
            if (array_key_exists('agreement_accepted', $data) && ! (bool) $data['agreement_accepted'] && $agreementClauses !== []) {
                throw ValidationException::withMessages(['agreement_accepted' => 'Anda wajib menyetujui seluruh butir pernyataan perjanjian penghuni.']);
            }
            $agreementAccepted = (bool) ($data['agreement_accepted'] ?? false);

            $checkinClassification = (! $isAsn && ! $isInternationalOrPostgrad && $life->isBinaanForPeriod($student, $period))
                ? 'binaan'
                : 'hunian';

            $r = ResidenceRegistration::create([
                'workflow_version' => 2, 'residence_policy_id' => $policy->id,
                'student_profile_id' => $student->id, 'periode_id' => $period->id,
                'status' => 'submitted', 'is_kipk' => $kipk, 'submitted_at' => now(),
                'checkin_classification' => $checkinClassification,
                'agreement_accepted_at' => $agreementAccepted ? now() : null,
                'agreement_clauses' => $agreementAccepted ? $agreementClauses : null,
                'notes' => $data['notes'] ?? null,
                'billing_basis' => $billingBasis,
                'starts_at' => $startsAt->toDateString(),
                'ends_at' => $endsAt->toDateString(),
                'rate_unit' => $unit, 'funding' => 'personal', 'allocation_status' => 'waiting',
                'reservation_expires_at' => $kipk ? null : $expiresAt,
            ]);
            if (! $kipk) {
                $roomId = $data['preferences'][0]['kamar_id'] ?? null;
                if (! $roomId) {
                    throw ValidationException::withMessages(['preferences' => 'Pilih satu kamar.']);
                }
                $r->roomPreferences()->create(['kamar_id' => $roomId, 'priority' => 1]);
            }
            $r->statusHistories()->create(['from_status' => 'draft', 'to_status' => 'submitted', 'changed_by' => $student->user_id]);
            app(AllocateResidenceRoom::class)->handle($r, $kipk ? null : $roomId);

            if ($inviteeNims !== []) {
                if ($kipk) {
                    throw ValidationException::withMessages(['invitee_nims' => 'Undangan teman sekamar hanya tersedia untuk mahasiswa non-KIP-K.']);
                }
                $r->refresh();
                $room = Kamar::query()->lockForUpdate()->findOrFail($r->reserved_room_id);
                $reservations = app(RoomReservations::class);
                $activeCount = $reservations->occupiedCountForPeriod($room, $period, $student->id, true);
                $heldCount = $reservations->held(null, null, $period->isUpcomingOpen() ? $period->id : null)
                    ->where('reserved_room_id', $room->id)
                    ->count();
                $remainingSlots = max(0, (int) $room->kapasitas - $activeCount - $heldCount);
                if (count($inviteeNims) > $remainingSlots) {
                    throw ValidationException::withMessages(['invitee_nims' => "Jumlah teman yang diundang melebihi sisa kapasitas kamar ({$remainingSlots} tempat tersisa)."]);
                }

                $invitations = app(RoomInvitationService::class);
                foreach ($inviteeNims as $index => $nim) {
                    $invitations->invite($r, $student->user, $nim, "invitee_nims.{$index}");
                }
                app(ResidenceWorkflow::class)->evaluate($r->fresh());
            }

            return $r->fresh(['roomPreferences', 'statusHistories']);
        }, 3);
    }
}
