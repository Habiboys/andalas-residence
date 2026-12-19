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

    public function replaceOccupant(Request $request, ApplyPendingRoomPlacement $applier): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->hasAnyRole(['fasilitator', 'superadmin', 'staff_admin']), 403);

        $validated = $request->validate([
            'kamar_id' => ['required', 'uuid', 'exists:kamar,id'],
            'target_kind' => ['required', 'in:active,waiting'],
            'target_id' => ['required', 'uuid'],
            'identifier' => ['required', 'string', 'min:3', 'max:190'],
            'catatan' => ['nullable', 'string', 'max:500'],
        ], [
            'identifier.required' => 'Masukkan NIM, email, atau akun SSO pengganti.',
            'target_id.required' => 'Pilih penghuni yang akan dikoreksi.',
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

        $pending = DB::transaction(function () use ($user, $room, $buildingId, $validated, $rawIdentifier, $normalized, $identifierType, $matchedUser): PendingRoomPlacement {
            $lockedRoom = Kamar::query()->lockForUpdate()->findOrFail($room->id);
            $replacedLabel = '';

            if ($validated['target_kind'] === 'active') {
                $placement = PenempatanKamar::query()
                    ->with('mahasiswa.user')
                    ->where('id', $validated['target_id'])
                    ->where('kamar_id', $lockedRoom->id)
                    ->where('status', 'aktif')
                    ->lockForUpdate()
                    ->first();

                if ($placement === null) {
                    throw ValidationException::withMessages([
                        'target_id' => 'Penghuni aktif yang dipilih tidak lagi berada di kamar ini.',
                    ]);
                }

                if ($matchedUser?->mahasiswaProfil !== null) {
                    $alreadyElsewhere = $matchedUser->mahasiswaProfil
                        ->penempatanKamar()
                        ->where('status', 'aktif')
                        ->whereKeyNot($placement->id)
                        ->exists();
                    if ($alreadyElsewhere) {
                        throw ValidationException::withMessages([
                            'identifier' => "Penghuni {$matchedUser->nama} sudah memiliki penempatan kamar aktif lain saat ini.",
                        ]);
                    }
                }

                $replacedLabel = $placement->mahasiswa?->user?->nama ?? $placement->id;
                $oldProfile = $placement->mahasiswa;

                $placement->update([
                    'status' => 'berakhir',
                    'tanggal_selesai' => today(),
                    'catatan' => trim(($placement->catatan ? $placement->catatan.' · ' : '').'Dikoreksi fasilitator melalui Penempatan Penghuni.'),
                ]);

                if ($oldProfile !== null && ! $oldProfile->penempatanKamar()->where('status', 'aktif')->exists()) {
                    $oldProfile->update(['status_huni' => 'keluar']);
                }

                PendingRoomPlacement::query()
                    ->where('penempatan_kamar_id', $placement->id)
                    ->where('status', PendingRoomPlacement::STATUS_APPLIED)
                    ->update(['status' => PendingRoomPlacement::STATUS_CANCELLED]);
            } else {
                $existingPending = PendingRoomPlacement::query()
                    ->where('id', $validated['target_id'])
                    ->where('kamar_id', $lockedRoom->id)
                    ->where('status', PendingRoomPlacement::STATUS_WAITING)
                    ->lockForUpdate()
                    ->first();

                if ($existingPending === null) {
                    throw ValidationException::withMessages([
                        'target_id' => 'Data antrean penempatan yang dipilih tidak ditemukan atau sudah terpasang.',
                    ]);
                }

                if ($matchedUser?->mahasiswaProfil?->penempatanKamar()->where('status', 'aktif')->exists()) {
                    throw ValidationException::withMessages([
                        'identifier' => "Penghuni {$matchedUser->nama} sudah memiliki penempatan kamar aktif saat ini.",
                    ]);
                }

                $replacedLabel = $existingPending->identifier;
                $existingPending->update(['status' => PendingRoomPlacement::STATUS_CANCELLED]);
            }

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
                    'kamar_id' => "Kamar {$lockedRoom->nomor_kamar} tidak memiliki slot kosong setelah pelepasan penghuni.",
                ]);
            }

            if ($lockedRoom->status !== 'maintenance') {
                $occupied = $activeOccupants + $reservedSlots;
                $lockedRoom->update([
                    'status' => match (true) {
                        $occupied <= 0 => 'kosong',
                        $occupied >= (int) $lockedRoom->kapasitas => 'penuh',
                        default => 'terisi_sebagian',
                    },
                ]);
            }

            $periodId = Periode::where('status', 'aktif')->value('id');
            $note = filled($validated['catatan'] ?? null)
                ? trim((string) $validated['catatan'])
                : ($replacedLabel !== '' ? "Koreksi penempatan menggantikan {$replacedLabel}" : null);

            $created = PendingRoomPlacement::create([
                'gedung_id' => $buildingId,
                'kamar_id' => $lockedRoom->id,
                'periode_id' => $periodId,
                'identifier' => $rawIdentifier,
                'normalized_identifier' => $normalized,
                'identifier_type' => $identifierType,
                'status' => PendingRoomPlacement::STATUS_WAITING,
                'catatan' => $note,
                'created_by' => $user->id,
            ]);

            AuditLogService::log($user, 'pending_room_placement_replaced', $created, [
                'target_kind' => $validated['target_kind'],
                'target_id' => $validated['target_id'],
                'replaced_label' => $replacedLabel,
            ], [
                'identifier' => $rawIdentifier,
                'kamar_id' => $lockedRoom->id,
                'gedung_id' => $buildingId,
            ]);

            return $created;
        });

        $freshMatched = $matchedUser?->fresh('mahasiswaProfil');
        if ($freshMatched !== null && $freshMatched->mahasiswaProfil !== null && $freshMatched->mahasiswaProfil->hasCompleteHousingIdentity()) {
            $applied = $applier->applyForUser($freshMatched);
            if ($applied !== null) {
                return back()->with('toast', [
                    'type' => 'success',
                    'message' => "Penghuni Kamar {$room->nomor_kamar} berhasil dikoreksi. Akun {$freshMatched->nama} langsung aktif di kamar ini.",
                ]);
            }
        }

        return back()->with('toast', [
            'type' => 'success',
            'message' => "Penghuni Kamar {$room->nomor_kamar} berhasil dikoreksi menjadi {$pending->identifier}. Kamar akan otomatis aktif begitu penghuni melengkapi data diri.",
        ]);
    }
}
