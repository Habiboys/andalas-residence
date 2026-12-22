<?php

namespace App\Http\Controllers;

use App\Models\ActivityAttendance;
use App\Models\AttendanceMonthlyStatusOverride;
use App\Models\AttendanceParticipant;
use App\Models\AttendanceSession;
use App\Models\AuditLog;
use App\Models\Gedung;
use App\Models\MahasiswaProfil;
use App\Models\NonMuslimWorshipAttendance;
use App\Models\PenempatanKamar;
use App\Services\AttendanceEligibility;
use App\Services\MonthlyAttendanceExcelExporter;
use App\Services\MonthlyAttendanceRecapService;
use App\Services\NonMuslimWeekendWindow;
use App\Services\ResidenceBuildingAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class AttendanceRecapController extends Controller
{
    public function show(
        Request $request,
        MonthlyAttendanceRecapService $recapService,
        AttendanceEligibility $eligibility,
    ): JsonResponse {
        try {
            $user = $request->user();
            $month = is_string($request->query('month')) ? $request->query('month') : null;

            if ($user->hasRole('mahasiswa') && ! $user->hasAnyRole(['superadmin', 'staff_admin', 'admin_layanan', 'fasilitator', 'pimpinan'])) {
                $student = $user->mahasiswaProfil;
                abort_unless($student !== null && $eligibility->isEligible($student, now()), 403);

                return response()
                    ->json($recapService->studentRecap($student, $month))
                    ->header('Cache-Control', 'private, no-store');
            }

            abort_unless(
                $user->can('absensi.view') || $user->can('kegiatan.manage') || $user->can('attendance.session.manage') || $user->can('kegiatan.view'),
                403
            );

            $gedung = $this->resolveBuildingForStaff($request);
            if ($gedung === null) {
                return response()->json([
                    ...$recapService->parseMonth($month),
                    'gedung' => null,
                    'muslim' => ['days' => [], 'total_session_days' => 0, 'summary' => ['total_students' => 0, 'reward_count' => 0, 'bebas_iqob_count' => 0, 'dapat_iqob_count' => 0, 'belum_ada_sesi_count' => 0], 'rows' => []],
                    'non_muslim' => ['weekend_window' => null, 'weekends' => [], 'summary' => ['total_students' => 0, 'bebas_iqob_count' => 0, 'dapat_iqob_count' => 0, 'belum_ada_sesi_count' => 0], 'rows' => [], 'submissions' => []],
                    'binaan_roster' => [],
                ])->header('Cache-Control', 'private, no-store');
            }

            return response()
                ->json($recapService->buildingRecap($gedung, $month))
                ->header('Cache-Control', 'private, no-store');
        } catch (HttpExceptionInterface|ValidationException $exception) {
            throw $exception;
        } catch (\Throwable $exception) {
            report($exception);

            return response()
                ->json(['message' => 'Terjadi kendala saat memuat data rekap absensi. Silakan coba lagi.'], 422)
                ->header('Cache-Control', 'private, no-store');
        }
    }

    public function export(
        Request $request,
        MonthlyAttendanceRecapService $recapService,
        MonthlyAttendanceExcelExporter $exporter,
    ): StreamedResponse {
        $user = $request->user();
        abort_if($user->hasRole('mahasiswa') && ! $user->hasAnyRole(['superadmin', 'staff_admin', 'admin_layanan', 'fasilitator', 'pimpinan']), 403);
        abort_unless(
            $user->can('absensi.view') || $user->can('kegiatan.manage') || $user->can('attendance.session.manage') || $user->can('kegiatan.view'),
            403
        );

        $gedung = $this->resolveBuildingForStaff($request);
        abort_unless($gedung !== null, 404);

        $month = is_string($request->query('month')) ? $request->query('month') : null;
        $recap = $recapService->buildingRecap($gedung, $month);

        return $exporter->download($recap);
    }

    public function saveSpreadsheet(
        Request $request,
        MonthlyAttendanceRecapService $recapService,
        NonMuslimWeekendWindow $weekendWindow,
    ): JsonResponse {
        try {
            $user = $request->user();
            abort_unless(
                $user->hasRole('superadmin')
                || $user->can('kegiatan.manage')
                || $user->can('attendance.session.manage'),
                403,
            );

            $validated = $request->validate([
                'gedung_id' => ['required', 'uuid', 'exists:gedung,id'],
                'month' => ['required', 'regex:/^\d{4}-\d{2}$/'],
                'mode' => ['required', 'in:muslim,non_muslim'],
                'changes' => ['nullable', 'array', 'max:500'],
                'changes.*.mahasiswa_id' => ['required', 'uuid', 'exists:mahasiswa_profil,id'],
                'changes.*.date' => ['required', 'date_format:Y-m-d'],
                'changes.*.code' => ['nullable', 'in:H,A,S,P,I,'],
                'status_overrides' => ['nullable', 'array', 'max:500'],
                'status_overrides.*.mahasiswa_id' => ['required', 'uuid', 'exists:mahasiswa_profil,id'],
                'status_overrides.*.status_key' => ['nullable', 'in:reward,bebas_iqob,dapat_iqob,belum_ada_sesi,'],
            ]);

            $gedung = Gedung::findOrFail($validated['gedung_id']);
            if ($user->hasRole('fasilitator') && ! $user->hasRole('superadmin')) {
                abort_unless(ResidenceBuildingAccess::allows($user, $gedung->id), 403);
            }

            $tz = $weekendWindow->timezone();
            $month = (string) $validated['month'];
            $mode = (string) $validated['mode'];

            /** @var list<array{mahasiswa_id: string, date: string, code: ?string}> $changes */
            $changes = $validated['changes'] ?? [];
            /** @var list<array{mahasiswa_id: string, status_key: ?string}> $statusOverrides */
            $statusOverrides = $validated['status_overrides'] ?? [];

            if ($changes === [] && $statusOverrides === []) {
                throw ValidationException::withMessages([
                    'changes' => 'Belum ada perubahan kehadiran atau status yang perlu disimpan.',
                ]);
            }

            $allowedStudentIds = PenempatanKamar::query()
                ->where('status', 'aktif')
                ->whereHas('kamar.lantai', fn ($q) => $q->where('gedung_id', $gedung->id))
                ->pluck('mahasiswa_id')
                ->merge(
                    AttendanceParticipant::query()
                        ->whereHas('session.kegiatan', fn ($q) => $q->where('gedung_id', $gedung->id))
                        ->pluck('mahasiswa_id'),
                )
                ->merge(
                    NonMuslimWorshipAttendance::query()
                        ->where('gedung_id', $gedung->id)
                        ->pluck('mahasiswa_id'),
                )
                ->unique()
                ->flip();

            foreach ($changes as $index => $change) {
                if (! $allowedStudentIds->has($change['mahasiswa_id'])) {
                    throw ValidationException::withMessages([
                        "changes.{$index}.mahasiswa_id" => 'Mahasiswa tidak terdaftar pada gedung ini.',
                    ]);
                }
                if ($mode === 'muslim' && ! str_starts_with($change['date'], $month.'-')) {
                    throw ValidationException::withMessages([
                        "changes.{$index}.date" => 'Tanggal absensi harus berada dalam bulan rekap yang dipilih.',
                    ]);
                }
            }

            foreach ($statusOverrides as $index => $override) {
                if (! $allowedStudentIds->has($override['mahasiswa_id'])) {
                    throw ValidationException::withMessages([
                        "status_overrides.{$index}.mahasiswa_id" => 'Mahasiswa tidak terdaftar pada gedung ini.',
                    ]);
                }
                $statusVal = trim((string) ($override['status_key'] ?? ''));
                if ($mode === 'non_muslim' && $statusVal === 'reward') {
                    throw ValidationException::withMessages([
                        "status_overrides.{$index}.status_key" => 'Status Reward hanya berlaku untuk rekap pembinaan Muslim.',
                    ]);
                }
            }

            $codeToStatus = [
                'H' => 'hadir',
                'A' => 'alfa',
                'S' => 'sakit',
                'P' => 'pulkam',
                'I' => 'izin',
            ];

            $studentIdsForPlacements = array_values(array_unique(array_column($changes, 'mahasiswa_id')));
            $placementsByStudent = $studentIdsForPlacements === []
                ? collect()
                : PenempatanKamar::with('kamar.lantai')
                    ->where('status', 'aktif')
                    ->whereIn('mahasiswa_id', $studentIdsForPlacements)
                    ->get()
                    ->keyBy('mahasiswa_id');

            DB::transaction(function () use ($request, $user, $gedung, $month, $mode, $changes, $statusOverrides, $tz, $codeToStatus, $placementsByStudent): void {
                if ($mode === 'muslim' && $changes !== []) {
                    $byDate = collect($changes)->groupBy('date');

                    foreach ($byDate as $date => $dayChanges) {
                        $dayStartUtc = Carbon::parse($date.' 00:00:00', $tz)->utc();
                        $dayEndUtc = Carbon::parse($date.' 23:59:59', $tz)->utc();

                        $sessions = AttendanceSession::query()
                            ->with('kegiatan')
                            ->whereBetween('opens_at', [$dayStartUtc, $dayEndUtc])
                            ->whereHas('kegiatan', fn ($q) => $q->where('gedung_id', $gedung->id))
                            ->orderBy('opens_at')
                            ->lockForUpdate()
                            ->get();

                        if ($sessions->isEmpty()) {
                            throw ValidationException::withMessages([
                                'changes' => "Tanggal {$date} belum memiliki sesi kegiatan absensi sehingga tidak dapat diubah.",
                            ]);
                        }

                        foreach ($dayChanges as $change) {
                            $studentId = (string) $change['mahasiswa_id'];
                            $code = strtoupper(trim((string) ($change['code'] ?? '')));

                            if ($code === '') {
                                $sessionIds = $sessions->pluck('id');
                                ActivityAttendance::query()
                                    ->whereIn('attendance_session_id', $sessionIds)
                                    ->where('mahasiswa_id', $studentId)
                                    ->delete();
                                AttendanceParticipant::query()
                                    ->whereIn('attendance_session_id', $sessionIds)
                                    ->where('mahasiswa_id', $studentId)
                                    ->delete();

                                continue;
                            }

                            $status = $codeToStatus[$code] ?? 'alfa';
                            $placement = $placementsByStudent->get($studentId);
                            $floor = $placement?->kamar?->lantai?->nama_lantai ?? '-';
                            $room = $placement?->kamar?->nomor_kamar ?? '-';

                            foreach ($sessions as $session) {
                                AttendanceParticipant::firstOrCreate(
                                    ['attendance_session_id' => $session->id, 'mahasiswa_id' => $studentId],
                                    ['floor' => $floor, 'room' => $room],
                                );

                                $record = ActivityAttendance::firstOrNew([
                                    'attendance_session_id' => $session->id,
                                    'mahasiswa_id' => $studentId,
                                ]);
                                $record->fill([
                                    'is_present' => $status === 'hadir',
                                    'attendance_status' => $status,
                                    'correction_reason' => 'Diedit melalui Kelola Rekap Bulanan',
                                    'corrected_by' => $user->id,
                                    'corrected_at' => now(),
                                ]);
                                $record->attended_at ??= $session->opens_at;
                                $record->save();
                            }
                        }
                    }
                } elseif ($mode === 'non_muslim' && $changes !== []) {
                    foreach ($changes as $change) {
                        $studentId = (string) $change['mahasiswa_id'];
                        $code = strtoupper(trim((string) ($change['code'] ?? '')));
                        $sunday = Carbon::parse($change['date'], $tz)->startOfDay();
                        if (! $sunday->isSunday()) {
                            throw ValidationException::withMessages([
                                'changes' => 'Tanggal rekap Non-Muslim harus berupa hari Minggu akhir pekan.',
                            ]);
                        }
                        $saturday = $sunday->copy()->subDay();

                        if ($code === '') {
                            NonMuslimWorshipAttendance::query()
                                ->where('mahasiswa_id', $studentId)
                                ->whereDate('weekend_sunday', $sunday->toDateString())
                                ->delete();

                            continue;
                        }

                        if (! in_array($code, ['H', 'A'], true)) {
                            throw ValidationException::withMessages([
                                'changes' => 'Status kehadiran Non-Muslim hanya menerima kode H (Hadir) atau A (Alfa).',
                            ]);
                        }

                        $record = NonMuslimWorshipAttendance::query()
                            ->where('mahasiswa_id', $studentId)
                            ->whereDate('weekend_sunday', $sunday->toDateString())
                            ->lockForUpdate()
                            ->first();

                        if ($record === null) {
                            NonMuslimWorshipAttendance::create([
                                'mahasiswa_id' => $studentId,
                                'gedung_id' => $gedung->id,
                                'weekend_saturday' => $saturday->toDateString(),
                                'weekend_sunday' => $sunday->toDateString(),
                                'worship_date' => $sunday->toDateString(),
                                'ringkasan_ibadah' => 'Diedit melalui Kelola Rekap Bulanan',
                                'submitted_at' => now(),
                                'is_present' => $code === 'H',
                                'correction_reason' => 'Diedit melalui Kelola Rekap Bulanan',
                                'corrected_by' => $user->id,
                                'corrected_at' => now(),
                            ]);
                        } else {
                            $record->update([
                                'is_present' => $code === 'H',
                                'correction_reason' => 'Diedit melalui Kelola Rekap Bulanan',
                                'corrected_by' => $user->id,
                                'corrected_at' => now(),
                            ]);
                        }
                    }
                }

                foreach ($statusOverrides as $override) {
                    $studentId = (string) $override['mahasiswa_id'];
                    $statusKey = trim((string) ($override['status_key'] ?? ''));

                    if ($statusKey === '') {
                        AttendanceMonthlyStatusOverride::query()
                            ->where('gedung_id', $gedung->id)
                            ->where('mahasiswa_id', $studentId)
                            ->where('month', $month)
                            ->where('mode', $mode)
                            ->delete();

                        continue;
                    }

                    AttendanceMonthlyStatusOverride::updateOrCreate(
                        [
                            'gedung_id' => $gedung->id,
                            'mahasiswa_id' => $studentId,
                            'month' => $month,
                            'mode' => $mode,
                        ],
                        [
                            'status_key' => $statusKey,
                            'updated_by' => $user->id,
                        ],
                    );
                }

                AuditLog::create([
                    'user_id' => $user->id,
                    'event' => 'attendance.recap.spreadsheet_saved',
                    'auditable_type' => Gedung::class,
                    'auditable_id' => $gedung->id,
                    'old_values' => [],
                    'new_values' => [
                        'mode' => $mode,
                        'month' => $month,
                        'changes_count' => count($changes),
                        'status_overrides_count' => count($statusOverrides),
                    ],
                    'ip_address' => $request->ip(),
                ]);
            });

            return response()
                ->json([
                    'saved' => count($changes) + count($statusOverrides),
                    'recap' => $recapService->buildingRecap($gedung, $month),
                ])
                ->header('Cache-Control', 'private, no-store');
        } catch (HttpExceptionInterface|ValidationException $exception) {
            throw $exception;
        } catch (\Throwable $exception) {
            report($exception);

            return response()
                ->json(['message' => 'Terjadi kendala saat menyimpan perubahan rekap absensi. Silakan muat ulang halaman dan coba lagi.'], 422)
                ->header('Cache-Control', 'private, no-store');
        }
    }

    public function updateReligion(Request $request, MahasiswaProfil $student): RedirectResponse
    {
        $user = $request->user();
        $isAdmin = $user->can('mahasiswa.update') || $user->hasRole('superadmin');
        $isFacilitator = $user->hasRole('fasilitator') && ($user->can('kegiatan.manage') || $user->can('attendance.session.manage'));
        abort_unless($isAdmin || $isFacilitator, 403);

        if ($isFacilitator && ! $isAdmin) {
            $activePlacement = $student->penempatanKamar()
                ->with('kamar.lantai')
                ->where('status', 'aktif')
                ->first();
            $gedungId = $activePlacement?->kamar?->lantai?->gedung_id;
            abort_unless($gedungId !== null && ResidenceBuildingAccess::allows($user, $gedungId), 403);
        }

        $validated = $request->validate([
            'agama' => ['required', Rule::in(array_keys(MahasiswaProfil::RELIGIONS))],
        ]);

        $oldAgama = $student->agama;
        $student->update(['agama' => $validated['agama']]);

        AuditLog::create([
            'user_id' => $user->id,
            'event' => 'student.religion.updated',
            'auditable_type' => MahasiswaProfil::class,
            'auditable_id' => $student->id,
            'old_values' => ['agama' => $oldAgama],
            'new_values' => ['agama' => $validated['agama']],
            'ip_address' => $request->ip(),
        ]);

        return back()->with('toast', [
            'type' => 'success',
            'message' => 'Data agama mahasiswa binaan berhasil diperbarui.',
        ]);
    }

    private function resolveBuildingForStaff(Request $request): ?Gedung
    {
        $user = $request->user();
        $requestedId = is_string($request->query('gedung_id')) && trim($request->query('gedung_id')) !== ''
            ? trim($request->query('gedung_id'))
            : null;

        if ($user->hasRole('fasilitator') && ! $user->hasRole('superadmin')) {
            $allowedIds = ResidenceBuildingAccess::ids($user);
            if ($allowedIds === []) {
                return null;
            }
            if ($requestedId !== null) {
                if (! in_array($requestedId, $allowedIds, true)) {
                    abort(403);
                }

                return Gedung::find($requestedId);
            }

            return Gedung::whereIn('id', $allowedIds)->orderBy('nama_gedung')->first();
        }

        if ($requestedId !== null) {
            return Gedung::findOrFail($requestedId);
        }

        return Gedung::orderBy('nama_gedung')->first();
    }
}
