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
            'rooms' => RoomEligibility::available()
                ->when($facilitator, fn ($query) => $query->whereHas('lantai', fn ($floors) => $floors->whereIn('gedung_id', $buildings)))
                ->get()
                ->filter(fn (Kamar $room): bool => RoomEligibility::allowsType($room->lantai->gedung, $room->tipe_kamar, $room->kapasitas)
                    && $room->penempatanKamar()->where('status', 'aktif')->count() === 0
                    && app(RoomReservations::class)->count($room) === 0)
                ->each(function (Kamar $room): void {
                    $room->setAttribute('room_gender', RoomEligibility::roomGender($room->lantai->gedung, $room->tipe_kamar));
                    $room->setAttribute('capacity_unit', RoomEligibility::roomCapacityUnit($room->lantai->gedung, $room->tipe_kamar));
                })
                ->values(),
            'publicBookingCatalog' => PublicStayApplicationController::availableCatalog($facilitator ? array_values($buildings) : null),
            'stays' => ResidenceRegistration::with(['studentProfile.user', 'placement.kamar.lantai.gedung', 'reservedRoom.lantai.gedung', 'tagihan', 'application'])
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
            'stay_kind' => ['required', 'in:non_student,summer_course'],
            'institution' => ['nullable', 'required_if:stay_kind,summer_course', 'string', 'max:255'],
            'rate_unit' => ['nullable', 'in:day,month,semester,year'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'client_profile_category' => ['nullable', 'in:local_non_kipk,international_student,non_student'],
            'kamar_id' => ['required_without:kamar_ids', 'nullable', 'uuid', 'exists:kamar,id'],
            'kamar_ids' => ['required_without:kamar_id', 'nullable', 'array', 'min:1', 'max:20'],
            'kamar_ids.*' => ['required', 'uuid', 'exists:kamar,id', 'distinct'],
            'starts_at' => ['required', 'date', 'after_or_equal:today'],
            'ends_at' => ['required', 'date', 'after:starts_at'],
        ], [
            'institution.required_if' => 'Nama instansi / kampus penyelenggara wajib diisi untuk Summer Course.',
            'kamar_ids.required_without' => 'Pilih minimal satu kamar kosong terlebih dahulu.',
        ]);

        $usedMultiPicker = ! empty($data['kamar_ids']);
        /** @var list<string> $roomIds */
        $roomIds = $usedMultiPicker
            ? array_values(array_unique(array_map('strval', $data['kamar_ids'])))
            : [(string) $data['kamar_id']];

        if (! $isManager) {
            abort_unless($data['stay_kind'] === 'non_student', 403);
            $rooms = Kamar::with('lantai')->whereIn('id', $roomIds)->get();
            abort_unless($rooms->count() === count($roomIds), 403);
            foreach ($rooms as $room) {
                abort_unless(ResidenceBuildingAccess::allows($request->user(), $room->lantai->gedung_id), 403);
            }
        }
        if (in_array($data['stay_kind'], ['non_student', 'summer_course'], true)) {
            $data['client_profile_category'] ??= 'non_student';
            if ($data['stay_kind'] === 'non_student') {
                $data['client_profile_category'] = 'non_student';
            }
        }
        $data['client_profile_category'] ??= 'non_student';
        $data['rate_unit'] ??= 'day';

        $created = $create->handleMultiple($data, $roomIds, $request->user(), requireEmptyRooms: $usedMultiPicker);

        return back()->with('toast', [
            'type' => 'success',
            'message' => $created->count() > 1
                ? $created->count().' kamar dan tagihan hunian berhasil dicatat.'
                : 'Hunian sementara dan invoice berhasil dicatat.',
        ]);
    }
}
