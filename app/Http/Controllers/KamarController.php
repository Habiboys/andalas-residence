<?php

namespace App\Http\Controllers;

use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\PendingRoomPlacement;
use App\Models\PenempatanKamar;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\RoomContract;
use App\Models\RoomType;
use App\Services\AuditLogService;
use App\Services\ResidenceBuildingAccess;
use App\Services\ResidencePhotoGallery;
use App\Services\ResidencePolicyService;
use App\Services\RoomEligibility;
use App\Services\RoomReservations;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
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
            'fasilitas' => 'nullable|string|max:2000',
            'manage_facilities' => 'sometimes|boolean',
            'status' => 'nullable|in:kosong,terisi_sebagian,penuh,maintenance,kotor',
            'foto' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:2048'],
        ]);

        $building = Lantai::findOrFail($validated['lantai_id'])->gedung;
        $this->authorizeRoomManagement($request, $building->id);
        if (! RoomEligibility::allowsType($building, $validated['tipe_kamar'] ?? 'standar', (int) $validated['kapasitas'])) {
            throw ValidationException::withMessages(['tipe_kamar' => 'Tipe tidak aktif atau kapasitas melebihi batas master tipe gedung.']);
        }
        $attributes = [
            ...$validated,
            'status' => $validated['status'] ?? 'kosong',
            'tipe_kamar' => $validated['tipe_kamar'] ?? 'standar',
        ];
        if ($request->boolean('manage_facilities')) {
            $attributes['fasilitas'] = $this->normalizeFacilities($validated['fasilitas'] ?? '');
        }
        unset($attributes['manage_facilities']);

        $kamar = new Kamar;
        app(ResidencePhotoGallery::class)->save($kamar, $request, $attributes);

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
            'fasilitas' => 'nullable|string|max:2000',
            'manage_facilities' => 'sometimes|boolean',
            'status' => 'sometimes|in:kosong,terisi_sebagian,penuh,maintenance,kotor',
            'foto' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:2048'],
            'remove_foto' => ['sometimes', 'boolean'],
        ]);

        $type = $validated['tipe_kamar'] ?? $kamar->tipe_kamar;
        $capacity = (int) ($validated['kapasitas'] ?? $kamar->kapasitas);
        $typeChanged = $type !== $kamar->tipe_kamar || $capacity !== $kamar->kapasitas;
        if ($typeChanged && ! RoomEligibility::allowsType($kamar->lantai->gedung, $type, $capacity)) {
            throw ValidationException::withMessages(['tipe_kamar' => 'Tipe tidak aktif atau kapasitas melebihi batas master tipe gedung.']);
        }
        $attributes = $validated;
        if ($request->boolean('manage_facilities')) {
            $attributes['fasilitas'] = $this->normalizeFacilities($validated['fasilitas'] ?? '');
        }
        unset($attributes['manage_facilities']);

        $conditionPhotosToPurge = [];
        $nextStatus = $attributes['status'] ?? $kamar->status;
        if (! in_array($nextStatus, Kamar::UNAVAILABLE_STATUSES, true) && is_array($kamar->condition_photos) && $kamar->condition_photos !== []) {
            $conditionPhotosToPurge = array_values(array_filter($kamar->condition_photos, 'is_string'));
            $attributes['condition_photos'] = null;
            $attributes['condition_notes'] = null;
        }

        app(ResidencePhotoGallery::class)->save($kamar, $request, $attributes);

        if ($conditionPhotosToPurge !== []) {
            Storage::disk('public')->delete($conditionPhotosToPurge);
        }

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Kamar {$kamar->nomor_kamar} diperbarui.",
        ]);
    }

    public function storeBuildingRoomType(Request $request, ResidencePolicyService $policyService): RedirectResponse
    {
        $data = $request->validate([
            'gedung_id' => ['required', 'uuid', 'exists:gedung,id'],
            'existing_code' => ['nullable', 'string', 'exists:room_types,code'],
            'name' => ['required_without:existing_code', 'nullable', 'string', 'max:100'],
            'max_capacity' => ['nullable', 'integer', 'min:1', 'max:100'],
            'facilities' => ['nullable', 'string', 'max:2000'],
            'amount_year' => ['nullable', 'integer', 'min:0'],
            'amount_semester' => ['nullable', 'integer', 'min:0'],
            'amount_month' => ['nullable', 'integer', 'min:0'],
            'amount_day' => ['nullable', 'integer', 'min:0'],
            'room_amount_year' => ['nullable', 'integer', 'min:0'],
        ], [
            'name.required_without' => 'Nama tipe kamar wajib diisi.',
        ]);

        $building = Gedung::findOrFail($data['gedung_id']);
        $this->authorizeRoomManagement($request, $building->id);

        $hasAnyRate = ($data['amount_year'] ?? null) !== null
            || ($data['amount_semester'] ?? null) !== null
            || ($data['amount_month'] ?? null) !== null
            || ($data['amount_day'] ?? null) !== null
            || ($data['room_amount_year'] ?? null) !== null;

        if (! $hasAnyRate) {
            throw ValidationException::withMessages([
                'amount_year' => 'Isi minimal satu tarif harga untuk tipe kamar yang ditambahkan.',
            ]);
        }

        $normalizedFacilities = $this->normalizeFacilities($data['facilities'] ?? '');

        $roomType = DB::transaction(function () use ($request, $building, $data, $normalizedFacilities, $policyService): RoomType {
            $lockedBuilding = Gedung::query()->lockForUpdate()->findOrFail($building->id);

            if (filled($data['existing_code'] ?? null)) {
                $typeModel = RoomType::where('code', (string) $data['existing_code'])->firstOrFail();
                if (! $typeModel->active) {
                    $typeModel->update(['active' => true]);
                }
            } else {
                $cleanName = trim((string) $data['name']);
                $slug = Str::of($cleanName)
                    ->lower()
                    ->replaceMatches('/[^a-z0-9]+/', '_')
                    ->trim('_')
                    ->toString();
                if ($slug === '') {
                    throw ValidationException::withMessages([
                        'name' => 'Nama tipe kamar tidak valid. Gunakan huruf atau angka.',
                    ]);
                }
                if (! preg_match('/^[a-z]/', $slug)) {
                    $slug = 'tipe_'.$slug;
                }
                $code = substr($slug, 0, 50);

                $typeModel = RoomType::where('code', $code)->first();
                if ($typeModel === null) {
                    $typeModel = RoomType::create([
                        'code' => $code,
                        'name' => $cleanName,
                        'active' => true,
                    ]);
                } elseif (! $typeModel->active) {
                    $typeModel->update(['active' => true]);
                }
            }

            $existingTypes = $lockedBuilding->room_types ?? array_map(
                fn (string $code): array => ['type' => $code, 'enabled' => true, 'max_capacity' => null, 'facilities' => ''],
                RoomType::where('active', true)->pluck('code')->all(),
            );
            $previousDef = collect($existingTypes)->firstWhere('type', $typeModel->code);
            $types = collect($existingTypes)
                ->reject(fn (array $item): bool => ($item['type'] ?? null) === $typeModel->code)
                ->values()
                ->all();
            $types[] = [
                ...(is_array($previousDef) ? $previousDef : []),
                'type' => $typeModel->code,
                'enabled' => true,
                'max_capacity' => $data['max_capacity'] ?? (is_array($previousDef) ? ($previousDef['max_capacity'] ?? null) : null),
                'facilities' => $normalizedFacilities !== ''
                    ? $normalizedFacilities
                    : (is_array($previousDef) ? (string) ($previousDef['facilities'] ?? '') : ''),
            ];
            $lockedBuilding->update(['room_types' => $types]);

            $rateFacilities = $normalizedFacilities !== ''
                ? $normalizedFacilities
                : (is_array($previousDef) ? ($previousDef['facilities'] ?? null) : null);

            if (($data['amount_year'] ?? null) !== null || ($data['room_amount_year'] ?? null) !== null) {
                $amountYear = $data['amount_year'] ?? $data['room_amount_year'];
                ResidenceRate::updateOrCreate(
                    [
                        'gedung_id' => $lockedBuilding->id,
                        'category' => ResidenceRate::DEFAULT_CATEGORY,
                        'tipe_kamar' => $typeModel->code,
                        'unit' => 'year',
                    ],
                    [
                        'amount' => (int) $amountYear,
                        'room_amount' => isset($data['room_amount_year']) ? (int) $data['room_amount_year'] : null,
                        'facilities' => $rateFacilities,
                    ],
                );
            }

            foreach (['semester' => 'amount_semester', 'month' => 'amount_month', 'day' => 'amount_day'] as $unit => $field) {
                if (($data[$field] ?? null) !== null) {
                    ResidenceRate::updateOrCreate(
                        [
                            'gedung_id' => $lockedBuilding->id,
                            'category' => ResidenceRate::DEFAULT_CATEGORY,
                            'tipe_kamar' => $typeModel->code,
                            'unit' => $unit,
                        ],
                        [
                            'amount' => (int) $data[$field],
                            'facilities' => $rateFacilities,
                        ],
                    );
                }
            }

            $policyService->syncPublishedPolicyRates(ResidenceRate::DEFAULT_CATEGORY, $request->user()->id);

            AuditLogService::log($request->user(), 'add_building_room_type', $lockedBuilding, null, [
                'room_type' => $typeModel->code,
                'name' => $typeModel->name,
                'max_capacity' => $data['max_capacity'] ?? null,
                'amount_year' => $data['amount_year'] ?? null,
                'amount_semester' => $data['amount_semester'] ?? null,
                'amount_month' => $data['amount_month'] ?? null,
                'amount_day' => $data['amount_day'] ?? null,
                'room_amount_year' => $data['room_amount_year'] ?? null,
            ], $request);

            return $typeModel;
        });

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Tipe kamar {$roomType->name} beserta tarif berhasil ditambahkan pada {$building->nama_gedung}.",
        ]);
    }

    private function normalizeFacilities(?string $raw): string
    {
        $items = array_filter(
            array_map('trim', explode(',', (string) $raw)),
            fn (string $item): bool => $item !== '',
        );

        $unique = [];
        $seen = [];
        foreach ($items as $item) {
            $key = mb_strtolower($item);
            if (! isset($seen[$key])) {
                $seen[$key] = true;
                $unique[] = $item;
            }
        }

        return implode(', ', $unique);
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
        $conditionPhotosToPurge = array_values(array_filter(
            is_array($kamar->condition_photos) ? $kamar->condition_photos : [],
            'is_string',
        ));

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

        if ($conditionPhotosToPurge !== []) {
            Storage::disk('public')->delete($conditionPhotosToPurge);
        }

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
            'status' => ['required', Rule::in(['normal', 'maintenance', 'kotor', 'kosong', 'terisi_sebagian', 'penuh'])],
            'catatan' => ['nullable', 'string', 'max:500'],
            'condition_photos' => ['nullable', 'array', 'max:5'],
            'condition_photos.*' => ['required', 'image', 'mimes:jpeg,jpg,png,webp', 'max:4096'],
            'remove_condition_photos' => ['nullable', 'array'],
            'remove_condition_photos.*' => ['required', 'string', 'max:500'],
        ], [
            'condition_photos.max' => 'Maksimal 5 gambar kondisi kamar yang dapat diunggah.',
            'condition_photos.*.image' => 'Setiap berkas kondisi kamar harus berupa gambar (JPG, PNG, atau WebP).',
            'condition_photos.*.max' => 'Ukuran setiap gambar maksimal 4 MB.',
        ]);

        $oldStatus = $kamar->status;
        $targetStatus = $oldStatus;
        $pathsToDeleteAfterCommit = [];
        $newlyStoredPaths = [];

        $uploadedFiles = $request->file('condition_photos', []);
        if ($uploadedFiles instanceof UploadedFile) {
            $uploadedFiles = [$uploadedFiles];
        }
        $uploadedFiles = array_values(array_filter(is_array($uploadedFiles) ? $uploadedFiles : [], fn (mixed $file): bool => $file instanceof UploadedFile));

        try {
            DB::transaction(function () use (
                $kamar,
                $validated,
                $uploadedFiles,
                &$targetStatus,
                &$pathsToDeleteAfterCommit,
                &$newlyStoredPaths,
            ): void {
                $lockedRoom = Kamar::query()->lockForUpdate()->findOrFail($kamar->id);
                $activeCount = $lockedRoom->penempatanKamar()->where('status', 'aktif')->count();
                $normalStatus = $activeCount === 0
                    ? 'kosong'
                    : ($activeCount >= $lockedRoom->kapasitas ? 'penuh' : 'terisi_sebagian');

                $existingPhotos = array_values(array_filter(
                    is_array($lockedRoom->condition_photos) ? $lockedRoom->condition_photos : [],
                    static fn (mixed $path): bool => is_string($path) && trim($path) !== '',
                ));

                $requested = $validated['status'];
                if (in_array($requested, ['maintenance', 'kotor'], true)) {
                    $targetStatus = $requested;
                    $requestedRemovals = array_values(array_filter(
                        is_array($validated['remove_condition_photos'] ?? null) ? $validated['remove_condition_photos'] : [],
                        'is_string',
                    ));
                    $removedPhotos = array_values(array_intersect($existingPhotos, $requestedRemovals));
                    $keptPhotos = array_values(array_diff($existingPhotos, $removedPhotos));

                    if (count($keptPhotos) + count($uploadedFiles) > 5) {
                        throw ValidationException::withMessages([
                            'condition_photos' => 'Maksimal total 5 gambar kondisi kamar. Hapus gambar lama terlebih dahulu jika ingin menambah gambar baru.',
                        ]);
                    }

                    foreach ($uploadedFiles as $file) {
                        $stored = Storage::disk('public')->putFile('room-conditions/'.$lockedRoom->id, $file);
                        if (is_string($stored) && $stored !== '') {
                            $newlyStoredPaths[] = $stored;
                        }
                    }

                    $finalPhotos = array_values(array_merge($keptPhotos, $newlyStoredPaths));
                    $pathsToDeleteAfterCommit = $removedPhotos;

                    $lockedRoom->update([
                        'status' => $targetStatus,
                        'condition_photos' => $finalPhotos !== [] ? $finalPhotos : null,
                        'condition_notes' => array_key_exists('catatan', $validated)
                            ? (filled($validated['catatan']) ? trim((string) $validated['catatan']) : null)
                            : $lockedRoom->condition_notes,
                    ]);
                } else {
                    if ($requested === 'normal') {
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

                    $pathsToDeleteAfterCommit = $existingPhotos;
                    $lockedRoom->update([
                        'status' => $targetStatus,
                        'condition_photos' => null,
                        'condition_notes' => null,
                    ]);
                }
            });
        } catch (\Throwable $e) {
            if ($newlyStoredPaths !== []) {
                Storage::disk('public')->delete($newlyStoredPaths);
            }
            throw $e;
        }

        if ($pathsToDeleteAfterCommit !== []) {
            Storage::disk('public')->delete($pathsToDeleteAfterCommit);
        }

        AuditLogService::log(
            $user,
            'update_status_kamar',
            $kamar,
            ['status' => $oldStatus],
            [
                'status' => $targetStatus,
                'catatan' => $validated['catatan'] ?? null,
                'uploaded_photos_count' => count($newlyStoredPaths),
                'deleted_photos_count' => count($pathsToDeleteAfterCommit),
            ],
            $request,
        );

        $labels = [
            'kosong' => 'Kosong (Tersedia)',
            'terisi_sebagian' => 'Terisi Sebagian',
            'penuh' => 'Penuh',
            'maintenance' => 'Dalam Perawatan / Maintenance',
            'kotor' => 'Kotor (Perlu Dibersihkan)',
        ];

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Status kamar {$kamar->nomor_kamar} diperbarui menjadi ".($labels[$targetStatus] ?? $targetStatus).'.',
        ]);
    }
}
