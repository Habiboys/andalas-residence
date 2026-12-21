<?php

namespace App\Services;

use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

class PublicStaySchedule
{
    public const WORKDAY_START_HOUR = 8;

    public const WORKDAY_END_HOUR = 16;

    /**
     * Compute the earliest allowed check-in date (WIB) for public & summer course stays.
     *
     * Rules:
     * - Management operates Monday–Friday, 08:00–16:00 WIB.
     * - If submitted on a working day before 16:00 WIB, earliest check-in is the next working day (H+1 hari kerja).
     * - If submitted outside working hours (>= 16:00 WIB) or on a weekend (Sat/Sun), the request is processed on
     *   the next working day, so earliest check-in is the working day after that (H+1 hari kerja dari hari proses).
     */
    public static function earliestCheckInDate(?CarbonInterface $now = null): Carbon
    {
        $tz = (string) config('residence.timezone', 'Asia/Jakarta');
        $current = $now !== null
            ? Carbon::instance($now)->setTimezone($tz)
            : Carbon::now($tz);

        $isWorkday = $current->isWeekday();
        $withinWorkingCutoff = $isWorkday && $current->hour < self::WORKDAY_END_HOUR;

        if ($withinWorkingCutoff) {
            return $current->copy()->startOfDay()->nextWeekday();
        }

        // Outside working hours (>= 16:00) or on a weekend: processed on next weekday, check-in earliest on the weekday after that.
        return $current->copy()->startOfDay()->nextWeekday()->nextWeekday();
    }

    public static function workingHoursNote(): string
    {
        return sprintf(
            'Layanan penyiapan kamar & check-in berlangsung pada hari kerja Senin–Jumat pukul %02d.00–%02d.00 WIB. Tanggal masuk paling cepat adalah H+1 hari kerja.',
            self::WORKDAY_START_HOUR,
            self::WORKDAY_END_HOUR,
        );
    }

    /**
     * Validate that the requested check-in date meets the H+1 working day and working-day check-in rules.
     */
    public static function validateCheckInDate(string $startsAt, ?CarbonInterface $now = null, string $field = 'starts_at'): void
    {
        $tz = (string) config('residence.timezone', 'Asia/Jakarta');
        $earliest = self::earliestCheckInDate($now);
        $requested = Carbon::parse($startsAt, $tz)->startOfDay();

        if ($requested->isWeekend()) {
            throw ValidationException::withMessages([
                $field => 'Tanggal masuk hanya tersedia pada hari kerja (Senin–Jumat, 08.00–16.00 WIB). Silakan pilih tanggal masuk mulai '.$earliest->translatedFormat('d M Y').'.',
            ]);
        }

        if ($requested->lt($earliest)) {
            throw ValidationException::withMessages([
                $field => 'Reservasi Sewa Umum & Summer Course paling cepat untuk tanggal masuk H+1 hari kerja (mulai '.$earliest->translatedFormat('d M Y').', layanan Senin–Jumat 08.00–16.00 WIB).',
            ]);
        }
    }
}
