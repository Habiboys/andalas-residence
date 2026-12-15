<?php

namespace App\Http\Controllers;

use App\Actions\Attendance\CloseAttendanceSession;
use App\Actions\Attendance\RecordAttendanceAttempt;
use App\Enums\AttendanceRejectionReason;
use App\Models\ActivityAttendance;
use App\Models\AttendanceSession;
use App\Models\AuditLog;
use App\Models\MahasiswaProfil;
use App\Services\AttendanceStatusResolver;
use Endroid\QrCode\Builder\Builder;
use Endroid\QrCode\Writer\SvgWriter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AbsensiController extends Controller
{
    private function authorizeSession(Request $request, AttendanceSession $session): void
    {
        abort_unless($request->user()->can('kegiatan.manage') || $request->user()->can('attendance.session.manage'), 403);
        abort_if($request->user()->hasRole('fasilitator') && ! $session->kegiatan->allowsFacilitator($request->user()), 403);
    }

    public function show(Request $request, AttendanceSession $session): JsonResponse
    {
        $this->authorizeSession($request, $session);
        $session->load(['kegiatan.gedung', 'facilitator', 'participants.mahasiswa.user', 'attendances']);
        $active = ! $session->closed_at && now()->lt($session->expires_at);
        $qr = $active && $session->qr_token && $session->facilitator_id === $request->user()->id
            ? (new Builder(writer: new SvgWriter, data: route('mahasiswa.absensi', ['session_id' => $session->id, 'token' => $session->qr_token]), size: 320, margin: 12))->build()->getDataUri()
            : null;

        return response()->json([
            'id' => $session->id,
            'activity' => $session->kegiatan->judul,
            'lokasi' => $session->kegiatan->lokasi,
            'building' => $session->kegiatan->gedung?->nama_gedung ?? 'Arsip kegiatan lama',
            'facilitator' => $session->facilitator->nama,
            'is_owner' => $session->facilitator_id === $request->user()->id,
            'manual_location' => (bool) $session->manual_location,
            'active' => $active,
            'opens_at' => $session->opens_at,
            'expires_at' => $session->expires_at,
            'server_now' => now()->toIso8601String(),
            'latitude' => $session->anchor_latitude,
            'longitude' => $session->anchor_longitude,
            'radius_meters' => $session->radius_meters,
            'qr_code' => $qr,
            'participants' => app(AttendanceStatusResolver::class)->forSession($session),
        ])->header('Cache-Control', 'private, no-store');
    }

    public function correct(Request $request, AttendanceSession $session, MahasiswaProfil $student): RedirectResponse
    {
        $this->authorizeSession($request, $session);
        abort_unless($session->participants()->where('mahasiswa_id', $student->id)->exists(), 404);
        $data = $request->validate([
            'status' => ['required_without:is_present', 'nullable', 'in:hadir,alfa,izin,sakit,pulkam'],
            'is_present' => ['required_without:status', 'nullable', 'boolean'],
            'reason' => ['nullable', 'string', 'max:2000'],
        ]);
        $status = (string) ($data['status'] ?? ((bool) ($data['is_present'] ?? false) ? 'hadir' : 'alfa'));
        $isPresent = $status === 'hadir';
        $reason = filled($data['reason'] ?? null) ? trim((string) $data['reason']) : null;

        DB::transaction(function () use ($request, $session, $student, $status, $isPresent, $reason): void {
            AttendanceSession::whereKey($session->id)->lockForUpdate()->firstOrFail();
            $record = ActivityAttendance::firstOrNew(['attendance_session_id' => $session->id, 'mahasiswa_id' => $student->id]);
            $old = $record->toArray();
            $record->fill([
                'is_present' => $isPresent,
                'attendance_status' => $status,
                'correction_reason' => $reason,
                'corrected_by' => $request->user()->id,
                'corrected_at' => now(),
            ]);
            $record->attended_at ??= now();
            $record->save();
            AuditLog::create([
                'user_id' => $request->user()->id,
                'event' => 'attendance.corrected',
                'auditable_type' => ActivityAttendance::class,
                'auditable_id' => $record->id,
                'old_values' => $old,
                'new_values' => $record->toArray(),
                'ip_address' => $request->ip(),
            ]);
        });

        return back()->with('toast', ['type' => 'success', 'message' => 'Status kehadiran berhasil diperbarui.']);
    }

    public function updateLocation(Request $request, AttendanceSession $session): RedirectResponse|JsonResponse
    {
        $this->authorizeSession($request, $session);
        abort_unless($session->facilitator_id === $request->user()->id, 403);
        $validated = $request->validate([
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
            'accuracy_meters' => ['required', 'numeric', 'min:0'],
        ]);
        abort_if($session->closed_at || now()->gte($session->expires_at), 422);
        $session->update([
            'facilitator_latitude' => $validated['latitude'], 'facilitator_longitude' => $validated['longitude'],
            'facilitator_accuracy_meters' => $validated['accuracy_meters'], 'facilitator_located_at' => now(),
        ]);

        return $request->expectsJson() ? response()->json(['updated' => true]) : back();
    }

    public function closeSession(Request $request, AttendanceSession $session, CloseAttendanceSession $close): RedirectResponse
    {
        $this->authorizeSession($request, $session);
        $close->handle($session);

        return back()->with('toast', ['type' => 'success', 'message' => 'Sesi absensi ditutup.']);
    }

    public function recordActivity(Request $request, AttendanceSession $session, RecordAttendanceAttempt $record): RedirectResponse
    {
        $this->authorizePermission($request, 'absensi.scan');
        $validated = $request->validate([
            'token' => ['required', 'string'], 'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'], 'accuracy_meters' => ['required', 'numeric', 'min:0'],
        ]);
        abort_unless($request->user()->mahasiswaProfil, 403);
        $attempt = $record->handle($session, $request->user()->mahasiswaProfil, $validated['token'], (float) $validated['latitude'], (float) $validated['longitude'], (float) $validated['accuracy_meters']);

        $session->loadMissing('kegiatan');
        $toastMessage = match ($attempt->rejection_reason) {
            null => 'Kehadiran berhasil dicatat.',
            AttendanceRejectionReason::TokenExpired, AttendanceRejectionReason::SessionNotOpen => 'Absensi Sudah Selesai.',
            AttendanceRejectionReason::OutsideRadius => 'Anda tidak berada dalam lokasi absensi.',
            AttendanceRejectionReason::LocationInaccurate => 'Lokasi kurang akurat. Aktifkan GPS presisi dan coba lagi.',
            AttendanceRejectionReason::TokenInvalid => 'QR tidak valid. Pindai QR terbaru dari fasilitator.',
            AttendanceRejectionReason::Duplicate => 'Kehadiran Anda sudah tercatat pada kegiatan ini.',
            AttendanceRejectionReason::WrongBuilding => 'Kegiatan ini khusus penghuni gedung lain.',
            AttendanceRejectionReason::FacilitatorUnavailable => 'Lokasi fasilitator belum tersedia di area kegiatan.',
            AttendanceRejectionReason::Ineligible => 'Absensi ini khusus mahasiswa binaan Muslim pada gedung terkait.',
        };

        $attemptPayload = [
            ...$attempt->toArray(),
            'rejection_reason' => $attempt->rejection_reason?->value,
            'radius_meters' => $session->radius_meters,
            'activity_title' => $session->kegiatan?->judul,
        ];

        return back()
            ->with('attendance_attempt', $attemptPayload)
            ->with('toast', ['type' => $attempt->rejection_reason ? 'error' : 'success', 'message' => $toastMessage]);
    }
}
