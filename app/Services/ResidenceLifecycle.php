<?php

namespace App\Services;

use App\Enums\ClientProfileCategory;
use App\Models\KipkRecipient;
use App\Models\LegacyResident;
use App\Models\MahasiswaProfil;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\Tagihan;

class ResidenceLifecycle
{
    public function legacy(MahasiswaProfil $student): ?LegacyResident
    {
        return LegacyResident::where('nim', $student->user->nim_nip)->first();
    }

    public function hasStayed(MahasiswaProfil $student): bool
    {
        return $this->legacy($student) !== null || $student->residenceHistories()->exists()
            || $student->penempatanKamar()->exists();
    }

    public function hasEndedStay(MahasiswaProfil $student): bool
    {
        return $this->legacy($student) !== null
            || $student->residenceHistories()->whereIn('event', ['checked_out', 'reentered'])->exists()
            || $student->penempatanKamar()->where('status', 'berakhir')->whereNull('relocated_at')->exists();
    }

    public function isLocal(MahasiswaProfil $student): bool
    {
        return in_array($student->user->client_profile_category, [ClientProfileCategory::Student, ClientProfileCategory::LocalKipk, ClientProfileCategory::LocalNonKipk], true)
            && ! in_array($student->prodi?->jenjang, ['S2', 'S3'], true);
    }

    public function resolveLocalCategory(string $nim, ?string $prodiId, ?int $cohort, ?Periode $period = null): string
    {
        $targetPeriod = $period ?? app(AcademicPeriodService::class)->registrationTargetPeriod();
        $targetMabaYear = $targetPeriod?->angkatan_maba ?? (int) now()->format('Y');
        $isKipk = $cohort !== null
            && KipkRecipient::where('nim', $nim)->where('angkatan', $cohort)->exists()
            && (int) $targetMabaYear === (int) $cohort
            && ! LegacyResident::where('nim', $nim)->exists()
            && ! in_array(Prodi::whereKey($prodiId)->value('jenjang'), ['S2', 'S3'], true);

        return $isKipk ? ClientProfileCategory::LocalKipk->value : ClientProfileCategory::LocalNonKipk->value;
    }

    /**
     * Whether the student is currently classified as Mahasiswa Binaan for the running active period.
     */
    public function isBinaan(MahasiswaProfil $student): bool
    {
        return $this->isBinaanForPeriod($student, Periode::where('status', 'aktif')->first());
    }

    /**
     * Whether the student qualifies as Mahasiswa Binaan specifically for the given academic period.
     * For an upcoming academic year (e.g. 2027/2028, angkatan_maba = 2027), ONLY incoming 2027 local S1 freshmen
     * are binaan; current 2026 binaan registering for 2027/2028 evaluate to false (they become Mahasiswa Hunian).
     */
    public function isBinaanForPeriod(MahasiswaProfil $student, ?Periode $period = null): bool
    {
        if ($student->is_external_campus || $student->user->client_profile_category === ClientProfileCategory::Asn) {
            return false;
        }
        $year = $period !== null && $period->angkatan_maba !== null
            ? (int) $period->angkatan_maba
            : (int) (Periode::where('status', 'aktif')->value('angkatan_maba') ?? now()->format('Y'));

        return (int) $student->angkatan === $year && $this->isLocal($student)
            && ! $student->residenceRegistrations()->whereIn('stay_kind', ['summer_course', 'non_student'])->whereNull('ended_at')->where('status', 'accepted')->exists()
            && ! $this->hasEndedStay($student);
    }

    public function isMaba(MahasiswaProfil $student, ?Periode $period = null): bool
    {
        if ($student->is_external_campus || $student->user->client_profile_category === ClientProfileCategory::Asn || ! $student->angkatan) {
            return false;
        }
        $year = $period !== null && $period->angkatan_maba !== null
            ? (int) $period->angkatan_maba
            : (int) (Periode::where('status', 'aktif')->value('angkatan_maba') ?? now()->format('Y'));

        return (int) $student->angkatan === $year;
    }

    public function isSeniorOverFiveYears(MahasiswaProfil $student, ?Periode $period = null): bool
    {
        if ($student->user->client_profile_category === ClientProfileCategory::Asn || ! $student->angkatan) {
            return false;
        }
        $year = $period !== null && $period->angkatan_maba !== null
            ? (int) $period->angkatan_maba
            : (int) (Periode::where('status', 'aktif')->value('angkatan_maba') ?? now()->format('Y'));

        // Semester 9 ke atas (tahun studi ke-5 s.d. ke-7): selisih tahun ajaran >= 4.
        return ($year - (int) $student->angkatan) >= 4;
    }

    public function isKipk(MahasiswaProfil $student, ?Periode $period = null): bool
    {
        if ($student->is_external_campus) {
            return false;
        }

        $targetPeriod = $period ?? app(AcademicPeriodService::class)->registrationTargetPeriod();

        return $this->isBinaanForPeriod($student, $targetPeriod) && KipkRecipient::where('nim', $student->user->nim_nip)
            ->where('angkatan', $student->angkatan)->exists();
    }

    public function requiresKipkPersonalPayment(MahasiswaProfil $student, ?Periode $period = null): bool
    {
        return $this->isKipk($student, $period);
    }

    public function state(MahasiswaProfil $student): string
    {
        if ($student->penempatanKamar()->where('status', 'aktif')->exists()) {
            return $this->isBinaan($student) ? 'binaan' : 'hunian';
        }

        return $this->hasEndedStay($student) ? 'alumni' : ($this->hasStayed($student) ? 'riwayat_perlu_verifikasi' : 'belum_pernah_tinggal');
    }

    public function hasDebt(MahasiswaProfil $student): bool
    {
        return Tagihan::where('mahasiswa_id', $student->id)->where('status', '!=', 'batal')
            ->whereColumn('total', '>', 'total_dibayar')->exists();
    }

    /**
     * Determine whether an active resident from the current/previous academic period can register
     * for the target academic period (e.g., active Mahasiswa Binaan booking for the newly opened
     * upcoming academic year to continue as Mahasiswa Hunian) while still actively residing.
     */
    public function canContinueToNewPeriod(MahasiswaProfil $student, ?Periode $targetPeriod = null): bool
    {
        $academicService = app(AcademicPeriodService::class);
        $period = $targetPeriod ?? $academicService->registrationTargetPeriod();
        if ($period === null) {
            return false;
        }

        $activePlacement = $student->penempatanKamar()
            ->with(['mahasiswa.user', 'mahasiswa.prodi', 'registration', 'periode'])
            ->where('status', 'aktif')
            ->latest('tanggal_mulai')
            ->first();

        if ($activePlacement === null) {
            return false;
        }

        if ($activePlacement->periode_id === $period->id) {
            return false;
        }

        // During early registration while the current academic year is still running,
        // Mahasiswa Hunian stay automatically until checkout and only active Mahasiswa Binaan need to book for the new academic year.
        if ($period->isUpcomingOpen()) {
            $currentPeriod = $academicService->currentActivePeriod();
            if (! $academicService->isCurrentPeriodBinaanPlacement($activePlacement, $currentPeriod)) {
                return false;
            }
        }

        $hasRegistrationForTargetPeriod = $student->residenceRegistrations()
            ->where('periode_id', $period->id)
            ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
            ->exists();

        if ($hasRegistrationForTargetPeriod) {
            return false;
        }

        $hasPendingRegistration = $student->residenceRegistrations()
            ->whereNull('completed_at')
            ->whereNull('ended_at')
            ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
            ->exists();

        return ! $hasPendingRegistration;
    }
}
