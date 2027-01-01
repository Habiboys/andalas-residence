<?php

namespace App\Services;

use App\Actions\Registration\CreateTemporaryStay;
use App\Enums\ClientProfileCategory;
use App\Enums\StatusIzinPulang;
use App\Models\AttendanceSession;
use App\Models\CheckoutRequest;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\LaporanKerusakan;
use App\Models\LegacyResident;
use App\Models\MahasiswaProfil;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\PengajuanBebasAsrama;
use App\Models\PengajuanIzinPulang;
use App\Models\Periode;
use App\Models\ResidenceHistory;
use App\Models\ResidenceRegistration;
use App\Models\TransaksiKeuangan;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

class ExecutiveDashboardMetrics
{
    private const MONTH_NAMES = [
        1 => 'Januari',
        2 => 'Februari',
        3 => 'Maret',
        4 => 'April',
        5 => 'Mei',
        6 => 'Juni',
        7 => 'Juli',
        8 => 'Agustus',
        9 => 'September',
        10 => 'Oktober',
        11 => 'November',
        12 => 'Desember',
    ];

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
        private AttendanceStatusResolver $attendanceResolver,
    ) {}

    /**
     * Build the full analytics payload shared by Super Admin, Admin, and Pimpinan dashboards.
     *
     * @return array<string, mixed>
     */
    public function build(User $viewer, ?CarbonInterface $at = null): array
    {
        $tz = (string) config('residence.timezone', 'Asia/Jakarta');
        $nowUtc = $at !== null ? Carbon::parse($at->toIso8601String())->utc() : now()->utc();
        $nowLocal = $nowUtc->copy()->timezone($tz);
        $monthStartUtc = $nowLocal->copy()->startOfMonth()->utc();
        $monthEndUtc = $nowLocal->copy()->endOfMonth()->utc();
        $monthStartDate = $nowLocal->copy()->startOfMonth()->toDateString();
        $monthEndDate = $nowLocal->copy()->endOfMonth()->toDateString();
        $todayDate = $nowLocal->toDateString();
        $monthLabel = (self::MONTH_NAMES[$nowLocal->month] ?? $nowLocal->format('F')).' '.$nowLocal->year;

        $residentMetrics = $this->residentMetrics($nowLocal);
        $roomMetrics = $this->roomMetrics();
        $damageMetrics = $this->damageMetrics($viewer, $monthStartUtc, $monthEndUtc);
        $financeMetrics = $this->financeMetrics($nowLocal, $monthStartDate, $monthEndDate, $tz);
        $activityMetrics = $this->monthlyActivityMetrics($monthStartUtc, $monthEndUtc, $monthStartDate, $monthEndDate);
        $leaveMetrics = $this->leaveMetrics($todayDate, $monthStartDate, $monthEndDate);
        $subuhDaily = $this->dailySubuhAttendanceAH($nowLocal, $tz);

        $pendingRegistrations = ResidenceRegistration::query()
            ->whereNull('completed_at')
            ->whereIn('status', ['submitted', 'review', 'pending'])
            ->count();
        $pendingApprovals = $pendingRegistrations
            + PengajuanBebasAsrama::where('status', 'diajukan')->count()
            + PengajuanIzinPulang::where('status', StatusIzinPulang::Diajukan)->count();

        return [
            'generated_at' => $nowUtc->toIso8601String(),
            'timezone' => $tz,
            'month_label' => $monthLabel,
            'pending_approvals' => $pendingApprovals,
            'pending_payments_count' => Pembayaran::where('status', 'menunggu_verifikasi')->count(),
            'residents' => $residentMetrics['summary'],
            'rooms' => $roomMetrics,
            'damage_reports' => $damageMetrics,
            'finance' => $financeMetrics['summary'],
            'monthly_activity' => $activityMetrics,
            'leaves' => $leaveMetrics,
            'charts' => [
                'by_faculty' => $residentMetrics['by_faculty'],
                'by_cohort' => $residentMetrics['by_cohort'],
                'by_gender' => $residentMetrics['by_gender'],
                'weekly_revenue' => $financeMetrics['weekly_revenue'],
                'subuh_daily_ah' => $subuhDaily,
            ],
        ];
    }

    /**
     * @return array{
     *     summary: array{total_aktif: int, mahasiswa_binaan: int, mahasiswa_hunian: int, penghuni_asn: int, mahasiswa_internasional: int},
     *     by_faculty: list<array{label: string, count: int}>,
     *     by_cohort: list<array{angkatan: string, count: int}>,
     *     by_gender: array{laki_laki: int, perempuan: int, lainnya: int, total: int}
     * }
     */
    private function residentMetrics(CarbonInterface $nowLocal): array
    {
        $activeMabaYear = (int) (Periode::where('status', 'aktif')->value('angkatan_maba') ?? $nowLocal->year);

        $activeProfiles = MahasiswaProfil::query()
            ->where('status_huni', 'aktif')
            ->whereDoesntHave(
                'user.roles',
                fn ($query) => $query->where('name', CreateTemporaryStay::OCCUPANT_ROLE),
            )
            ->with([
                'user:id,nama,nim_nip,gender,client_profile_category,status',
                'prodi:id,departemen_id,name,jenjang',
                'prodi.departemen:id,faculty_id,name',
                'prodi.departemen.faculty:id,name',
            ])
            ->get();

        $profileIds = $activeProfiles->pluck('id')->all();
        $nims = $activeProfiles->map(fn (MahasiswaProfil $p): ?string => $p->user?->nim_nip)->filter()->unique()->values()->all();

        $legacyNims = $nims === []
            ? []
            : array_flip(LegacyResident::whereIn('nim', $nims)->pluck('nim')->all());

        $endedHistoryIds = $profileIds === []
            ? []
            : array_flip(
                ResidenceHistory::whereIn('mahasiswa_id', $profileIds)
                    ->whereIn('event', ['checked_out', 'reentered'])
                    ->pluck('mahasiswa_id')
                    ->all()
            );

        $endedPlacementIds = $profileIds === []
            ? []
            : array_flip(
                PenempatanKamar::whereIn('mahasiswa_id', $profileIds)
                    ->where('status', 'berakhir')
                    ->whereNull('relocated_at')
                    ->pluck('mahasiswa_id')
                    ->all()
            );

        $tempStayProfileIds = $profileIds === []
            ? []
            : array_flip(
                ResidenceRegistration::whereIn('student_profile_id', $profileIds)
                    ->whereIn('stay_kind', ['summer_course', 'non_student'])
                    ->whereNull('ended_at')
                    ->where('status', 'accepted')
                    ->pluck('student_profile_id')
                    ->all()
            );

        $binaan = 0;
        $hunian = 0;
        $asn = 0;
        $internasional = 0;

        /** @var array<string, int> $facultyCounts */
        $facultyCounts = [];
        /** @var array<string, int> $cohortCounts */
        $cohortCounts = [];
        $male = 0;
        $female = 0;
        $otherGender = 0;

        foreach ($activeProfiles as $profile) {
            $user = $profile->user;
            $category = $user?->client_profile_category;
            $jenjang = $profile->prodi?->jenjang;
            $nim = (string) ($user?->nim_nip ?? '');

            $isAsn = $category === ClientProfileCategory::Asn;
            $isInternational = ! $isAsn && (
                in_array($category, [ClientProfileCategory::InternationalStudent, ClientProfileCategory::InternationalFreeFacility], true)
                || (bool) $profile->is_international
            );

            $isLocalCategory = in_array($category, [
                ClientProfileCategory::Student,
                ClientProfileCategory::LocalKipk,
                ClientProfileCategory::LocalNonKipk,
                null,
            ], true) && ! in_array($jenjang, ['S2', 'S3'], true);

            $hasEndedStay = ($nim !== '' && isset($legacyNims[$nim]))
                || isset($endedHistoryIds[$profile->id])
                || isset($endedPlacementIds[$profile->id]);

            $isBinaan = ! $isAsn
                && ! $isInternational
                && ! $profile->is_external_campus
                && $isLocalCategory
                && $profile->angkatan !== null
                && (int) $profile->angkatan === $activeMabaYear
                && ! isset($tempStayProfileIds[$profile->id])
                && ! $hasEndedStay;

            if ($isAsn) {
                $asn++;
            } elseif ($isInternational) {
                $internasional++;
            } elseif ($isBinaan) {
                $binaan++;
            } else {
                $hunian++;
            }

            if ($user?->gender === 'laki_laki') {
                $male++;
            } elseif ($user?->gender === 'perempuan') {
                $female++;
            } else {
                $otherGender++;
            }

            if (! $isAsn) {
                $facultyName = $profile->prodi?->departemen?->faculty?->name;
                if (filled($facultyName)) {
                    $label = trim((string) $facultyName);
                } elseif ($profile->is_external_campus) {
                    $label = 'Luar Kampus UNAND';
                } else {
                    $label = 'Belum Mengisi Prodi';
                }
                $facultyCounts[$label] = ($facultyCounts[$label] ?? 0) + 1;

                if ($profile->angkatan !== null && (int) $profile->angkatan > 0) {
                    $cohortKey = (string) (int) $profile->angkatan;
                    $cohortCounts[$cohortKey] = ($cohortCounts[$cohortKey] ?? 0) + 1;
                }
            }
        }

        arsort($facultyCounts);
        $byFaculty = [];
        foreach ($facultyCounts as $label => $count) {
            $byFaculty[] = ['label' => $label, 'count' => $count];
        }

        ksort($cohortCounts, SORT_NUMERIC);
        $byCohort = [];
        foreach ($cohortCounts as $angkatan => $count) {
            $byCohort[] = ['angkatan' => (string) $angkatan, 'count' => $count];
        }

        return [
            'summary' => [
                'total_aktif' => $activeProfiles->count(),
                'mahasiswa_binaan' => $binaan,
                'mahasiswa_hunian' => $hunian,
                'penghuni_asn' => $asn,
                'mahasiswa_internasional' => $internasional,
            ],
            'by_faculty' => $byFaculty,
            'by_cohort' => $byCohort,
            'by_gender' => [
                'laki_laki' => $male,
                'perempuan' => $female,
                'lainnya' => $otherGender,
                'total' => $male + $female + $otherGender,
            ],
        ];
    }

    /**
     * @return array{
     *     total_kamar: int,
     *     kamar_rusak: int,
     *     kamar_maintenance: int,
     *     kamar_dengan_laporan_rusak: int,
     *     kamar_kotor: int,
     *     kamar_siap_huni: int,
     *     kamar_sudah_diisi: int,
     *     kamar_penuh: int,
     *     kamar_terisi_sebagian: int,
     *     persentase_terisi: int
     * }
     */
    private function roomMetrics(): array
    {
        $rooms = Kamar::query()->get(['id', 'status', 'kapasitas']);
        $totalRooms = $rooms->count();

        $openDamageRoomIds = array_flip(
            LaporanKerusakan::query()
                ->whereNotIn('status', ['selesai', 'ditolak', 'dibatalkan'])
                ->whereNotNull('kamar_id')
                ->distinct()
                ->pluck('kamar_id')
                ->all()
        );

        $activePlacementRoomIds = array_flip(
            PenempatanKamar::query()
                ->where('status', 'aktif')
                ->whereNotNull('kamar_id')
                ->distinct()
                ->pluck('kamar_id')
                ->all()
        );

        $latestCompletedInspections = CheckoutRequest::query()
            ->whereHas('inspection', fn ($q) => $q->where('status', 'selesai'))
            ->with([
                'placement:id,kamar_id',
                'inspection:id,checkout_request_id,status,ready_for_checkin,checklist_data,inspected_at',
            ])
            ->latest('updated_at')
            ->get()
            ->filter(fn (CheckoutRequest $req): bool => $req->placement !== null && $req->placement->kamar_id !== null)
            ->unique(fn (CheckoutRequest $req): string => (string) $req->placement->kamar_id)
            ->keyBy(fn (CheckoutRequest $req): string => (string) $req->placement->kamar_id);

        $dirtyRoomIds = [];
        foreach ($latestCompletedInspections as $roomId => $checkout) {
            $inspection = $checkout->inspection;
            if ($inspection === null) {
                continue;
            }
            $cleanlinessRows = $inspection->checklist_data['cleanliness'] ?? [];
            $hasDirtyItem = is_array($cleanlinessRows) && collect($cleanlinessRows)->contains(
                fn (mixed $item): bool => is_array($item) && ($item['status'] ?? null) === 'tidak_bersih'
            );
            if ($hasDirtyItem) {
                $dirtyRoomIds[(string) $roomId] = true;
            }
        }

        $maintenanceCount = 0;
        $damagedRoomsCount = 0;
        $openDamageOnlyCount = 0;
        $dirtyRoomsCount = 0;
        $readyRoomsCount = 0;
        $occupiedRoomsCount = 0;
        $fullCount = 0;
        $partialCount = 0;

        foreach ($rooms as $room) {
            $status = (string) $room->status;
            $hasOpenDamage = isset($openDamageRoomIds[$room->id]);
            $isMaintenance = $status === 'maintenance';
            $isOccupied = in_array($status, ['terisi_sebagian', 'penuh'], true)
                || isset($activePlacementRoomIds[$room->id]);
            $isDirty = $status === 'kotor' || (! $isOccupied && ! $isMaintenance && isset($dirtyRoomIds[$room->id]));

            if ($isMaintenance) {
                $maintenanceCount++;
            }
            if ($hasOpenDamage) {
                $openDamageOnlyCount++;
            }
            if ($isMaintenance || $hasOpenDamage) {
                $damagedRoomsCount++;
            }
            if ($isDirty) {
                $dirtyRoomsCount++;
            }
            if ($isOccupied) {
                $occupiedRoomsCount++;
                if ($status === 'penuh') {
                    $fullCount++;
                } else {
                    $partialCount++;
                }
            } elseif ($status === 'kosong' && ! $isDirty && ! $hasOpenDamage) {
                $readyRoomsCount++;
            }
        }

        return [
            'total_kamar' => $totalRooms,
            'kamar_rusak' => $damagedRoomsCount,
            'kamar_maintenance' => $maintenanceCount,
            'kamar_dengan_laporan_rusak' => $openDamageOnlyCount,
            'kamar_kotor' => $dirtyRoomsCount,
            'kamar_siap_huni' => $readyRoomsCount,
            'kamar_sudah_diisi' => $occupiedRoomsCount,
            'kamar_penuh' => $fullCount,
            'kamar_terisi_sebagian' => $partialCount,
            'persentase_terisi' => $totalRooms > 0 ? (int) round(($occupiedRoomsCount / $totalRooms) * 100) : 0,
        ];
    }

    /**
     * @return array{aktif: int, menunggu: int, dikerjakan: int, selesai_bulan_ini: int, total: int}
     */
    private function damageMetrics(User $viewer, CarbonInterface $monthStartUtc, CarbonInterface $monthEndUtc): array
    {
        $base = DamageReportAccess::query($viewer);

        $byStatus = (clone $base)
            ->selectRaw('status, COUNT(*) AS aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        $menunggu = (int) ($byStatus['menunggu_triage'] ?? 0) + (int) ($byStatus['didisposisikan'] ?? 0);
        $dikerjakan = (int) ($byStatus['sedang_dikerjakan'] ?? 0);
        $aktif = $menunggu + $dikerjakan;
        $total = (int) $byStatus->sum();
        $selesaiBulanIni = (clone $base)
            ->where('status', 'selesai')
            ->whereBetween('tanggal_selesai', [$monthStartUtc, $monthEndUtc])
            ->count();

        return [
            'aktif' => $aktif,
            'menunggu' => $menunggu,
            'dikerjakan' => $dikerjakan,
            'selesai_bulan_ini' => $selesaiBulanIni,
            'total' => $total,
        ];
    }

    /**
     * @return array{
     *     summary: array{pemasukan_bulan_ini: float, pemasukan_total: float, pengeluaran_bulan_ini: float, menunggu_verifikasi_nominal: float, menunggu_verifikasi_jumlah: int},
     *     weekly_revenue: list<array{minggu: string, range: string, total: float}>
     * }
     */
    private function financeMetrics(CarbonInterface $nowLocal, string $monthStartDate, string $monthEndDate, string $tz): array
    {
        // Build 8 weekly buckets (Monday -> Sunday WIB) ending with the current week
        $currentWeekStart = $nowLocal->copy()->startOfWeek(Carbon::MONDAY)->startOfDay();
        $windowStart = $currentWeekStart->copy()->subWeeks(7);
        $windowEnd = $currentWeekStart->copy()->endOfWeek(Carbon::SUNDAY)->endOfDay();

        /** @var array<string, array{start: CarbonInterface, end: CarbonInterface, minggu: string, range: string, total: float}> $weeks */
        $weeks = [];
        for ($i = 0; $i < 8; $i++) {
            $start = $windowStart->copy()->addWeeks($i);
            $end = $start->copy()->endOfWeek(Carbon::SUNDAY);
            $key = $start->toDateString();
            $startLabel = $start->day.' '.(self::SHORT_MONTHS[$start->month] ?? $start->format('M'));
            $endLabel = $end->day.' '.(self::SHORT_MONTHS[$end->month] ?? $end->format('M'));
            $weeks[$key] = [
                'start' => $start,
                'end' => $end,
                'minggu' => $startLabel,
                'range' => "{$startLabel} – {$endLabel}",
                'total' => 0.0,
            ];
        }

        $incomeTransactions = TransaksiKeuangan::query()
            ->where('tipe', 'pemasukan')
            ->get(['nominal', 'tanggal_transaksi', 'pembayaran_mahasiswa_id', 'created_at']);

        $linkedPaymentIds = $incomeTransactions
            ->pluck('pembayaran_mahasiswa_id')
            ->filter()
            ->unique()
            ->flip();

        $pemasukanBulanIni = 0.0;
        $pemasukanTotal = 0.0;

        $accumulateIncome = function (float $amount, ?CarbonInterface $dateLocal) use (&$pemasukanBulanIni, &$pemasukanTotal, &$weeks, $monthStartDate, $monthEndDate, $windowStart, $windowEnd): void {
            $pemasukanTotal += $amount;
            if ($dateLocal === null) {
                return;
            }
            $dateStr = $dateLocal->toDateString();
            if ($dateStr >= $monthStartDate && $dateStr <= $monthEndDate) {
                $pemasukanBulanIni += $amount;
            }
            if ($dateLocal->between($windowStart, $windowEnd)) {
                $weekKey = $dateLocal->copy()->startOfWeek(Carbon::MONDAY)->toDateString();
                if (isset($weeks[$weekKey])) {
                    $weeks[$weekKey]['total'] += $amount;
                }
            }
        };

        foreach ($incomeTransactions as $trx) {
            $dateLocal = $trx->tanggal_transaksi !== null
                ? Carbon::parse($trx->tanggal_transaksi->toDateString(), $tz)->startOfDay()
                : ($trx->created_at !== null ? $trx->created_at->copy()->timezone($tz) : null);
            $accumulateIncome((float) $trx->nominal, $dateLocal);
        }

        // Include verified Pembayaran records not yet mirrored into transaksi_keuangan (zero double-counting)
        $verifiedPayments = Pembayaran::query()
            ->whereIn('status', ['lunas', 'terverifikasi'])
            ->get(['id', 'nominal', 'tanggal_bayar', 'created_at']);

        foreach ($verifiedPayments as $payment) {
            if ($linkedPaymentIds->has($payment->id)) {
                continue;
            }
            $rawDate = $payment->tanggal_bayar ?? $payment->created_at;
            $dateLocal = $rawDate !== null ? Carbon::parse($rawDate)->timezone($tz) : null;
            $accumulateIncome((float) $payment->nominal, $dateLocal);
        }

        $pengeluaranBulanIni = (float) TransaksiKeuangan::query()
            ->where('tipe', 'pengeluaran')
            ->whereBetween('tanggal_transaksi', [$monthStartDate, $monthEndDate])
            ->sum('nominal');

        $pendingPayments = Pembayaran::query()->where('status', 'menunggu_verifikasi');

        $weeklyRevenue = array_values(array_map(
            static fn (array $w): array => [
                'minggu' => $w['minggu'],
                'range' => $w['range'],
                'total' => round($w['total'], 2),
            ],
            $weeks,
        ));

        return [
            'summary' => [
                'pemasukan_bulan_ini' => round($pemasukanBulanIni, 2),
                'pemasukan_total' => round($pemasukanTotal, 2),
                'pengeluaran_bulan_ini' => round($pengeluaranBulanIni, 2),
                'menunggu_verifikasi_nominal' => round((float) (clone $pendingPayments)->sum('nominal'), 2),
                'menunggu_verifikasi_jumlah' => (clone $pendingPayments)->count(),
            ],
            'weekly_revenue' => $weeklyRevenue,
        ];
    }

    /**
     * @return array{pendaftar_bulan_ini: int, checkout_bulan_ini: int, checkout_selesai_bulan_ini: int}
     */
    private function monthlyActivityMetrics(
        CarbonInterface $monthStartUtc,
        CarbonInterface $monthEndUtc,
        string $monthStartDate,
        string $monthEndDate,
    ): array {
        $pendaftarBulanIni = ResidenceRegistration::query()
            ->where('status', '!=', 'draft')
            ->whereBetween('created_at', [$monthStartUtc, $monthEndUtc])
            ->count();

        $checkoutRequestsCount = CheckoutRequest::query()
            ->where('status', '!=', 'ditolak')
            ->whereBetween('created_at', [$monthStartUtc, $monthEndUtc])
            ->count();

        $checkoutCompletedRequests = CheckoutRequest::query()
            ->where('status', 'selesai')
            ->whereBetween('updated_at', [$monthStartUtc, $monthEndUtc])
            ->count();

        $endedPlacementsThisMonth = PenempatanKamar::query()
            ->where('status', 'berakhir')
            ->whereNull('relocated_at')
            ->whereBetween('tanggal_selesai', [$monthStartDate, $monthEndDate])
            ->count();

        return [
            'pendaftar_bulan_ini' => $pendaftarBulanIni,
            'checkout_bulan_ini' => max($checkoutRequestsCount, $endedPlacementsThisMonth),
            'checkout_selesai_bulan_ini' => max($checkoutCompletedRequests, $endedPlacementsThisMonth),
        ];
    }

    /**
     * @return array{sedang_izin: int, menunggu_persetujuan: int, total_bulan_ini: int}
     */
    private function leaveMetrics(string $todayDate, string $monthStartDate, string $monthEndDate): array
    {
        $activeStatuses = [
            StatusIzinPulang::Disetujui,
            StatusIzinPulang::SedangIzin,
            StatusIzinPulang::SudahSampai,
        ];

        $sedangIzin = PengajuanIzinPulang::query()
            ->whereIn('status', $activeStatuses)
            ->whereDate('tanggal_mulai', '<=', $todayDate)
            ->whereDate('tanggal_kembali', '>=', $todayDate)
            ->distinct('mahasiswa_id')
            ->count('mahasiswa_id');

        $menungguPersetujuan = PengajuanIzinPulang::query()
            ->where('status', StatusIzinPulang::Diajukan)
            ->count();

        $totalBulanIni = PengajuanIzinPulang::query()
            ->whereIn('status', [...$activeStatuses, StatusIzinPulang::SelesaiKembali])
            ->whereDate('tanggal_mulai', '<=', $monthEndDate)
            ->whereDate('tanggal_kembali', '>=', $monthStartDate)
            ->count();

        return [
            'sedang_izin' => $sedangIzin,
            'menunggu_persetujuan' => $menungguPersetujuan,
            'total_bulan_ini' => $totalBulanIni,
        ];
    }

    /**
     * Aggregate daily Sholat Subuh attendance across Buildings A-H over the past 30 days (latest 14 active days).
     *
     * @return list<array{date: string, label: string, hadir: int, izin: int, alfa: int, total: int, persen_hadir: int}>
     */
    private function dailySubuhAttendanceAH(CarbonInterface $nowLocal, string $tz): array
    {
        $buildingIds = Gedung::query()
            ->whereIn('kode_gedung', Gedung::GO_INSPECTION_CODES)
            ->pluck('id')
            ->all();

        if ($buildingIds === []) {
            return [];
        }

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
}
