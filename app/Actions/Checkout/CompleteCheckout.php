<?php

namespace App\Actions\Checkout;

use App\Enums\CheckoutRequestStatus;
use App\Enums\ResidenceEvent;
use App\Enums\RoomInspectionStatus;
use App\Models\CheckoutRequest;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\PenempatanKamar;
use App\Services\RoomReservations;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CompleteCheckout
{
    /**
     * @param  array{keys_returned?: bool, room_empty?: bool, admin_complete?: bool, room_status?: string|null}  $options
     */
    public function handle(CheckoutRequest $checkoutRequest, ?string $officerId = null, array $options = []): CheckoutRequest
    {
        return DB::transaction(function () use ($checkoutRequest, $officerId, $options): CheckoutRequest {
            $request = CheckoutRequest::query()
                ->with(['inspection.findings', 'mahasiswa'])
                ->lockForUpdate()
                ->findOrFail($checkoutRequest->id);

            if ($request->status === CheckoutRequestStatus::Selesai) {
                return $request;
            }

            if ($request->status === CheckoutRequestStatus::Ditolak) {
                throw ValidationException::withMessages(['checkout' => 'Pengajuan yang ditolak tidak dapat diselesaikan.']);
            }

            $placement = PenempatanKamar::query()->with('registration')->lockForUpdate()->findOrFail($request->penempatan_kamar_id);
            $room = Kamar::query()->with('lantai.gedung')->lockForUpdate()->findOrFail($placement->kamar_id);
            $building = $room->lantai?->gedung;
            $requiresGo = $building instanceof Gedung && $building->requiresGoInspection();
            $isRoomScope = $request->scope === CheckoutRequest::SCOPE_ROOM;

            $targetRequests = ($isRoomScope && filled($request->room_checkout_group_id))
                ? CheckoutRequest::query()
                    ->with(['inspection.findings', 'mahasiswa'])
                    ->where('room_checkout_group_id', $request->room_checkout_group_id)
                    ->whereNotIn('status', [CheckoutRequestStatus::Selesai, CheckoutRequestStatus::Ditolak])
                    ->lockForUpdate()
                    ->get()
                : collect([$request]);

            if ($targetRequests->isEmpty()) {
                return $request->fresh(['placement.kamar', 'mahasiswa']);
            }

            $activeBeforeCount = PenempatanKamar::query()
                ->whereBelongsTo($room, 'kamar')
                ->where('status', 'aktif')
                ->count();
            $emptiesRoom = $isRoomScope || $activeBeforeCount <= $targetRequests->count();
            $requiresGo = $building instanceof Gedung && $building->requiresGoInspection() && $emptiesRoom;

            $keysReturned = array_key_exists('keys_returned', $options) ? (bool) $options['keys_returned'] : true;
            $roomEmpty = array_key_exists('room_empty', $options) ? (bool) $options['room_empty'] : $emptiesRoom;
            $adminComplete = array_key_exists('admin_complete', $options) ? (bool) $options['admin_complete'] : true;
            $roomStatusChoice = $emptiesRoom
                ? (in_array($options['room_status'] ?? null, ['ready', 'maintenance'], true) ? (string) $options['room_status'] : 'ready')
                : null;

            $inspectionDone = $targetRequests->contains(
                fn (CheckoutRequest $item): bool => $item->inspection?->status === RoomInspectionStatus::Selesai
            );
            $hasFindings = $targetRequests->contains(
                fn (CheckoutRequest $item): bool => $item->inspection !== null && $item->inspection->findings->isNotEmpty()
            );

            $finalizationChecklist = [
                'keys_returned' => $keysReturned,
                'room_empty' => $roomEmpty,
                'admin_complete' => $adminComplete,
                'room_status_choice' => $roomStatusChoice,
                'requires_go_inspection' => $requiresGo,
                'bypassed_go_inspection' => $requiresGo && ! $inspectionDone,
            ];

            $finalizedAny = false;
            foreach ($targetRequests as $target) {
                $targetPlacement = $target->id === $request->id
                    ? $placement
                    : PenempatanKamar::query()->with('registration')->lockForUpdate()->find($target->penempatan_kamar_id);

                if ($targetPlacement === null || $targetPlacement->status !== 'aktif') {
                    if ($target->id === $request->id && $targetRequests->count() === 1) {
                        throw ValidationException::withMessages(['placement' => 'Penempatan kamar sudah tidak aktif.']);
                    }

                    continue;
                }

                $endedPeriodeId = $targetPlacement->periode_id;
                $targetPlacement->update(['status' => 'berakhir', 'tanggal_selesai' => now()->toDateString()]);
                $target->mahasiswa()->update(['status_huni' => 'keluar']);
                $target->mahasiswa->residenceHistories()->create([
                    'event' => ResidenceEvent::CheckedOut,
                    'occurred_at' => now(),
                ]);

                if ($targetPlacement->registration !== null) {
                    $targetPlacement->registration->update([
                        'keys_returned_at' => $keysReturned ? now() : $targetPlacement->registration->keys_returned_at,
                        'keys_returned_by' => $keysReturned ? $officerId : $targetPlacement->registration->keys_returned_by,
                        'return_condition' => ($roomStatusChoice === 'maintenance' || $hasFindings) ? 'damaged' : 'ready',
                        'ended_at' => now(),
                        'allocation_status' => 'released',
                    ]);
                }

                app(ActivateUpcomingHunianPlacement::class)->handle($target->mahasiswa, $endedPeriodeId, $officerId);

                $target->update([
                    'status' => CheckoutRequestStatus::Selesai,
                    'disetujui_at' => $target->disetujui_at ?? now(),
                    'selesai_at' => now(),
                    'diproses_oleh' => $officerId,
                    'finalization_checklist' => $finalizationChecklist,
                ]);
                $finalizedAny = true;
            }

            if (! $finalizedAny) {
                throw ValidationException::withMessages(['placement' => 'Penempatan kamar sudah tidak aktif.']);
            }

            if ($emptiesRoom) {
                if ($roomStatusChoice === 'maintenance') {
                    $room->update(['status' => 'maintenance']);
                } else {
                    $activeOccupants = PenempatanKamar::query()
                        ->whereBelongsTo($room, 'kamar')
                        ->where('status', 'aktif')
                        ->count();
                    $occupied = $activeOccupants + app(RoomReservations::class)->count($room);
                    $room->update(['status' => match (true) {
                        $occupied === 0 => 'kosong',
                        $occupied >= $room->kapasitas => 'penuh',
                        default => 'terisi_sebagian',
                    }]);
                }
            }

            return $request->fresh(['placement.kamar', 'mahasiswa']);
        });
    }
}
