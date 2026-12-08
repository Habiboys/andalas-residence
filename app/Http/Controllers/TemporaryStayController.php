<?php

namespace App\Http\Controllers;

use App\Actions\Registration\CreateTemporaryStay;
use App\Models\Kamar;
use App\Models\ResidenceRegistration;
use App\Notifications\ResidenceWorkflowNotification;
use App\Notifications\TemporaryStayEnded;
use App\Services\ResidenceBuildingAccess;
use App\Services\ResidenceWorkflowAccess;
use App\Services\RoomEligibility;
use App\Services\RoomReservations;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class TemporaryStayController extends Controller
{
    /** @return array<string, mixed> */
    public function payload(Request $request): array
    {
        $facilitator = $request->user()->hasRole('fasilitator');
        $buildings = ResidenceBuildingAccess::ids($request->user());

        return [
            'facilitator' => $facilitator,
            'rooms' => RoomEligibility::available()->when($facilitator, fn ($query) => $query->whereHas('lantai', fn ($floors) => $floors->whereIn('gedung_id', $buildings)))->get()->filter(fn (Kamar $room): bool => RoomEligibility::allowsType($room->lantai->gedung, $room->tipe_kamar, $room->kapasitas) && $room->penempatanKamar()->where('status', 'aktif')->count() + app(RoomReservations::class)->count($room) < $room->kapasitas)->each(function (Kamar $room): void {
                $room->setAttribute('room_gender', RoomEligibility::roomGender($room->lantai->gedung, $room->tipe_kamar));
                $room->setAttribute('capacity_unit', RoomEligibility::roomCapacityUnit($room->lantai->gedung, $room->tipe_kamar));
            })->values(),
            'stays' => ResidenceRegistration::with(['studentProfile.user', 'placement.kamar.lantai.gedung', 'reservedRoom.lantai.gedung', 'tagihan'])
                ->whereIn('stay_kind', ['summer_course', 'non_student'])
                ->when($facilitator, fn ($query) => $query->where(function ($q) use ($buildings): void {
                    $q->whereHas('placement.kamar.lantai', fn ($floors) => $floors->whereIn('gedung_id', $buildings))
                        ->orWhereHas('reservedRoom.lantai', fn ($floors) => $floors->whereIn('gedung_id', $buildings));
                }))
                ->latest()->get(),
            'notifications' => $request->user()->notifications()->whereIn('type', [TemporaryStayEnded::class, ResidenceWorkflowNotification::class])->latest()->limit(20)->get(['id', 'data']),
        ];
    }

    public function store(Request $request, CreateTemporaryStay $create): RedirectResponse
    {
        $isManager = ResidenceWorkflowAccess::manager($request->user());
        $isAssignedFacilitator = $request->user()->hasRole('fasilitator') && ResidenceBuildingAccess::ids($request->user()) !== [];
        abort_unless($isManager || $isAssignedFacilitator, 403);
        $data = $request->validate([
            'nama' => ['required', 'string', 'max:150'], 'nim_nip' => ['required', 'string', 'max:50'],
            'email' => ['nullable', 'email', 'max:255'], 'no_hp' => ['nullable', 'string', 'max:20'],
            'gender' => ['required', 'in:laki_laki,perempuan'],
            'guest_count' => ['nullable', 'integer', 'min:1', 'max:50'],
            'stay_kind' => ['required', 'in:non_student'],
            'client_profile_category' => ['nullable', 'in:local_non_kipk,international_student,non_student'],
            'kamar_id' => ['required', 'uuid', 'exists:kamar,id'],
            'starts_at' => ['required', 'date', 'after_or_equal:today'],
            'ends_at' => ['required', 'date', 'after:starts_at'],
        ]);
        if (! $isManager && $request->user()->hasRole('fasilitator')) {
            abort_unless($data['stay_kind'] === 'non_student', 403);
            $room = Kamar::with('lantai')->whereKey($data['kamar_id'])->firstOrFail();
            abort_unless(ResidenceBuildingAccess::allows($request->user(), $room->lantai->gedung_id), 403);
        }
        if ($data['stay_kind'] === 'non_student') {
            $data['client_profile_category'] = 'non_student';
        }
        $data['client_profile_category'] ??= 'non_student';
        $create->handle($data, $request->user());

        return back()->with('toast', ['type' => 'success', 'message' => 'Hunian sementara dan invoice berhasil dicatat.']);
    }
}
