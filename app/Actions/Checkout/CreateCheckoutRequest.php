<?php

namespace App\Actions\Checkout;

use App\Enums\CheckoutRequestStatus;
use App\Enums\RoomInspectionStatus;
use App\Models\CheckoutRequest;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\MahasiswaProfil;
use App\Models\PenempatanKamar;
use App\Models\User;
use App\Notifications\ResidenceWorkflowNotification;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CreateCheckoutRequest
{
    public function handle(
        MahasiswaProfil $mahasiswa,
        ?string $reason = null,
        string $scope = CheckoutRequest::SCOPE_INDIVIDUAL,
        ?string $requestedByUserId = null,
    ): CheckoutRequest {
        $normalizedScope = $scope === CheckoutRequest::SCOPE_ROOM
            ? CheckoutRequest::SCOPE_ROOM
            : CheckoutRequest::SCOPE_INDIVIDUAL;
        $created = false;
        /** @var list<User> $roommateRecipients */
        $roommateRecipients = [];

        $checkout = DB::transaction(function () use ($mahasiswa, $reason, $normalizedScope, $requestedByUserId, &$created, &$roommateRecipients): CheckoutRequest {
            $mahasiswa = MahasiswaProfil::query()->with('user')->lockForUpdate()->findOrFail($mahasiswa->id);
            if ($mahasiswa->status_huni !== 'aktif') {
                throw ValidationException::withMessages(['placement' => 'Checkout hanya tersedia setelah pendaftaran hunian selesai.']);
            }

            $placement = PenempatanKamar::query()
                ->with(['kamar.lantai.gedung', 'registration'])
                ->whereBelongsTo($mahasiswa, 'mahasiswa')
                ->where('status', 'aktif')
                ->latest('tanggal_mulai')
                ->first();

            if (! $placement) {
                throw ValidationException::withMessages(['placement' => 'Mahasiswa tidak memiliki penempatan aktif.']);
            }

            $room = Kamar::query()->lockForUpdate()->findOrFail($placement->kamar_id);
            $building = $placement->kamar?->lantai?->gedung;
            $requiresGo = $building instanceof Gedung && $building->requiresGoInspection();
            $requesterId = $requestedByUserId ?? $mahasiswa->user_id;

            $existingRoomCheckout = CheckoutRequest::query()
                ->with('requestedBy:id,nama')
                ->where('scope', CheckoutRequest::SCOPE_ROOM)
                ->whereNotIn('status', [CheckoutRequestStatus::Selesai, CheckoutRequestStatus::Ditolak])
                ->whereHas('placement', fn ($q) => $q->where('kamar_id', $room->id)->where('status', 'aktif'))
                ->first();

            if ($normalizedScope === CheckoutRequest::SCOPE_ROOM) {
                if ($existingRoomCheckout !== null) {
                    $ownInGroup = CheckoutRequest::query()
                        ->whereBelongsTo($placement, 'placement')
                        ->where('room_checkout_group_id', $existingRoomCheckout->room_checkout_group_id)
                        ->first();

                    if ($existingRoomCheckout->requested_by === $requesterId && $ownInGroup !== null) {
                        return $ownInGroup->load(['inspection', 'requestedBy:id,nama', 'placement.kamar.lantai.gedung', 'mahasiswa.user']);
                    }

                    $requesterName = $existingRoomCheckout->requestedBy?->nama ?? 'rekan sekamar';

                    throw ValidationException::withMessages([
                        'checkout' => "Check-Out Sekamar untuk kamar ini sudah diajukan oleh {$requesterName}.",
                    ]);
                }

                $activePlacements = PenempatanKamar::query()
                    ->with('mahasiswa.user')
                    ->where('kamar_id', $room->id)
                    ->where('status', 'aktif')
                    ->get();

                $groupId = (string) Str::uuid();
                $primaryRequest = null;

                foreach ($activePlacements as $activePlacement) {
                    $existing = CheckoutRequest::query()
                        ->whereBelongsTo($activePlacement, 'placement')
                        ->whereNotIn('status', [CheckoutRequestStatus::Selesai, CheckoutRequestStatus::Ditolak])
                        ->first();

                    if ($existing !== null) {
                        $existing->update([
                            'scope' => CheckoutRequest::SCOPE_ROOM,
                            'requested_by' => $requesterId,
                            'room_checkout_group_id' => $groupId,
                            'alasan' => filled($existing->alasan) ? $existing->alasan : $reason,
                        ]);
                        $record = $existing;
                    } else {
                        $record = CheckoutRequest::create([
                            'mahasiswa_id' => $activePlacement->mahasiswa_id,
                            'penempatan_kamar_id' => $activePlacement->id,
                            'status' => CheckoutRequestStatus::Diajukan,
                            'scope' => CheckoutRequest::SCOPE_ROOM,
                            'requested_by' => $requesterId,
                            'room_checkout_group_id' => $groupId,
                            'alasan' => $reason,
                            'diajukan_at' => now(),
                        ]);
                    }

                    if ($requiresGo) {
                        $record->inspection()->firstOrCreate([], [
                            'status' => RoomInspectionStatus::Menunggu,
                        ]);
                    }

                    if ($activePlacement->id === $placement->id) {
                        $primaryRequest = $record;
                    } elseif ($activePlacement->mahasiswa?->user !== null && $activePlacement->mahasiswa->user->id !== $requesterId) {
                        $roommateRecipients[] = $activePlacement->mahasiswa->user;
                    }
                }

                $created = true;

                return ($primaryRequest ?? $activePlacements->first()?->checkoutRequests()->latest()->firstOrFail())
                    ->load(['inspection', 'requestedBy:id,nama', 'placement.kamar.lantai.gedung', 'mahasiswa.user']);
            }

            $existing = CheckoutRequest::query()
                ->whereBelongsTo($placement, 'placement')
                ->whereNotIn('status', [CheckoutRequestStatus::Selesai, CheckoutRequestStatus::Ditolak])
                ->first();

            if ($existing !== null) {
                return $existing->load(['inspection', 'requestedBy:id,nama', 'placement.kamar.lantai.gedung', 'mahasiswa.user']);
            }

            if ($existingRoomCheckout !== null) {
                $requesterName = $existingRoomCheckout->requestedBy?->nama ?? 'rekan sekamar';

                throw ValidationException::withMessages([
                    'checkout' => "Kamar Anda sudah dalam pengajuan Check-Out Sekamar oleh {$requesterName}.",
                ]);
            }

            $request = CheckoutRequest::create([
                'mahasiswa_id' => $mahasiswa->id,
                'penempatan_kamar_id' => $placement->id,
                'status' => CheckoutRequestStatus::Diajukan,
                'scope' => CheckoutRequest::SCOPE_INDIVIDUAL,
                'requested_by' => $requesterId,
                'alasan' => $reason,
                'diajukan_at' => now(),
            ]);

            $activePlacementsCount = PenempatanKamar::query()
                ->where('kamar_id', $room->id)
                ->where('status', 'aktif')
                ->count();
            $pendingRoomRequests = CheckoutRequest::query()
                ->whereNotIn('status', [CheckoutRequestStatus::Selesai, CheckoutRequestStatus::Ditolak])
                ->whereHas('placement', fn ($q) => $q->where('kamar_id', $room->id)->where('status', 'aktif'))
                ->get();
            $roomEmptying = $activePlacementsCount <= 1 || $pendingRoomRequests->count() >= $activePlacementsCount;

            if ($requiresGo && $roomEmptying) {
                foreach ($pendingRoomRequests as $pendingReq) {
                    $pendingReq->inspection()->firstOrCreate([], [
                        'status' => RoomInspectionStatus::Menunggu,
                    ]);
                }
            }

            $created = true;

            return $request->load(['inspection', 'requestedBy:id,nama', 'placement.kamar.lantai.gedung', 'mahasiswa.user']);
        });

        if ($created) {
            $this->notifyBuildingOfficers($checkout);
            $this->notifyRoommates($checkout, $roommateRecipients);
        }

        return $checkout;
    }

    private function notifyBuildingOfficers(CheckoutRequest $checkout): void
    {
        $room = $checkout->placement?->kamar;
        $building = $room?->lantai?->gedung;
        if ($room === null || $building === null) {
            return;
        }

        $buildingRequiresGo = $building->requiresGoInspection();
        $isRoomScope = $checkout->scope === CheckoutRequest::SCOPE_ROOM;
        $studentName = $checkout->mahasiswa?->user->nama ?? 'Penghuni';

        $activePlacementsCount = PenempatanKamar::query()
            ->where('kamar_id', $room->id)
            ->where('status', 'aktif')
            ->count();

        $pendingCheckoutsCount = CheckoutRequest::query()
            ->whereNotIn('status', [CheckoutRequestStatus::Selesai, CheckoutRequestStatus::Ditolak])
            ->whereHas('placement', fn ($q) => $q->where('kamar_id', $room->id)->where('status', 'aktif'))
            ->count();

        $allOut = $isRoomScope || $activePlacementsCount <= 1 || ($activePlacementsCount > 0 && $pendingCheckoutsCount >= $activePlacementsCount);
        $needsGo = $buildingRequiresGo && $allOut;
        $scopeLabel = $isRoomScope ? 'Check-Out Sekamar' : 'Check-Out Sendiri';

        if ($needsGo) {
            $subject = 'Kamar Checkout Siap Dicek GO';
            $message = $activePlacementsCount <= 1
                ? "{$studentName} (penghuni tunggal) mengajukan {$scopeLabel} dari {$building->nama_gedung} Kamar {$room->nomor_kamar}. Mohon GO segera melakukan pengecekan kondisi kamar."
                : "Seluruh penghuni {$building->nama_gedung} Kamar {$room->nomor_kamar} (termasuk {$studentName}, {$scopeLabel}) telah mengajukan checkout. Mohon GO segera melakukan pengecekan kondisi kamar.";
        } elseif (! $buildingRequiresGo) {
            $subject = 'Pengajuan Checkout Penghuni';
            $message = "{$studentName} mengajukan {$scopeLabel} dari {$building->nama_gedung} Kamar {$room->nomor_kamar}. Gedung ini tidak memerlukan inspeksi GO dan dapat langsung difinalisasi oleh fasilitator.";
        } else {
            $subject = 'Pengajuan Checkout Per Orang';
            $message = "{$studentName} mengajukan {$scopeLabel} dari {$building->nama_gedung} Kamar {$room->nomor_kamar}. Masih terdapat penghuni lain di kamar ini sehingga tidak memerlukan inspeksi GO dan dapat langsung difinalisasi oleh fasilitator.";
        }

        /** @var Collection<int, User> $buildingGos */
        $buildingGos = collect();
        if ($needsGo) {
            $buildingGos = User::query()
                ->whereHas('roles', fn ($q) => $q->where('name', 'go')->where('guard_name', 'web'))
                ->whereHas('fasilitatorWilayah', fn ($q) => $q->where('gedung_id', $building->id))
                ->get();
            if ($buildingGos->isEmpty()) {
                $buildingGos = User::query()
                    ->whereHas('roles', fn ($q) => $q->where('name', 'go')->where('guard_name', 'web'))
                    ->get();
            }
        }

        $buildingFacilitators = User::query()
            ->whereHas('roles', fn ($q) => $q->where('name', 'fasilitator')->where('guard_name', 'web'))
            ->whereHas('fasilitatorWilayah', fn ($q) => $q->where('gedung_id', $building->id))
            ->get();

        $recipients = $buildingGos->merge($buildingFacilitators)->unique('id');
        $registrationId = $checkout->placement->registration?->id;
        foreach ($recipients as $recipient) {
            $recipient->notify(new ResidenceWorkflowNotification($subject, $message, $registrationId));
        }
    }

    /**
     * @param  list<User>  $roommates
     */
    private function notifyRoommates(CheckoutRequest $checkout, array $roommates): void
    {
        if ($roommates === []) {
            return;
        }

        $room = $checkout->placement?->kamar;
        $building = $room?->lantai?->gedung;
        $requesterName = $checkout->requestedBy?->nama ?? $checkout->mahasiswa?->user?->nama ?? 'Rekan sekamar';
        $roomLabel = $building !== null && $room !== null
            ? "{$building->nama_gedung} Kamar {$room->nomor_kamar}"
            : 'kamar Anda';

        $subject = 'Check-Out Sekamar Telah Diajukan';
        $message = "{$requesterName} telah mengajukan Check-Out Sekamar untuk {$roomLabel}. Anda otomatis tergabung dalam pengajuan ini dan tidak perlu mengajukan ulang.";

        foreach ($roommates as $roommate) {
            $roommate->notify(new ResidenceWorkflowNotification($subject, $message, null));
        }
    }
}
