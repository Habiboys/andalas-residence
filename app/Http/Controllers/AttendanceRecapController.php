<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Gedung;
use App\Models\MahasiswaProfil;
use App\Services\AttendanceEligibility;
use App\Services\MonthlyAttendanceExcelExporter;
use App\Services\MonthlyAttendanceRecapService;
use App\Services\ResidenceBuildingAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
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
