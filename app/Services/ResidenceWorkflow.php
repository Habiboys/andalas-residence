<?php

namespace App\Services;

use App\Enums\ClientProfileCategory;
use App\Enums\TagihanStatus;
use App\Jobs\GenerateBillingDocument;
use App\Models\Pembayaran;
use App\Models\ResidenceRegistration;
use App\Models\RoomContract;
use App\Models\RoomInvitation;
use App\Models\User;
use App\Notifications\ResidenceWorkflowNotification;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ResidenceWorkflow
{
    public function canStudentCancel(ResidenceRegistration $r, ?User $user = null): bool
    {
        if ($user && $r->studentProfile->user_id !== $user->id) {
            return false;
        }
        if ($r->completed_at || $r->keys_returned_at || in_array($r->status->value, ['draft', 'rejected', 'cancelled'], true)) {
            return false;
        }
        if ($r->tagihan) {
            if ((float) $r->tagihan->total_dibayar > 0 || (float) $r->tagihan->sponsor_paid > 0) {
                return false;
            }
            if (Pembayaran::where('tagihan_id', $r->tagihan->id)->whereIn('status', ['menunggu_verifikasi', 'lunas'])->exists()) {
                return false;
            }
        }
        if ($r->room_contract_id) {
            $otherPaid = ResidenceRegistration::where('room_contract_id', $r->room_contract_id)
                ->whereKeyNot($r->id)
                ->where(function ($q): void {
                    $q->whereNotNull('completed_at')
                        ->orWhereHas('tagihan', function ($inv): void {
                            $inv->where('total_dibayar', '>', 0)
                                ->orWhere('sponsor_paid', '>', 0)
                                ->orWhereHas('pembayaran', fn ($p) => $p->whereIn('status', ['menunggu_verifikasi', 'lunas']));
                        });
                })
                ->exists();
            if ($otherPaid) {
                return false;
            }
        }

        return true;
    }

    public function requiresRegistrationDocuments(ResidenceRegistration $r): bool
    {
        return $r->workflow_version === 2
            && ! in_array($r->stay_kind, ['summer_course', 'non_student'], true)
            && $r->rate_unit !== 'day';
    }

    public function hasPendingGroupInvitations(ResidenceRegistration $r): bool
    {
        if ($r->workflow_version !== 2 || $r->billing_basis !== 'group') {
            return false;
        }
        $memberIds = $r->roomContract !== null ? $r->roomContract->members : [$r->id];
        $invitations = RoomInvitation::whereIn('residence_registration_id', $memberIds)->get(['status', 'expires_at']);
        $hasPending = $invitations->contains(fn (RoomInvitation $inv): bool => $inv->status === 'pending' && $inv->expires_at->isFuture());
        if ($hasPending) {
            return true;
        }

        if (count($memberIds) >= 2) {
            return false;
        }

        $hasAccepted = $invitations->contains(fn (RoomInvitation $inv): bool => $inv->status === 'accepted');
        if ($hasAccepted) {
            return false;
        }

        // Surviving invitee whose host later cancelled: already accepted an invitation for this room.
        if ($r->reserved_room_id !== null && $r->studentProfile !== null) {
            $acceptedAsInvitee = RoomInvitation::where('kamar_id', $r->reserved_room_id)
                ->where('invitee_id', $r->studentProfile->user_id)
                ->where('status', 'accepted')
                ->exists();
            if ($acceptedAsInvitee) {
                return false;
            }
        }

        return true;
    }

    /**
     * Remove a departing member from a RoomContract (Per Kamar / Per Grup) and immediately
     * recalculate integer Rupiah shares on all surviving active members' invoices.
     */
    public function rebalanceContractAfterMemberLeft(RoomContract $contract, ResidenceRegistration $leavingRegistration): void
    {
        $remainingIds = array_values(array_filter(
            is_array($contract->members) ? $contract->members : [],
            fn (string $memberId): bool => $memberId !== $leavingRegistration->id,
        ));

        if ($remainingIds === []) {
            $contract->update([
                'members' => [],
                'occupants' => 0,
                'total' => 0,
            ]);

            return;
        }

        $surviving = ResidenceRegistration::with(['tagihan.items', 'tagihan.dokumen', 'studentProfile.user'])
            ->whereIn('id', $remainingIds)
            ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
            ->lockForUpdate()
            ->get()
            ->keyBy('id');

        $orderedIds = array_values(array_filter(
            $remainingIds,
            fn (string $id): bool => $surviving->has($id),
        ));

        if ($orderedIds === []) {
            $contract->update([
                'members' => [],
                'occupants' => 0,
                'total' => 0,
            ]);

            return;
        }

        $contract->update([
            'members' => $orderedIds,
            'occupants' => count($orderedIds),
        ]);

        $totalRupiah = (int) round((float) $contract->total);
        $count = count($orderedIds);

        foreach ($orderedIds as $index => $memberId) {
            /** @var ResidenceRegistration $memberReg */
            $memberReg = $surviving->get($memberId);
            $invoice = $memberReg->tagihan;
            if ($invoice === null || $invoice->status === TagihanStatus::Batal) {
                continue;
            }

            $shareRupiah = intdiv($totalRupiah, $count) + ($index < $totalRupiah % $count ? 1 : 0);
            $invoice->items()->update([
                'kuantitas' => 1,
                'harga_satuan' => $shareRupiah,
                'jumlah' => $shareRupiah,
            ]);

            $newTotal = max(0.0, (float) $shareRupiah - (float) $invoice->sponsor_total);
            $paid = (float) $invoice->total_dibayar;
            $newStatus = $paid >= $newTotal
                ? TagihanStatus::Lunas
                : ($paid > 0 ? TagihanStatus::Sebagian : TagihanStatus::Terbit);

            $snapshot = is_array($invoice->residence_snapshot) ? $invoice->residence_snapshot : [];
            $snapshot['amount'] = $shareRupiah;

            $invoice->update([
                'subtotal' => $shareRupiah,
                'total' => $newTotal,
                'status' => $newStatus,
                'residence_snapshot' => $snapshot,
            ]);

            $invoice->dokumen()->delete();
            GenerateBillingDocument::dispatch($invoice->id, 'invoice')->afterCommit();

            $freshMember = $memberReg->fresh(['tagihan', 'roomContract', 'policy', 'studentProfile.user']);
            if ($freshMember !== null) {
                $this->evaluate($freshMember);
                $this->notify(
                    $freshMember,
                    'Tagihan kamar grup diperbarui',
                    'Teman sekamar membatalkan pendaftaran. Pembagian tagihan kamar Anda otomatis diperbarui menjadi Rp '.number_format($newTotal, 0, ',', '.').' ('.$count.' penghuni).',
                );
            }
        }
    }

    public function documentsUploaded(ResidenceRegistration $r): bool
    {
        if (in_array($r->status->value, ['draft', 'rejected', 'cancelled'], true) || ! $r->reserved_room_id) {
            return false;
        }
        if ($r->workflow_version === 2 && ! in_array($r->stay_kind, ['summer_course', 'non_student'], true)) {
            if (! $r->residence_application_id && $r->policy?->category !== 'international' && (empty($r->studentProfile->nik) || empty($r->studentProfile->alamat))) {
                return false;
            }
            $latest = $r->documents()->orderByDesc('version')->get()->unique('kind');
            if ($this->requiresRegistrationDocuments($r)) {
                foreach ($r->policy?->settings['documents'] ?? [] as $kind) {
                    if ($kind === 'perjanjian' && $r->agreement_accepted_at !== null) {
                        continue;
                    }
                    $doc = $latest->firstWhere('kind', $kind);
                    if (! $doc || $doc->status === 'revision') {
                        return false;
                    }
                }
            }
            if ($r->decisions()->where('status', 'pending')->exists()) {
                return false;
            }
            foreach ($r->decisions()->where('status', 'approved')->get() as $decision) {
                if ($decision->terms['requires_configuration'] ?? false) {
                    return false;
                }
                $kind = $decision->terms['agreement_kind'] ?? null;
                if ($kind) {
                    $agreementDoc = $latest->firstWhere('kind', $kind);
                    if (! $agreementDoc || $agreementDoc->status === 'revision') {
                        return false;
                    }
                }
            }
            if (in_array($r->billing_basis, ['room', 'group'], true) && ! $r->room_contract_id) {
                return false;
            }
            if ($r->rate_unit === 'month') {
                if (! $this->isAutoMonthlyEligible($r) && ! $r->decisions()->where('kind', 'monthly')->where('status', 'approved')->exists()) {
                    return false;
                }
            }
        }

        return true;
    }

    public function documentsApproved(ResidenceRegistration $r): bool
    {
        if (in_array($r->status->value, ['draft', 'rejected', 'cancelled'], true) || ! $r->reserved_room_id) {
            return false;
        }
        if ($r->workflow_version === 2 && ! in_array($r->stay_kind, ['summer_course', 'non_student'], true)) {
            if (! $r->residence_application_id && $r->policy?->category !== 'international' && (empty($r->studentProfile->nik) || empty($r->studentProfile->alamat))) {
                return false;
            }
            $latest = $r->documents()->orderByDesc('version')->get()->unique('kind');
            if ($this->requiresRegistrationDocuments($r)) {
                foreach ($r->policy?->settings['documents'] ?? [] as $kind) {
                    if ($kind === 'perjanjian' && $r->agreement_accepted_at !== null) {
                        continue;
                    }
                    if ($latest->firstWhere('kind', $kind)?->status !== 'valid') {
                        return false;
                    }
                }
            }
            if ($r->decisions()->where('status', 'pending')->exists()) {
                return false;
            }
            foreach ($r->decisions()->where('status', 'approved')->get() as $decision) {
                if ($decision->terms['requires_configuration'] ?? false) {
                    return false;
                }
                $kind = $decision->terms['agreement_kind'] ?? null;
                if ($kind && $latest->firstWhere('kind', $kind)?->status !== 'valid') {
                    return false;
                }
            }
            if (in_array($r->billing_basis, ['room', 'group'], true) && ! $r->room_contract_id) {
                return false;
            }
            if ($r->rate_unit === 'month') {
                if (! $this->isAutoMonthlyEligible($r) && ! $r->decisions()->where('kind', 'monthly')->where('status', 'approved')->exists()) {
                    return false;
                }
            }
        }

        return true;
    }

    public function paymentUnlocked(ResidenceRegistration $r): bool
    {
        if (in_array($r->status->value, ['draft', 'rejected', 'cancelled'], true) || ! $r->reserved_room_id || ! $r->tagihan || $r->tagihan->status->value === 'batal') {
            return false;
        }
        if ($r->is_kipk) {
            return false;
        }
        if ($this->hasPendingGroupInvitations($r)) {
            return false;
        }

        return $this->documentsUploaded($r);
    }

    /** @return list<string> */
    public function blockers(ResidenceRegistration $r): array
    {
        $issues = [];
        if (in_array($r->status->value, ['draft', 'rejected', 'cancelled'], true)) {
            $issues[] = 'Permohonan belum diterima, dibatalkan, atau telah ditolak.';
        }
        if (! $r->reserved_room_id) {
            $issues[] = 'Belum mendapat alokasi kamar.';
        }
        if ($r->workflow_version === 2 && ! in_array($r->stay_kind, ['summer_course', 'non_student'], true)) {
            if (! $r->residence_application_id && $r->policy?->category !== 'international' && (empty($r->studentProfile->nik) || empty($r->studentProfile->alamat))) {
                $issues[] = 'Data diri penghuni belum lengkap.';
            }
            if ($this->requiresRegistrationDocuments($r)) {
                $latest = $r->documents()->orderByDesc('version')->get()->unique('kind');
                foreach ($r->policy?->settings['documents'] ?? [] as $kind) {
                    if ($kind === 'perjanjian' && $r->agreement_accepted_at !== null) {
                        continue;
                    }
                    $doc = $latest->firstWhere('kind', $kind);
                    if (! $doc) {
                        $issues[] = 'Dokumen '.$kind.' belum diunggah.';
                    } elseif ($doc->status === 'revision') {
                        $issues[] = 'Dokumen '.$kind.' perlu diperbaiki dan diunggah ulang sesuai catatan revisi.';
                    }
                }
            }
        }
        foreach ($r->decisions()->where('status', 'approved')->get() as $decision) {
            if ($decision->terms['requires_configuration'] ?? false) {
                $issues[] = 'Skema pembiayaan belum ditetapkan pengelola.';
            }
            $kind = $decision->terms['agreement_kind'] ?? null;
            if ($kind) {
                $agreementDoc = $r->documents()->where('kind', $kind)->latest('version')->first();
                if (! $agreementDoc || $agreementDoc->status === 'revision') {
                    $issues[] = 'Perjanjian pembiayaan sesuai keputusan belum diunggah atau perlu revisi.';
                }
            }
        }
        if (in_array($r->billing_basis, ['room', 'group'], true) && ! $r->room_contract_id && $r->workflow_version === 2) {
            $issues[] = 'Kontrak kamar bersama belum disahkan.';
        }
        if ($this->hasPendingGroupInvitations($r)) {
            $issues[] = 'Menunggu seluruh teman kamar yang diundang menerima undangan sebelum lanjut ke tahap pembayaran.';
        }
        if ($r->rate_unit === 'month' && $r->workflow_version === 2) {
            if (! $this->isAutoMonthlyEligible($r) && ! $r->decisions()->where('kind', 'monthly')->where('status', 'approved')->exists()) {
                $issues[] = 'Skema bulanan belum disetujui pengelola.';
            }
        }
        if ($r->decisions()->where('status', 'pending')->exists()) {
            $issues[] = $r->decisions()->where('status', 'pending')->get()->contains(fn ($d) => ! empty($d->terms['amendment_id']))
                ? 'Koreksi pembiayaan menunggu keputusan baru.'
                : 'Pengajuan skema pembiayaan masih menunggu persetujuan pengelola.';
        }
        if (! $this->financiallyReady($r)) {
            $issues[] = 'Pembayaran awal atau verifikasi pembayaran oleh pengelola belum memenuhi syarat.';
        }
        if ($r->studentProfile->user->status !== 'aktif' && $r->studentProfile->user->inactive_reason !== 'letter_issued') {
            $issues[] = 'Akun diblokir administrator.';
        }

        return $issues;
    }

    /**
     * Syarat fisik check-in: seluruh syarat dasar ditambah verifikasi berkas valid saat kedatangan.
     *
     * @return list<string>
     */
    public function checkInBlockers(ResidenceRegistration $r): array
    {
        $issues = $this->blockers($r);

        if ($this->requiresRegistrationDocuments($r)) {
            $latest = $r->documents()->orderByDesc('version')->get()->unique('kind');
            foreach ($r->policy?->settings['documents'] ?? [] as $kind) {
                if ($kind === 'perjanjian' && $r->agreement_accepted_at !== null) {
                    continue;
                }
                $doc = $latest->firstWhere('kind', $kind);
                if ($doc && $doc->status !== 'valid' && $doc->status !== 'revision') {
                    $issues[] = 'Dokumen '.$kind.' belum diverifikasi valid saat check-in.';
                }
            }
        }

        foreach ($r->decisions()->where('status', 'approved')->get() as $decision) {
            $kind = $decision->terms['agreement_kind'] ?? null;
            if ($kind) {
                $agreementDoc = $r->documents()->where('kind', $kind)->latest('version')->first();
                if ($agreementDoc && $agreementDoc->status !== 'valid' && $agreementDoc->status !== 'revision') {
                    $issues[] = 'Perjanjian pembiayaan sesuai keputusan belum diverifikasi valid saat check-in.';
                }
            }
        }

        return $issues;
    }

    public function financiallyReady(ResidenceRegistration $r): bool
    {
        $invoice = $r->tagihan;
        if (! $invoice || $invoice->status->value === 'batal') {
            return false;
        }
        if ($r->workflow_version !== 2) {
            return $invoice->status->value === 'lunas' && ($r->funding !== 'sponsor' || $r->sponsor_approved_at !== null);
        }
        if ($r->is_kipk) {
            return $r->policy?->category === 'local_kipk';
        }
        if ($r->stay_kind === 'summer_course') {
            return (bool) ($r->application?->approved_at || $r->sponsor_approved_at);
        }
        if ($r->funding === 'sponsor') {
            if (! $r->sponsor_approved_at && ! $r->application?->approved_at) {
                return false;
            }
            if ((float) $invoice->total === 0.0 || $invoice->status->value === 'lunas') {
                return true;
            }
        }
        if ($invoice->status->value === 'lunas') {
            return true;
        }
        $decision = $r->decisions()->whereIn('kind', ['installment', 'defer', 'monthly', 'period_scheme', 'scholarship_receivable'])->where('status', 'approved')->latest('decided_at')->first();
        if ($decision) {
            if ($decision->terms['requires_configuration'] ?? false) {
                return false;
            }
            $requiredAmount = (float) ($decision->terms['initial_amount'] ?? $invoice->amount_due_now ?? $invoice->total);
            if ($requiredAmount <= 0 && in_array($decision->kind, ['defer', 'installment', 'scholarship_receivable'], true)) {
                return true;
            }
        } else {
            $requiredAmount = (float) $invoice->total;
        }

        $proofAmount = (float) Pembayaran::where('tagihan_id', $invoice->id)
            ->whereIn('status', ['menunggu_verifikasi', 'lunas'])
            ->whereNotNull('bukti_transfer_path')
            ->sum('nominal');
        $pendingProofAmount = (float) Pembayaran::where('tagihan_id', $invoice->id)
            ->where('status', 'menunggu_verifikasi')
            ->whereNotNull('bukti_transfer_path')
            ->sum('nominal');
        $coveredAmount = max((float) $invoice->total_dibayar + $pendingProofAmount, $proofAmount);

        return $coveredAmount >= $requiredAmount && ($requiredAmount > 0 || $decision !== null);
    }

    public function evaluate(ResidenceRegistration $r): void
    {
        if ($r->completed_at || in_array($r->status->value, ['rejected', 'cancelled'], true)) {
            return;
        }
        $financiallyReady = $this->financiallyReady($r);
        $hasSubmittedProof = $r->tagihan
            && $r->tagihan->status->value !== 'batal'
            && Pembayaran::where('tagihan_id', $r->tagihan_id)
                ->whereIn('status', ['menunggu_verifikasi', 'lunas'])
                ->whereNotNull('bukti_transfer_path')
                ->exists();
        $allocationStatus = $r->allocation_status;
        if ($r->reserved_room_id) {
            if (($financiallyReady || $hasSubmittedProof) && in_array($allocationStatus, ['waiting', 'held', 'allocated'], true)) {
                $allocationStatus = 'admin_occupied';
            } elseif (! $financiallyReady && ! $hasSubmittedProof && ! $r->is_kipk && $r->funding === 'personal' && $r->stay_kind === 'regular' && in_array($allocationStatus, ['allocated', 'admin_occupied'], true)) {
                $allocationStatus = 'held';
            }
        }
        $ready = $this->blockers($r) === [];
        $wasReady = $r->ready_at !== null;
        $updates = [
            'ready_at' => $ready ? ($r->ready_at ?? now()) : null,
            'allocation_status' => $allocationStatus,
        ];
        $isUpcomingRegistration = $r->periode?->isUpcomingOpen() ?? false;
        if ($ready && $r->stay_kind === 'regular' && $r->residence_policy_id !== null) {
            $updates['checkin_classification'] = $r->checkin_classification
                ?? (app(ResidenceLifecycle::class)->isBinaanForPeriod($r->studentProfile, $r->periode) ? 'binaan' : 'hunian');
            if ($r->studentProfile->status_huni !== 'aktif') {
                $r->studentProfile->update([
                    'status_huni' => 'aktif',
                    'tanggal_masuk' => $r->studentProfile->tanggal_masuk ?? ($r->starts_at ?? today()),
                ]);
            }

            // Seamless Binaan -> Mahasiswa Hunian continuation when keeping the exact same room once the new academic period is active
            if (! $isUpcomingRegistration) {
                $existingSameRoomPlacement = $r->studentProfile->penempatanKamar()
                    ->where('status', 'aktif')
                    ->where('kamar_id', $r->reserved_room_id)
                    ->where('periode_id', '!=', $r->periode_id)
                    ->first();
                if ($existingSameRoomPlacement !== null) {
                    $existingSameRoomPlacement->update([
                        'periode_id' => $r->periode_id,
                        'tanggal_mulai' => $r->starts_at ?? today(),
                        'tanggal_selesai' => $r->ends_at,
                    ]);
                    $r->studentProfile->update(['periode_id' => $r->periode_id]);
                    $r->studentProfile->residenceHistories()->create([
                        'event' => 'reentered',
                        'occurred_at' => now(),
                    ]);
                    $updates = [
                        ...$updates,
                        'checkin_classification' => 'hunian',
                        'penempatan_kamar_id' => $existingSameRoomPlacement->id,
                        'completed_at' => now(),
                        'checked_in_at' => now(),
                        'status' => 'accepted',
                        'reservation_expires_at' => null,
                        'allocation_status' => 'occupied',
                    ];
                }
            }
        } elseif (! $ready
            && ! $hasSubmittedProof
            && ! $r->penempatan_kamar_id
            && ! $r->is_kipk
            && $r->funding === 'personal'
            && $r->stay_kind === 'regular'
            && $r->residence_policy_id !== null
            && $r->studentProfile->status_huni === 'aktif'
            && ! $r->studentProfile->penempatanKamar()->where('status', 'aktif')->exists()) {
            // Suspend active resident status back to calon when unverified proof is rejected
            $r->studentProfile->update([
                'status_huni' => 'calon',
            ]);
        }
        $r->update($updates);
        if ($ready && ! $wasReady) {
            $this->notify($r, 'Siap check-in', 'Pembayaran dan administrasi telah memenuhi syarat. Datang ke pengelola/fasilitator gedung dengan identitas dan berkas asli untuk verifikasi berkas serta serah kunci saat check-in.');
        }
    }

    /**
     * @param  array<string, UploadedFile>  $uploadedFiles
     */
    public function storeSubmittedPackage(
        ResidenceRegistration $registration,
        User $actor,
        array $uploadedFiles,
        ?string $decisionKind = null,
        ?string $decisionReason = null,
        bool $agreementAccepted = false,
    ): void {
        if ($uploadedFiles === [] && empty($decisionKind) && ! $agreementAccepted) {
            return;
        }

        DB::transaction(function () use ($registration, $actor, $uploadedFiles, $decisionKind, $decisionReason, $agreementAccepted): void {
            $r = ResidenceRegistration::whereKey($registration->id)->lockForUpdate()->firstOrFail();
            if ($agreementAccepted && $r->agreement_accepted_at === null) {
                $clauses = ResidencePolicyService::agreementClausesFor(
                    $r->policy,
                    $r->policy?->category ?? 'local_non_kipk',
                );
                $r->update([
                    'agreement_accepted_at' => now(),
                    'agreement_clauses' => $clauses,
                ]);
                AuditLogService::log($actor, 'registration_agreement_accepted', $r, null, [
                    'clauses_count' => count($clauses),
                ]);
            }
            $approvedDecisions = $r->decisions()->where('status', 'approved')->get();
            $allowedKinds = array_unique([
                ...($r->policy?->settings['documents'] ?? []),
                ...$approvedDecisions->filter(fn ($decision) => ! ($decision->terms['requires_configuration'] ?? false))->pluck('terms.agreement_kind')->filter()->all(),
                'perjanjian',
            ]);

            $autoApproveDocs = ! in_array($r->stay_kind, ['summer_course', 'non_student'], true);
            foreach ($uploadedFiles as $kind => $file) {
                $kind = (string) $kind;
                $amendmentAllowed = $approvedDecisions->contains(
                    fn ($d) => ! empty($d->terms['amendment_id']) && ($d->terms['agreement_kind'] ?? null) === $kind
                );
                if (($r->completed_at && ! $amendmentAllowed) || $r->keys_returned_at || $r->isClosed() || ! in_array($kind, $allowedKinds, true)) {
                    throw ValidationException::withMessages(["files.{$kind}" => 'Jenis dokumen tidak berlaku atau pendaftaran sudah selesai.']);
                }

                $latest = $r->documents()->where('kind', $kind)->orderByDesc('version')->first();
                if ($latest && $latest->status !== 'revision') {
                    throw ValidationException::withMessages(["files.{$kind}" => "Dokumen {$kind} sudah tersimpan dan tidak dapat diubah."]);
                }

                $document = $r->documents()->create([
                    'kind' => $kind,
                    'version' => 1 + ($latest !== null ? (int) $latest->version : 0),
                    'path' => $file->store('documents/registration', 'local'),
                    'checksum' => hash_file('sha256', $file->getRealPath()),
                    'uploaded_by' => $actor->id,
                    'status' => $autoApproveDocs ? 'valid' : 'uploaded',
                    'reviewed_at' => $autoApproveDocs ? now() : null,
                ]);
                AuditLogService::log($actor, 'registration_document_uploaded', $document, null, ['kind' => $document->kind, 'version' => $document->version, 'auto_approved' => $autoApproveDocs]);
            }

            if (! empty($decisionKind)) {
                if ($r->completed_at || ! $r->tagihan_id || $r->isClosed()) {
                    throw ValidationException::withMessages(['decision_kind' => 'Keputusan membutuhkan pendaftaran berjalan dan tagihan.']);
                }
                if ($r->decisions()->whereIn('status', ['pending', 'approved'])->exists()) {
                    throw ValidationException::withMessages(['decision_kind' => 'Pilihan pembiayaan sudah tersimpan dan tidak dapat diubah.']);
                }

                if ($decisionKind === 'full') {
                    $decision = $r->decisions()->create([
                        'kind' => 'full',
                        'reason' => 'Pembayaran penuh sesuai tagihan.',
                        'requested_by' => $actor->id,
                        'decided_by' => $actor->id,
                        'decided_at' => now(),
                        'status' => 'approved',
                    ]);
                    AuditLogService::log($actor, 'residence_decision_requested', $decision, null, ['kind' => 'full']);
                } else {
                    $reason = trim((string) ($decisionReason ?? ''));
                    if ($reason === '') {
                        throw ValidationException::withMessages(['decision_reason' => 'Alasan permohonan wajib diisi.']);
                    }
                    if (in_array($decisionKind, ['installment', 'defer'], true) && ! ResidenceWorkflowAccess::manager($actor)) {
                        throw ValidationException::withMessages(['decision_kind' => 'Pengajuan cicilan atau penundaan pembayaran diajukan langsung kepada Pimpinan, bukan melalui sistem.']);
                    }
                    if ($decisionKind === 'monthly' && $r->rate_unit !== 'month') {
                        throw ValidationException::withMessages(['decision_kind' => 'Pendaftaran ini bukan skema bulanan.']);
                    }
                    if ($decisionKind === 'transfer_permission' && $r->stay_kind !== 'non_student') {
                        throw ValidationException::withMessages(['decision_kind' => 'Izin berbasis bukti transfer hanya untuk umum.']);
                    }
                    $autoApproveMonthly = $decisionKind === 'monthly' && $this->isAutoMonthlyEligible($r);
                    $decision = $r->decisions()->create([
                        'kind' => $decisionKind,
                        'reason' => $reason,
                        'requested_by' => $actor->id,
                        'decided_by' => $autoApproveMonthly ? $actor->id : null,
                        'decided_at' => $autoApproveMonthly ? now() : null,
                        'status' => $autoApproveMonthly ? 'approved' : 'pending',
                    ]);
                    AuditLogService::log($actor, 'residence_decision_requested', $decision, null, ['kind' => $decisionKind, 'reason' => $reason]);
                }
            }

            $fresh = $r->fresh();
            $this->evaluate($fresh);
            if ($uploadedFiles !== []) {
                $this->notify(
                    $fresh,
                    $autoApproveDocs ? 'Dokumen pendaftaran diterima & disetujui otomatis' : 'Dokumen pendaftaran baru diterima',
                    $autoApproveDocs
                        ? 'Berkas pendaftaran Anda telah diterima dan langsung disetujui otomatis oleh sistem.'
                        : 'Berkas pendaftaran baru telah diunggah dan siap diperiksa oleh pengelola.',
                    true,
                );
            }
        });
    }

    private function isAutoMonthlyEligible(ResidenceRegistration $r): bool
    {
        return in_array($r->stay_kind, ['summer_course', 'non_student'], true)
            || $r->studentProfile->user->client_profile_category === ClientProfileCategory::Asn
            || $r->policy?->category === 'international'
            || ! app(ResidenceLifecycle::class)->isLocal($r->studentProfile)
            || app(ResidenceLifecycle::class)->isSeniorOverFiveYears($r->studentProfile, $r->periode);
    }

    public function notify(ResidenceRegistration $r, string $subject, string $message, bool $officers = false): void
    {
        $recipients = collect([$r->studentProfile->user]);
        if ($officers) {
            $building = $r->reservedRoom?->lantai->gedung_id ?? $r->placement?->kamar->lantai->gedung_id;
            $recipients = $recipients->merge(User::role(['staff_admin', 'admin_layanan'])->get())
                ->merge(User::role('fasilitator')->whereHas('fasilitatorWilayah', fn ($q) => $q->where('gedung_id', $building))->get());
        }
        foreach ($recipients->unique('id') as $user) {
            $user->notify(new ResidenceWorkflowNotification($subject, $message, $r->id));
        }
    }
}
