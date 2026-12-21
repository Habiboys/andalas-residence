<?php

namespace App\Actions\Registration;

use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\MahasiswaProfil;
use App\Models\PenempatanKamar;
use App\Models\ResidenceRegistration;
use App\Services\RoomEligibility;
use App\Services\RoomReservations;
use Illuminate\Validation\ValidationException;

class PlaceResidenceRegistration
{
    public function handle(ResidenceRegistration $registration, string $roomId, string $officerId): PenempatanKamar
    {
        MahasiswaProfil::query()->lockForUpdate()->findOrFail($registration->student_profile_id);
        $candidate = Kamar::with('lantai')->findOrFail($roomId);
        Gedung::query()->lockForUpdate()->findOrFail($candidate->lantai->gedung_id);
        $room = Kamar::query()->lockForUpdate()->findOrFail($roomId);
        RoomEligibility::validate($room, $registration->studentProfile->user, 'kamar_id', $registration->id);

        if (
            ! $registration->is_kipk
            && $registration->reserved_room_id !== $room->id
            && ! $registration->roomPreferences()->where('kamar_id', $room->id)->exists()
        ) {
            throw ValidationException::withMessages(['kamar_id' => 'Kamar harus berasal dari preferensi mahasiswa.']);
        }

        if ($room->status === 'maintenance') {
            throw ValidationException::withMessages(['kamar_id' => 'Kamar sedang dalam pemeliharaan.']);
        }

        $existingPlacement = PenempatanKamar::query()
            ->where('mahasiswa_id', $registration->student_profile_id)
            ->where('status', 'aktif')
            ->lockForUpdate()
            ->first();

        if ($existingPlacement !== null) {
            if ($existingPlacement->periode_id === $registration->periode_id) {
                throw ValidationException::withMessages(['kamar_id' => 'Mahasiswa sudah memiliki penempatan aktif.']);
            }

            if ($existingPlacement->kamar_id === $room->id) {
                $existingPlacement->update([
                    'periode_id' => $registration->periode_id,
                    'tanggal_mulai' => $registration->starts_at ?? now()->toDateString(),
                    'tanggal_selesai' => $registration->ends_at,
                    'diproses_oleh' => $officerId,
                ]);
                $registration->studentProfile()->update(['periode_id' => $registration->periode_id]);

                return $existingPlacement;
            }

            // Transitioning from previous academic year to a different building/room: close old placement and refresh old room capacity.
            $oldRoomId = $existingPlacement->kamar_id;
            $existingPlacement->update([
                'status' => 'berakhir',
                'tanggal_selesai' => now()->toDateString(),
                'relocated_at' => now(),
            ]);
            if ($oldRoomId && $oldRoomId !== $room->id) {
                $oldRoom = Kamar::query()->lockForUpdate()->find($oldRoomId);
                if ($oldRoom !== null && $oldRoom->status !== 'maintenance') {
                    $oldActive = PenempatanKamar::where('kamar_id', $oldRoom->id)->where('status', 'aktif')->count();
                    $oldHeld = app(RoomReservations::class)->count($oldRoom, $registration->id);
                    $oldTotal = $oldActive + $oldHeld;
                    $oldRoom->update(['status' => match (true) {
                        $oldTotal === 0 => 'kosong',
                        $oldTotal >= $oldRoom->kapasitas => 'penuh',
                        default => 'terisi_sebagian',
                    }]);
                }
            }
        }

        $occupancy = PenempatanKamar::query()
            ->where('kamar_id', $room->id)
            ->where('status', 'aktif')
            ->where('mahasiswa_id', '!=', $registration->student_profile_id)
            ->lockForUpdate()
            ->count();

        if ($occupancy >= $room->kapasitas) {
            throw ValidationException::withMessages(['kamar_id' => 'Kamar sudah penuh.']);
        }
        $isFullRoomBasis = in_array($registration->billing_basis, ['room', 'group'], true);
        $isTemporaryExclusive = in_array($registration->stay_kind, ['non_student', 'summer_course'], true);
        $isExclusiveRoom = $isFullRoomBasis || $isTemporaryExclusive;
        if ($isExclusiveRoom && ! $registration->room_contract_id && ($occupancy > 0 || app(RoomReservations::class)->count($room, $registration->id) > 0)) {
            throw ValidationException::withMessages(['kamar_id' => 'Sewa kamar eksklusif membutuhkan seluruh kamar yang kosong.']);
        }

        $placement = PenempatanKamar::query()->create([
            'mahasiswa_id' => $registration->student_profile_id,
            'kamar_id' => $room->id,
            'periode_id' => $registration->periode_id,
            'tanggal_mulai' => $registration->starts_at ?? now()->toDateString(),
            'status' => 'aktif',
            'diproses_oleh' => $officerId,
        ]);

        $room->update(['status' => $isExclusiveRoom || $occupancy + 1 >= $room->kapasitas ? 'penuh' : 'terisi_sebagian']);
        $registration->studentProfile()->update(['periode_id' => $registration->periode_id]);

        return $placement;
    }
}
