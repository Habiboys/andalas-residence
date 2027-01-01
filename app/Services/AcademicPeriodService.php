<?php

namespace App\Services;

use App\Enums\ClientProfileCategory;
use App\Mail\NewAcademicYearBinaanNoticeMail;
use App\Models\MahasiswaProfil;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\ResidenceRegistration;
use App\Models\User;
use App\Notifications\ResidenceWorkflowNotification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

class AcademicPeriodService
{
    /**
     * Resolve the starting calendar year of an academic year (1 July Y – 30 June Y+1).
     */
    public function academicYearStartYear(?Periode $period = null): int
    {
        if ($period !== null) {
            if ($period->angkatan_maba !== null && (int) $period->angkatan_maba >= 2000) {
                return (int) $period->angkatan_maba;
            }
            if (preg_match('/^(\d{4})\s*\/\s*(\d{4})$/', trim((string) $period->nama_periode), $matches) === 1) {
                return (int) $matches[1];
            }
            if ($period->tanggal_mulai !== null) {
                return (int) $period->tanggal_mulai->year;
            }
        }

        $today = today();

        return $today->month >= 7 ? $today->year : ($today->year - 1);
    }

    /**
     * Canonical academic year specification: always 1 July Y to 30 June Y+1.
     *
     * @return array{nama_periode: string, angkatan_maba: int, tanggal_mulai: string, tanggal_selesai: string}
     */
    public function specForStartYear(int $startYear): array
    {
        $endYear = $startYear + 1;

        return [
            'nama_periode' => "{$startYear}/{$endYear}",
            'angkatan_maba' => $startYear,
            'tanggal_mulai' => sprintf('%04d-07-01', $startYear),
            'tanggal_selesai' => sprintf('%04d-06-30', $endYear),
        ];
    }

    /**
     * @return array{nama_periode: string, angkatan_maba: int, tanggal_mulai: string, tanggal_selesai: string}
     */
    public function nextAcademicYearSpec(?Periode $current = null): array
    {
        $current ??= $this->currentActivePeriod();
        $nextStartYear = $this->academicYearStartYear($current) + 1;

        return $this->specForStartYear($nextStartYear);
    }

    public function currentActivePeriod(): ?Periode
    {
        return Periode::query()
            ->where('status', 'aktif')
            ->orderByDesc('tanggal_mulai')
            ->first();
    }

    /**
     * Return the early-opened upcoming academic year period, if any.
     * Automatically promotes it on or after its 1 July start date.
     */
    public function upcomingOpenPeriod(): ?Periode
    {
        $this->promoteUpcomingIfStarted();

        return Periode::query()
            ->where('status', '!=', 'aktif')
            ->whereNotNull('registration_opened_at')
            ->orderBy('tanggal_mulai')
            ->first();
    }

    /**
     * The academic period that new registrations should target right now:
     * the upcoming early-opened academic year when active, otherwise the active period.
     */
    public function registrationTargetPeriod(): ?Periode
    {
        return $this->upcomingOpenPeriod() ?? $this->currentActivePeriod();
    }

    /**
     * Instant promotion when an early-opened upcoming academic year reaches 1 July (tanggal_mulai).
     * Safe to invoke on-demand during page requests without disturbing unrelated legacy fixtures.
     */
    public function promoteUpcomingIfStarted(): ?Periode
    {
        $due = Periode::query()
            ->where('status', '!=', 'aktif')
            ->whereNotNull('registration_opened_at')
            ->whereDate('tanggal_mulai', '<=', today())
            ->orderByDesc('tanggal_mulai')
            ->first();

        if ($due === null) {
            return null;
        }

        return DB::transaction(function () use ($due): ?Periode {
            $locked = Periode::query()->whereKey($due->id)->lockForUpdate()->first();
            if ($locked === null || $locked->status === 'aktif' || $locked->registration_opened_at === null) {
                return null;
            }
            if ($locked->tanggal_mulai !== null && $locked->tanggal_mulai->isAfter(today())) {
                return null;
            }

            Periode::query()
                ->where('id', '!=', $locked->id)
                ->where('status', 'aktif')
                ->update(['status' => 'nonaktif']);

            $locked->update([
                'status' => 'aktif',
                'registration_opened_at' => null,
            ]);

            $promoted = $locked->fresh();
            $this->materializePromotedPeriodRegistrations($promoted);

            return $promoted;
        });
    }

