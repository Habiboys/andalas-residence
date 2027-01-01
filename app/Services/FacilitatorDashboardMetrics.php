<?php

namespace App\Services;

use App\Actions\Registration\CreateTemporaryStay;
use App\Enums\ClientProfileCategory;
use App\Enums\StatusIzinPulang;
use App\Enums\TagihanStatus;
use App\Models\AttendanceSession;
use App\Models\CheckoutRequest;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\LaporanKerusakan;
use App\Models\PenempatanKamar;
use App\Models\PengajuanIzinPulang;
use App\Models\ResidenceRegistration;
use App\Models\RoomInspection;
use App\Models\Tagihan;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

class FacilitatorDashboardMetrics
{
    private const SHORT_MONTHS = [
        1 => 'Jan',
        2 => 'Feb',
        3 => 'Mar',
        4 => 'Apr',
        5 => 'Mei',
        6 => 'Jun',
        7 => 'Jul',
        8 => 'Agu',
        9 => 'Sep',
        10 => 'Okt',
        11 => 'Nov',
        12 => 'Des',
    ];

    public function __construct(
        private AttendanceEligibility $eligibility,
        private AttendanceStatusResolver $attendanceResolver,
        private MonthlyAttendanceRecapService $recapService,
        private RoomReservations $reservations,
    ) {}

