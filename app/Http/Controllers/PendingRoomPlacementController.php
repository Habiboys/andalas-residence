<?php

namespace App\Http\Controllers;

use App\Actions\Placement\ApplyPendingRoomPlacement;
use App\Models\Kamar;
use App\Models\PendingRoomPlacement;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\User;
use App\Services\AuditLogService;
use App\Services\ResidenceBuildingAccess;
use App\Services\RoomReservations;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PendingRoomPlacementController extends Controller
{
    public function store(Request $request, ApplyPendingRoomPlacement $applier): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->hasAnyRole(['fasilitator', 'superadmin', 'staff_admin']), 403);

        $validated = $request->validate([
            'identifier' => ['required', 'string', 'min:3', 'max:190'],
            'kamar_id' => ['required', 'uuid', 'exists:kamar,id'],
            'catatan' => ['nullable', 'string', 'max:500'],
        ], [
            'identifier.required' => 'Masukkan NIM, email, atau akun SSO penghuni.',
            'kamar_id.required' => 'Pilih nomor kamar penghuni.',
        ]);

        $rawIdentifier = trim((string) $validated['identifier']);
        $normalized = PendingRoomPlacement::normalizeIdentifier($rawIdentifier);
        $identifierType = PendingRoomPlacement::detectType($rawIdentifier);

        $room = Kamar::query()->with('lantai.gedung')->findOrFail($validated['kamar_id']);
        $buildingId = $room->lantai->gedung_id;

        if ($user->hasRole('fasilitator') && ! $user->hasRole('superadmin')) {
            abort_unless(ResidenceBuildingAccess::allows($user, $buildingId), 403);
        }

        $matchedUser = User::query()
            ->with('mahasiswaProfil')
            ->where(function ($query) use ($normalized): void {
                $query->whereRaw('LOWER(email) = ?', [$normalized])
                    ->orWhereRaw('LOWER(nim_nip) = ?', [$normalized])
                    ->orWhereHas('mahasiswaProfil', fn ($p) => $p->whereRaw('LOWER(email_pribadi) = ?', [$normalized]));
            })
            ->first();

        if ($matchedUser?->mahasiswaProfil?->penempatanKamar()->where('status', 'aktif')->exists()) {
            throw ValidationException::withMessages([
                'identifier' => "Penghuni {$matchedUser->nama} sudah memiliki penempatan kamar aktif saat ini.",
            ]);
        }

        $pending = DB::transaction(function () use ($user, $room, $buildingId, $rawIdentifier, $normalized, $identifierType, $validated): PendingRoomPlacement {
            $lockedRoom = Kamar::query()->lockForUpdate()->findOrFail($room->id);

            $duplicate = PendingRoomPlacement::query()
                ->where('status', PendingRoomPlacement::STATUS_WAITING)
                ->where('normalized_identifier', $normalized)
                ->lockForUpdate()
                ->exists();

            if ($duplicate) {
                throw ValidationException::withMessages([
                    'identifier' => 'NIM / email tersebut sudah tercatat dalam antrean penempatan penghuni.',
                ]);
            }

            $activeOccupants = PenempatanKamar::query()
                ->where('kamar_id', $lockedRoom->id)
                ->where('status', 'aktif')
                ->count();
            $waitingPrePlacements = PendingRoomPlacement::query()
                ->where('kamar_id', $lockedRoom->id)
                ->where('status', PendingRoomPlacement::STATUS_WAITING)
                ->count();
            $reservedSlots = app(RoomReservations::class)->count($lockedRoom);

            if (($activeOccupants + $waitingPrePlacements + $reservedSlots) >= (int) $lockedRoom->kapasitas) {
                throw ValidationException::withMessages([
                    'kamar_id' => "Kamar {$lockedRoom->nomor_kamar} sudah penuh (kapasitas {$lockedRoom->kapasitas} penghuni).",
                ]);
            }

            $periodId = Periode::where('status', 'aktif')->value('id');

            $created = PendingRoomPlacement::create([
                'gedung_id' => $buildingId,
                'kamar_id' => $lockedRoom->id,
                'periode_id' => $periodId,
                'identifier' => $rawIdentifier,
                'normalized_identifier' => $normalized,
                'identifier_type' => $identifierType,
                'status' => PendingRoomPlacement::STATUS_WAITING,
                'catatan' => filled($validated['catatan'] ?? null) ? trim((string) $validated['catatan']) : null,
                'created_by' => $user->id,
            ]);

            AuditLogService::log($user, 'pending_room_placement_created', $created, null, [
                'identifier' => $rawIdentifier,
                'kamar_id' => $lockedRoom->id,
                'gedung_id' => $buildingId,
            ]);

            return $created;
        });

        if ($matchedUser !== null && $matchedUser->mahasiswaProfil !== null && $matchedUser->mahasiswaProfil->hasCompleteHousingIdentity()) {
            $applied = $applier->applyForUser($matchedUser);
            if ($applied !== null) {
                return back()->with('toast', [
                    'type' => 'success',
                    'message' => "Akun {$matchedUser->nama} ditemukan dengan data diri lengkap dan langsung ditempatkan ke Kamar {$room->nomor_kamar}.",
                ]);
            }
        }

        return back()->with('toast', [
            'type' => 'success',
            'message' => "Penempatan pra-daftar ({$pending->identifier} → Kamar {$room->nomor_kamar}) tersimpan. Penghuni akan otomatis masuk kamar setelah melengkapi data diri.",
        ]);
    }

    public function destroy(Request $request, PendingRoomPlacement $pendingRoomPlacement): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->hasAnyRole(['fasilitator', 'superadmin', 'staff_admin']), 403);

        if ($user->hasRole('fasilitator') && ! $user->hasRole('superadmin')) {
            abort_unless(ResidenceBuildingAccess::allows($user, $pendingRoomPlacement->gedung_id), 403);
        }

        if ($pendingRoomPlacement->status !== PendingRoomPlacement::STATUS_WAITING) {
            throw ValidationException::withMessages([
                'placement' => 'Penempatan yang sudah terpasang atau dibatalkan tidak dapat dibatalkan ulang.',
            ]);
        }

        $pendingRoomPlacement->update(['status' => PendingRoomPlacement::STATUS_CANCELLED]);
        AuditLogService::log($user, 'pending_room_placement_cancelled', $pendingRoomPlacement, null, [
            'identifier' => $pendingRoomPlacement->identifier,
        ]);

        return back()->with('toast', [
            'type' => 'success',
            'message' => 'Penempatan pra-daftar berhasil dibatalkan.',
        ]);
    }
}