    /**
     * When an early-opened academic year becomes the active period on 1 July,
     * automatically place any pre-registered students whose administrative requirements
     * are already met (and who do not hold an older active placement pending check-out).
     */
    private function materializePromotedPeriodRegistrations(Periode $period): void
    {
        $readyRegistrations = ResidenceRegistration::query()
            ->with(['studentProfile', 'reservedRoom', 'tagihan', 'policy', 'periode'])
            ->where('periode_id', $period->id)
            ->whereNull('penempatan_kamar_id')
            ->whereNull('ended_at')
            ->whereNull('keys_returned_at')
            ->whereNotNull('reserved_room_id')
            ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
            ->where(function ($query): void {
                $query->where('allocation_status', 'admin_occupied')
                    ->orWhereNotNull('ready_at');
            })
            ->get();

        $reservations = app(RoomReservations::class);
        foreach ($readyRegistrations as $registration) {
            $hasOlderPlacement = PenempatanKamar::query()
                ->where('mahasiswa_id', $registration->student_profile_id)
                ->where('status', 'aktif')
                ->where(function ($q) use ($period): void {
                    $q->whereNull('periode_id')->orWhere('periode_id', '!=', $period->id);
                })
                ->exists();

            if ($hasOlderPlacement) {
                continue;
            }

            try {
                $room = $registration->reservedRoom;
                if ($room === null || $room->isUnavailable()) {
                    continue;
                }

                $rateUnit = $registration->rate_unit === 'period' ? 'year' : (string) $registration->rate_unit;
                $effectiveStart = in_array($rateUnit, ['year', 'semester'], true)
                    ? ($period->tanggal_mulai ?? $registration->starts_at ?? today())
                    : ($registration->starts_at ?? today());

                $placement = PenempatanKamar::query()->create([
                    'mahasiswa_id' => $registration->student_profile_id,
                    'kamar_id' => $room->id,
                    'periode_id' => $period->id,
                    'tanggal_mulai' => $effectiveStart->toDateString(),
                    'tanggal_selesai' => $registration->ends_at?->toDateString() ?? $period->tanggal_selesai?->toDateString(),
                    'status' => 'aktif',
                    'catatan' => "Penempatan otomatis saat memasuki Tahun Ajaran {$period->nama_periode}.",
                ]);

                $registration->update([
                    'penempatan_kamar_id' => $placement->id,
                    'allocation_status' => 'admin_occupied',
                    'starts_at' => $effectiveStart->toDateString(),
                ]);

                $registration->studentProfile?->update([
                    'status_huni' => 'aktif',
                    'periode_id' => $period->id,
                    'tanggal_masuk' => $effectiveStart->toDateString(),
                ]);

                $reservations->syncRoomStatus($room);
            } catch (Throwable $exception) {
                Log::warning('Failed to materialize promoted period registration', [
                    'registration_id' => $registration->id,
                    'periode_id' => $period->id,
                    'error' => $exception->getMessage(),
                ]);
            }
        }
    }

