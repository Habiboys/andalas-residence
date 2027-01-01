<?php

namespace App\Actions\Checkout;

use App\Enums\ResidenceEvent;
use App\Models\Kamar;
use App\Models\MahasiswaProfil;
use App\Models\PenempatanKamar;
use App\Models\ResidenceRegistration;
use App\Notifications\ResidenceWorkflowNotification;
use App\Services\RoomReservations;

class ActivateUpcomingHunianPlacement
{
    /**
     * When a current-year Mahasiswa Binaan checks out from their old room and already
     * has a booking for the new academic year, automatically transition them to an active
     * Mahasiswa Hunian placement in the room they previously selected.
     */
    public function handle(MahasiswaProfil $student, ?string $endedPeriodeId = null, ?string $officerId = null): ?PenempatanKamar
    {
        $nextReg = ResidenceRegistration::query()
            ->with(['periode', 'reservedRoom.lantai.gedung', 'policy'])
            ->where('student_profile_id', $student->id)
            ->where('stay_kind', 'regular')
            ->whereNotNull('reserved_room_id')
            ->whereNull('penempatan_kamar_id')
            ->whereNull('ended_at')
            ->whereNull('keys_returned_at')
            ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
            ->when($endedPeriodeId !== null, fn ($q) => $q->where('periode_id', '!=', $endedPeriodeId))
            ->whereHas('periode', function ($q): void {
                $q->where('status', 'aktif')
                    ->orWhereNotNull('registration_opened_at');
            })
            ->latest()
            ->lockForUpdate()
            ->first();

        if ($nextReg === null || $nextReg->reserved_room_id === null) {
            return null;
        }

        $room = Kamar::query()->with('lantai.gedung')->lockForUpdate()->find($nextReg->reserved_room_id);
        if ($room === null || $room->isUnavailable()) {
            return null;
        }

        $rateUnit = $nextReg->rate_unit === 'period' ? 'year' : (string) $nextReg->rate_unit;
        $period = $nextReg->periode;

        if (in_array($rateUnit, ['year', 'semester'], true)) {
            $effectiveStart = $period?->tanggal_mulai ?? $nextReg->starts_at ?? today();
            $effectiveEnd = $nextReg->ends_at;
        } elseif ($rateUnit === 'month') {
            $effectiveStart = today();
            $monthDays = max(1, (int) ($nextReg->policy?->settings['month_days'] ?? 30));
            $effectiveEnd = $period?->tanggal_selesai !== null
                ? today()->copy()->addDays($monthDays)->min($period->tanggal_selesai)
                : today()->copy()->addDays($monthDays);
        } else {
            $effectiveStart = $nextReg->starts_at ?? today();
            $effectiveEnd = $nextReg->ends_at;
        }

        $placement = PenempatanKamar::query()->create([
            'mahasiswa_id' => $student->id,
            'kamar_id' => $room->id,
            'periode_id' => $nextReg->periode_id,
            'tanggal_mulai' => $effectiveStart->toDateString(),
            'tanggal_selesai' => $effectiveEnd?->toDateString(),
            'status' => 'aktif',
            'diproses_oleh' => $officerId,
            'catatan' => 'Otomatis aktif menjadi Mahasiswa Hunian setelah check-out kamar sebelumnya.',
        ]);

        $nextReg->update([
            'penempatan_kamar_id' => $placement->id,
            'checkin_classification' => 'hunian',
            'status' => 'accepted',
            'allocation_status' => 'occupied',
            'starts_at' => $effectiveStart->toDateString(),
            'ends_at' => $effectiveEnd?->toDateString(),
            'completed_at' => $nextReg->completed_at ?? now(),
            'checked_in_at' => $nextReg->checked_in_at ?? now(),
            'checked_in_by' => $nextReg->checked_in_by ?? $officerId,
            'reservation_expires_at' => null,
        ]);

        $student->refresh();
        $student->update([
            'status_huni' => 'aktif',
            'periode_id' => $nextReg->periode_id,
            'tanggal_masuk' => $effectiveStart->toDateString(),
        ]);

        $student->residenceHistories()->create([
            'event' => ResidenceEvent::Reentered,
            'occurred_at' => now(),
        ]);

        if ($period !== null && $period->status === 'aktif') {
            app(RoomReservations::class)->syncRoomStatus($room);
        }

        $buildingName = $room->lantai?->gedung?->nama_gedung ?? 'Asrama';
        $periodLabel = $period?->nama_periode ?? 'Tahun Ajaran Baru';
        $student->user?->notify(new ResidenceWorkflowNotification(
            'Status Mahasiswa Hunian Aktif',
            "Check-out kamar lama selesai. Anda kini otomatis terdaftar sebagai Mahasiswa Hunian di {$buildingName} Kamar {$room->nomor_kamar} untuk Tahun Ajaran {$periodLabel}.",
            $nextReg->id,
        ));

        return $placement;
    }
}
