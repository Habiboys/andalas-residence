<?php

namespace App\Actions\Checkout;

use App\Models\CheckoutRequest;
use App\Models\Kamar;
use App\Models\PenempatanKamar;
use App\Models\ResidenceRegistration;
use App\Services\ResidenceWorkflow;
use App\Services\RoomReservations;
use Illuminate\Support\Facades\DB;

class EndTemporaryStays
{
    /** @var list<string> */
    public const AUTO_RELEASE_STAY_KINDS = ['non_student', 'summer_course'];

    public function handle(): void
    {
        $this->releaseExpiredPublicAndSummerStays();
        $this->notifyExpiredRegularStays();
    }

    /**
     * Fast on-demand check used when rendering room maps, catalogs, or stay lists
     * so expired Sewa Umum & Summer Course rooms immediately become kosong without
     * waiting for the next scheduler tick.
     */
    public function releaseExpiredIfDue(): void
    {
        $hasExpired = ResidenceRegistration::query()
            ->whereIn('stay_kind', self::AUTO_RELEASE_STAY_KINDS)
            ->whereNull('ended_at')
            ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
            ->whereNotNull('ends_at')
            ->whereDate('ends_at', '<=', today())
            ->exists();

        if ($hasExpired) {
            $this->releaseExpiredPublicAndSummerStays();
        }
    }

    private function releaseExpiredPublicAndSummerStays(): void
    {
        ResidenceRegistration::query()
            ->whereIn('stay_kind', self::AUTO_RELEASE_STAY_KINDS)
            ->whereNull('ended_at')
            ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
            ->whereNotNull('ends_at')
            ->whereDate('ends_at', '<=', today())
            ->eachById(function (ResidenceRegistration $candidate): void {
                DB::transaction(function () use ($candidate): void {
                    $r = ResidenceRegistration::whereKey($candidate->id)->lockForUpdate()->firstOrFail();
                    if ($r->ended_at !== null || $r->isClosed()) {
                        return;
                    }

                    $shouldNotify = $r->end_notified_at === null;
                    $roomIdsToSync = array_filter([(string) ($r->reserved_room_id ?? '')]);

                    if ($r->penempatan_kamar_id !== null) {
                        $placement = PenempatanKamar::whereKey($r->penempatan_kamar_id)->lockForUpdate()->first();
                        if ($placement !== null) {
                            $roomIdsToSync[] = (string) $placement->kamar_id;
                            if ($placement->status === 'aktif') {
                                $placement->update([
                                    'status' => 'berakhir',
                                    'tanggal_selesai' => $r->ends_at ?? today(),
                                ]);
                            }

                            CheckoutRequest::query()
                                ->where('penempatan_kamar_id', $placement->id)
                                ->whereNotIn('status', ['selesai', 'ditolak'])
                                ->lockForUpdate()
                                ->get()
                                ->each(function (CheckoutRequest $checkout): void {
                                    $checkout->update([
                                        'status' => 'selesai',
                                        'selesai_at' => now(),
                                    ]);
                                });
                        }

                        $student = $r->studentProfile()->lockForUpdate()->first();
                        if ($student !== null && ! $student->penempatanKamar()->where('status', 'aktif')->exists()) {
                            if ($student->status_huni !== 'keluar') {
                                $student->update(['status_huni' => 'keluar']);
                                $student->residenceHistories()->create([
                                    'event' => 'checked_out',
                                    'occurred_at' => now(),
                                ]);
                            }
                        }
                    }

                    $r->update([
                        'ended_at' => now(),
                        'end_notified_at' => $r->end_notified_at ?? now(),
                        'allocation_status' => 'released',
                    ]);

                    $reservations = app(RoomReservations::class);
                    foreach (array_values(array_unique($roomIdsToSync)) as $roomId) {
                        $room = Kamar::whereKey($roomId)->lockForUpdate()->first();
                        if ($room !== null) {
                            $reservations->syncRoomStatus($room);
                        }
                    }

                    if ($shouldNotify) {
                        app(ResidenceWorkflow::class)->notify(
                            $r->fresh(),
                            'Masa tinggal berakhir',
                            'Masa sewa hunian telah selesai. Kamar otomatis dikembalikan ke status kosong tanpa perlu proses check-out.',
                            true,
                        );
                    }
                });
            });
    }

    private function notifyExpiredRegularStays(): void
    {
        ResidenceRegistration::query()
            ->whereNotIn('stay_kind', self::AUTO_RELEASE_STAY_KINDS)
            ->whereNotNull('completed_at')
            ->whereNull('ended_at')
            ->whereNull('end_notified_at')
            ->whereNotNull('ends_at')
            ->whereDate('ends_at', '<=', today())
            ->eachById(function (ResidenceRegistration $candidate): void {
                DB::transaction(function () use ($candidate): void {
                    $r = ResidenceRegistration::whereKey($candidate->id)->lockForUpdate()->firstOrFail();
                    if ($r->end_notified_at || $r->ended_at) {
                        return;
                    }
                    if ($r->workflow_version === 2 && $r->placement?->status === 'aktif') {
                        app(CreateCheckoutRequest::class)->handle($r->studentProfile, 'Masa kontrak berakhir; menunggu inspeksi dan pengembalian kunci');
                    }
                    $r->update(['end_notified_at' => now()]);
                    app(ResidenceWorkflow::class)->notify($r, 'Masa tinggal berakhir', 'Jadwalkan pemeriksaan kondisi dan pengembalian kunci. Kamar tetap terisi sampai pengosongan fisik dikonfirmasi.', true);
                });
            });
    }
}