    /**
     * Scheduled automatic academic-year rollover:
     * - Promotes any early-opened upcoming period whose 1 July start date has arrived.
     * - Auto-increments and activates the new academic year (1 July – 30 June) automatically
     *   every 1 July without manual creation by Pengelola.
     */
    public function syncAcademicYear(): ?Periode
    {
        $promoted = $this->promoteUpcomingIfStarted();
        if ($promoted !== null) {
            return $promoted;
        }

        return DB::transaction(function (): ?Periode {
            Periode::query()->lockForUpdate()->get();
            $active = $this->currentActivePeriod();

            if ($active === null) {
                $spec = $this->specForStartYear($this->academicYearStartYear());

                return Periode::query()->create([
                    ...$spec,
                    'status' => 'aktif',
                    'reservation_hours' => 168,
                ]);
            }

            $nextSpec = $this->nextAcademicYearSpec($active);
            $nextStart = Carbon::parse($nextSpec['tanggal_mulai'])->startOfDay();

            if (today()->lt($nextStart)) {
                return $active;
            }

            // Advance into the latest academic year whose 1 July start date has arrived.
            while (today()->gte(Carbon::parse($this->specForStartYear($nextSpec['angkatan_maba'] + 1)['tanggal_mulai'])->startOfDay())) {
                $nextSpec = $this->specForStartYear($nextSpec['angkatan_maba'] + 1);
            }

            $nextPeriod = Periode::query()
                ->where('nama_periode', $nextSpec['nama_periode'])
                ->orWhere('angkatan_maba', $nextSpec['angkatan_maba'])
                ->first();

            if ($nextPeriod === null) {
                $nextPeriod = Periode::query()->create([
                    ...$nextSpec,
                    'status' => 'aktif',
                    'reservation_hours' => $active->reservation_hours ?? 168,
                ]);
            } else {
                $nextPeriod->update([
                    'nama_periode' => $nextSpec['nama_periode'],
                    'angkatan_maba' => $nextSpec['angkatan_maba'],
                    'tanggal_mulai' => $nextSpec['tanggal_mulai'],
                    'tanggal_selesai' => $nextSpec['tanggal_selesai'],
                    'status' => 'aktif',
                    'registration_opened_at' => null,
                ]);
            }

            Periode::query()
                ->where('id', '!=', $nextPeriod->id)
                ->where('status', 'aktif')
                ->update([
                    'status' => 'nonaktif',
                    'registration_opened_at' => null,
                ]);

            return $nextPeriod->fresh();
        });
    }

    /**
     * Activate early registration for the upcoming academic year (auto-incremented from current active year,
     * 1 July – 30 June) while keeping the current academic year running, and email/notify all active Mahasiswa Binaan.
     *
     * @return array{period: Periode, notified_count: int, emailed_count: int, already_open: bool}
     */
    public function activateUpcomingRegistration(User $actor): array
    {
        $this->promoteUpcomingIfStarted();

        $result = DB::transaction(function () use ($actor): array {
            Periode::query()->lockForUpdate()->get();
            $active = $this->currentActivePeriod();
            if ($active === null) {
                $currentSpec = $this->specForStartYear($this->academicYearStartYear());
                $active = Periode::query()->create([
                    ...$currentSpec,
                    'status' => 'aktif',
                    'reservation_hours' => 168,
                ]);
            }

            $existingUpcoming = Periode::query()
                ->where('status', '!=', 'aktif')
                ->whereNotNull('registration_opened_at')
                ->orderBy('tanggal_mulai')
                ->first();

            if ($existingUpcoming !== null) {
                return [
                    'active' => $active,
                    'upcoming' => $existingUpcoming,
                    'already_open' => true,
                ];
            }

            $nextSpec = $this->nextAcademicYearSpec($active);
            $upcoming = Periode::query()
                ->where('nama_periode', $nextSpec['nama_periode'])
                ->orWhere(function ($q) use ($nextSpec): void {
                    $q->where('angkatan_maba', $nextSpec['angkatan_maba'])
                        ->where('status', '!=', 'aktif');
                })
                ->first();

            if ($upcoming === null) {
                $upcoming = Periode::query()->create([
                    ...$nextSpec,
                    'status' => 'nonaktif',
                    'reservation_hours' => $active->reservation_hours ?? 168,
                    'registration_opened_at' => now(),
                ]);
            } else {
                $upcoming->update([
                    'nama_periode' => $nextSpec['nama_periode'],
                    'angkatan_maba' => $nextSpec['angkatan_maba'],
                    'tanggal_mulai' => $nextSpec['tanggal_mulai'],
                    'tanggal_selesai' => $nextSpec['tanggal_selesai'],
                    'status' => 'nonaktif',
                    'registration_opened_at' => $upcoming->registration_opened_at ?? now(),
                ]);
            }

            AuditLogService::log($actor, 'upcoming_academic_year_registration_activated', $upcoming, null, [
                'from_period' => $active->nama_periode,
                'to_period' => $upcoming->nama_periode,
                'angkatan_maba' => $upcoming->angkatan_maba,
                'tanggal_mulai' => $upcoming->tanggal_mulai?->toDateString(),
                'tanggal_selesai' => $upcoming->tanggal_selesai?->toDateString(),
            ]);

            return [
                'active' => $active,
                'upcoming' => $upcoming->fresh(),
                'already_open' => false,
            ];
        });

        /** @var Periode $active */
        $active = $result['active'];
        /** @var Periode $upcoming */
        $upcoming = $result['upcoming'];

        $notifiedCount = 0;
        $emailedCount = 0;

        if ($upcoming->binaan_notified_at === null) {
            [$notifiedCount, $emailedCount] = $this->notifyActiveBinaanForUpcomingPeriod($upcoming, $active);
            $upcoming->update(['binaan_notified_at' => now()]);
        }

        return [
            'period' => $upcoming->fresh(),
            'notified_count' => $notifiedCount,
            'emailed_count' => $emailedCount,
            'already_open' => (bool) $result['already_open'],
        ];
    }

