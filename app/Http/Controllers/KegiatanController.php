<?php

namespace App\Http\Controllers;

use App\Actions\Attendance\OpenAttendanceSession;
use App\Models\JenisKegiatan;
use App\Models\Kegiatan;
use App\Services\ResidenceBuildingAccess;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class KegiatanController extends Controller
{
    public function store(Request $request, OpenAttendanceSession $open): RedirectResponse
    {
        $this->authorizePermission($request, 'kegiatan.manage');
        $isPastActivity = $request->boolean('is_past_activity');
        $isManualLocation = $request->boolean('is_manual_location');
        $data = $request->validate([
            'jenis_kegiatan_id' => 'required|uuid|exists:jenis_kegiatan,id',
            'judul' => 'nullable|string|max:200',
            'lokasi' => 'nullable|string|max:255',
            'deskripsi' => 'nullable|string|max:5000',
            'gedung_id' => 'nullable|uuid|exists:gedung,id',
            'is_past_activity' => 'nullable|boolean',
            'past_date' => $isPastActivity
                ? 'required|date_format:Y-m-d'
                : 'nullable|date_format:Y-m-d',
            'duration_minutes' => $isPastActivity
                ? 'nullable|integer|between:1,1440'
                : 'required|integer|between:1,1440',
            'radius_meters' => $isPastActivity
                ? 'nullable|integer|between:10,1000'
                : 'required|integer|between:10,1000',
            'maximum_accuracy_meters' => 'nullable|integer|between:1,1000',
            'latitude' => $isPastActivity
                ? 'nullable|numeric|between:-90,90'
                : 'required|numeric|between:-90,90',
            'longitude' => $isPastActivity
                ? 'nullable|numeric|between:-180,180'
                : 'required|numeric|between:-180,180',
            'accuracy_meters' => ($isPastActivity || $isManualLocation)
                ? 'nullable|numeric|min:0|max:10000'
                : 'required|numeric|min:0|lte:radius_meters',
            'is_manual_location' => 'nullable|boolean',
        ], [
            'past_date.required' => 'Tanggal kegiatan lampau wajib diisi.',
            'past_date.date_format' => 'Format tanggal kegiatan lampau tidak valid.',
        ]);

        $buildingId = $data['gedung_id'] ?? null;
        if ($request->user()->hasRole('fasilitator')) {
            $assigned = ResidenceBuildingAccess::ids($request->user());
            if (count($assigned) !== 1) {
                throw ValidationException::withMessages(['gedung_id' => 'Admin harus menetapkan satu gedung penugasan Anda terlebih dahulu.']);
            }
            abort_if($buildingId !== null && $buildingId !== $assigned[0], 403);
            $buildingId = $assigned[0];
        }
        if (! $buildingId) {
            throw ValidationException::withMessages(['gedung_id' => 'Pilih gedung kegiatan.']);
        }
        $type = JenisKegiatan::findOrFail($data['jenis_kegiatan_id']);
        if ($type->is_other && blank($data['judul'] ?? null)) {
            throw ValidationException::withMessages(['judul' => 'Isi nama kegiatan untuk jenis Lainnya.']);
        }

        $redirectRoute = match (true) {
            $request->user()->hasRole('fasilitator') => 'fasilitator.jadwal-kegiatan',
            $request->user()->hasRole('admin_layanan') => 'admin_layanan.jadwal-kegiatan',
            default => 'admin.jadwal-kegiatan',
        };

        if ($isPastActivity) {
            $tz = (string) config('residence.timezone', 'Asia/Jakarta');
            $pastDate = (string) $data['past_date'];
            $todayLocal = now($tz)->toDateString();
            if ($pastDate > $todayLocal) {
                throw ValidationException::withMessages([
                    'past_date' => 'Tanggal kegiatan lampau tidak boleh melebihi hari ini.',
                ]);
            }

            $duration = (int) ($data['duration_minutes'] ?? 30);
            $dayStartUtc = Carbon::parse($pastDate.' 00:00:00', $tz)->utc();
            $start = Carbon::parse($pastDate.' 05:00:00', $tz)->utc();
            $end = $start->copy()->addMinutes($duration);
            if ($end->isFuture()) {
                $end = now()->subSecond();
                $start = $end->copy()->subMinutes(min($duration, 30));
                if ($start->lt($dayStartUtc)) {
                    $start = $dayStartUtc;
                }
                if ($end->lte($start)) {
                    $end = $start->copy()->addSecond();
                }
            }

            DB::transaction(function () use ($request, $data, $type, $buildingId, $open, $start, $end): void {
                $activity = Kegiatan::create([
                    'judul' => $type->is_other ? trim((string) $data['judul']) : $type->nama,
                    'lokasi' => filled($data['lokasi'] ?? null) ? trim((string) $data['lokasi']) : null,
                    'deskripsi' => $data['deskripsi'] ?? null,
                    'jenis_kegiatan_id' => $type->id,
                    'gedung_id' => $buildingId,
                    'dibuat_oleh' => $request->user()->id,
                    'tanggal_mulai' => $start,
                    'tanggal_selesai' => $end,
                ]);

                $radius = (int) ($data['radius_meters'] ?? 50);
                $maxAccuracy = (int) ($data['maximum_accuracy_meters'] ?? max($radius, 100));

                $open->handlePast(
                    $activity,
                    $request->user(),
                    $start,
                    $end,
                    (float) ($data['latitude'] ?? -0.9145),
                    (float) ($data['longitude'] ?? 100.46),
                    $radius,
                    $maxAccuracy,
                );
            });

            $formattedDate = Carbon::parse($pastDate, $tz)->translatedFormat('d M Y');

            return redirect()
                ->route($redirectRoute)
                ->with('toast', [
                    'type' => 'success',
                    'message' => "Kegiatan lampau tanggal {$formattedDate} berhasil diinisiasi. Kelola kehadirannya melalui tab Rekap Bulanan → Kelola Rekap.",
                ]);
        }

        $session = DB::transaction(function () use ($request, $data, $type, $buildingId, $open, $isManualLocation) {
            $start = now();
            $activity = Kegiatan::create([
                'judul' => $type->is_other ? trim((string) $data['judul']) : $type->nama,
                'lokasi' => filled($data['lokasi'] ?? null) ? trim((string) $data['lokasi']) : null,
                'deskripsi' => $data['deskripsi'] ?? null,
                'jenis_kegiatan_id' => $type->id,
                'gedung_id' => $buildingId,
                'dibuat_oleh' => $request->user()->id,
                'tanggal_mulai' => $start,
                'tanggal_selesai' => $start->copy()->addMinutes((int) $data['duration_minutes']),
            ]);

            $radius = (int) $data['radius_meters'];
            $maxAccuracy = (int) ($data['maximum_accuracy_meters'] ?? max($radius, 100));

            return $open->handle(
                $activity,
                $request->user(),
                $activity->tanggal_selesai,
                (float) $data['latitude'],
                (float) $data['longitude'],
                $radius,
                $maxAccuracy,
                $isManualLocation ? 0.0 : (float) ($data['accuracy_meters'] ?? 0),
                $isManualLocation,
            )['session'];
        });

        return redirect()
            ->route($redirectRoute)
            ->with('activity_session_id', $session->id)
            ->with('toast', ['type' => 'success', 'message' => 'Kegiatan dan QR berhasil dibuat.']);
    }

    public function update(Request $request, Kegiatan $kegiatan): RedirectResponse
    {
        $this->authorizePermission($request, 'kegiatan.manage');
        abort_if($request->user()->hasRole('fasilitator') && ! $kegiatan->allowsFacilitator($request->user()), 403);
        $data = $request->validate([
            'deskripsi' => 'nullable|string|max:5000',
            'judul' => 'prohibited', 'gedung_id' => 'prohibited',
            'tanggal_mulai' => 'prohibited', 'tanggal_selesai' => 'prohibited', 'lokasi' => 'prohibited',
        ]);
        $kegiatan->update($data);

        return back()->with('toast', ['type' => 'success', 'message' => 'Catatan kegiatan diperbarui.']);
    }

    public function destroy(Request $request, Kegiatan $kegiatan): RedirectResponse
    {
        $this->authorizePermission($request, 'kegiatan.manage');
        abort_if($request->user()->hasRole('fasilitator') && ! $kegiatan->allowsFacilitator($request->user()), 403);
        if ($kegiatan->attendanceSession()->exists()) {
            throw ValidationException::withMessages(['kegiatan' => 'Kegiatan dengan QR disimpan sebagai riwayat. Tutup sesi untuk mengakhirinya.']);
        }
        $kegiatan->delete();

        return back()->with('toast', ['type' => 'success', 'message' => 'Kegiatan lama tanpa QR dihapus.']);
    }
}
