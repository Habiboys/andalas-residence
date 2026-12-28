<?php

namespace App\Actions\Attendance;

use App\Models\AttendanceSession;
use App\Models\Kegiatan;
use App\Models\User;
use App\Services\AttendanceRoster;
use Carbon\CarbonInterface;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class OpenAttendanceSession
{
    /** @return array{session: AttendanceSession, token: string} */
    public function handle(
        Kegiatan $activity,
        User $facilitator,
        CarbonInterface $expiresAt,
        float $latitude,
        float $longitude,
        int $radiusMeters,
        int $maximumAccuracyMeters,
        float $accuracyMeters = 0,
        bool $manualLocation = false,
    ): array {
        $now = now();
        if ($activity->attendanceSession()->exists()) {
            throw ValidationException::withMessages(['kegiatan' => 'Satu kegiatan hanya memiliki satu QR. Buat kegiatan baru.']);
        }

        if ($expiresAt->lte($now)) {
            throw ValidationException::withMessages(['expires_at' => 'Batas waktu QR harus setelah waktu sekarang.']);
        }

        if ($now->lt($activity->tanggal_mulai) || $now->gt($activity->tanggal_selesai) || $expiresAt->gt($activity->tanggal_selesai)) {
            throw ValidationException::withMessages(['expires_at' => 'QR hanya dapat dibuka selama kegiatan berlangsung dan tidak boleh melewati akhir kegiatan.']);
        }

        if ($latitude < -90 || $latitude > 90 || $longitude < -180 || $longitude > 180) {
            throw new \InvalidArgumentException('Invalid anchor coordinates.');
        }

        if ($radiusMeters < 1 || $maximumAccuracyMeters < 1) {
            throw new \InvalidArgumentException('Radius and accuracy must be positive.');
        }

        if (! $manualLocation && (! is_finite($accuracyMeters) || $accuracyMeters < 0 || $accuracyMeters > $maximumAccuracyMeters)) {
            throw ValidationException::withMessages(['accuracy_meters' => 'Lokasi fasilitator belum cukup akurat. Ambil ulang lokasi.']);
        }

        $token = Str::random(64);
        $session = AttendanceSession::create([
            'kegiatan_id' => $activity->id,
            'facilitator_id' => $facilitator->id,
            'qr_token_hash' => hash('sha256', $token),
            'qr_token' => $token,
            'opens_at' => $now,
            'expires_at' => $expiresAt,
            'facilitator_latitude' => $latitude,
            'facilitator_longitude' => $longitude,
            'facilitator_accuracy_meters' => $manualLocation ? 0 : $accuracyMeters,
            'facilitator_located_at' => $now,
            'anchor_latitude' => $latitude,
            'anchor_longitude' => $longitude,
            'radius_meters' => $radiusMeters,
            'maximum_accuracy_meters' => $maximumAccuracyMeters,
            'manual_location' => $manualLocation,
        ]);

        app(AttendanceRoster::class)->capture($session);

        return ['session' => $session, 'token' => $token];
    }

    /**
     * Initialize a closed historical attendance session so facilitators can manage
     * attendance retroactively via Kelola Rekap (e.g. after server downtime).
     *
     * @return array{session: AttendanceSession, token: string}
     */
    public function handlePast(
        Kegiatan $activity,
        User $facilitator,
        CarbonInterface $opensAt,
        CarbonInterface $expiresAt,
        float $latitude = -0.9145,
        float $longitude = 100.46,
        int $radiusMeters = 50,
        int $maximumAccuracyMeters = 100,
    ): array {
        if ($activity->attendanceSession()->exists()) {
            throw ValidationException::withMessages(['kegiatan' => 'Satu kegiatan hanya memiliki satu sesi absensi.']);
        }

        if ($expiresAt->gt(now())) {
            throw ValidationException::withMessages(['past_date' => 'Waktu sesi kegiatan lampau tidak boleh berada di masa depan.']);
        }

        $token = Str::random(64);
        $session = AttendanceSession::create([
            'kegiatan_id' => $activity->id,
            'facilitator_id' => $facilitator->id,
            'qr_token_hash' => hash('sha256', $token),
            'qr_token' => $token,
            'opens_at' => $opensAt,
            'expires_at' => $expiresAt,
            'closed_at' => $expiresAt,
            'facilitator_latitude' => $latitude,
            'facilitator_longitude' => $longitude,
            'facilitator_accuracy_meters' => 0,
            'facilitator_located_at' => $opensAt,
            'anchor_latitude' => $latitude,
            'anchor_longitude' => $longitude,
            'radius_meters' => max(10, $radiusMeters),
            'maximum_accuracy_meters' => max(50, $maximumAccuracyMeters),
            'manual_location' => true,
        ]);

        app(AttendanceRoster::class)->capture($session);

        return ['session' => $session, 'token' => $token];
    }
}