    /**
     * Determine whether an active placement belongs to a current-year Mahasiswa Binaan
     * (whose bed is treated as vacant when booking/mapping the upcoming academic year).
     */
    public function isCurrentPeriodBinaanPlacement(PenempatanKamar $placement, ?Periode $currentPeriod = null): bool
    {
        $currentPeriod ??= $this->currentActivePeriod();
        if ($currentPeriod === null) {
            return false;
        }

        // If this placement already belongs to a different future period (e.g., upcoming TA), it is NOT a current-year binaan slot.
        if ($placement->periode_id !== null && $placement->periode_id !== $currentPeriod->id) {
            $placementPeriod = $placement->relationLoaded('periode')
                ? $placement->periode
                : Periode::query()->find($placement->periode_id);
            if ($placementPeriod !== null && $placementPeriod->tanggal_mulai !== null && $currentPeriod->tanggal_mulai !== null && $placementPeriod->tanggal_mulai->gt($currentPeriod->tanggal_mulai)) {
                return false;
            }
        }

        $registration = $placement->relationLoaded('registration')
            ? $placement->registration
            : $placement->registration()->first();

        if ($registration !== null) {
            if (in_array($registration->stay_kind, ['non_student', 'summer_course'], true)) {
                return false;
            }
            if ($registration->checkin_classification === 'binaan') {
                return $registration->periode_id === null || $registration->periode_id === $currentPeriod->id;
            }
            if ($registration->checkin_classification === 'hunian') {
                return false;
            }
        }

        $student = $placement->relationLoaded('mahasiswa')
            ? $placement->mahasiswa
            : $placement->mahasiswa()->with(['user', 'prodi'])->first();

        if ($student === null || $student->user === null) {
            return false;
        }

        if ($student->is_external_campus || $student->user->client_profile_category === ClientProfileCategory::Asn) {
            return false;
        }

        return app(ResidenceLifecycle::class)->isBinaanForPeriod($student, $currentPeriod);
    }

    /**
     * Collect all active Mahasiswa Binaan profiles for the current running academic year.
     *
     * @return Collection<int, MahasiswaProfil>
     */
    public function activeBinaanStudents(?Periode $currentPeriod = null): Collection
    {
        $currentPeriod ??= $this->currentActivePeriod();
        if ($currentPeriod === null) {
            return collect();
        }

        return PenempatanKamar::query()
            ->where('status', 'aktif')
            ->with(['mahasiswa.user', 'mahasiswa.prodi', 'registration', 'periode'])
            ->get()
            ->filter(fn (PenempatanKamar $placement): bool => $placement->mahasiswa !== null
                && $placement->mahasiswa->user !== null
                && $this->isCurrentPeriodBinaanPlacement($placement, $currentPeriod))
            ->map(fn (PenempatanKamar $placement): MahasiswaProfil => $placement->mahasiswa)
            ->unique('id')
            ->values();
    }

    /**
     * Exact standardized notice message for Mahasiswa Binaan when upcoming academic year opens.
     */
    public static function binaanNoticeMessage(string $periodName): string
    {
        return "Pendaftaran Asrama Tahun Ajaran {$periodName} sudah di buka, silakan booking kamar yang ingin anda tempati pada tahun ajaran {$periodName} sebelum mahasiswa baru mengambil kamar yang anda ingin huni";
    }

