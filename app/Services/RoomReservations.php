<?php

namespace App\Services;

use App\Models\Kamar;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\ResidenceRegistration;
use App\Models\RoomContract;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class RoomReservations
{
    /** @return Builder<ResidenceRegistration> */
    public function held(?string $startsAt = null, ?string $endsAt = null, ?string $periodeId = null): Builder
    {
        return ResidenceRegistration::whereNull('penempatan_kamar_id')
            ->whereNull('ended_at')
            ->whereNotIn('status', ['rejected', 'draft', 'cancelled'])
            ->whereNotNull('reserved_room_id')
            ->when(
                $periodeId !== null,
                fn (Builder $query) => $query->where('periode_id', $periodeId),
                fn (Builder $query) => $query->whereDoesntHave('periode', fn (Builder $period) => $period->where('status', '!=', 'aktif')->whereNotNull('registration_opened_at')),
            )
            ->where(function (Builder $activeTemporary): void {
                $activeTemporary->whereNotIn('stay_kind', ['non_student', 'summer_course'])
                    ->orWhereNull('ends_at')
                    ->orWhereDate('ends_at', '>', today());
            })
            ->when($startsAt && $endsAt, function (Builder $query) use ($startsAt, $endsAt): void {
                $query->where(function (Builder $overlap) use ($startsAt, $endsAt): void {
                    $overlap->whereNull('starts_at')
                        ->orWhereNull('ends_at')
                        ->orWhere(function (Builder $range) use ($startsAt, $endsAt): void {
                            $range->whereDate('starts_at', '<', $endsAt)
                                ->whereDate('ends_at', '>', $startsAt);
                        });
                });
            })
            ->where(function (Builder $query): void {
                $query->where('reservation_expires_at', '>', now())
                    ->orWhere('allocation_status', 'admin_occupied')
                    ->orWhere(fn (Builder $new) => $new->where('workflow_version', 2)->whereNull('reservation_expires_at'))
                    ->orWhereIn('tagihan_id', Pembayaran::whereIn('status', ['menunggu_verifikasi', 'lunas'])->select('tagihan_id'))
                    ->orWhereHas('tagihan', fn (Builder $invoice) => $invoice->where('total_dibayar', '>', 0));
            });
    }

    /**
     * Count active physical placements occupying a room for the given target period.
     * When evaluating an early-opened upcoming academic year, current-year Mahasiswa Binaan
     * slots and temporary stays ending before the new period are treated as vacant (0),
     * while active Mahasiswa Hunian placements remain occupied.
     */
    public function occupiedCountForPeriod(Kamar $room, ?Periode $targetPeriod = null, ?string $exceptStudentId = null, bool $lock = false): int
    {
        $query = PenempatanKamar::query()
            ->where('kamar_id', $room->id)
            ->where('status', 'aktif')
            ->when($exceptStudentId !== null, fn (Builder $q) => $q->where('mahasiswa_id', '!=', $exceptStudentId));

        if ($targetPeriod === null || ! $targetPeriod->isUpcomingOpen()) {
            if ($lock) {
                return count($query->lockForUpdate()->get(['id'])->all());
            }

            return $query->count();
        }

        $academicService = app(AcademicPeriodService::class);
        $currentPeriod = $academicService->currentActivePeriod();
        $targetStart = $targetPeriod->tanggal_mulai;

        $placements = ($lock ? $query->lockForUpdate() : $query)
            ->with(['mahasiswa.user', 'mahasiswa.prodi', 'registration', 'periode'])
            ->get();

        return $placements->filter(function (PenempatanKamar $placement) use ($academicService, $currentPeriod, $targetPeriod, $targetStart): bool {
            if ($placement->periode_id === $targetPeriod->id) {
                return true;
            }
            $reg = $placement->registration;
            if ($reg !== null && in_array($reg->stay_kind, ['non_student', 'summer_course'], true)) {
                if ($reg->ends_at !== null && $targetStart !== null && $reg->ends_at->lte($targetStart)) {
                    return false;
                }
            }

            return ! $academicService->isCurrentPeriodBinaanPlacement($placement, $currentPeriod);
        })->count();
    }

    public function count(Kamar $room, ?string $except = null, ?string $startsAt = null, ?string $endsAt = null, ?string $periodeId = null): int
    {
        $exceptRegistration = $except ? ResidenceRegistration::with('periode')->find($except) : null;
        $startsAt ??= $exceptRegistration?->starts_at?->toDateString();
        $endsAt ??= $exceptRegistration?->ends_at?->toDateString();

        $effectivePeriodeId = $periodeId;
        $targetPeriod = null;
        if ($effectivePeriodeId !== null) {
            $targetPeriod = Periode::query()->find($effectivePeriodeId);
        } elseif ($exceptRegistration?->periode?->isUpcomingOpen()) {
            $effectivePeriodeId = $exceptRegistration->periode_id;
            $targetPeriod = $exceptRegistration->periode;
        }

        $held = $this->held($startsAt, $endsAt, $effectivePeriodeId)
            ->where('reserved_room_id', $room->id)
            ->when($except, fn (Builder $query) => $query->where('id', '!=', $except));
        $contract = $exceptRegistration?->room_contract_id;
        if ($contract) {
            $held->where(fn ($q) => $q->whereNull('room_contract_id')->orWhere('room_contract_id', '!=', $contract));
        }
        $heldRows = (clone $held)->lockForUpdate()->get(['id', 'billing_basis', 'stay_kind']);
        if ($heldRows->contains(fn ($row) => in_array($row->billing_basis, ['room', 'group'], true)
            || in_array($row->stay_kind, ['non_student', 'summer_course'], true))) {
            return $room->kapasitas;
        }

        $isUpcomingScope = $targetPeriod !== null && $targetPeriod->isUpcomingOpen();
        $exclusiveQuery = ResidenceRegistration::where(function (Builder $query): void {
            $query->whereIn('billing_basis', ['room', 'group'])
                ->orWhereIn('stay_kind', ['non_student', 'summer_course']);
        })
            ->when($contract, fn ($q) => $q->where(fn ($q) => $q->whereNull('room_contract_id')->orWhere('room_contract_id', '!=', $contract)))
            ->whereHas('placement', fn (Builder $query) => $query->where('kamar_id', $room->id)->where('status', 'aktif'))
            ->when($except, fn (Builder $query) => $query->where('id', '!=', $except));

        if ($isUpcomingScope) {
            $academicService = app(AcademicPeriodService::class);
            $currentPeriod = $academicService->currentActivePeriod();
            $targetStart = $targetPeriod->tanggal_mulai;

            $exclusiveCandidates = $exclusiveQuery
                ->with(['placement.mahasiswa.user', 'placement.mahasiswa.prodi', 'placement.periode', 'placement.registration'])
                ->lockForUpdate()
                ->get();

            $hasCarryOverExclusive = $exclusiveCandidates->contains(function (ResidenceRegistration $reg) use ($academicService, $currentPeriod, $targetPeriod, $targetStart): bool {
                $placement = $reg->placement;
                if ($placement === null) {
                    return false;
                }
                if ($placement->periode_id === $targetPeriod->id) {
                    return true;
                }
                if (in_array($reg->stay_kind, ['non_student', 'summer_course'], true) && $reg->ends_at !== null && $targetStart !== null && $reg->ends_at->lte($targetStart)) {
                    return false;
                }

                return ! $academicService->isCurrentPeriodBinaanPlacement($placement, $currentPeriod);
            });

            if ($hasCarryOverExclusive) {
                $occupied = $this->occupiedCountForPeriod($room, $targetPeriod, lock: true);

                return max(0, $room->kapasitas - $occupied);
            }

            return $heldRows->count();
        }

        $exclusive = $exclusiveQuery->lockForUpdate()->first(['id']);
        if ($exclusive) {
            return max(0, $room->kapasitas - count($room->penempatanKamar()->where('status', 'aktif')->lockForUpdate()->get(['id'])->all()));
        }

        return $heldRows->count();
    }

    public function syncRoomStatus(Kamar $room, ?string $except = null): void
    {
        if ($room->isUnavailable()) {
            return;
        }

        $activeCount = PenempatanKamar::query()
            ->where('kamar_id', $room->id)
            ->where('status', 'aktif')
            ->count();
        $heldCount = $this->count($room, $except);
        $occupied = $activeCount + $heldCount;

        $room->update([
            'status' => match (true) {
                $occupied <= 0 => 'kosong',
                $occupied >= (int) $room->kapasitas => 'penuh',
                default => 'terisi_sebagian',
            },
        ]);
    }

    public function expire(): void
    {
        ResidenceRegistration::whereNull('completed_at')
            ->whereNotIn('status', ['rejected', 'draft', 'cancelled'])
            ->where('is_kipk', false)
            ->where('funding', '!=', 'sponsor')
            ->where('stay_kind', '!=', 'summer_course')
            ->whereNotNull('reservation_expires_at')
            ->where('reservation_expires_at', '<=', now())
            ->whereNotIn('tagihan_id', Pembayaran::whereIn('status', ['menunggu_verifikasi', 'lunas'])->select('tagihan_id'))
            ->each(function (ResidenceRegistration $registration): void {
                DB::transaction(function () use ($registration): void {
                    $registration = ResidenceRegistration::query()->lockForUpdate()->findOrFail($registration->id);
                    $invoice = $registration->tagihan()->lockForUpdate()->first();
                    $hasDeferral = $registration->decisions()
                        ->where('kind', 'defer')
                        ->where('status', 'approved')
                        ->exists();
                    if ($registration->completed_at
                        || $hasDeferral
                        || ($invoice && (float) $invoice->total_dibayar > 0)
                        || ($invoice && Pembayaran::where('tagihan_id', $invoice->id)->whereIn('status', ['menunggu_verifikasi', 'lunas'])->exists())) {
                        return;
                    }
                    $releasedRoomId = $registration->reserved_room_id;
                    $contract = $registration->room_contract_id
                        ? RoomContract::whereKey($registration->room_contract_id)->lockForUpdate()->first()
                        : null;
                    $registration->update([
                        'status' => 'rejected',
                        'allocation_status' => 'released',
                        'reserved_room_id' => null,
                        'room_contract_id' => null,
                        'notes' => 'Batas pembayaran reservasi telah berakhir.',
                    ]);
                    $invoice?->update(['status' => 'batal']);
                    if ($contract !== null) {
                        app(ResidenceWorkflow::class)->rebalanceContractAfterMemberLeft($contract, $registration);
                    }
                    if ($releasedRoomId !== null) {
                        $releasedRoom = Kamar::query()->lockForUpdate()->find($releasedRoomId);
                        if ($releasedRoom !== null) {
                            $this->syncRoomStatus($releasedRoom, $registration->id);
                        }
                    }
                });
            });
    }
}