    /** @return array<string, mixed> */
    public function build(User $user, ?CarbonInterface $now = null): array
    {
        $ids = ResidenceBuildingAccess::ids($user);
        $tz = (string) config('residence.timezone', 'Asia/Jakarta');
        $at = $now ? $now->copy() : now();
        $nowLocal = $at->copy()->timezone($tz);
        $todayDate = $nowLocal->toDateString();
        $currentYm = $nowLocal->format('Y-m');
        $monthPeriod = $this->recapService->parseMonth($currentYm, $at);

        if ($ids === []) {
            return $this->emptyPayload($currentYm, $monthPeriod['month_label']);
        }

        $buildings = Gedung::query()
            ->whereIn('id', $ids)
            ->orderBy('kode_gedung')
            ->get();

        $supportsBinaan = $buildings->contains(fn (Gedung $b): bool => $b->supportsStudentCoaching());

        $rooms = Kamar::query()
            ->whereHas('lantai', fn ($floors) => $floors->whereIn('gedung_id', $ids))
            ->get(['id', 'lantai_id', 'nomor_kamar', 'kapasitas', 'status']);
        $roomIds = $rooms->pluck('id')->all();

        // 1. Active placements & resident breakdown
        $activePlacements = $roomIds === []
            ? collect()
            : PenempatanKamar::query()
                ->with(['mahasiswa.user.roles', 'registration:id,penempatan_kamar_id,billing_basis,stay_kind,rate_unit'])
                ->where('status', 'aktif')
                ->whereIn('kamar_id', $roomIds)
                ->get();

        $activePlacementsByRoom = $activePlacements->groupBy('kamar_id');
        $uniquePlacements = $activePlacements->unique('mahasiswa_id')->values();

        $mahasiswaBinaan = 0;
        $mahasiswaHunian = 0;
        $umumSummerCourse = 0;
        /** @var list<string> $binaanStudentIds */
        $binaanStudentIds = [];
        /** @var array<string, string> $residentRoomMap */
        $residentRoomMap = [];

        foreach ($uniquePlacements as $placement) {
            $student = $placement->mahasiswa;
            if ($student === null) {
                continue;
            }
            if ($placement->kamar_id !== null) {
                $residentRoomMap[(string) $student->id] = (string) $placement->kamar_id;
            }

            $residentUser = $student->user;
            $reg = $placement->registration;
            $isTempStay = ($reg !== null && in_array($reg->stay_kind, ['non_student', 'summer_course'], true))
                || ($residentUser !== null && $residentUser->hasRole(CreateTemporaryStay::OCCUPANT_ROLE))
                || ($residentUser !== null && $residentUser->client_profile_category === ClientProfileCategory::NonStudent);

            if ($isTempStay) {
                $umumSummerCourse++;
            } elseif ($this->eligibility->isEligible($student, $at)) {
                $mahasiswaBinaan++;
                $binaanStudentIds[] = (string) $student->id;
            } else {
                $mahasiswaHunian++;
            }
        }

        // Include active Umum / Summer Course stays whose dates cover today and aren't already in active placements.
        $activePlacementStudentIds = array_keys($residentRoomMap);
        $activeTempStays = $roomIds === []
            ? collect()
            : ResidenceRegistration::query()
                ->whereIn('reserved_room_id', $roomIds)
                ->whereIn('stay_kind', ['non_student', 'summer_course'])
                ->whereIn('status', ['submitted', 'verified', 'accepted'])
                ->whereNull('ended_at')
                ->whereNull('keys_returned_at')
                ->whereNull('penempatan_kamar_id')
                ->where(function ($q) use ($todayDate): void {
                    $q->whereNull('starts_at')->orWhereDate('starts_at', '<=', $todayDate);
                })
                ->where(function ($q) use ($todayDate): void {
                    $q->whereNull('ends_at')->orWhereDate('ends_at', '>=', $todayDate);
                })
                ->get(['id', 'student_profile_id', 'reserved_room_id']);

        foreach ($activeTempStays as $tempReg) {
            $sid = (string) $tempReg->student_profile_id;
            if (! in_array($sid, $activePlacementStudentIds, true)) {
                $umumSummerCourse++;
                $activePlacementStudentIds[] = $sid;
                if ($tempReg->reserved_room_id !== null) {
                    $residentRoomMap[$sid] = (string) $tempReg->reserved_room_id;
                }
            }
        }

        $penghuniAktif = $mahasiswaBinaan + $mahasiswaHunian + $umumSummerCourse;

        // 2. Belum check-in (allocated/open registrations in building without check-in yet)
        $openRegistrations = $roomIds === []
            ? collect()
            : ResidenceRegistration::query()
                ->whereIn('reserved_room_id', $roomIds)
                ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
                ->whereNull('ended_at')
                ->whereNull('keys_returned_at')
                ->where(function ($q) use ($at): void {
                    $q->whereNull('reservation_expires_at')
                        ->orWhere('reservation_expires_at', '>', $at)
                        ->orWhere('allocation_status', 'admin_occupied')
                        ->orWhere('is_kipk', true)
                        ->orWhere('funding', 'sponsor')
                        ->orWhere('stay_kind', 'summer_course');
                })
                ->get(['id', 'student_profile_id', 'reserved_room_id', 'penempatan_kamar_id', 'checked_in_at', 'billing_basis', 'stay_kind']);

        $belumCheckin = $openRegistrations
            ->filter(fn (ResidenceRegistration $r): bool => $r->checked_in_at === null && $r->penempatan_kamar_id === null)
            ->unique('student_profile_id')
            ->count();

        foreach ($openRegistrations as $openReg) {
            $sid = (string) $openReg->student_profile_id;
            if (! isset($residentRoomMap[$sid]) && $openReg->reserved_room_id !== null) {
                $residentRoomMap[$sid] = (string) $openReg->reserved_room_id;
            }
        }

        // 3. Room breakdown & available slots (exclusive room/group/umum/SC consumes whole room!)
        $openDamageRoomIds = $roomIds === []
            ? []
            : LaporanKerusakan::query()
                ->whereIn('kamar_id', $roomIds)
                ->whereNotIn('status', ['selesai', 'dibatalkan', 'ditolak'])
                ->distinct()
                ->pluck('kamar_id')
                ->flip()
                ->all();

        $dirtyRoomIds = [];
        if ($roomIds !== []) {
            $recentInspections = RoomInspection::query()
                ->with('checkoutRequest.placement:id,kamar_id')
                ->where('status', 'selesai')
                ->whereHas('checkoutRequest.placement', fn ($q) => $q->whereIn('kamar_id', $roomIds))
                ->latest('inspected_at')
                ->limit(300)
                ->get();

            $seenRoomInspection = [];
            foreach ($recentInspections as $inspection) {
                $roomId = $inspection->checkoutRequest?->placement?->kamar_id;
                if ($roomId === null || isset($seenRoomInspection[$roomId])) {
                    continue;
                }
                $seenRoomInspection[$roomId] = true;
                $cleanlinessRows = $inspection->cleanliness_checklist;
                $hasDirtyItem = is_array($cleanlinessRows) && collect($cleanlinessRows)->contains(
                    fn (mixed $item): bool => is_array($item) && ($item['status'] ?? null) === 'tidak_bersih'
                );
                if ($hasDirtyItem) {
                    $dirtyRoomIds[(string) $roomId] = true;
                }
            }
        }

        $holdsByRoom = $roomIds === []
            ? collect()
            : $this->reservations
                ->held()
                ->whereIn('reserved_room_id', $roomIds)
                ->get(['id', 'reserved_room_id', 'student_profile_id', 'billing_basis', 'stay_kind'])
                ->groupBy('reserved_room_id');

        $totalKamar = $rooms->count();
        $kamarTerisi = 0;
        $kamarReadyKosong = 0;
        $kamarRusak = 0;
        $kamarKotor = 0;
        $slotTersedia = 0;
        $totalSlot = 0;

        foreach ($rooms as $room) {
            $status = (string) $room->status;
            $kapasitas = max(1, (int) $room->kapasitas);
            $totalSlot += $kapasitas;

            $isMaintenance = $status === 'maintenance';
            $hasOpenDamage = isset($openDamageRoomIds[$room->id]);
            $isRusak = $isMaintenance || $hasOpenDamage;

            $activeForRoom = $activePlacementsByRoom->get($room->id, collect());
            $activeStudentIdsInRoom = $activeForRoom->pluck('mahasiswa_id')->all();
            $holdsForRoom = $holdsByRoom->get($room->id, collect())
                ->reject(fn (ResidenceRegistration $r): bool => in_array($r->student_profile_id, $activeStudentIdsInRoom, true))
                ->values();

            $isExclusiveBooked = $activeForRoom->contains(
                fn (PenempatanKamar $p): bool => in_array($p->registration?->billing_basis, ['room', 'group'], true)
                    || in_array($p->registration?->stay_kind, ['non_student', 'summer_course'], true)
            ) || $holdsForRoom->contains(
                fn (ResidenceRegistration $r): bool => in_array($r->billing_basis, ['room', 'group'], true)
                    || in_array($r->stay_kind, ['non_student', 'summer_course'], true)
            );

            $isOccupied = $activeForRoom->isNotEmpty()
                || in_array($status, ['terisi_sebagian', 'penuh'], true)
                || $isExclusiveBooked;
            $isKotor = $status === 'kotor'
                || (! $isOccupied && ! $isMaintenance && isset($dirtyRoomIds[$room->id]));

            if ($isRusak) {
                $kamarRusak++;
            }
            if ($isKotor) {
                $kamarKotor++;
            }
            if ($isOccupied) {
                $kamarTerisi++;
            } elseif ($status === 'kosong' && ! $isKotor && ! $hasOpenDamage) {
                $kamarReadyKosong++;
            }

            // Available slots: unavailable (maintenance/kotor) or exclusive room/group/umum/SC booking => 0 slots.
            if (! $isMaintenance && ! $isKotor && ! $isExclusiveBooked) {
                $usedSlots = $activeForRoom->count() + $holdsForRoom->count();
                $slotTersedia += max(0, $kapasitas - $usedSlots);
            }
        }

        // 4. Kamar piutang penghuni asrama terkait
        $buildingRoomLookup = array_flip($roomIds);
        $residentIdsInBuilding = array_keys($residentRoomMap);
        $debtorRoomIds = [];
        $totalPiutangNominal = 0.0;

        if ($residentIdsInBuilding !== []) {
            $unpaidInvoices = Tagihan::query()
                ->with(['registration:id,tagihan_id,reserved_room_id,penempatan_kamar_id', 'registration.placement:id,kamar_id'])
                ->whereIn('mahasiswa_id', $residentIdsInBuilding)
                ->whereIn('status', [TagihanStatus::Terbit->value, TagihanStatus::Sebagian->value])
                ->whereColumn('total', '>', 'total_dibayar')
                ->get(['id', 'mahasiswa_id', 'total', 'total_dibayar']);

            foreach ($unpaidInvoices as $invoice) {
                $remaining = max(0.0, (float) $invoice->total - (float) $invoice->total_dibayar);
                if ($remaining <= 0.005) {
                    continue;
                }
                $roomId = $invoice->registration?->placement?->kamar_id
                    ?? $invoice->registration?->reserved_room_id
                    ?? ($residentRoomMap[(string) $invoice->mahasiswa_id] ?? null);

                if ($roomId !== null && isset($buildingRoomLookup[$roomId])) {
                    $debtorRoomIds[(string) $roomId] = true;
                    $totalPiutangNominal += $remaining;
                }
            }
        }
        $kamarPiutang = count($debtorRoomIds);

        // 5. Mahasiswa binaan sedang izin vs stay di asrama
        $binaanSedangIzin = $binaanStudentIds === []
            ? 0
            : PengajuanIzinPulang::query()
                ->whereIn('gedung_id', $ids)
                ->whereIn('mahasiswa_id', $binaanStudentIds)
                ->where(function ($q) use ($todayDate): void {
                    $q->whereIn('status', [StatusIzinPulang::SedangIzin, StatusIzinPulang::SudahSampai])
                        ->orWhere(function ($approved) use ($todayDate): void {
                            $approved->where('status', StatusIzinPulang::Disetujui)
                                ->whereDate('tanggal_mulai', '<=', $todayDate)
                                ->whereDate('tanggal_kembali', '>=', $todayDate);
                        });
                })
                ->distinct('mahasiswa_id')
                ->count('mahasiswa_id');

        $binaanStayAsrama = max(0, $mahasiswaBinaan - $binaanSedangIzin);

        // 6. Active sessions & operational counters (retained for existing widgets)
        $sessionsQuery = AttendanceSession::whereHas('kegiatan', fn ($k) => $k->whereIn('gedung_id', $ids));
        $sesiHariIni = (clone $sessionsQuery)->whereDate('opens_at', $todayDate)->count();
        $activeSession = (clone $sessionsQuery)
            ->with('kegiatan:id,judul')
            ->whereNull('closed_at')
            ->where('expires_at', '>', $at)
            ->latest('opens_at')
            ->first();

        $recentSessions = (clone $sessionsQuery)
            ->with(['kegiatan:id,judul,lokasi'])
            ->withCount([
                'participants',
                'attendances as present_count' => fn ($q) => $q->where('is_present', true),
            ])
            ->latest('opens_at')
            ->limit(4)
            ->get()
            ->map(fn (AttendanceSession $s): array => [
                'id' => $s->id,
                'judul' => $s->kegiatan?->judul ?? 'Kegiatan',
                'lokasi' => $s->kegiatan?->lokasi,
                'opens_at' => $s->opens_at->toIso8601String(),
                'expires_at' => $s->expires_at->toIso8601String(),
                'active' => $s->closed_at === null && $at->lt($s->expires_at),
                'present_count' => (int) $s->present_count,
                'participants_count' => (int) $s->participants_count,
            ])
            ->values()
            ->all();

        $izinBerjalan = PengajuanIzinPulang::whereIn('gedung_id', $ids)
            ->whereIn('status', [StatusIzinPulang::SedangIzin, StatusIzinPulang::SudahSampai])
            ->count();
        $izinMenunggu = PengajuanIzinPulang::whereIn('gedung_id', $ids)
            ->where('status', StatusIzinPulang::Diajukan)
            ->count();
        $checkoutMenunggu = CheckoutRequest::whereNotIn('status', ['selesai', 'ditolak'])
            ->whereHas('placement.kamar.lantai', fn ($floors) => $floors->whereIn('gedung_id', $ids))
            ->count();
        $kerusakanTerbuka = DamageReportAccess::query($user)
            ->whereNotIn('status', ['selesai', 'dibatalkan', 'ditolak'])
            ->count();

        // 7. Iqob this month + Monthly Iqob trend (last 6 months) + Daily Subuh chart
        $iqobMonthlyChart = [];
        $binaanIqobBulanIni = 0;

        if ($supportsBinaan) {
            for ($offset = 5; $offset >= 0; $offset--) {
                $targetMonth = $nowLocal->copy()->startOfMonth()->subMonths($offset);
                $ym = $targetMonth->format('Y-m');
                $monthShortLabel = (self::SHORT_MONTHS[$targetMonth->month] ?? $targetMonth->format('M')).' '.$targetMonth->year;
                $monthRef = $offset === 0 ? $at : $targetMonth->copy()->endOfMonth();

                $muslimIqob = 0;
                $nonMuslimIqob = 0;
                foreach ($buildings as $building) {
                    if (! $building->supportsStudentCoaching()) {
                        continue;
                    }
                    $recap = $this->recapService->buildingRecap($building, $ym, $monthRef);
                    $muslimIqob += (int) ($recap['muslim']['summary']['dapat_iqob_count'] ?? 0);
                    $nonMuslimIqob += (int) ($recap['non_muslim']['summary']['dapat_iqob_count'] ?? 0);
                }
                $totalIqob = $muslimIqob + $nonMuslimIqob;
                if ($offset === 0) {
                    $binaanIqobBulanIni = $totalIqob;
                }
                $iqobMonthlyChart[] = [
                    'month' => $ym,
                    'label' => $monthShortLabel,
                    'iqob' => $totalIqob,
                    'muslim_iqob' => $muslimIqob,
                    'non_muslim_iqob' => $nonMuslimIqob,
                ];
            }
        }

        $subuhDailyChart = $supportsBinaan
            ? $this->dailySubuhAttendance($ids, $nowLocal, $tz)
            : [];

        return [
            'month' => $currentYm,
            'month_label' => $monthPeriod['month_label'],
            'penghuni_aktif' => $penghuniAktif,
            'mahasiswa_binaan' => $mahasiswaBinaan,
            'mahasiswa_hunian' => $mahasiswaHunian,
            'umum_summer_course' => $umumSummerCourse,
            'belum_checkin' => $belumCheckin,
            'binaan_aktif' => $mahasiswaBinaan,
            'total_kamar' => $totalKamar,
            'kamar_terisi' => $kamarTerisi,
            'kamar_ready_kosong' => $kamarReadyKosong,
            'kamar_rusak' => $kamarRusak,
            'kamar_kotor' => $kamarKotor,
            'slot_tersedia' => $slotTersedia,
            'total_slot' => $totalSlot,
            'kamar_piutang' => $kamarPiutang,
            'total_piutang_nominal' => round($totalPiutangNominal, 2),
            'binaan_sedang_izin' => $binaanSedangIzin,
            'binaan_stay_asrama' => $binaanStayAsrama,
            'binaan_iqob_bulan_ini' => $binaanIqobBulanIni,
            'sesi_hari_ini' => $sesiHariIni,
            'sesi_aktif' => $activeSession ? [
                'id' => $activeSession->id,
                'judul' => $activeSession->kegiatan?->judul ?? 'Kegiatan',
                'expires_at' => $activeSession->expires_at->toIso8601String(),
            ] : null,
            'izin_berjalan' => $izinBerjalan,
            'izin_menunggu' => $izinMenunggu,
            'checkout_menunggu' => $checkoutMenunggu,
            'kerusakan_terbuka' => $kerusakanTerbuka,
            'recent_sessions' => $recentSessions,
            'charts' => [
                'subuh_daily' => $subuhDailyChart,
                'iqob_monthly' => $iqobMonthlyChart,
            ],
        ];
    }

