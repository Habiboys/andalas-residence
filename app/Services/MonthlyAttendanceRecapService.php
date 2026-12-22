<?php

namespace App\Services;

use App\Enums\StatusIzinPulang;
use App\Models\AttendanceMonthlyStatusOverride;
use App\Models\AttendanceParticipant;
use App\Models\AttendanceSession;
use App\Models\Gedung;
use App\Models\MahasiswaProfil;
use App\Models\NonMuslimWorshipAttendance;
use App\Models\PenempatanKamar;
use App\Models\PengajuanIzinPulang;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

class MonthlyAttendanceRecapService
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

    public function __construct(
        private AttendanceEligibility $eligibility,
        private AttendanceStatusResolver $resolver,
        private NonMuslimWeekendWindow $weekendWindow,
    ) {}

    /**
     * Parse and normalize a YYYY-MM string (defaults to current WIB month).
     *
     * @return array{month: string, year: int, month_number: int, month_label: string, days_in_month: int}
     */
    public function parseMonth(?string $monthYm = null, ?CarbonInterface $now = null): array
    {
        $tz = $this->weekendWindow->timezone();
        $localNow = $this->weekendWindow->nowLocal($now);
        if (is_string($monthYm) && preg_match('/^(\d{4})-(\d{2})$/', trim($monthYm), $matches) === 1) {
            $year = (int) $matches[1];
            $monthNumber = (int) $matches[2];
            if ($monthNumber >= 1 && $monthNumber <= 12 && $year >= 2020 && $year <= 2100) {
                $base = Carbon::create($year, $monthNumber, 1, 0, 0, 0, $tz);

                return [
                    'month' => $base->format('Y-m'),
                    'year' => $year,
                    'month_number' => $monthNumber,
                    'month_label' => self::MONTH_NAMES[$monthNumber].' '.$year,
                    'days_in_month' => $base->daysInMonth,
                ];
            }
        }

        $year = $localNow->year;
        $monthNumber = $localNow->month;

        return [
            'month' => $localNow->format('Y-m'),
            'year' => $year,
            'month_number' => $monthNumber,
            'month_label' => (self::MONTH_NAMES[$monthNumber] ?? $localNow->format('F')).' '.$year,
            'days_in_month' => $localNow->daysInMonth,
        ];
    }

    /**
     * Build complete monthly attendance recap (Muslim & Non-Muslim) for a building.
     *
     * @return array<string, mixed>
     */
    public function buildingRecap(Gedung $gedung, ?string $monthYm = null, ?CarbonInterface $now = null): array
    {
        $period = $this->parseMonth($monthYm, $now);
        $tz = $this->weekendWindow->timezone();
        $at = $now ? Carbon::parse($now->toIso8601String()) : now();

        $activePlacements = PenempatanKamar::with(['mahasiswa.user', 'kamar.lantai'])
            ->where('status', 'aktif')
            ->whereHas('kamar.lantai', fn ($query) => $query->where('gedung_id', $gedung->id))
            ->get()
            ->filter(fn (PenempatanKamar $placement): bool => $placement->mahasiswa !== null
                && $this->eligibility->isEligible($placement->mahasiswa, $at))
            ->values();

        $muslimRecap = $this->buildMuslimBuildingRecap($gedung, $activePlacements, $period, $tz);
        $nonMuslimRecap = $this->buildNonMuslimBuildingRecap($gedung, $activePlacements, $period, $at);

        $binaanRoster = $activePlacements
            ->map(function (PenempatanKamar $placement): array {
                $student = $placement->mahasiswa;

                return [
                    'mahasiswa_id' => $student->id,
                    'nim' => $student->user->nim_nip ?? '-',
                    'nama' => $student->user->nama ?? '-',
                    'floor' => $placement->kamar->lantai->nama_lantai ?? '-',
                    'room' => $placement->kamar->nomor_kamar ?? '-',
                    'agama' => $student->agama ?: 'islam',
                    'agama_label' => $student->agamaLabel(),
                    'is_non_muslim' => $student->isNonMuslim(),
                ];
            })
            ->sortBy(fn (array $row): string => $this->sortKey($row['floor'], $row['room'], $row['nama']))
            ->values()
            ->all();

        return [
            ...$period,
            'gedung' => [
                'id' => $gedung->id,
                'kode_gedung' => $gedung->kode_gedung,
                'nama_gedung' => $gedung->nama_gedung,
            ],
            'muslim' => $muslimRecap,
            'non_muslim' => $nonMuslimRecap,
            'binaan_roster' => $binaanRoster,
        ];
    }

    /**
     * Build personal monthly attendance recap for a single eligible mahasiswa binaan.
     *
     * @return array<string, mixed>
     */
    public function studentRecap(MahasiswaProfil $student, ?string $monthYm = null, ?CarbonInterface $now = null): array
    {
        $student->loadMissing(['user', 'penempatanKamar.kamar.lantai.gedung']);
        $period = $this->parseMonth($monthYm, $now);
        $at = $now ? Carbon::parse($now->toIso8601String()) : now();
        $placement = $student->penempatanKamar->firstWhere('status', 'aktif');
        $gedung = $placement?->kamar?->lantai?->gedung;

        if ($student->isNonMuslim()) {
            $weekends = $this->weekendWindow->weekendsInMonth($period['year'], $period['month_number'], $at);
            $sundayDates = array_column($weekends, 'sunday');
            $records = $sundayDates === []
                ? collect()
                : NonMuslimWorshipAttendance::query()
                    ->where('mahasiswa_id', $student->id)
                    ->whereDate('weekend_sunday', '>=', $sundayDates[0])
                    ->whereDate('weekend_sunday', '<=', $sundayDates[count($sundayDates) - 1])
                    ->get()
                    ->keyBy(fn (NonMuslimWorshipAttendance $item): string => $item->weekend_sunday->toDateString());

            $evaluated = $this->evaluateNonMuslimStudentRow(
                student: $student,
                placement: $placement,
                weekends: $weekends,
                recordsBySunday: $records,
                rowNumber: 1,
            );
            $studentOverride = $this->findStudentStatusOverride($student->id, $gedung?->id, $period['month'], 'non_muslim');
            $evaluated = $this->applyStatusOverride($evaluated, $studentOverride, isNonMuslim: true);

            $windowStatus = $this->weekendWindow->status($at);
            $activeSubmission = $windowStatus['current_sunday'] !== null
                ? NonMuslimWorshipAttendance::query()
                    ->where('mahasiswa_id', $student->id)
                    ->whereDate('weekend_sunday', $windowStatus['current_sunday'])
                    ->first()
                : null;

            return [
                ...$period,
                'mode' => 'non_muslim',
                'agama' => $student->agama ?: 'islam',
                'agama_label' => $student->agamaLabel(),
                'gedung' => $gedung ? ['id' => $gedung->id, 'nama_gedung' => $gedung->nama_gedung] : null,
                'weekend_window' => $windowStatus,
                'current_weekend_submission' => $activeSubmission ? $this->serializeNonMuslimSubmission($activeSubmission) : null,
                'weekends' => $weekends,
                'summary' => $evaluated,
                'history' => NonMuslimWorshipAttendance::query()
                    ->where('mahasiswa_id', $student->id)
                    ->latest('worship_date')
                    ->latest('submitted_at')
                    ->limit(30)
                    ->get()
                    ->map(fn (NonMuslimWorshipAttendance $item): array => $this->serializeNonMuslimSubmission($item))
                    ->values()
                    ->all(),
            ];
        }

        $tz = $this->weekendWindow->timezone();
        $monthStartUtc = Carbon::create($period['year'], $period['month_number'], 1, 0, 0, 0, $tz)->utc();
        $monthEndUtc = Carbon::create($period['year'], $period['month_number'], 1, 0, 0, 0, $tz)->endOfMonth()->utc();

        $sessions = AttendanceSession::query()
            ->whereBetween('opens_at', [$monthStartUtc, $monthEndUtc])
            ->where(function ($query) use ($student, $gedung): void {
                $query->whereHas('participants', fn ($participants) => $participants->where('mahasiswa_id', $student->id))
                    ->orWhereHas('attendances', fn ($attendances) => $attendances->where('mahasiswa_id', $student->id));
                if ($gedung !== null) {
                    $query->orWhereHas('kegiatan', fn ($kegiatan) => $kegiatan->where('gedung_id', $gedung->id));
                }
            })
            ->with([
                'kegiatan',
                'participants' => fn ($query) => $query->where('mahasiswa_id', $student->id)->with('mahasiswa.user'),
                'attendances' => fn ($query) => $query->where('mahasiswa_id', $student->id),
            ])
            ->orderBy('opens_at')
            ->get();

        $monthStartStr = sprintf('%04d-%02d-01', $period['year'], $period['month_number']);
        $monthEndStr = sprintf('%04d-%02d-%02d', $period['year'], $period['month_number'], $period['days_in_month']);
        $leaves = PengajuanIzinPulang::query()
            ->where('mahasiswa_id', $student->id)
            ->whereIn('status', [
                StatusIzinPulang::Disetujui,
                StatusIzinPulang::SedangIzin,
                StatusIzinPulang::SudahSampai,
                StatusIzinPulang::SelesaiKembali,
            ])
            ->whereDate('tanggal_mulai', '<=', $monthEndStr)
            ->whereDate('tanggal_kembali', '>=', $monthStartStr)
            ->orderByDesc('created_at')
            ->get();

        $dayStatuses = [];
        $dayDetails = [];
        for ($day = 1; $day <= $period['days_in_month']; $day++) {
            $dayStatuses[$day] = '';
            $dayDetails[$day] = [];
        }

        foreach ($sessions as $session) {
            if ($session->participants->isEmpty() && $session->attendances->isEmpty()) {
                continue;
            }
            if ($session->participants->isEmpty()) {
                $synthetic = new AttendanceParticipant(['mahasiswa_id' => $student->id, 'floor' => '-', 'room' => '-']);
                $synthetic->setRelation('mahasiswa', $student);
                $session->setRelation('participants', collect([$synthetic]));
            }
            $resolved = $this->resolver->forSession($session, $leaves)->first();
            if ($resolved === null) {
                continue;
            }
            $dayNumber = $session->opens_at->copy()->timezone($tz)->day;
            $code = $this->mapSessionStatusToCode((string) $resolved['attendance_status'], $resolved['leave_jenis'] ?? null);
            $dayDetails[$dayNumber][] = [
                'kegiatan' => $session->kegiatan->judul,
                'opens_at' => $session->opens_at->toIso8601String(),
                'code' => $code,
                'attendance_status' => $resolved['attendance_status'],
            ];
            $dayStatuses[$dayNumber] = $this->mergeDayCode($dayStatuses[$dayNumber], $code);
        }

        $row = $this->buildMuslimSummaryRow(
            rowNumber: 1,
            mahasiswaId: $student->id,
            nim: $student->user->nim_nip ?? '-',
            nama: $student->user->nama ?? '-',
            agama: $student->agama ?: 'islam',
            agamaLabel: $student->agamaLabel(),
            floor: $placement !== null ? ($placement->kamar->lantai->nama_lantai ?? '-') : '-',
            room: $placement !== null ? ($placement->kamar->nomor_kamar ?? '-') : '-',
            dayCodes: $dayStatuses,
        );
        $studentOverride = $this->findStudentStatusOverride($student->id, $gedung?->id, $period['month'], 'muslim');
        $row = $this->applyStatusOverride($row, $studentOverride, isNonMuslim: false);

        return [
            ...$period,
            'mode' => 'muslim',
            'agama' => $student->agama ?: 'islam',
            'agama_label' => $student->agamaLabel(),
            'gedung' => $gedung ? ['id' => $gedung->id, 'nama_gedung' => $gedung->nama_gedung] : null,
            'summary' => $row,
            'day_details' => $dayDetails,
        ];
    }

    /**
     * @param  Collection<int, PenempatanKamar>  $activePlacements
     * @param  array{month: string, year: int, month_number: int, month_label: string, days_in_month: int}  $period
     * @return array<string, mixed>
     */
    private function buildMuslimBuildingRecap(
        Gedung $gedung,
        Collection $activePlacements,
        array $period,
        string $tz,
    ): array {
        $monthStartUtc = Carbon::create($period['year'], $period['month_number'], 1, 0, 0, 0, $tz)->utc();
        $monthEndUtc = Carbon::create($period['year'], $period['month_number'], 1, 0, 0, 0, $tz)->endOfMonth()->utc();

        $sessions = AttendanceSession::query()
            ->whereBetween('opens_at', [$monthStartUtc, $monthEndUtc])
            ->whereHas('kegiatan', fn ($query) => $query->where('gedung_id', $gedung->id))
            ->with(['kegiatan', 'participants.mahasiswa.user', 'attendances'])
            ->orderBy('opens_at')
            ->get();

        // Collect all Muslim binaan: active Muslim placements + any Muslim participants who appeared in sessions this month.
        /** @var array<string, array{mahasiswa_id: string, nim: string, nama: string, agama: string, agama_label: string, floor: string, room: string}> $studentsMap */
        $studentsMap = [];
        foreach ($activePlacements as $placement) {
            $student = $placement->mahasiswa;
            if (! $student->isMuslim()) {
                continue;
            }
            $studentsMap[$student->id] = [
                'mahasiswa_id' => $student->id,
                'nim' => $student->user->nim_nip ?? '-',
                'nama' => $student->user->nama ?? '-',
                'agama' => $student->agama ?: 'islam',
                'agama_label' => $student->agamaLabel(),
                'floor' => $placement->kamar->lantai->nama_lantai ?? '-',
                'room' => $placement->kamar->nomor_kamar ?? '-',
            ];
        }

        foreach ($sessions as $session) {
            foreach ($session->participants as $participant) {
                $student = $participant->mahasiswa;
                if (! $student->isMuslim() || isset($studentsMap[$student->id])) {
                    continue;
                }
                $studentsMap[$student->id] = [
                    'mahasiswa_id' => $student->id,
                    'nim' => $student->user->nim_nip ?? '-',
                    'nama' => $student->user->nama ?? '-',
                    'agama' => $student->agama ?: 'islam',
                    'agama_label' => $student->agamaLabel(),
                    'floor' => $participant->floor ?: '-',
                    'room' => $participant->room ?: '-',
                ];
            }
        }

        $studentIds = array_keys($studentsMap);
        $monthStartStr = sprintf('%04d-%02d-01', $period['year'], $period['month_number']);
        $monthEndStr = sprintf('%04d-%02d-%02d', $period['year'], $period['month_number'], $period['days_in_month']);

        $approvedLeaves = $studentIds === []
            ? collect()
            : PengajuanIzinPulang::query()
                ->whereIn('mahasiswa_id', $studentIds)
                ->where('gedung_id', $gedung->id)
                ->whereIn('status', [
                    StatusIzinPulang::Disetujui,
                    StatusIzinPulang::SedangIzin,
                    StatusIzinPulang::SudahSampai,
                    StatusIzinPulang::SelesaiKembali,
                ])
                ->whereDate('tanggal_mulai', '<=', $monthEndStr)
                ->whereDate('tanggal_kembali', '>=', $monthStartStr)
                ->orderByDesc('created_at')
                ->get();

        /** @var array<string, array<int, string>> $matrix */
        $matrix = [];
        foreach ($studentIds as $id) {
            $matrix[$id] = array_fill(1, $period['days_in_month'], '');
        }

        /** @var array<int, array{day: int, date: string, has_session: bool, session_titles: list<string>, present_count: int}> $daysMeta */
        $daysMeta = [];
        for ($d = 1; $d <= $period['days_in_month']; $d++) {
            $daysMeta[$d] = [
                'day' => $d,
                'date' => sprintf('%04d-%02d-%02d', $period['year'], $period['month_number'], $d),
                'has_session' => false,
                'session_titles' => [],
                'present_count' => 0,
            ];
        }

        foreach ($sessions as $session) {
            $dayNumber = $session->opens_at->copy()->timezone($tz)->day;
            if (! isset($daysMeta[$dayNumber])) {
                continue;
            }
            $daysMeta[$dayNumber]['has_session'] = true;
            $title = $session->kegiatan->judul;
            if (! in_array($title, $daysMeta[$dayNumber]['session_titles'], true)) {
                $daysMeta[$dayNumber]['session_titles'][] = $title;
            }

            $resolvedRows = $this->resolver->forSession($session, $approvedLeaves);
            foreach ($resolvedRows as $resolved) {
                $sid = (string) $resolved['id'];
                if (! isset($matrix[$sid])) {
                    continue;
                }
                $code = $this->mapSessionStatusToCode((string) $resolved['attendance_status'], $resolved['leave_jenis'] ?? null);
                $matrix[$sid][$dayNumber] = $this->mergeDayCode($matrix[$sid][$dayNumber], $code);
            }
        }

        $sortedStudents = array_values($studentsMap);
        usort(
            $sortedStudents,
            fn (array $a, array $b): int => $this->sortKey($a['floor'], $a['room'], $a['nama']) <=> $this->sortKey($b['floor'], $b['room'], $b['nama']),
        );

        $statusOverrides = AttendanceMonthlyStatusOverride::query()
            ->where('gedung_id', $gedung->id)
            ->where('month', $period['month'])
            ->where('mode', 'muslim')
            ->pluck('status_key', 'mahasiswa_id');

        $rows = [];
        $rewardCount = 0;
        $bebasIqobCount = 0;
        $dapatIqobCount = 0;
        $belumAdaSesiCount = 0;

        foreach ($sortedStudents as $index => $info) {
            $dayCodes = $matrix[$info['mahasiswa_id']];
            foreach ($dayCodes as $d => $code) {
                if ($code === 'H' && isset($daysMeta[$d])) {
                    $daysMeta[$d]['present_count']++;
                }
            }

            $row = $this->buildMuslimSummaryRow(
                rowNumber: $index + 1,
                mahasiswaId: $info['mahasiswa_id'],
                nim: $info['nim'],
                nama: $info['nama'],
                agama: $info['agama'],
                agamaLabel: $info['agama_label'],
                floor: $info['floor'],
                room: $info['room'],
                dayCodes: $dayCodes,
            );
            $overrideKey = $statusOverrides->get($info['mahasiswa_id']);
            $row = $this->applyStatusOverride($row, is_string($overrideKey) ? $overrideKey : null, isNonMuslim: false);

            match ($row['status_key']) {
                'reward' => $rewardCount++,
                'dapat_iqob' => $dapatIqobCount++,
                'bebas_iqob' => $bebasIqobCount++,
                default => $belumAdaSesiCount++,
            };

            $rows[] = $row;
        }

        $totalSessionDays = collect($daysMeta)->where('has_session', true)->count();

        return [
            'days' => array_values($daysMeta),
            'total_session_days' => $totalSessionDays,
            'summary' => [
                'total_students' => count($rows),
                'reward_count' => $rewardCount,
                'bebas_iqob_count' => $bebasIqobCount,
                'dapat_iqob_count' => $dapatIqobCount,
                'belum_ada_sesi_count' => $belumAdaSesiCount,
            ],
            'rows' => $rows,
        ];
    }

    /**
     * @param  Collection<int, PenempatanKamar>  $activePlacements
     * @param  array{month: string, year: int, month_number: int, month_label: string, days_in_month: int}  $period
     * @return array<string, mixed>
     */
    private function buildNonMuslimBuildingRecap(
        Gedung $gedung,
        Collection $activePlacements,
        array $period,
        CarbonInterface $at,
    ): array {
        $weekends = $this->weekendWindow->weekendsInMonth($period['year'], $period['month_number'], $at);
        $sundayDates = array_column($weekends, 'sunday');

        $records = $sundayDates === []
            ? collect()
            : NonMuslimWorshipAttendance::query()
                ->with(['mahasiswa.user', 'mahasiswa.penempatanKamar.kamar.lantai'])
                ->where('gedung_id', $gedung->id)
                ->whereDate('weekend_sunday', '>=', $sundayDates[0])
                ->whereDate('weekend_sunday', '<=', $sundayDates[count($sundayDates) - 1])
                ->orderByDesc('worship_date')
                ->orderByDesc('submitted_at')
                ->get();

        $placementsByStudent = [];
        $studentsById = [];

        foreach ($activePlacements as $placement) {
            $student = $placement->mahasiswa;
            if (! $student->isNonMuslim()) {
                continue;
            }
            $placementsByStudent[$student->id] = $placement;
            $studentsById[$student->id] = $student;
        }

        foreach ($records as $record) {
            $student = $record->mahasiswa;
            if ($student === null || ! $student->isNonMuslim() || isset($studentsById[$student->id])) {
                continue;
            }
            $studentsById[$student->id] = $student;
            $placementsByStudent[$student->id] = $student->penempatanKamar->firstWhere('status', 'aktif');
        }

        $recordsGrouped = $records->groupBy('mahasiswa_id');
        $sortedStudents = collect($studentsById)
            ->sortBy(function (MahasiswaProfil $student) use ($placementsByStudent): string {
                $placement = $placementsByStudent[$student->id] ?? null;

                return $this->sortKey(
                    $placement !== null ? ($placement->kamar->lantai->nama_lantai ?? '-') : '-',
                    $placement !== null ? ($placement->kamar->nomor_kamar ?? '-') : '-',
                    $student->user->nama ?? '-',
                );
            })
            ->values();

        $statusOverrides = AttendanceMonthlyStatusOverride::query()
            ->where('gedung_id', $gedung->id)
            ->where('month', $period['month'])
            ->where('mode', 'non_muslim')
            ->pluck('status_key', 'mahasiswa_id');

        $rows = [];
        $bebasIqobCount = 0;
        $dapatIqobCount = 0;
        $belumAdaSesiCount = 0;

        foreach ($sortedStudents as $index => $student) {
            $studentRecords = ($recordsGrouped->get($student->id) ?? collect())
                ->keyBy(fn (NonMuslimWorshipAttendance $item): string => $item->weekend_sunday->toDateString());

            $row = $this->evaluateNonMuslimStudentRow(
                student: $student,
                placement: $placementsByStudent[$student->id] ?? null,
                weekends: $weekends,
                recordsBySunday: $studentRecords,
                rowNumber: $index + 1,
            );
            $overrideKey = $statusOverrides->get($student->id);
            $row = $this->applyStatusOverride($row, is_string($overrideKey) ? $overrideKey : null, isNonMuslim: true);

            match ($row['status_key']) {
                'dapat_iqob' => $dapatIqobCount++,
                'bebas_iqob' => $bebasIqobCount++,
                default => $belumAdaSesiCount++,
            };

            $rows[] = $row;
        }

        $submissions = $records
            ->map(fn (NonMuslimWorshipAttendance $item): array => $this->serializeNonMuslimSubmission($item))
            ->values()
            ->all();

        return [
            'weekend_window' => $this->weekendWindow->status($at),
            'weekends' => $weekends,
            'summary' => [
                'total_students' => count($rows),
                'bebas_iqob_count' => $bebasIqobCount,
                'dapat_iqob_count' => $dapatIqobCount,
                'belum_ada_sesi_count' => $belumAdaSesiCount,
            ],
            'rows' => $rows,
            'submissions' => $submissions,
        ];
    }

    /**
     * @param  list<array{week_number: int, saturday: string, sunday: string, label: string, is_open_now: bool, is_elapsed: bool}>  $weekends
     * @param  Collection<string, NonMuslimWorshipAttendance>  $recordsBySunday
     * @return array<string, mixed>
     */
    private function evaluateNonMuslimStudentRow(
        MahasiswaProfil $student,
        ?PenempatanKamar $placement,
        array $weekends,
        Collection $recordsBySunday,
        int $rowNumber,
    ): array {
        $placementStartDate = $placement?->tanggal_mulai?->toDateString();
        $hadir = 0;
        $alfa = 0;
        $weeks = [];

        foreach ($weekends as $weekend) {
            $sunday = $weekend['sunday'];
            /** @var NonMuslimWorshipAttendance|null $record */
            $record = $recordsBySunday->get($sunday);
            $code = '';

            if ($record !== null) {
                $code = $record->is_present ? 'H' : 'A';
            } elseif ($placementStartDate !== null && $placementStartDate > $sunday) {
                $code = '';
            } elseif ($weekend['is_elapsed']) {
                $code = 'A';
            } elseif ($weekend['is_open_now']) {
                $code = 'OPEN';
            }

            if ($code === 'H') {
                $hadir++;
            } elseif ($code === 'A') {
                $alfa++;
            }

            $weeks[] = [
                'week_number' => $weekend['week_number'],
                'weekend_saturday' => $weekend['saturday'],
                'weekend_sunday' => $sunday,
                'label' => $weekend['label'],
                'code' => $code,
                'attendance_id' => $record?->id,
                'worship_date' => $record?->worship_date?->toDateString(),
                'worship_time' => $record?->worship_time,
                'ringkasan_ibadah' => $record?->ringkasan_ibadah,
                'selfie_url' => $record?->selfie_path
                    ? route('andalas.absensi.non-muslim.selfie', $record)
                    : null,
                'submitted_at' => $record?->submitted_at?->toIso8601String(),
                'corrected_at' => $record?->corrected_at?->toIso8601String(),
                'correction_reason' => $record?->correction_reason,
            ];
        }

        $totalEvaluated = $hadir + $alfa;
        if ($totalEvaluated === 0) {
            $statusKey = 'belum_ada_sesi';
            $statusLabel = 'Belum Ada Rekap';
            $badgeColor = 'gray';
        } elseif ($alfa > 1) {
            $statusKey = 'dapat_iqob';
            $statusLabel = 'Menerima Iqob';
            $badgeColor = 'red';
        } else {
            $statusKey = 'bebas_iqob';
            $statusLabel = 'Bebas Iqob';
            $badgeColor = 'blue';
        }

        return [
            'no' => $rowNumber,
            'mahasiswa_id' => $student->id,
            'nim' => $student->user->nim_nip ?? '-',
            'nama' => $student->user->nama ?? '-',
            'agama' => $student->agama ?: 'islam',
            'agama_label' => $student->agamaLabel(),
            'floor' => $placement !== null ? ($placement->kamar->lantai->nama_lantai ?? '-') : '-',
            'room' => $placement !== null ? ($placement->kamar->nomor_kamar ?? '-') : '-',
            'weeks' => $weeks,
            'hadir' => $hadir,
            'alfa' => $alfa,
            'total_evaluated_weeks' => $totalEvaluated,
            'status_key' => $statusKey,
            'status_label' => $statusLabel,
            'badge_color' => $badgeColor,
        ];
    }

    /**
     * @param  array<int, string>  $dayCodes
     * @return array<string, mixed>
     */
    private function buildMuslimSummaryRow(
        int $rowNumber,
        string $mahasiswaId,
        string $nim,
        string $nama,
        string $agama,
        string $agamaLabel,
        string $floor,
        string $room,
        array $dayCodes,
    ): array {
        $hadir = 0;
        $alfa = 0;
        $sakit = 0;
        $pulkam = 0;
        $izin = 0;

        foreach ($dayCodes as $code) {
            match ($code) {
                'H' => $hadir++,
                'A' => $alfa++,
                'S' => $sakit++,
                'P' => $pulkam++,
                'I' => $izin++,
                default => null,
            };
        }

        $pulkamIzin = $pulkam + $izin;
        $totalSessionDays = $hadir + $alfa + $sakit + $pulkamIzin;

        if ($totalSessionDays === 0) {
            $statusKey = 'belum_ada_sesi';
            $statusLabel = 'Belum Ada Sesi';
            $badgeColor = 'gray';
        } elseif ($alfa > 6) {
            $statusKey = 'dapat_iqob';
            $statusLabel = 'Menerima Iqob';
            $badgeColor = 'red';
        } elseif ($alfa === 0 && $sakit === 0 && $pulkamIzin === 0 && $hadir === $totalSessionDays) {
            $statusKey = 'reward';
            $statusLabel = 'Reward';
            $badgeColor = 'green';
        } else {
            $statusKey = 'bebas_iqob';
            $statusLabel = 'Bebas Iqob';
            $badgeColor = 'blue';
        }

        return [
            'no' => $rowNumber,
            'mahasiswa_id' => $mahasiswaId,
            'nim' => $nim,
            'nama' => $nama,
            'agama' => $agama,
            'agama_label' => $agamaLabel,
            'floor' => $floor,
            'room' => $room,
            'days' => $dayCodes,
            'hadir' => $hadir,
            'alfa' => $alfa,
            'sakit' => $sakit,
            'pulkam' => $pulkam,
            'izin' => $izin,
            'pulkam_izin' => $pulkamIzin,
            'total_session_days' => $totalSessionDays,
            'status_key' => $statusKey,
            'status_label' => $statusLabel,
            'badge_color' => $badgeColor,
        ];
    }

    private function mapSessionStatusToCode(string $attendanceStatus, ?string $leaveJenis): string
    {
        return match ($attendanceStatus) {
            'hadir' => 'H',
            'alfa' => 'A',
            'sakit' => 'S',
            'pulkam' => 'P',
            'izin' => $leaveJenis === 'pulkam' ? 'P' : 'I',
            'belum_absen' => 'OPEN',
            default => '',
        };
    }

    /**
     * Combine multiple sessions occurring on the same WIB calendar day.
     * Priority: A (missed any mandatory session) > H > S > P > I > OPEN > empty.
     */
    private function mergeDayCode(string $existing, string $incoming): string
    {
        if ($existing === '' || $existing === 'OPEN') {
            return $incoming !== '' ? $incoming : $existing;
        }
        if ($incoming === '' || $incoming === 'OPEN') {
            return $existing;
        }
        $priority = ['A' => 5, 'H' => 4, 'S' => 3, 'P' => 2, 'I' => 1];

        return ($priority[$incoming] ?? 0) > ($priority[$existing] ?? 0) ? $incoming : $existing;
    }

    /** @return array<string, mixed> */
    private function serializeNonMuslimSubmission(NonMuslimWorshipAttendance $item): array
    {
        $student = $item->mahasiswa;
        $placement = $student?->penempatanKamar?->firstWhere('status', 'aktif');

        return [
            'id' => $item->id,
            'mahasiswa_id' => $item->mahasiswa_id,
            'nama' => $student !== null ? ($student->user->nama ?? '-') : '-',
            'nim' => $student !== null ? ($student->user->nim_nip ?? '-') : '-',
            'agama_label' => $student !== null ? $student->agamaLabel() : '-',
            'room' => $placement !== null ? ($placement->kamar->nomor_kamar ?? '-') : '-',
            'weekend_saturday' => $item->weekend_saturday->toDateString(),
            'weekend_sunday' => $item->weekend_sunday->toDateString(),
            'worship_date' => $item->worship_date->toDateString(),
            'worship_time' => $item->worship_time,
            'ringkasan_ibadah' => $item->ringkasan_ibadah,
            'selfie_url' => $item->selfie_path
                ? route('andalas.absensi.non-muslim.selfie', $item)
                : null,
            'submitted_at' => $item->submitted_at?->toIso8601String(),
            'is_present' => $item->is_present,
            'corrected_at' => $item->corrected_at?->toIso8601String(),
            'correction_reason' => $item->correction_reason,
        ];
    }

    private function findStudentStatusOverride(string $mahasiswaId, ?string $gedungId, string $month, string $mode): ?string
    {
        $query = AttendanceMonthlyStatusOverride::query()
            ->where('mahasiswa_id', $mahasiswaId)
            ->where('month', $month)
            ->where('mode', $mode);

        if ($gedungId !== null) {
            $scoped = (clone $query)->where('gedung_id', $gedungId)->value('status_key');
            if (is_string($scoped) && $scoped !== '') {
                return $scoped;
            }
        }

        $fallback = $query->latest('updated_at')->value('status_key');

        return is_string($fallback) && $fallback !== '' ? $fallback : null;
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private function applyStatusOverride(array $row, ?string $overrideKey, bool $isNonMuslim = false): array
    {
        $autoKey = (string) ($row['status_key'] ?? 'belum_ada_sesi');
        $autoLabel = (string) ($row['status_label'] ?? 'Belum Ada Sesi');

        $row['auto_status_key'] = $autoKey;
        $row['auto_status_label'] = $autoLabel;
        $row['manual_status_key'] = null;

        $normalized = is_string($overrideKey) ? trim($overrideKey) : '';
        $validKeys = $isNonMuslim
            ? ['bebas_iqob', 'dapat_iqob', 'belum_ada_sesi']
            : ['reward', 'bebas_iqob', 'dapat_iqob', 'belum_ada_sesi'];

        if ($normalized === '' || ! in_array($normalized, $validKeys, true)) {
            return $row;
        }

        $meta = match ($normalized) {
            'reward' => ['label' => 'Reward', 'color' => 'green'],
            'dapat_iqob' => ['label' => 'Menerima Iqob', 'color' => 'red'],
            'bebas_iqob' => ['label' => 'Bebas Iqob', 'color' => 'blue'],
            default => ['label' => $isNonMuslim ? 'Belum Ada Rekap' : 'Belum Ada Sesi', 'color' => 'gray'],
        };

        $row['manual_status_key'] = $normalized;
        $row['status_key'] = $normalized;
        $row['status_label'] = $meta['label'];
        $row['badge_color'] = $meta['color'];

        return $row;
    }

    private function sortKey(string $floor, string $room, string $name): string
    {
        return sprintf('%s|%s|%s', mb_strtolower($floor), str_pad($room, 10, '0', STR_PAD_LEFT), mb_strtolower($name));
    }
}
