<?php

namespace App\Http\Controllers;

use App\Actions\Billing\CreateTagihan;
use App\Actions\Registration\CreateResidenceBilling;
use App\Enums\CheckoutRequestStatus;
use App\Enums\ClientProfileCategory;
use App\Enums\TagihanStatus;
use App\Jobs\GenerateBillingDocument;
use App\Models\CheckoutRequest;
use App\Models\Kamar;
use App\Models\MahasiswaProfil;
use App\Models\Pembayaran;
use App\Models\PendingRoomPlacement;
use App\Models\PenempatanKamar;
use App\Models\ResidenceCashRefund;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\RoomContract;
use App\Models\RoomInvitation;
use App\Models\Tagihan;
use App\Models\User;
use App\Services\AuditLogService;
use App\Services\ResidenceBuildingAccess;
use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflow;
use App\Services\RoomReservations;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ResidentSchemeController extends Controller
{
    public function adjustScheme(Request $request, MahasiswaProfil $mahasiswa): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->hasAnyRole(['fasilitator', 'staff_admin', 'admin_layanan', 'superadmin']), 403);

        $validated = $request->validate([
            'rate_unit' => ['required', 'in:year,semester,month,day'],
            'billing_basis' => ['required', 'in:person,room,group'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after_or_equal:starts_at'],
            'custom_total' => ['nullable', 'numeric', 'min:0', 'max:500000000'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'create_refund_if_overpaid' => ['nullable', 'boolean'],
        ], [
            'reason.required' => 'Alasan perubahan tarif / skema wajib diisi.',
            'ends_at.after_or_equal' => 'Tanggal selesai harus sama atau setelah tanggal mulai.',
        ]);

        $newUnit = (string) $validated['rate_unit'];
        $newBasis = (string) $validated['billing_basis'];
        $reason = trim((string) $validated['reason']);
        $createRefund = $request->has('create_refund_if_overpaid')
            ? $request->boolean('create_refund_if_overpaid')
            : true;

        $summary = DB::transaction(function () use ($request, $user, $mahasiswa, $validated, $newUnit, $newBasis, $reason, $createRefund): array {
            $student = MahasiswaProfil::query()
                ->with(['user', 'penempatanKamar.kamar.lantai.gedung'])
                ->lockForUpdate()
                ->findOrFail($mahasiswa->id);

            $activePlacement = $student->penempatanKamar()
                ->with(['kamar.lantai.gedung', 'registration'])
                ->where('status', 'aktif')
                ->lockForUpdate()
                ->first();

            $registration = $activePlacement?->registration
                ?? ResidenceRegistration::query()
                    ->with(['policy', 'reservedRoom.lantai.gedung', 'placement.kamar.lantai.gedung', 'tagihan', 'roomContract'])
                    ->where('student_profile_id', $student->id)
                    ->whereNull('ended_at')
                    ->whereNull('keys_returned_at')
                    ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
                    ->latest()
                    ->lockForUpdate()
                    ->first();

            $room = $activePlacement?->kamar ?? $registration?->reservedRoom;
            $this->authorizeBuildingScope($user, $room?->lantai?->gedung_id);

            $isAsn = $student->user?->client_profile_category === ClientProfileCategory::Asn;
            if ($isAsn && $newBasis !== 'person') {
                $newBasis = 'person';
            }

            $oldUnit = $registration?->rate_unit ?? 'year';
            $oldBasis = $registration?->billing_basis ?? 'person';
            $startsAt = ! empty($validated['starts_at'])
                ? Carbon::parse((string) $validated['starts_at'])->startOfDay()
                : ($registration?->starts_at?->copy() ?? $activePlacement?->tanggal_mulai?->copy() ?? today());
            $endsAt = ! empty($validated['ends_at'])
                ? Carbon::parse((string) $validated['ends_at'])->startOfDay()
                : ($registration?->ends_at?->copy() ?? match ($newUnit) {
                    'semester' => $startsAt->copy()->addMonths(6),
                    'month' => $startsAt->copy()->addDays(30),
                    'day' => $startsAt->copy()->addDay(),
                    default => $startsAt->copy()->addYear(),
                });

            if ($endsAt->lt($startsAt)) {
                throw ValidationException::withMessages([
                    'ends_at' => 'Tanggal selesai harus sama atau setelah tanggal mulai.',
                ]);
            }

            $invoice = $registration?->tagihan_id
                ? Tagihan::query()->lockForUpdate()->find($registration->tagihan_id)
                : Tagihan::query()
                    ->where('mahasiswa_id', $student->id)
                    ->where('status', '!=', TagihanStatus::Batal)
                    ->latest()
                    ->lockForUpdate()
                    ->first();

            // Enforce room exclusivity rules on basis transition.
            $oldContract = $registration?->room_contract_id
                ? RoomContract::query()->lockForUpdate()->find($registration->room_contract_id)
                : null;
            $switchingToExclusive = in_array($newBasis, ['room', 'group'], true)
                && ! in_array($oldBasis, ['room', 'group'], true);
            $switchingToSharing = $newBasis === 'person'
                && in_array($oldBasis, ['room', 'group'], true);

            if ($room !== null && $switchingToExclusive) {
                $room = Kamar::query()->with('lantai.gedung')->lockForUpdate()->findOrFail($room->id);
                $otherActive = PenempatanKamar::query()
                    ->where('kamar_id', $room->id)
                    ->where('status', 'aktif')
                    ->where('mahasiswa_id', '!=', $student->id)
                    ->count();
                $otherHeld = app(RoomReservations::class)->count($room, $registration?->id);
                if ($otherActive + $otherHeld > 0) {
                    throw ValidationException::withMessages([
                        'billing_basis' => "Tidak dapat mengubah dasar tarif ke Eksklusif/Per Kamar karena Kamar {$room->nomor_kamar} sudah ditempati atau ditahan penghuni lain.",
                    ]);
                }
            }

            $hasCustomTotal = $request->filled('custom_total');
            if ($hasCustomTotal) {
                $grossTarget = round((float) $validated['custom_total'], 2);
                $targetTotal = $grossTarget;
            } else {
                if ($room === null) {
                    throw ValidationException::withMessages([
                        'custom_total' => 'Penghuni belum memiliki kamar terpasang. Isi Nominal Tagihan Khusus secara manual jika ingin menyesuaikan tagihan.',
                    ]);
                }
                $grossTarget = $this->calculateOfficialTariff(
                    student: $student,
                    registration: $registration,
                    room: $room,
                    rateUnit: $newUnit,
                    billingBasis: $newBasis,
                    startsAt: $startsAt,
                    endsAt: $endsAt,
                );
                if ($grossTarget <= 0) {
                    throw ValidationException::withMessages([
                        'custom_total' => 'Tarif resmi belum ditetapkan untuk kombinasi satuan/dasar tarif ini. Masukkan Nominal Tagihan Khusus secara manual.',
                    ]);
                }
                $sponsorTotal = (float) ($invoice?->sponsor_total ?? 0);
                $targetTotal = max(0.0, round($grossTarget - $sponsorTotal, 2));
            }

            $reference = (string) Str::uuid();
            $oldTotal = $invoice !== null ? (float) $invoice->total : 0.0;

            if ($registration !== null) {
                $contractUpdates = [];
                if ($switchingToExclusive && $room !== null) {
                    $newContract = RoomContract::create([
                        'kamar_id' => $room->id,
                        'occupants' => 1,
                        'total' => $grossTarget,
                        'members' => [$registration->id],
                        'approved_by' => $user->id,
                        'approved_at' => now(),
                    ]);
                    $contractUpdates['room_contract_id'] = $newContract->id;
                } elseif ($switchingToSharing && $oldContract !== null) {
                    $contractUpdates['room_contract_id'] = null;
                } elseif (in_array($newBasis, ['room', 'group'], true) && $oldContract !== null && count($oldContract->members ?? []) <= 1) {
                    $oldContract->update(['total' => $grossTarget]);
                }

                $registration->update([
                    'rate_unit' => $newUnit,
                    'billing_basis' => $newBasis,
                    'starts_at' => $startsAt->toDateString(),
                    'ends_at' => $endsAt->toDateString(),
                    ...$contractUpdates,
                ]);

                if ($switchingToSharing && $oldContract !== null) {
                    app(ResidenceWorkflow::class)->rebalanceContractAfterMemberLeft($oldContract, $registration);
                }
            }

            if ($activePlacement !== null && ! empty($validated['ends_at'])) {
                $activePlacement->update(['tanggal_selesai' => $endsAt->toDateString()]);
            }

            if ($invoice === null && $targetTotal > 0) {
                $invoiceNumber = 'ADJ-'.now()->format('Ymd').'-'.strtoupper(Str::random(5));
                $label = $room !== null
                    ? "Hunian {$room->lantai->gedung->nama_gedung} / {$room->nomor_kamar} (Penyesuaian Skema)"
                    : 'Tagihan Hunian (Penyesuaian Skema)';
                $invoice = app(CreateTagihan::class)->handle(
                    $student,
                    $invoiceNumber,
                    [['deskripsi' => $label, 'kuantitas' => 1, 'harga_satuan' => $targetTotal]],
                );
                $invoice->update([
                    'status' => TagihanStatus::Terbit,
                    'tanggal_terbit' => today(),
                    'residence_snapshot' => [
                        'building' => $room?->lantai?->gedung?->nama_gedung,
                        'room' => $room?->nomor_kamar,
                        'type' => $room?->tipe_kamar,
                        'starts_at' => $startsAt->toDateString(),
                        'ends_at' => $endsAt->toDateString(),
                        'unit' => $newUnit,
                        'billing_basis' => $newBasis,
                        'amount' => $targetTotal,
                    ],
                ]);
                $registration?->update(['tagihan_id' => $invoice->id]);
            } elseif ($invoice !== null) {
                $delta = round($targetTotal - $oldTotal, 2);
                if ($delta !== 0.0) {
                    $invoice->penyesuaian()->create([
                        'sumber' => 'manual',
                        'deskripsi' => "Perubahan skema ({$oldBasis}/{$oldUnit} → {$newBasis}/{$newUnit}): {$reason}",
                        'jumlah' => $delta,
                        'metadata' => ['amendment_id' => $reference],
                    ]);
                }

                $paid = (float) $invoice->total_dibayar;
                if ($delta !== 0.0 && $registration !== null) {
                    foreach ($registration->decisions()->whereIn('kind', ['monthly', 'installment', 'defer'])->whereIn('status', ['pending', 'approved'])->lockForUpdate()->get() as $decision) {
                        $decision->update([
                            'status' => 'superseded',
                            'terms' => [...($decision->terms ?? []), 'superseded_by_amendment' => $reference],
                        ]);
                        $invoice->jadwalCicilan()->where('status', '!=', 'diganti')->update(['status' => 'diganti']);
                    }
                }

                $snapshot = is_array($invoice->residence_snapshot) ? $invoice->residence_snapshot : [];
                $invoice->update([
                    'total' => $targetTotal,
                    'total_penyesuaian' => (float) $invoice->penyesuaian()->sum('jumlah'),
                    'amount_due_now' => max(0.0, round($targetTotal - $paid, 2)),
                    'status' => $paid >= $targetTotal
                        ? TagihanStatus::Lunas
                        : ($paid > 0 ? TagihanStatus::Sebagian : TagihanStatus::Terbit),
                    'residence_snapshot' => [
                        ...$snapshot,
                        'unit' => $newUnit,
                        'billing_basis' => $newBasis,
                        'starts_at' => $startsAt->toDateString(),
                        'ends_at' => $endsAt->toDateString(),
                        'amount' => $targetTotal,
                    ],
                ]);

                if ($invoice->items()->exists()) {
                    GenerateBillingDocument::dispatch($invoice->id, 'invoice');
                }
            }

            $refundAmount = 0.0;
            if ($createRefund && $invoice !== null && (float) $invoice->total_dibayar > $targetTotal) {
                $refundAmount = round((float) $invoice->total_dibayar - $targetTotal, 2);
                ResidenceCashRefund::updateOrCreate(
                    [
                        'residence_registration_id' => $registration?->id,
                        'tagihan_id' => $invoice->id,
                        'status' => 'due',
                    ],
                    [
                        'amendment_id' => $reference,
                        'amount' => $refundAmount,
                        'recipient_name' => $student->user?->nama,
                        'notes' => "Kelebihan bayar akibat perubahan skema ({$oldBasis}/{$oldUnit} → {$newBasis}/{$newUnit}): {$reason}",
                    ],
                );
            }

            if ($room !== null) {
                $freshRoom = Kamar::query()->lockForUpdate()->find($room->id);
                if ($freshRoom !== null) {
                    app(RoomReservations::class)->syncRoomStatus($freshRoom);
                }
            }

            if ($registration !== null) {
                DB::table('residence_amendments')->insert([
                    'id' => $reference,
                    'kind' => 'scheme_change',
                    'subject_id' => $registration->id,
                    'before' => json_encode([
                        'rate_unit' => $oldUnit,
                        'billing_basis' => $oldBasis,
                        'total' => $oldTotal,
                    ]),
                    'after' => json_encode([
                        'rate_unit' => $newUnit,
                        'billing_basis' => $newBasis,
                        'total' => $targetTotal,
                        'refund_amount' => $refundAmount,
                        'registration_ids' => [$registration->id],
                    ]),
                    'reason' => $reason,
                    'officer_id' => $user->id,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);

                app(ResidenceWorkflow::class)->evaluate($registration->fresh());
                app(ResidenceWorkflow::class)->notify(
                    $registration->fresh(),
                    'Perubahan skema & tarif hunian',
                    "Skema tarif Anda telah diperbarui menjadi {$newBasis} / {$newUnit} (tagihan Rp ".number_format($targetTotal, 0, ',', '.')."). Alasan: {$reason}".($refundAmount > 0 ? ' Kelebihan pembayaran Rp '.number_format($refundAmount, 0, ',', '.').' tercatat untuk pengembalian dana.' : ''),
                );
            }

            AuditLogService::log($user, 'resident_scheme_adjusted', $student, [
                'rate_unit' => $oldUnit,
                'billing_basis' => $oldBasis,
                'total' => $oldTotal,
            ], [
                'rate_unit' => $newUnit,
                'billing_basis' => $newBasis,
                'total' => $targetTotal,
                'refund_amount' => $refundAmount,
                'reason' => $reason,
            ]);

            return [
                'nama' => $student->user?->nama ?? 'Penghuni',
                'target_total' => $targetTotal,
                'refund_amount' => $refundAmount,
            ];
        }, 3);

        $msg = "Skema & tagihan {$summary['nama']} berhasil diperbarui menjadi Rp ".number_format($summary['target_total'], 0, ',', '.').'.';
        if ($summary['refund_amount'] > 0) {
            $msg .= ' Kelebihan bayar Rp '.number_format($summary['refund_amount'], 0, ',', '.').' otomatis dicatat pada daftar Pengembalian Dana (Refund).';
        }

        return back()->with('toast', ['type' => 'success', 'message' => $msg]);
    }

    public function cancelStay(Request $request, MahasiswaProfil $mahasiswa): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->hasAnyRole(['fasilitator', 'staff_admin', 'admin_layanan', 'superadmin']), 403);

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'record_refund' => ['nullable', 'boolean'],
            'refund_amount' => ['nullable', 'numeric', 'min:0', 'max:500000000'],
        ], [
            'reason.required' => 'Alasan pembatalan pendaftaran / hunian wajib diisi.',
        ]);

        $reason = trim((string) $validated['reason']);
        $recordRefund = $request->has('record_refund')
            ? $request->boolean('record_refund')
            : true;

        $result = DB::transaction(function () use ($request, $user, $mahasiswa, $validated, $reason, $recordRefund): array {
            $student = MahasiswaProfil::query()
                ->with(['user'])
                ->lockForUpdate()
                ->findOrFail($mahasiswa->id);

            $activePlacements = $student->penempatanKamar()
                ->with('kamar.lantai')
                ->where('status', 'aktif')
                ->lockForUpdate()
                ->get();

            $openRegistrations = ResidenceRegistration::query()
                ->with(['reservedRoom.lantai', 'tagihan', 'roomContract'])
                ->where('student_profile_id', $student->id)
                ->whereNull('ended_at')
                ->whereNull('keys_returned_at')
                ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
                ->lockForUpdate()
                ->get();

            $firstBuildingId = $activePlacements->first()?->kamar?->lantai?->gedung_id
                ?? $openRegistrations->first()?->reservedRoom?->lantai?->gedung_id;
            $this->authorizeBuildingScope($user, $firstBuildingId);

            if ($activePlacements->isEmpty() && $openRegistrations->isEmpty()) {
                throw ValidationException::withMessages([
                    'reason' => 'Penghuni ini tidak memiliki pendaftaran berjalan maupun penempatan kamar aktif untuk dibatalkan.',
                ]);
            }

            $affectedRoomIds = [];
            $primaryReg = $openRegistrations->first();
            $primaryInvoice = null;
            $totalVerifiedPaid = 0.0;

            foreach ($openRegistrations as $reg) {
                if ($reg->reserved_room_id) {
                    $affectedRoomIds[] = $reg->reserved_room_id;
                }
                $oldContract = $reg->room_contract_id
                    ? RoomContract::query()->lockForUpdate()->find($reg->room_contract_id)
                    : null;

                $fromStatus = $reg->status;
                $reg->update([
                    'status' => 'cancelled',
                    'allocation_status' => 'released',
                    'reserved_room_id' => null,
                    'room_contract_id' => null,
                    'reservation_expires_at' => null,
                    'ready_at' => null,
                    'ended_at' => now(),
                    'notes' => "Dibatalkan oleh petugas ({$user->nama}): {$reason}",
                ]);
                $reg->statusHistories()->create([
                    'from_status' => $fromStatus,
                    'to_status' => 'cancelled',
                    'changed_by' => $user->id,
                    'notes' => "Pembatalan hunian / pendaftaran oleh petugas: {$reason}",
                ]);
                RoomInvitation::query()
                    ->where('residence_registration_id', $reg->id)
                    ->where('status', 'pending')
                    ->update(['status' => 'cancelled', 'responded_at' => now()]);

                if ($oldContract !== null) {
                    app(ResidenceWorkflow::class)->rebalanceContractAfterMemberLeft($oldContract, $reg);
                }

                if ($reg->tagihan_id) {
                    $inv = Tagihan::query()->lockForUpdate()->find($reg->tagihan_id);
                    if ($inv !== null) {
                        $primaryInvoice ??= $inv;
                        $totalVerifiedPaid += (float) $inv->total_dibayar;
                        Pembayaran::query()
                            ->where('tagihan_id', $inv->id)
                            ->where('status', 'menunggu_verifikasi')
                            ->update([
                                'status' => 'ditolak',
                                'catatan_verifikasi' => "Pembayaran dibatalkan karena pendaftaran/hunian dibatalkan: {$reason}",
                                'diverifikasi_oleh' => $user->id,
                            ]);
                        $inv->update([
                            'status' => TagihanStatus::Batal,
                            'amount_due_now' => 0,
                        ]);
                    }
                }
            }

            foreach ($activePlacements as $placement) {
                $affectedRoomIds[] = $placement->kamar_id;
                $placement->update([
                    'status' => 'berakhir',
                    'tanggal_selesai' => today(),
                    'catatan' => trim(($placement->catatan ? $placement->catatan.' · ' : '')."Dibatalkan petugas: {$reason}"),
                ]);

                CheckoutRequest::query()
                    ->where('penempatan_kamar_id', $placement->id)
                    ->whereNotIn('status', [CheckoutRequestStatus::Selesai, CheckoutRequestStatus::Ditolak])
                    ->update([
                        'status' => CheckoutRequestStatus::Ditolak,
                        'diproses_oleh' => $user->id,
                    ]);
            }

            // Fallback invoice if resident had direct Tagihan without registration.
            if ($primaryInvoice === null) {
                $fallbackInv = Tagihan::query()
                    ->where('mahasiswa_id', $student->id)
                    ->where('status', '!=', TagihanStatus::Batal)
                    ->latest()
                    ->lockForUpdate()
                    ->first();
                if ($fallbackInv !== null) {
                    $primaryInvoice = $fallbackInv;
                    $totalVerifiedPaid += (float) $fallbackInv->total_dibayar;
                    Pembayaran::query()
                        ->where('tagihan_id', $fallbackInv->id)
                        ->where('status', 'menunggu_verifikasi')
                        ->update([
                            'status' => 'ditolak',
                            'catatan_verifikasi' => "Pembayaran dibatalkan karena hunian dibatalkan: {$reason}",
                            'diverifikasi_oleh' => $user->id,
                        ]);
                    $fallbackInv->update([
                        'status' => TagihanStatus::Batal,
                        'amount_due_now' => 0,
                    ]);
                }
            }

            // Cancel any waiting pre-placement records for this resident.
            $candidateIdentifiers = array_values(array_unique(array_filter([
                $student->user?->email ? PendingRoomPlacement::normalizeIdentifier($student->user->email) : null,
                $student->user?->nim_nip ? PendingRoomPlacement::normalizeIdentifier($student->user->nim_nip) : null,
                $student->email_pribadi ? PendingRoomPlacement::normalizeIdentifier($student->email_pribadi) : null,
            ])));
            if ($candidateIdentifiers !== []) {
                PendingRoomPlacement::query()
                    ->whereIn('normalized_identifier', $candidateIdentifiers)
                    ->where('status', PendingRoomPlacement::STATUS_WAITING)
                    ->update(['status' => PendingRoomPlacement::STATUS_CANCELLED]);
            }

            $hadActiveStay = $activePlacements->isNotEmpty() || $openRegistrations->contains(fn (ResidenceRegistration $r): bool => $r->completed_at !== null);
            $student->update(['status_huni' => $hadActiveStay ? 'keluar' : 'calon']);

            $refundAmount = 0.0;
            if ($recordRefund && $primaryInvoice !== null) {
                $desiredRefund = $request->filled('refund_amount')
                    ? round((float) $validated['refund_amount'], 2)
                    : round($totalVerifiedPaid, 2);

                if ($desiredRefund > 0) {
                    $refundAmount = $desiredRefund;
                    ResidenceCashRefund::updateOrCreate(
                        [
                            'residence_registration_id' => $primaryReg?->id,
                            'tagihan_id' => $primaryInvoice->id,
                            'status' => 'due',
                        ],
                        [
                            'amount' => $refundAmount,
                            'recipient_name' => $student->user?->nama,
                            'notes' => "Pengembalian dana pembatalan hunian / pendaftaran: {$reason}",
                        ],
                    );
                }
            }

            foreach (array_values(array_unique(array_filter($affectedRoomIds))) as $roomId) {
                $room = Kamar::query()->lockForUpdate()->find($roomId);
                if ($room !== null) {
                    app(RoomReservations::class)->syncRoomStatus($room);
                }
            }

            if ($primaryReg !== null) {
                app(ResidenceWorkflow::class)->notify(
                    $primaryReg,
                    'Pendaftaran / hunian dibatalkan',
                    "Pendaftaran/hunian Anda telah dibatalkan oleh pengelola/fasilitator. Alasan: {$reason}".($refundAmount > 0 ? ' Pengembalian dana sebesar Rp '.number_format($refundAmount, 0, ',', '.').' telah dicatat untuk diproses bagian keuangan.' : ''),
                );
            }

            AuditLogService::log($user, 'resident_stay_cancelled_by_officer', $student, [
                'placements_ended' => $activePlacements->count(),
                'registrations_cancelled' => $openRegistrations->count(),
            ], [
                'reason' => $reason,
                'refund_amount' => $refundAmount,
            ]);

            return [
                'nama' => $student->user?->nama ?? 'Penghuni',
                'refund_amount' => $refundAmount,
            ];
        }, 3);

        $msg = "Hunian / pendaftaran {$result['nama']} berhasil dibatalkan dan slot kamar telah dilepas.";
        if ($result['refund_amount'] > 0) {
            $msg .= ' Pengembalian dana Rp '.number_format($result['refund_amount'], 0, ',', '.').' telah dicatat di daftar Refund.';
        }

        return back()->with('toast', ['type' => 'success', 'message' => $msg]);
    }

    private function authorizeBuildingScope(User $user, ?string $buildingId): void
    {
        if (! $user->hasRole('fasilitator') || $user->hasRole('superadmin')) {
            return;
        }

        abort_unless($buildingId !== null && ResidenceBuildingAccess::allows($user, $buildingId), 403);
    }

    private function calculateOfficialTariff(
        MahasiswaProfil $student,
        ?ResidenceRegistration $registration,
        Kamar $room,
        string $rateUnit,
        string $billingBasis,
        Carbon $startsAt,
        Carbon $endsAt,
    ): float {
        $room->loadMissing('lantai.gedung');
        $isFullRoomBasis = in_array($billingBasis, ['room', 'group'], true);
        $category = $registration?->policy?->category
            ?? app(ResidencePolicyService::class)->category($student, $registration?->stay_kind ?? 'regular');

        $unitAmount = 0.0;
        $roomAmount = 0.0;

        if ($registration !== null && $registration->policy !== null) {
            $clone = clone $registration;
            $clone->rate_unit = $rateUnit;
            $clone->billing_basis = $billingBasis;
            try {
                $resolved = app(ResidencePolicyService::class)->rate($clone, $room);
                $unitAmount = (float) ($resolved['amount'] ?? 0);
                $roomAmount = (float) ($resolved['room_amount'] ?? 0);
            } catch (ValidationException) {
                // Fall back to direct ResidenceRate lookup below.
            }
        }

        if ($unitAmount <= 0 && $roomAmount <= 0) {
            $rate = ResidenceRate::query()
                ->where('gedung_id', $room->lantai->gedung_id)
                ->where('tipe_kamar', $room->tipe_kamar)
                ->where('unit', $rateUnit)
                ->whereIn('category', [$category, ResidenceRate::DEFAULT_CATEGORY])
                ->orderByRaw('CASE WHEN category = ? THEN 0 ELSE 1 END', [$category])
                ->first();

            $derivedHalf = false;
            if ($rate === null && $rateUnit === 'semester') {
                $rate = ResidenceRate::query()
                    ->where('gedung_id', $room->lantai->gedung_id)
                    ->where('tipe_kamar', $room->tipe_kamar)
                    ->where('unit', 'year')
                    ->whereIn('category', [$category, ResidenceRate::DEFAULT_CATEGORY])
                    ->orderByRaw('CASE WHEN category = ? THEN 0 ELSE 1 END', [$category])
                    ->first();
                $derivedHalf = $rate !== null;
            }
            if ($rate === null && $rateUnit === 'day') {
                $rate = ResidenceRate::query()
                    ->where('gedung_id', $room->lantai->gedung_id)
                    ->where('tipe_kamar', 'umum')
                    ->where('unit', 'day')
                    ->whereIn('category', [$category, ResidenceRate::DEFAULT_CATEGORY])
                    ->orderByRaw('CASE WHEN category = ? THEN 0 ELSE 1 END', [$category])
                    ->first();
            }

            if ($rate !== null) {
                $unitAmount = ($rateUnit === 'day' && $category !== 'non_student' && (float) ($rate->student_amount ?? 0) > 0)
                    ? (float) $rate->student_amount
                    : (float) $rate->amount;
                $roomAmount = (float) ($rate->room_amount ?? 0);
                if ($derivedHalf) {
                    $unitAmount = round($unitAmount / 2);
                    $roomAmount = round($roomAmount / 2);
                }
            } elseif ($rateUnit === 'year' && (float) $room->tarif_per_periode > 0) {
                $unitAmount = (float) $room->tarif_per_periode;
            }
        }

        if ($isFullRoomBasis) {
            $effectiveRoomTotal = $roomAmount > 0 ? $roomAmount : ($unitAmount * max(1, (int) $room->kapasitas));
            if ($rateUnit === 'month') {
                $months = max(1, (int) ceil(max(1, (int) $startsAt->diffInDays($endsAt)) / 30));

                return round($effectiveRoomTotal * $months, 2);
            }
            if ($rateUnit === 'day') {
                $days = max(1, (int) $startsAt->diffInDays($endsAt));

                return round($effectiveRoomTotal * $days, 2);
            }

            return round($effectiveRoomTotal, 2);
        }

        $days = max(1, (int) $startsAt->diffInDays($endsAt));
        if ($rateUnit === 'day') {
            $isStudentTieredDaily = ($registration?->stay_kind ?? 'regular') === 'regular'
                && $category !== 'non_student';
            if ($isStudentTieredDaily && $unitAmount > 0) {
                $items = CreateResidenceBilling::calculateStudentDailyTieredItems('Hunian', $days, $unitAmount);

                return round((float) collect($items)->sum(fn (array $item): float => (float) $item['kuantitas'] * (float) $item['harga_satuan']), 2);
            }

            return round($unitAmount * $days, 2);
        }

        if ($rateUnit === 'month') {
            $monthDays = (int) ($registration?->policy?->settings['month_days'] ?? 30);
            $months = max(1, (int) ceil($days / max(1, $monthDays)));

            return round($unitAmount * $months, 2);
        }

        return round($unitAmount, 2);
    }
}