    /**
     * @param  list<string>  $buildingIds
     * @return list<array{date: string, label: string, hadir: int, izin: int, alfa: int, total: int, persen_hadir: int}>
     */
    private function dailySubuhAttendance(array $buildingIds, CarbonInterface $nowLocal, string $tz): array
    {
        $windowStartLocal = $nowLocal->copy()->subDays(29)->startOfDay();
        $windowEndLocal = $nowLocal->copy()->endOfDay();

        $sessions = AttendanceSession::query()
            ->whereBetween('opens_at', [$windowStartLocal->copy()->utc(), $windowEndLocal->copy()->utc()])
            ->whereHas('kegiatan', function ($query) use ($buildingIds): void {
                $query->whereIn('gedung_id', $buildingIds)
                    ->where(function ($sub): void {
                        $sub->where('judul', 'like', '%Subuh%')
                            ->orWhereHas('jenisKegiatan', fn ($type) => $type->where('is_other', false));
                    });
            })
            ->with(['kegiatan:id,gedung_id,judul', 'participants.mahasiswa.user:id,nama,nim_nip', 'attendances'])
            ->orderBy('opens_at')
            ->get();

        if ($sessions->isEmpty()) {
            return [];
        }

        $studentIds = $sessions
            ->flatMap(fn (AttendanceSession $s): Collection => $s->participants->pluck('mahasiswa_id'))
            ->unique()
            ->values()
            ->all();

        $approvedLeaves = $studentIds === []
            ? collect()
            : PengajuanIzinPulang::query()
                ->whereIn('mahasiswa_id', $studentIds)
                ->whereIn('status', [
                    StatusIzinPulang::Disetujui,
                    StatusIzinPulang::SedangIzin,
                    StatusIzinPulang::SudahSampai,
                    StatusIzinPulang::SelesaiKembali,
                ])
                ->whereDate('tanggal_mulai', '<=', $windowEndLocal->toDateString())
                ->whereDate('tanggal_kembali', '>=', $windowStartLocal->toDateString())
                ->get();

        /** @var array<string, array{date: string, label: string, hadir: int, izin: int, alfa: int}> $byDate */
        $byDate = [];
        foreach ($sessions as $session) {
            $localDate = $session->opens_at->copy()->timezone($tz);
            $dateKey = $localDate->toDateString();
            if (! isset($byDate[$dateKey])) {
                $byDate[$dateKey] = [
                    'date' => $dateKey,
                    'label' => $localDate->day.' '.(self::SHORT_MONTHS[$localDate->month] ?? $localDate->format('M')),
                    'hadir' => 0,
                    'izin' => 0,
                    'alfa' => 0,
                ];
            }

            $resolvedRows = $this->attendanceResolver->forSession($session, $approvedLeaves);
            foreach ($resolvedRows as $row) {
                $status = (string) ($row['attendance_status'] ?? 'alfa');
                if ($status === 'hadir') {
                    $byDate[$dateKey]['hadir']++;
                } elseif (in_array($status, ['izin', 'pulkam', 'sakit'], true)) {
                    $byDate[$dateKey]['izin']++;
                } else {
                    $byDate[$dateKey]['alfa']++;
                }
            }
        }

        ksort($byDate);
        $recent = array_slice(array_values($byDate), -14);

        return array_map(static function (array $item): array {
            $total = $item['hadir'] + $item['izin'] + $item['alfa'];

            return [
                ...$item,
                'total' => $total,
                'persen_hadir' => $total > 0 ? (int) round(($item['hadir'] / $total) * 100) : 0,
            ];
        }, $recent);
    }

