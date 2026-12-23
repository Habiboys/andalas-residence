<?php

namespace App\Http\Controllers;

use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\PendingRoomPlacement;
use App\Models\PenempatanKamar;
use App\Models\ResidenceRegistration;
use App\Models\RoomContract;
use App\Services\AuditLogService;
use App\Services\ResidenceBuildingAccess;
use App\Services\ResidencePhotoGallery;
use App\Services\RoomEligibility;
use App\Services\RoomReservations;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class KamarController extends Controller
{
    public function updateAvailability(Request $request, Lantai $lantai): RedirectResponse
    {
        $this->authorizeAnyPermission($request, ['gedung.manage', 'room-availability.manage']);
        if ($request->user()->hasRole('fasilitator') && ! $request->user()->hasRole('superadmin')) {
            abort_unless(ResidenceBuildingAccess::allows($request->user(), $lantai->gedung_id), 403);
        }
        $data = $request->validate(['booking_open' => ['required', 'boolean'], 'booking_priority' => ['required', 'integer', 'min:1', 'max:1000']]);
        DB::transaction(function () use ($lantai, $data): void {
            $lantai->gedung()->lockForUpdate()->firstOrFail();
            $lantai->update($data);
        });

        return back()->with('toast', ['type' => 'success', 'message' => 'Pembukaan dan prioritas lantai disimpan. Reservasi yang sudah dibuat tetap berlaku.']);
    }

    public function storeLantai(Request $request): RedirectResponse
    {
        $this->authorizePermission($request, 'gedung.manage');

        $validated = $request->validate([
            'gedung_id' => 'required|uuid|exists:gedung,id',
            'nomor_lantai' => 'required|integer|min:0',
            'nama_lantai' => 'required|string|max:100',
        ]);

        $lantai = Lantai::create([...$validated, 'booking_open' => false]);

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Lantai {$lantai->nama_lantai} berhasil ditambahkan.",
        ]);
    }

    public function updateLantai(Request $request, Lantai $lantai): RedirectResponse
    {
        $this->authorizePermission($request, 'gedung.manage');

        $validated = $request->validate([
            'nomor_lantai' => 'sometimes|integer|min:0',
            'nama_lantai' => 'sometimes|string|max:100',
        ]);

        $lantai->update($validated);

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Lantai {$lantai->nama_lantai} diperbarui.",
        ]);
    }

    public function destroyLantai(Request $request, Lantai $lantai): RedirectResponse
    {
        $this->authorizePermission($request, 'gedung.manage');

        if ($lantai->kamar()->whereHas('penempatanKamar', fn ($query) => $query->where('status', 'aktif'))->exists()) {
            return redirect()->back()->with('toast', [
                'type' => 'error',
                'message' => "Lantai {$lantai->nama_lantai} tidak dapat dihapus karena masih ada kamar yang berisi penghuni aktif.",
            ]);
        }

        $roomIds = $lantai->kamar()->pluck('id')->all();
        if ($roomIds !== [] && PendingRoomPlacement::whereIn('kamar_id', $roomIds)->where('status', PendingRoomPlacement::STATUS_WAITING)->exists()) {
            return redirect()->back()->with('toast', [
                'type' => 'error',
                'message' => "Lantai {$lantai->nama_lantai} tidak dapat dihapus karena masih ada penempatan penghuni yang menunggu.",
            ]);
        }

        $buildingId = $lantai->gedung_id;
        DB::transaction(function () use ($lantai, $roomIds): void {
            if ($roomIds !== []) {
                PenempatanKamar::whereIn('kamar_id', $roomIds)->where('status', '!=', 'aktif')->update(['kamar_id' => null]);
                RoomContract::whereIn('kamar_id', $roomIds)->update(['kamar_id' => null]);
                ResidenceRegistration::whereIn('reserved_room_id', $roomIds)->update(['reserved_room_id' => null]);
            }
            $lantai->delete();
        });

        return redirect()->route('andalas.gedung.show', $buildingId)->with('toast', [
            'type' => 'success',
            'message' => 'Lantai dihapus.',
        ]);
    }

    private function authorizeRoomManagement(Request $request, string $gedungId): void
    {
        $user = $request->user();
        if ($user->can('gedung.manage')) {
            return;
        }
        if ($user->hasRole('fasilitator') && ResidenceBuildingAccess::allows($user, $gedungId)) {
            return;
        }

        abort(403, 'Anda tidak memiliki izin mengelola kamar pada gedung ini.');
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            ...app(ResidencePhotoGallery::class)->rules(),
            'lantai_id' => 'required|uuid|exists:lantai,id',
            'nomor_kamar' => 'required|string|max:20',
            'kapasitas' => 'required|integer|min:1|max:10',
            'tipe_kamar' => ['nullable', Rule::exists('room_types', 'code')],
            'tarif_per_periode' => 'nullable|numeric|min:0',
            'status' => 'nullable|in:kosong,terisi_sebagian,penuh,maintenance',
            'foto' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:2048'],
        ]);

        $building = Lantai::findOrFail($validated['lantai_id'])->gedung;
        $this->authorizeRoomManagement($request, $building->id);
        if (! RoomEligibility::allowsType($building, $validated['tipe_kamar'] ?? 'standar', (int) $validated['kapasitas'])) {
            throw ValidationException::withMessages(['tipe_kamar' => 'Tipe tidak aktif atau kapasitas melebihi batas master tipe gedung.']);
        }
        $kamar = new Kamar;
        app(ResidencePhotoGallery::class)->save($kamar, $request, [
            ...$validated,
            'status' => $validated['status'] ?? 'kosong',
            'tipe_kamar' => $validated['tipe_kamar'] ?? 'standar',
        ]);

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Kamar {$kamar->nomor_kamar} berhasil ditambahkan.",
        ]);
    }

    public function update(Request $request, Kamar $kamar): RedirectResponse
    {
        $this->authorizeRoomManagement($request, $kamar->lantai->gedung_id);

        $validated = $request->validate([
            ...app(ResidencePhotoGallery::class)->rules(),
            'nomor_kamar' => 'sometimes|string|max:20',
            'kapasitas' => 'sometimes|integer|min:1|max:10',
            'tipe_kamar' => ['sometimes', Rule::exists('room_types', 'code')],
            'tarif_per_periode' => 'nullable|numeric|min:0',
            'status' => 'sometimes|in:kosong,terisi_sebagian,penuh,maintenance',
            'foto' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:2048'],
            'remove_foto' => ['sometimes', 'boolean'],
        ]);

        $type = $validated['tipe_kamar'] ?? $kamar->tipe_kamar;
        $capacity = (int) ($validated['kapasitas'] ?? $kamar->kapasitas);
        $typeChanged = $type !== $kamar->tipe_kamar || $capacity !== $kamar->kapasitas;
        if ($typeChanged && ! RoomEligibility::allowsType($kamar->lantai->gedung, $type, $capacity)) {
            throw ValidationException::withMessages(['tipe_kamar' => 'Tipe tidak aktif atau kapasitas melebihi batas master tipe gedung.']);
        }
        app(ResidencePhotoGallery::class)->save($kamar, $request, $validated);

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Kamar {$kamar->nomor_kamar} diperbarui.",
        ]);
    }

    public function destroy(Request $request, Kamar $kamar): RedirectResponse
    {
        $kamar->loadMissing('lantai.gedung');
        $this->authorizeRoomManagement($request, $kamar->lantai->gedung_id);

        if ($kamar->penempatanKamar()->where('status', 'aktif')->exists()) {
            return redirect()->back()->with('toast', [
                'type' => 'error',
                'message' => "Kamar {$kamar->nomor_kamar} tidak dapat dihapus karena masih berisi penghuni aktif.",
            ]);
        }

        if (app(RoomReservations::class)->count($kamar) > 0) {
            return redirect()->back()->with('toast', [
                'type' => 'error',
                'message' => "Kamar {$kamar->nomor_kamar} tidak dapat dihapus karena sedang direservasi oleh pendaftar aktif.",
            ]);
        }

        if (PendingRoomPlacement::where('kamar_id', $kamar->id)->where('status', PendingRoomPlacement::STATUS_WAITING)->exists()) {
            return redirect()->back()->with('toast', [
                'type' => 'error',
                'message' => "Kamar {$kamar->nomor_kamar} tidak dapat dihapus karena masih memiliki penempatan penghuni yang menunggu.",
            ]);
        }

        $floorId = $kamar->lantai_id;
        $roomNumber = $kamar->nomor_kamar;
        $buildingName = $kamar->lantai?->gedung?->nama_gedung ?? 'Asrama';
        $before = $kamar->toArray();

        DB::transaction(function () use ($kamar, $roomNumber, $buildingName): void {
            $lockedRoom = Kamar::query()->lockForUpdate()->findOrFail($kamar->id);
            $noteTag = "Riwayat eks Kamar {$roomNumber} ({$buildingName})";

            PenempatanKamar::query()
                ->where('kamar_id', $lockedRoom->id)
                ->where('status', '!=', 'aktif')
                ->get()
                ->each(function (PenempatanKamar $placement) use ($noteTag): void {
                    $existingNote = trim((string) ($placement->catatan ?? ''));
                    $nextNote = str_contains($existingNote, $noteTag)
                        ? $existingNote
                        : trim(($existingNote !== '' ? $existingNote.' · ' : '').$noteTag);
                    $placement->update([
                        'kamar_id' => null,
                        'catatan' => $nextNote,
                    ]);
                });

            RoomContract::query()
                ->where('kamar_id', $lockedRoom->id)
                ->update(['kamar_id' => null]);

            ResidenceRegistration::query()
                ->where('reserved_room_id', $lockedRoom->id)
                ->update(['reserved_room_id' => null]);

            $lockedRoom->delete();
        });

        AuditLogService::log($request->user(), 'delete_kamar', $kamar, $before, null, $request);

        if ($request->user()->hasRole('fasilitator') && ! $request->user()->can('gedung.manage')) {
            return redirect()->route('fasilitator.kelola-kamar')->with('toast', [
                'type' => 'success',
                'message' => "Kamar {$roomNumber} berhasil dihapus.",
            ]);
        }

        return redirect()->route('andalas.lantai.show', $floorId)->with('toast', [
            'type' => 'success',
            'message' => "Kamar {$roomNumber} berhasil dihapus.",
        ]);
    }

    public function updateStatus(Request $request, Kamar $kamar): RedirectResponse
    {
        $user = $request->user();
        $canManageAll = $user->can('gedung.manage') || $user->can('room-availability.manage');
        $isFacilitator = $user->hasRole('fasilitator');

        abort_unless($canManageAll || $isFacilitator, 403);
        if ($isFacilitator && ! $user->hasRole('superadmin') && ! $user->can('gedung.manage')) {
            abort_unless(ResidenceBuildingAccess::allows($user, $kamar->lantai->gedung_id), 403);
        }

        $validated = $request->validate([
            'status' => ['required', Rule::in(['normal', 'maintenance', 'kosong', 'terisi_sebagian', 'penuh'])],
            'catatan' => ['nullable', 'string', 'max:500'],
        ]);

        $oldStatus = $kamar->status;
        $targetStatus = $oldStatus;

        DB::transaction(function () use ($kamar, $validated, &$targetStatus): void {
            $lockedRoom = Kamar::query()->lockForUpdate()->findOrFail($kamar->id);
            $activeCount = $lockedRoom->penempatanKamar()->where('status', 'aktif')->count();
            $normalStatus = $activeCount === 0
                ? 'kosong'
                : ($activeCount >= $lockedRoom->kapasitas ? 'penuh' : 'terisi_sebagian');

            $requested = $validated['status'];
            if ($requested === 'maintenance') {
                $targetStatus = 'maintenance';
            } elseif ($requested === 'normal') {
                $targetStatus = $normalStatus;
            } else {
                if ($requested === 'kosong' && $activeCount > 0) {
                    throw ValidationException::withMessages([
                        'status' => 'Status kamar tidak dapat diubah ke Kosong karena masih terdapat penghuni aktif.',
                    ]);
                }
                if ($requested === 'terisi_sebagian' && ($activeCount === 0 || $activeCount >= $lockedRoom->kapasitas)) {
                    throw ValidationException::withMessages([
                        'status' => 'Status Terisi Sebagian hanya berlaku jika penghuni aktif berada di antara 1 hingga kurang dari kapasitas.',
                    ]);
                }
                if ($requested === 'penuh' && $activeCount < $lockedRoom->kapasitas) {
                    throw ValidationException::withMessages([
                        'status' => 'Status Penuh hanya berlaku jika jumlah penghuni aktif telah mencapai kapasitas kamar.',
                    ]);
                }
                $targetStatus = $requested;
            }

            $lockedRoom->update(['status' => $targetStatus]);
        });

        AuditLogService::log(
            $user,
            'update_status_kamar',
            $kamar,
            ['status' => $oldStatus],
            ['status' => $targetStatus, 'catatan' => $validated['catatan'] ?? null],
            $request,
        );

        $labels = [
            'kosong' => 'Kosong (Tersedia)',
            'terisi_sebagian' => 'Terisi Sebagian',
            'penuh' => 'Penuh',
            'maintenance' => 'Dalam Perawatan / Maintenance',
        ];

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Status kamar {$kamar->nomor_kamar} diperbarui menjadi ".($labels[$targetStatus] ?? $targetStatus).'.',
        ]);
    }
}