    /**
     * Build in-app login popup payload for an active Mahasiswa Binaan when upcoming registration is open
     * and the student has not yet registered for the upcoming academic year.
     *
     * @return array{period_id: string, period_name: string, title: string, message: string, register_url: string}|null
     */
    public function binaanRenewalNoticeFor(User $user): ?array
    {
        if (! $user->hasRole('mahasiswa') || $user->mahasiswaProfil === null) {
            return null;
        }

        $upcoming = $this->upcomingOpenPeriod();
        $current = $this->currentActivePeriod();
        if ($upcoming === null || $current === null) {
            return null;
        }

        $student = $user->mahasiswaProfil;
        if ($student->status_huni !== 'aktif') {
            return null;
        }

        $activePlacement = $student->penempatanKamar()
            ->with(['mahasiswa.user', 'mahasiswa.prodi', 'registration', 'periode'])
            ->where('status', 'aktif')
            ->latest('tanggal_mulai')
            ->first();

        if ($activePlacement === null || ! $this->isCurrentPeriodBinaanPlacement($activePlacement, $current)) {
            return null;
        }

        $alreadyBookedUpcoming = $student->residenceRegistrations()
            ->where('periode_id', $upcoming->id)
            ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
            ->exists();

        if ($alreadyBookedUpcoming) {
            return null;
        }

        return [
            'period_id' => $upcoming->id,
            'period_name' => $upcoming->nama_periode,
            'title' => 'PEMBERITAHUAN UNTUK MAHASISWA BINAAN ANDALAS RESIDENCE',
            'message' => self::binaanNoticeMessage($upcoming->nama_periode),
            'register_url' => route('mahasiswa.registration'),
        ];
    }

    /**
     * @return array{0: int, 1: int}
     */
    private function notifyActiveBinaanForUpcomingPeriod(Periode $upcoming, Periode $current): array
    {
        $students = $this->activeBinaanStudents($current);
        $message = self::binaanNoticeMessage($upcoming->nama_periode);
        $subject = "Pendaftaran Asrama Tahun Ajaran {$upcoming->nama_periode} Dibuka";
        $portalUrl = route('mahasiswa.registration');

        $notified = 0;
        $emailed = 0;

        foreach ($students as $student) {
            $user = $student->user;
            if ($user === null) {
                continue;
            }

            $user->notify(new ResidenceWorkflowNotification($subject, $message));
            $notified++;

            $recipients = $this->resolveStudentEmails($student);
            if ($recipients === []) {
                continue;
            }

            try {
                $primary = array_shift($recipients);
                $pending = Mail::to($primary);
                if ($recipients !== []) {
                    $pending->cc($recipients);
                }
                $pending->send(new NewAcademicYearBinaanNoticeMail(
                    recipientName: (string) $user->nama,
                    periodName: $upcoming->nama_periode,
                    noticeBody: $message,
                    portalUrl: $portalUrl,
                ));
                $emailed++;
            } catch (Throwable $exception) {
                Log::warning('Gagal mengirim email pemberitahuan tahun ajaran baru ke mahasiswa binaan', [
                    'mahasiswa_id' => $student->id,
                    'periode_id' => $upcoming->id,
                    'message' => $exception->getMessage(),
                ]);
            }
        }

        return [$notified, $emailed];
    }

    /** @return list<string> */
    private function resolveStudentEmails(MahasiswaProfil $student): array
    {
        $candidates = [
            $student->email_pribadi,
            $student->user?->email,
        ];

        $resolved = [];
        foreach ($candidates as $raw) {
            if (! is_string($raw)) {
                continue;
            }
            $email = strtolower(trim($raw));
            if ($email === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
                continue;
            }
            if (str_ends_with($email, '@import.invalid') || str_ends_with($email, '@guest.invalid')) {
                continue;
            }
            if (! in_array($email, $resolved, true)) {
                $resolved[] = $email;
            }
        }

        return $resolved;
    }
}
