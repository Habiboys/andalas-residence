<?php

namespace App\Actions\Registration;

use App\Models\ResidenceRegistration;
use App\Models\User;
use App\Services\AuditLogService;
use App\Services\ResidenceLifecycle;
use App\Services\ResidenceWorkflow;
use App\Services\ResidenceWorkflowAccess;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ConfirmResidenceCheckIn
{
    public function handle(ResidenceRegistration $registration, User $officer): ResidenceRegistration
    {
        return DB::transaction(function () use ($registration, $officer): ResidenceRegistration {
            $r = ResidenceRegistration::whereKey($registration->id)->lockForUpdate()->firstOrFail();
            abort_unless(ResidenceWorkflowAccess::officer($officer, $r), 403);
            if ($r->checked_in_at) {
                return $r;
            }
            if ($r->completed_at) {
                throw ValidationException::withMessages(['checkin' => 'Catatan lama harus dikonfirmasi sebagai histori, bukan check-in baru.']);
            }
            if ($r->ended_at !== null) {
                throw ValidationException::withMessages(['checkin' => 'Masa tinggal pengajuan ini telah berakhir.']);
            }
            if ($r->starts_at?->isFuture() || $r->ends_at?->isBefore(today())) {
                throw ValidationException::withMessages(['checkin' => 'Tanggal kehadiran berada di luar masa tinggal yang disetujui.']);
            }
            $issues = app(ResidenceWorkflow::class)->checkInBlockers($r);
            if ($issues) {
                throw ValidationException::withMessages(['checkin' => implode(' ', $issues)]);
            }
            $student = $r->studentProfile()->lockForUpdate()->firstOrFail();
            $placement = app(PlaceResidenceRegistration::class)->handle($r, $r->reserved_room_id, $officer->id);
            $normalizedUnit = $r->rate_unit === 'period' ? 'year' : (string) $r->rate_unit;
            if ($r->stay_kind === 'regular' && in_array($normalizedUnit, ['year', 'semester'], true)) {
                $effectiveStart = $r->periode?->tanggal_mulai ?? $r->starts_at ?? today();
                $effectiveEnd = $r->ends_at;
            } elseif ($r->stay_kind === 'regular' && $normalizedUnit === 'month') {
                $effectiveStart = today();
                $monthDays = max(1, (int) ($r->policy?->settings['month_days'] ?? 30));
                $periodEnd = $r->periode?->tanggal_selesai;
                $effectiveEnd = $periodEnd !== null
                    ? today()->copy()->addDays($monthDays)->min($periodEnd)
                    : today()->copy()->addDays($monthDays);
            } else {
                $effectiveStart = today();
                $effectiveEnd = $r->ends_at;
            }
            $placement->update(['tanggal_mulai' => $effectiveStart->toDateString(), 'tanggal_selesai' => $effectiveEnd?->toDateString()]);
            $event = app(ResidenceLifecycle::class)->hasEndedStay($student) ? 'reentered' : 'entered';
            $student->residenceHistories()->create(['event' => $event, 'occurred_at' => now()]);
            $student->update(['status_huni' => 'aktif', 'tanggal_masuk' => $effectiveStart->toDateString()]);
            if ($student->user->inactive_reason === 'letter_issued') {
                $student->user->update(['status' => 'aktif', 'inactive_reason' => null]);
            }
            $r->update([
                'checkin_classification' => ((int) $student->angkatan === (int) $r->periode->angkatan_maba && $r->stay_kind === 'regular' && app(ResidenceLifecycle::class)->isLocal($student) && ! app(ResidenceLifecycle::class)->hasEndedStay($student)) ? 'binaan' : 'hunian',
                'penempatan_kamar_id' => $placement->id,
                'starts_at' => $effectiveStart->toDateString(),
                'ends_at' => $effectiveEnd?->toDateString(),
                'completed_at' => now(),
                'checked_in_at' => now(),
                'checked_in_by' => $officer->id,
                'status' => 'accepted',
                'reservation_expires_at' => null,
                'allocation_status' => 'occupied',
            ]);
            AuditLogService::log($officer, 'residence_checkin_keys_handed', $r, null, ['placement_id' => $placement->id]);
            app(ResidenceWorkflow::class)->notify($r, 'Check-in selesai', 'Kehadiran dan serah kunci telah dikonfirmasi. Kamar '.$r->reservedRoom->lantai->gedung->nama_gedung.' / '.$r->reservedRoom->nomor_kamar.'. Masa tinggal '.$effectiveStart->toDateString().' sampai '.($effectiveEnd?->toDateString() ?? '-').'.');

            return $r;
        });
    }
}
