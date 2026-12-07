<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\MahasiswaProfil;
use App\Models\NonMuslimWorshipAttendance;
use App\Services\AttendanceEligibility;
use App\Services\NonMuslimWeekendWindow;
use App\Services\ResidenceBuildingAccess;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class NonMuslimAttendanceController extends Controller
{
    public function store(
        Request $request,
        AttendanceEligibility $eligibility,
        NonMuslimWeekendWindow $weekendWindow,
    ): RedirectResponse {
        $this->authorizePermission($request, 'absensi.scan');
        $student = $request->user()->mahasiswaProfil;
        abort_unless($student !== null, 403);

        if (! $eligibility->isEligible($student, now())) {
            throw ValidationException::withMessages([
                'selfie' => 'Absensi hanya tersedia bagi mahasiswa binaan aktif (mahasiswa baru lokal).',
            ]);
        }

        if (! $student->isNonMuslim()) {
            throw ValidationException::withMessages([
                'selfie' => 'Absensi ibadah akhir pekan khusus mahasiswa binaan Non-Muslim. Mahasiswa Muslim menggunakan scan QR kegiatan.',
            ]);
        }

        $activeWeekend = $weekendWindow->activeWeekend();
        if ($activeWeekend === null) {
            throw ValidationException::withMessages([
                'selfie' => 'Absensi ibadah Non-Muslim hanya dibuka otomatis setiap hari Sabtu dan Minggu (WIB).',
            ]);
        }

        $validated = $request->validate([
            'selfie' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
            'ringkasan_ibadah' => ['required', 'string', 'min:10', 'max:3000'],
            'worship_time' => ['nullable', 'string', 'max:20'],
        ]);

        $localNow = $weekendWindow->nowLocal();
        $saturdayStr = $activeWeekend['saturday']->toDateString();
        $sundayStr = $activeWeekend['sunday']->toDateString();

        DB::transaction(function () use ($request, $student, $validated, $localNow, $saturdayStr, $sundayStr): void {
            $lockedStudent = MahasiswaProfil::query()->lockForUpdate()->findOrFail($student->id);
            $placement = $lockedStudent->penempatanKamar()
                ->with('kamar.lantai')
                ->where('status', 'aktif')
                ->latest('tanggal_mulai')
                ->first();

            if ($placement === null || $placement->kamar?->lantai?->gedung_id === null) {
                throw ValidationException::withMessages([
                    'selfie' => 'Penempatan kamar aktif tidak ditemukan.',
                ]);
            }

            $alreadySubmitted = NonMuslimWorshipAttendance::query()
                ->where('mahasiswa_id', $lockedStudent->id)
                ->whereDate('weekend_sunday', $sundayStr)
                ->exists();

            if ($alreadySubmitted) {
                throw ValidationException::withMessages([
                    'selfie' => 'Anda sudah mengirimkan absensi ibadah untuk akhir pekan ini.',
                ]);
            }

            $path = $request->file('selfie')->store('absensi/non-muslim', 'local');

            NonMuslimWorshipAttendance::create([
                'mahasiswa_id' => $lockedStudent->id,
                'gedung_id' => $placement->kamar->lantai->gedung_id,
                'weekend_saturday' => $saturdayStr,
                'weekend_sunday' => $sundayStr,
                'worship_date' => $localNow->toDateString(),
                'worship_time' => filled($validated['worship_time'] ?? null) ? trim((string) $validated['worship_time']) : $localNow->format('H:i'),
                'selfie_path' => $path,
                'ringkasan_ibadah' => trim($validated['ringkasan_ibadah']),
                'submitted_at' => now(),
                'is_present' => true,
            ]);
        });

        return back()->with('toast', [
            'type' => 'success',
            'message' => 'Absensi ibadah akhir pekan berhasil dikirim dan tercatat hadir.',
        ]);
    }

    public function selfie(Request $request, NonMuslimWorshipAttendance $attendance): StreamedResponse
    {
        $user = $request->user();
        $isOwner = $user->mahasiswaProfil?->id === $attendance->mahasiswa_id;
        $isAdmin = $user->hasAnyRole(['superadmin', 'staff_admin', 'admin_layanan', 'pimpinan']);
        $isBuildingFacilitator = $user->hasRole('fasilitator')
            && ResidenceBuildingAccess::allows($user, $attendance->gedung_id);

        abort_unless($isOwner || $isAdmin || $isBuildingFacilitator, 403);
        abort_unless($attendance->selfie_path && Storage::disk('local')->exists($attendance->selfie_path), 404);

        return Storage::disk('local')->response($attendance->selfie_path);
    }

    public function correct(Request $request, NonMuslimWeekendWindow $weekendWindow): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->can('kegiatan.manage') || $user->can('attendance.session.manage'), 403);

        $validated = $request->validate([
            'mahasiswa_id' => ['required', 'uuid', 'exists:mahasiswa_profil,id'],
            'weekend_sunday' => ['required', 'date'],
            'is_present' => ['required', 'boolean'],
            'reason' => ['required', 'string', 'min:5', 'max:2000'],
        ]);

        $tz = $weekendWindow->timezone();
        $sunday = Carbon::parse($validated['weekend_sunday'], $tz)->startOfDay();
        if (! $sunday->isSunday()) {
            throw ValidationException::withMessages([
                'weekend_sunday' => 'Tanggal akhir pekan tidak valid (harus hari Minggu).',
            ]);
        }
        $saturday = $sunday->copy()->subDay();

        $student = MahasiswaProfil::with('penempatanKamar.kamar.lantai')
            ->whereKey((string) $validated['mahasiswa_id'])
            ->firstOrFail();
        $existing = NonMuslimWorshipAttendance::query()
            ->where('mahasiswa_id', $student->id)
            ->whereDate('weekend_sunday', $sunday->toDateString())
            ->first();

        $activePlacement = $student->penempatanKamar->firstWhere('status', 'aktif');
        $gedungId = $existing !== null
            ? $existing->gedung_id
            : ($activePlacement !== null ? $activePlacement->kamar->lantai->gedung_id : null);
        abort_unless($gedungId !== null, 422);

        if ($user->hasRole('fasilitator') && ! $user->hasRole('superadmin')) {
            abort_unless(ResidenceBuildingAccess::allows($user, $gedungId), 403);
        }

        if (! $student->isNonMuslim() && $existing === null) {
            throw ValidationException::withMessages([
                'mahasiswa_id' => 'Koreksi ini hanya untuk mahasiswa binaan Non-Muslim.',
            ]);
        }

        DB::transaction(function () use ($request, $user, $student, $gedungId, $saturday, $sunday, $validated): void {
            $record = NonMuslimWorshipAttendance::query()
                ->where('mahasiswa_id', $student->id)
                ->whereDate('weekend_sunday', $sunday->toDateString())
                ->lockForUpdate()
                ->first();

            $old = $record?->toArray() ?? [];

            if ($record === null) {
                $record = NonMuslimWorshipAttendance::create([
                    'mahasiswa_id' => $student->id,
                    'gedung_id' => $gedungId,
                    'weekend_saturday' => $saturday->toDateString(),
                    'weekend_sunday' => $sunday->toDateString(),
                    'worship_date' => $sunday->toDateString(),
                    'ringkasan_ibadah' => 'Koreksi manual fasilitator',
                    'submitted_at' => now(),
                    'is_present' => (bool) $validated['is_present'],
                    'correction_reason' => trim($validated['reason']),
                    'corrected_by' => $user->id,
                    'corrected_at' => now(),
                ]);
            } else {
                $record->update([
                    'is_present' => (bool) $validated['is_present'],
                    'correction_reason' => trim($validated['reason']),
                    'corrected_by' => $user->id,
                    'corrected_at' => now(),
                ]);
            }

            AuditLog::create([
                'user_id' => $user->id,
                'event' => 'attendance.non_muslim.corrected',
                'auditable_type' => NonMuslimWorshipAttendance::class,
                'auditable_id' => $record->id,
                'old_values' => $old,
                'new_values' => $record->toArray(),
                'ip_address' => $request->ip(),
            ]);
        });

        return back()->with('toast', [
            'type' => 'success',
            'message' => 'Koreksi absensi ibadah Non-Muslim berhasil disimpan.',
        ]);
    }
}
