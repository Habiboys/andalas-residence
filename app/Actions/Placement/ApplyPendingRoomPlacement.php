<?php

namespace App\Actions\Placement;

use App\Enums\ClientProfileCategory;
use App\Enums\ResidenceEvent;
use App\Models\Kamar;
use App\Models\MahasiswaProfil;
use App\Models\PendingRoomPlacement;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\User;
use App\Services\AuditLogService;
use App\Services\RoomEligibility;
use App\Services\RoomReservations;
use Illuminate\Support\Facades\DB;

class ApplyPendingRoomPlacement
{
    /**
     * @return list<string>
     */
    public function candidateIdentifiers(User $user): array
    {
        $candidates = [];

        if (filled($user->email)) {
            $candidates[] = PendingRoomPlacement::normalizeIdentifier((string) $user->email);
        }

        if (filled($user->nim_nip) && ! $user->hasPendingNim()) {
            $candidates[] = PendingRoomPlacement::normalizeIdentifier((string) $user->nim_nip);
        }

        $personalEmail = $user->mahasiswaProfil?->email_pribadi;
        if (filled($personalEmail)) {
            $candidates[] = PendingRoomPlacement::normalizeIdentifier((string) $personalEmail);
        }

        return array_values(array_unique(array_filter($candidates)));
    }

    public function findMatchingPending(User $user): ?PendingRoomPlacement
    {
        $candidates = $this->candidateIdentifiers($user);
        if ($candidates === []) {
            return null;
        }

        return PendingRoomPlacement::query()
            ->with(['gedung:id,kode_gedung,nama_gedung', 'kamar:id,nomor_kamar,kapasitas,status'])
            ->where('status', PendingRoomPlacement::STATUS_WAITING)
            ->whereIn('normalized_identifier', $candidates)
            ->latest()
            ->first();
    }

    public function applyForUser(User $user): ?PenempatanKamar
    {
        $user->loadMissing('mahasiswaProfil');
        $candidates = $this->candidateIdentifiers($user);
        if ($candidates === [] || $user->mahasiswaProfil === null) {
            return null;
        }

        return DB::transaction(function () use ($user, $candidates): ?PenempatanKamar {
            $profile = MahasiswaProfil::query()
                ->lockForUpdate()
                ->find($user->mahasiswaProfil->id);

            if ($profile === null) {
                return null;
            }

            if ($profile->penempatanKamar()->where('status', 'aktif')->exists()) {
                return null;
            }

            $pending = PendingRoomPlacement::query()
                ->where('status', PendingRoomPlacement::STATUS_WAITING)
                ->whereIn('normalized_identifier', $candidates)
                ->latest()
                ->lockForUpdate()
                ->first();

            if ($pending === null) {
                return null;
            }

            $room = Kamar::query()
                ->with('lantai.gedung')
                ->lockForUpdate()
                ->find($pending->kamar_id);

            if ($room === null || $room->status === 'maintenance') {
                return null;
            }

            $building = $room->lantai?->gedung;
            if ($building !== null) {
                if ($user->gender !== null && ! RoomEligibility::allowsRoomGender($building, $room->tipe_kamar, $user->gender)) {
                    return null;
                }
                $isAsnUser = $user->client_profile_category === ClientProfileCategory::Asn;
                if ($isAsnUser !== $building->isAsnBuilding()) {
                    return null;
                }
            }

            $activeOccupants = PenempatanKamar::query()
                ->where('kamar_id', $room->id)
                ->where('status', 'aktif')
                ->count();

            if ($activeOccupants >= (int) $room->kapasitas) {
                return null;
            }

            $periodId = $pending->periode_id ?? Periode::where('status', 'aktif')->value('id');

            $placement = PenempatanKamar::create([
                'mahasiswa_id' => $profile->id,
                'kamar_id' => $room->id,
                'periode_id' => $periodId,
                'tanggal_mulai' => now()->toDateString(),
                'status' => 'aktif',
                'diproses_oleh' => $pending->created_by,
                'catatan' => filled($pending->catatan)
                    ? $pending->catatan
                    : 'Penempatan otomatis dari data pra-daftar fasilitator.',
            ]);

            $profile->update([
                'status_huni' => 'aktif',
                'tanggal_masuk' => $profile->tanggal_masuk ?? now()->toDateString(),
                'periode_id' => $profile->periode_id ?? $periodId,
            ]);

            $profile->residenceHistories()->create([
                'event' => ResidenceEvent::Entered,
                'occurred_at' => now(),
            ]);

            if ($room->status !== 'maintenance') {
                $occupied = $activeOccupants + 1 + app(RoomReservations::class)->count($room);
                $room->update([
                    'status' => match (true) {
                        $occupied <= 0 => 'kosong',
                        $occupied >= (int) $room->kapasitas => 'penuh',
                        default => 'terisi_sebagian',
                    },
                ]);
            }

            $pending->update([
                'status' => PendingRoomPlacement::STATUS_APPLIED,
                'matched_user_id' => $user->id,
                'penempatan_kamar_id' => $placement->id,
                'applied_at' => now(),
            ]);

            AuditLogService::log($user, 'pending_room_placement_applied', $placement, null, [
                'pending_room_placement_id' => $pending->id,
                'identifier' => $pending->identifier,
                'kamar_id' => $room->id,
                'gedung_id' => $pending->gedung_id,
            ]);

            return $placement->load('kamar.lantai.gedung');
        });
    }
}