    /** @return array<string, mixed> */
    private function emptyPayload(string $currentYm, string $monthLabel): array
    {
        return [
            'month' => $currentYm,
            'month_label' => $monthLabel,
            'penghuni_aktif' => 0,
            'mahasiswa_binaan' => 0,
            'mahasiswa_hunian' => 0,
            'umum_summer_course' => 0,
            'belum_checkin' => 0,
            'binaan_aktif' => 0,
            'total_kamar' => 0,
            'kamar_terisi' => 0,
            'kamar_ready_kosong' => 0,
            'kamar_rusak' => 0,
            'kamar_kotor' => 0,
            'slot_tersedia' => 0,
            'total_slot' => 0,
            'kamar_piutang' => 0,
            'total_piutang_nominal' => 0,
            'binaan_sedang_izin' => 0,
            'binaan_stay_asrama' => 0,
            'binaan_iqob_bulan_ini' => 0,
            'sesi_hari_ini' => 0,
            'sesi_aktif' => null,
            'izin_berjalan' => 0,
            'izin_menunggu' => 0,
            'checkout_menunggu' => 0,
            'kerusakan_terbuka' => 0,
            'recent_sessions' => [],
            'charts' => [
                'subuh_daily' => [],
                'iqob_monthly' => [],
            ],
        ];
    }
}
