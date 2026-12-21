<?php

namespace App\Http\Controllers;

use App\Models\ActivityAttendance;
use App\Models\AttendanceParticipant;
use App\Models\AttendanceSession;
use App\Models\AuditLog;
use App\Models\Gedung;
use App\Models\JenisKegiatan;
use App\Models\Kegiatan;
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
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AttendanceRecapController extends Controller
{
    public function show(
        Request $request,
        MonthlyAttendanceRecapService $recapService,
        AttendanceEligibility $eligibility,
    ): JsonResponse {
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
            'changes' => ['required', 'array', 'min:1', 'max:500'],
            'changes.*.mahasiswa_id' => ['required', 'uuid', 'exists:mahasiswa_profil,id'],
            'changes.*.date' => ['required', 'date_format:Y-m-d'],
            'changes.*.code' => ['nullable', 'in:H,A,S,P,I,'],
        ]);

        $gedung = Gedung::findOrFail($validated['gedung_id']);
        if ($user->hasRole('fasilitator') && ! $user->hasRole('superadmin')) {
            abort_unless(ResidenceBuildingAccess::allows($user, $gedung->id), 403);
        }

        $tz = $weekendWindow->timezone();
        $month = (string) $validated['month'];
        $mode = (string) $validated['mode'];

        /** @var list<array{mahasiswa_id: string, date: string, code: ?string}> $changes */
        $changes = $validated['changes'];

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

        $codeToStatus = [
            'H' => 'hadir',
            'A' => 'alfa',
            'S' => 'sakit',
            'P' => 'pulkam',
            'I' => 'izin',
        ];

        $placementsByStudent = PenempatanKamar::with('kamar.lantai')
            ->where('status', 'aktif')
            ->whereIn('mahasiswa_id', array_values(array_unique(array_column($changes, 'mahasiswa_id'))))
            ->get()
            ->keyBy('mahasiswa_id');

        DB::transaction(function () use ($request, $user, $gedung, $mode, $changes, $tz, $codeToStatus, $placementsByStudent): void {
            if ($mode === 'muslim') {
                $byDate = collect($changes)->groupBy('date');
                $defaultJenisId = JenisKegiatan::query()
                    ->where('slug', 'shalat_subuh')
                    ->orWhere('nama', 'like', '%Subuh%')
                    ->value('id');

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

                    $needsSession = $dayChanges->contains(
                        fn (array $item): bool => strtoupper(trim((string) ($item['code'] ?? ''))) !== '',
                    );

                    if ($sessions->isEmpty() && $needsSession) {
                        $opensLocal = Carbon::parse($date.' 05:00:00', $tz);
                        $expiresLocal = Carbon::parse($date.' 05:30:00', $tz);
                        $kegiatan = Kegiatan::create([
                            'judul' => 'Shalat Subuh (Rekap Spreadsheet)',
                            'lokasi' => $gedung->nama_gedung,
                            'deskripsi' => 'Dicatat melalui editor spreadsheet rekap absensi bulanan.',
                            'tanggal_mulai' => $opensLocal,
                            'tanggal_selesai' => $expiresLocal,
                            'dibuat_oleh' => $user->id,
                            'gedung_id' => $gedung->id,
                            'jenis_kegiatan_id' => $defaultJenisId,
                        ]);
                        $rawToken = Str::random(48);
                        $session = AttendanceSession::create([
                            'kegiatan_id' => $kegiatan->id,
                            'facilitator_id' => $user->id,
                            'qr_token' => $rawToken,
                            'qr_token_hash' => hash('sha256', $rawToken),
                            'opens_at' => $opensLocal->copy()->utc(),
                            'expires_at' => $expiresLocal->copy()->utc(),
                            'closed_at' => now(),
                            'anchor_latitude' => 0.0,
                            'anchor_longitude' => 0.0,
                            'radius_meters' => 100,
                            'maximum_accuracy_meters' => 100,
                            'manual_location' => true,
                        ]);
                        $session->setRelation('kegiatan', $kegiatan);
                        $sessions = collect([$session]);
                    }

                    foreach ($dayChanges as $change) {
                        $studentId = (string) $change['mahasiswa_id'];
                        $code = strtoupper(trim((string) ($change['code'] ?? '')));

                        if ($code === '') {
                            $sessionIds = $sessions->pluck('id');
                            if ($sessionIds->isNotEmpty()) {
                                ActivityAttendance::query()
                                    ->whereIn('attendance_session_id', $sessionIds)
                                    ->where('mahasiswa_id', $studentId)
                                    ->delete();
                                AttendanceParticipant::query()
                                    ->whereIn('attendance_session_id', $sessionIds)
                                    ->where('mahasiswa_id', $studentId)
                                    ->delete();
                            }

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
                                'correction_reason' => 'Diedit melalui Spreadsheet Rekap Bulanan',
                                'corrected_by' => $user->id,
                                'corrected_at' => now(),
                            ]);
                            $record->attended_at ??= $session->opens_at;
                            $record->save();
                        }
                    }

                    foreach ($sessions as $session) {
                        if ($session->kegiatan?->judul === 'Shalat Subuh (Rekap Spreadsheet)'
                            && $session->participants()->count() === 0) {
                            $session->kegiatan->delete();
                        }
                    }
                }
            } else {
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
                            'ringkasan_ibadah' => 'Diedit melalui Spreadsheet Rekap Bulanan',
                            'submitted_at' => now(),
                            'is_present' => $code === 'H',
                            'correction_reason' => 'Diedit melalui Spreadsheet Rekap Bulanan',
                            'corrected_by' => $user->id,
                            'corrected_at' => now(),
                        ]);
                    } else {
                        $record->update([
                            'is_present' => $code === 'H',
                            'correction_reason' => 'Diedit melalui Spreadsheet Rekap Bulanan',
                            'corrected_by' => $user->id,
                            'corrected_at' => now(),
                        ]);
                    }
                }
            }

            AuditLog::create([
                'user_id' => $user->id,
                'event' => 'attendance.recap.spreadsheet_saved',
                'auditable_type' => Gedung::class,
                'auditable_id' => $gedung->id,
                'old_values' => [],
                'new_values' => [
                    'mode' => $mode,
                    'changes_count' => count($changes),
                ],
                'ip_address' => $request->ip(),
            ]);
        });

        return response()
            ->json([
                'saved' => count($changes),
                'recap' => $recapService->buildingRecap($gedung, $month),
            ])
            ->header('Cache-Control', 'private, no-store');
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
