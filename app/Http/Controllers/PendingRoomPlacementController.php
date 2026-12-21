<?php

namespace App\Http\Controllers;

use App\Actions\Placement\ApplyPendingRoomPlacement;
use App\Enums\ClientProfileCategory;
use App\Enums\TagihanStatus;
use App\Jobs\GenerateBillingDocument;
use App\Models\CheckoutRequest;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\PendingRoomPlacement;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\ResidenceCashRefund;
use App\Models\ResidenceRegistration;
use App\Models\User;
use App\Services\AuditLogService;
use App\Services\ResidenceBuildingAccess;
use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflow;
use App\Services\RoomEligibility;
use App\Services\RoomReservations;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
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

        if ($room->status === 'maintenance') {
            throw ValidationException::withMessages([
                'kamar_id' => "Kamar {$room->nomor_kamar} sedang dalam status perbaikan (maintenance) dan tidak dapat ditempati.",
            ]);
        }

        $matchedUser = $this->findMatchedUser($normalized);
        $this->validateCandidateForRoom($room, $matchedUser, $normalized, $applier);

        $pending = DB::transaction(function () use ($user, $room, $buildingId, $rawIdentifier, $normalized, $identifierType, $validated, $matchedUser, $applier): PendingRoomPlacement {
            $lockedRoom = Kamar::query()->with('lantai.gedung')->lockForUpdate()->findOrFail($room->id);

            $this->assertNoDuplicateWaiting($matchedUser, $normalized, $applier);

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

        $matchedUser = $this->findMatchedUser($normalized);
        $ignorePlacementId = $validated['target_kind'] === 'active' ? (string) $validated['target_id'] : null;
        $ignorePendingId = $validated['target_kind'] === 'waiting' ? (string) $validated['target_id'] : null;

        $this->validateCandidateForRoom(
            room: $room,
            matchedUser: $matchedUser,
            normalized: $normalized,
            applier: $applier,
            ignorePlacementId: $ignorePlacementId,
            ignorePendingId: $ignorePendingId,
        );

        $pending = DB::transaction(function () use ($user, $room, $buildingId, $validated, $rawIdentifier, $normalized, $identifierType, $matchedUser, $applier, $ignorePendingId): PendingRoomPlacement {
            $lockedRoom = Kamar::query()->with('lantai.gedung')->lockForUpdate()->findOrFail($room->id);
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

                $replacedLabel = $existingPending->identifier;
                $existingPending->update(['status' => PendingRoomPlacement::STATUS_CANCELLED]);
            }

            $this->assertNoDuplicateWaiting($matchedUser, $normalized, $applier, $ignorePendingId);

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

    public function moveOccupant(Request $request): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->hasAnyRole(['fasilitator', 'superadmin', 'staff_admin', 'admin_layanan']), 403);

        $validated = $request->validate([
            'placement_id' => ['required', 'uuid', 'exists:penempatan_kamar,id'],
            'target_kamar_id' => ['required', 'uuid', 'exists:kamar,id'],
            'reason' => ['nullable', 'string', 'max:1000'],
            'old_room_condition' => ['nullable', 'in:ready,damaged'],
        ], [
            'placement_id.required' => 'Pilih penghuni yang akan dipindahkan.',
            'target_kamar_id.required' => 'Pilih kamar tujuan pemindahan.',
        ]);

        $reason = filled($validated['reason'] ?? null)
            ? trim((string) $validated['reason'])
            : 'Pemindahan kamar oleh petugas gedung.';
        $oldRoomCondition = (string) ($validated['old_room_condition'] ?? 'ready');

        $result = DB::transaction(function () use ($user, $validated, $reason, $oldRoomCondition): array {
            $placement = PenempatanKamar::query()
                ->with(['kamar.lantai.gedung', 'mahasiswa.user', 'registration.policy', 'registration.tagihan.items', 'registration.roomContract'])
                ->where('id', $validated['placement_id'])
                ->where('status', 'aktif')
                ->lockForUpdate()
                ->first();

            if ($placement === null) {
                throw ValidationException::withMessages([
                    'placement_id' => 'Penempatan penghuni yang dipilih sudah tidak aktif.',
                ]);
            }

            $fromRoom = $placement->kamar;
            $toRoom = Kamar::query()->with('lantai.gedung')->findOrFail($validated['target_kamar_id']);

            if ($fromRoom->id === $toRoom->id) {
                throw ValidationException::withMessages([
                    'target_kamar_id' => 'Kamar tujuan harus berbeda dari kamar saat ini.',
                ]);
            }

            if ($user->hasRole('fasilitator') && ! $user->hasRole('superadmin')) {
                abort_unless(ResidenceBuildingAccess::allows($user, $fromRoom->lantai->gedung_id), 403);
                abort_unless(ResidenceBuildingAccess::allows($user, $toRoom->lantai->gedung_id), 403);
            }

            Gedung::whereIn('id', array_unique([$fromRoom->lantai->gedung_id, $toRoom->lantai->gedung_id]))
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
            Kamar::whereIn('id', [$fromRoom->id, $toRoom->id])
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
            $toRoom->refresh();
            $toRoom->load('lantai.gedung');

            if ($toRoom->status === 'maintenance') {
                throw ValidationException::withMessages([
                    'target_kamar_id' => "Kamar {$toRoom->nomor_kamar} sedang dalam perbaikan (maintenance) dan tidak dapat dipilih.",
                ]);
            }

            if (CheckoutRequest::where('penempatan_kamar_id', $placement->id)->whereNotIn('status', ['ditolak', 'selesai'])->exists()) {
                throw ValidationException::withMessages([
                    'placement_id' => 'Penghuni memiliki pengajuan check-out berjalan. Selesaikan atau batalkan check-out terlebih dahulu.',
                ]);
            }

            $studentProfile = $placement->mahasiswa;
            $residentUser = $studentProfile?->user;
            if ($studentProfile === null || $residentUser === null) {
                throw ValidationException::withMessages([
                    'placement_id' => 'Data penghuni tidak lengkap untuk dilakukan pemindahan.',
                ]);
            }

            if (! RoomEligibility::allowsRoomGender($toRoom->lantai->gedung, $toRoom->tipe_kamar, $residentUser->gender)) {
                $roomGender = RoomEligibility::roomGender($toRoom->lantai->gedung, $toRoom->tipe_kamar);
                $roomGenderLabel = $roomGender === 'laki_laki' ? 'Laki-laki (Putra)' : 'Perempuan (Putri)';

                throw ValidationException::withMessages([
                    'target_kamar_id' => "Jenis kelamin {$residentUser->nama} tidak sesuai dengan peruntukan {$toRoom->lantai->gedung->nama_gedung} · Kamar {$toRoom->nomor_kamar} ({$roomGenderLabel}).",
                ]);
            }

            if (! RoomEligibility::allowsType($toRoom->lantai->gedung, $toRoom->tipe_kamar, $toRoom->kapasitas)) {
                throw ValidationException::withMessages([
                    'target_kamar_id' => 'Tipe atau kapasitas kamar tujuan tidak aktif pada gedung ini.',
                ]);
            }

            $registration = $placement->registration
                ?? ResidenceRegistration::with(['policy', 'tagihan.items', 'roomContract'])
                    ->where('student_profile_id', $studentProfile->id)
                    ->where('reserved_room_id', $fromRoom->id)
                    ->whereNull('ended_at')
                    ->whereNull('keys_returned_at')
                    ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
                    ->latest()
                    ->first();

            $activeTarget = PenempatanKamar::query()
                ->where('kamar_id', $toRoom->id)
                ->where('status', 'aktif')
                ->where('mahasiswa_id', '!=', $studentProfile->id)
                ->count();
            $waitingTarget = PendingRoomPlacement::query()
                ->where('kamar_id', $toRoom->id)
                ->where('status', PendingRoomPlacement::STATUS_WAITING)
                ->count();
            $reservedTarget = app(RoomReservations::class)->count($toRoom, $registration?->id);
            $usedTarget = $activeTarget + $waitingTarget + $reservedTarget;

            $billingBasis = $registration?->billing_basis ?? 'person';
            $isExclusiveStay = in_array($billingBasis, ['room', 'group'], true)
                || in_array($registration?->stay_kind, ['non_student', 'summer_course'], true);

            if ($billingBasis === 'group' && $registration?->roomContract !== null && count($registration->roomContract->members ?? []) > 1) {
                throw ValidationException::withMessages([
                    'placement_id' => 'Penghuni tergabung dalam kontrak Per Grup bersama penghuni lain. Ubah skema / revisi kontrak terlebih dahulu melalui Data Penghuni atau Daftar Pengajuan sebelum memindahkan kamar.',
                ]);
            }

            if ($isExclusiveStay && $usedTarget > 0) {
                throw ValidationException::withMessages([
                    'target_kamar_id' => "Dasar tarif {$billingBasis} membutuhkan kamar tujuan yang benar-benar kosong. Kamar {$toRoom->nomor_kamar} sudah terisi atau ditahan.",
                ]);
            }

            if ($usedTarget >= (int) $toRoom->kapasitas) {
                throw ValidationException::withMessages([
                    'target_kamar_id' => "Kamar {$toRoom->nomor_kamar} sudah penuh (kapasitas {$toRoom->kapasitas}).",
                ]);
            }

            if ($registration !== null && $registration->workflow_version === 2 && $registration->policy !== null) {
                app(ResidencePolicyService::class)->validateRoom($registration->policy, $toRoom, $studentProfile);
            } elseif (! RoomEligibility::allows($toRoom->lantai->gedung, $residentUser)) {
                throw ValidationException::withMessages([
                    'target_kamar_id' => "Kategori penghuni {$residentUser->nama} tidak diperbolehkan pada gedung {$toRoom->lantai->gedung->nama_gedung}.",
                ]);
            }

            $refundCreated = false;
            if ($registration !== null && $registration->tagihan !== null && $registration->tagihan->status !== TagihanStatus::Batal) {
                $invoice = $registration->tagihan()->lockForUpdate()->firstOrFail();
                $policyService = app(ResidencePolicyService::class);
                $newRate = $policyService->rate($registration, $toRoom);
                $isFullRoomBasis = in_array($registration->billing_basis, ['room', 'group'], true);
                $newUnitAmount = $isFullRoomBasis
                    ? (! empty($newRate['room_amount']) && (float) $newRate['room_amount'] > 0
                        ? (float) $newRate['room_amount']
                        : (float) ($newRate['amount'] ?? 0) * max(1, (int) $toRoom->kapasitas))
                    : (float) ($newRate['amount'] ?? 0);

                if ($newUnitAmount <= 0) {
                    throw ValidationException::withMessages([
                        'target_kamar_id' => 'Tarif untuk tipe kamar tujuan belum ditetapkan pada satuan tarif penghuni ini.',
                    ]);
                }

                $quantity = $isFullRoomBasis ? 1.0 : max(1.0, (float) $invoice->items()->sum('kuantitas'));
                $gross = round($newUnitAmount * $quantity, 2);
                if ($gross < (float) $invoice->sponsor_total) {
                    throw ValidationException::withMessages([
                        'target_kamar_id' => 'Tarif kamar tujuan berada di bawah komitmen sponsor. Sesuaikan melalui Pengelola terlebih dahulu.',
                    ]);
                }

                if ($isFullRoomBasis && $registration->roomContract !== null) {
                    $registration->roomContract->update([
                        'kamar_id' => $toRoom->id,
                        'total' => $newUnitAmount,
                    ]);
                }

                $newTarget = max(0.0, round($gross - (float) $invoice->sponsor_total, 2));
                $delta = round($newTarget - (float) $invoice->total, 2);
                $amendmentId = (string) Str::uuid();

                if ($delta !== 0.0) {
                    $invoice->penyesuaian()->create([
                        'sumber' => 'manual',
                        'deskripsi' => 'Mutasi kamar ('.$fromRoom->nomor_kamar.' → '.$toRoom->nomor_kamar.'): '.$reason,
                        'jumlah' => $delta,
                        'metadata' => ['amendment_id' => $amendmentId],
                    ]);
                }

                $paid = (float) $invoice->total_dibayar;
                $invoice->update([
                    'total' => $newTarget,
                    'total_penyesuaian' => (float) $invoice->penyesuaian()->sum('jumlah'),
                    'amount_due_now' => max(0.0, round($newTarget - $paid, 2)),
                    'status' => $paid >= $newTarget
                        ? TagihanStatus::Lunas
                        : ($paid > 0 ? TagihanStatus::Sebagian : TagihanStatus::Terbit),
                ]);

                if ($paid > $newTarget) {
                    $overpaid = round($paid - $newTarget, 2);
                    ResidenceCashRefund::updateOrCreate(
                        [
                            'residence_registration_id' => $registration->id,
                            'tagihan_id' => $invoice->id,
                            'status' => 'due',
                        ],
                        [
                            'amendment_id' => $amendmentId,
                            'amount' => $overpaid,
                            'notes' => "Kelebihan bayar akibat pindah kamar ({$fromRoom->nomor_kamar} → {$toRoom->nomor_kamar}): {$reason}",
                        ],
                    );
                    $refundCreated = true;
                }

                $invoice->dokumen()->delete();
                GenerateBillingDocument::dispatch($invoice->id, 'invoice')->afterCommit();
            }

            $placement->update([
                'status' => 'berakhir',
                'relocated_at' => now(),
                'tanggal_selesai' => today(),
                'catatan' => trim(($placement->catatan ? $placement->catatan.' · ' : '')."Dipindahkan ke Kamar {$toRoom->nomor_kamar}: {$reason}"),
            ]);

            $newPlacement = PenempatanKamar::create([
                'mahasiswa_id' => $studentProfile->id,
                'kamar_id' => $toRoom->id,
                'periode_id' => $placement->periode_id ?? Periode::where('status', 'aktif')->value('id'),
                'tanggal_mulai' => today(),
                'tanggal_selesai' => $placement->tanggal_selesai,
                'status' => 'aktif',
                'diproses_oleh' => $user->id,
                'catatan' => "Pindahan dari Kamar {$fromRoom->nomor_kamar}: {$reason}",
            ]);

            if ($registration !== null) {
                $registration->update([
                    'reserved_room_id' => $toRoom->id,
                    'penempatan_kamar_id' => $newPlacement->id,
                ]);
            }

            foreach ([$fromRoom, $toRoom] as $room) {
                $room->refresh();
                $activeCount = PenempatanKamar::where('kamar_id', $room->id)->where('status', 'aktif')->count();
                $reservedCount = app(RoomReservations::class)->count($room);
                $hasExclusiveActive = $activeCount > 0 && ResidenceRegistration::query()
                    ->where(function ($q): void {
                        $q->whereIn('billing_basis', ['room', 'group'])
                            ->orWhereIn('stay_kind', ['non_student', 'summer_course']);
                    })
                    ->whereHas('placement', fn ($q) => $q->where('kamar_id', $room->id)->where('status', 'aktif'))
                    ->exists();
                $occupied = $hasExclusiveActive ? (int) $room->kapasitas : ($activeCount + $reservedCount);

                $room->update([
                    'status' => ($room->status === 'maintenance' || ($room->id === $fromRoom->id && $oldRoomCondition === 'damaged'))
                        ? 'maintenance'
                        : match (true) {
                            $occupied <= 0 => 'kosong',
                            $occupied >= (int) $room->kapasitas => 'penuh',
                            default => 'terisi_sebagian',
                        },
                ]);
            }

            AuditLogService::log($user, 'room_placement_moved', $newPlacement, [
                'from_kamar_id' => $fromRoom->id,
                'from_kamar_nomor' => $fromRoom->nomor_kamar,
            ], [
                'to_kamar_id' => $toRoom->id,
                'to_kamar_nomor' => $toRoom->nomor_kamar,
                'reason' => $reason,
                'refund_created' => $refundCreated,
            ]);

            if ($registration !== null) {
                app(ResidenceWorkflow::class)->evaluate($registration->fresh());
                app(ResidenceWorkflow::class)->notify(
                    $registration->fresh(),
                    'Pemindahan kamar selesai',
                    "Kamar Anda dipindahkan dari {$fromRoom->lantai->gedung->nama_gedung} / {$fromRoom->nomor_kamar} ke {$toRoom->lantai->gedung->nama_gedung} / {$toRoom->nomor_kamar}.",
                );
            }

            return [
                'resident_name' => $residentUser->nama,
                'from_room' => $fromRoom->nomor_kamar,
                'to_room' => $toRoom->nomor_kamar,
                'refund_created' => $refundCreated,
            ];
        }, 3);

        $message = "{$result['resident_name']} berhasil dipindahkan dari Kamar {$result['from_room']} ke Kamar {$result['to_room']}.";
        if ($result['refund_created']) {
            $message .= ' Kelebihan bayar otomatis dicatat pada daftar Pengembalian Dana (Refund).';
        }

        return back()->with('toast', [
            'type' => 'success',
            'message' => $message,
        ]);
    }

    private function findMatchedUser(string $normalized): ?User
    {
        return User::query()
            ->with('mahasiswaProfil')
            ->where(function ($query) use ($normalized): void {
                $query->whereRaw('LOWER(email) = ?', [$normalized])
                    ->orWhereRaw('LOWER(nim_nip) = ?', [$normalized])
                    ->orWhereHas('mahasiswaProfil', fn ($p) => $p->whereRaw('LOWER(email_pribadi) = ?', [$normalized]));
            })
            ->first();
    }

    private function validateCandidateForRoom(
        Kamar $room,
        ?User $matchedUser,
        string $normalized,
        ApplyPendingRoomPlacement $applier,
        ?string $ignorePlacementId = null,
        ?string $ignorePendingId = null,
    ): void {
        $room->loadMissing('lantai.gedung');
        $building = $room->lantai->gedung;

        if ($matchedUser !== null) {
            $roomGender = RoomEligibility::roomGender($building, $room->tipe_kamar);
            if ($matchedUser->gender !== null && $roomGender !== 'campur' && $matchedUser->gender !== $roomGender) {
                $userGenderLabel = $matchedUser->gender === 'laki_laki' ? 'Laki-laki' : 'Perempuan';
                $roomGenderLabel = $roomGender === 'laki_laki' ? 'Laki-laki (Putra)' : 'Perempuan (Putri)';

                throw ValidationException::withMessages([
                    'identifier' => "Jenis kelamin tidak sesuai: akun {$matchedUser->nama} berjenis kelamin {$userGenderLabel}, sedangkan {$building->nama_gedung} · Kamar {$room->nomor_kamar} diperuntukkan bagi {$roomGenderLabel}.",
                ]);
            }

            $isAsnUser = $matchedUser->client_profile_category === ClientProfileCategory::Asn;
            $isAsnBuilding = $building->isAsnBuilding();
            if ($isAsnUser && ! $isAsnBuilding) {
                throw ValidationException::withMessages([
                    'identifier' => "Akun {$matchedUser->nama} berstatus ASN / Dosen dan hanya dapat ditempatkan pada Rusun ASN.",
                ]);
            }
            if (! $isAsnUser && $isAsnBuilding) {
                throw ValidationException::withMessages([
                    'identifier' => "Akun {$matchedUser->nama} bukan kategori ASN / Dosen sehingga tidak dapat ditempatkan pada Rusun ASN.",
                ]);
            }

            if ($matchedUser->mahasiswaProfil !== null) {
                $activePlacement = $matchedUser->mahasiswaProfil
                    ->penempatanKamar()
                    ->with('kamar.lantai.gedung')
                    ->where('status', 'aktif')
                    ->when($ignorePlacementId !== null, fn ($q) => $q->where('id', '!=', $ignorePlacementId))
                    ->first();

                if ($activePlacement !== null) {
                    $existingBuilding = $activePlacement->kamar?->lantai?->gedung?->nama_gedung ?? 'Asrama';
                    $existingRoom = $activePlacement->kamar?->nomor_kamar ?? '-';

                    throw ValidationException::withMessages([
                        'identifier' => "Penghuni {$matchedUser->nama} sudah terdaftar aktif di {$existingBuilding} · Kamar {$existingRoom}. Gunakan tab Pindah Kamar jika ingin memindahkan penghuni.",
                    ]);
                }

                $openRegistration = $matchedUser->mahasiswaProfil
                    ->residenceRegistrations()
                    ->with('reservedRoom.lantai.gedung')
                    ->whereNotNull('reserved_room_id')
                    ->whereNull('keys_returned_at')
                    ->whereNull('ended_at')
                    ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
                    ->when($ignorePlacementId !== null, fn ($q) => $q->where(function ($sub) use ($ignorePlacementId): void {
                        $sub->whereNull('penempatan_kamar_id')->orWhere('penempatan_kamar_id', '!=', $ignorePlacementId);
                    }))
                    ->first();

                if ($openRegistration !== null) {
                    $regBuilding = $openRegistration->reservedRoom?->lantai?->gedung?->nama_gedung ?? 'Asrama';
                    $regRoom = $openRegistration->reservedRoom?->nomor_kamar ?? '-';

                    throw ValidationException::withMessages([
                        'identifier' => "Penghuni {$matchedUser->nama} sudah memiliki pendaftaran aktif pada {$regBuilding} · Kamar {$regRoom}.",
                    ]);
                }
            }
        }

        $this->assertNoDuplicateWaiting($matchedUser, $normalized, $applier, $ignorePendingId);
    }

    private function assertNoDuplicateWaiting(
        ?User $matchedUser,
        string $normalized,
        ApplyPendingRoomPlacement $applier,
        ?string $ignorePendingId = null,
    ): void {
        $identifiers = array_values(array_unique([
            $normalized,
            ...($matchedUser !== null ? $applier->candidateIdentifiers($matchedUser) : []),
        ]));

        $existingPending = PendingRoomPlacement::query()
            ->with(['gedung:id,nama_gedung', 'kamar:id,nomor_kamar'])
            ->where('status', PendingRoomPlacement::STATUS_WAITING)
            ->whereIn('normalized_identifier', $identifiers)
            ->when($ignorePendingId !== null, fn ($q) => $q->where('id', '!=', $ignorePendingId))
            ->first();

        if ($existingPending !== null) {
            $waitBuilding = $existingPending->gedung?->nama_gedung ?? 'Asrama';
            $waitRoom = $existingPending->kamar?->nomor_kamar ?? '-';

            throw ValidationException::withMessages([
                'identifier' => "NIM / email tersebut sudah tercatat dalam antrean penempatan di {$waitBuilding} · Kamar {$waitRoom}.",
            ]);
        }
    }
}
