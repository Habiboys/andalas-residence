<?php

namespace App\Services;

use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

class NonMuslimWeekendWindow
{
    public function timezone(): string
    {
        return (string) config('residence.timezone', 'Asia/Jakarta');
    }

    public function nowLocal(?CarbonInterface $at = null): Carbon
    {
        $source = $at ?? now();

        return Carbon::parse($source->toIso8601String())->timezone($this->timezone());
    }

    public function isOpen(?CarbonInterface $at = null): bool
    {
        return true;
    }

    /**
     * Return the active weekly window (Monday–Sunday WIB, anchored on Sunday) so Non-Muslim
     * students can submit once on any day of the week.
     *
     * @return array{week_start: Carbon, saturday: Carbon, sunday: Carbon}
     */
    public function activeWeekend(?CarbonInterface $at = null): array
    {
        $local = $this->nowLocal($at)->startOfDay();
        $sunday = $local->isSunday()
            ? $local->copy()
            : $local->copy()->next(CarbonInterface::SUNDAY)->startOfDay();
        $saturday = $sunday->copy()->subDay()->startOfDay();
        $weekStart = $sunday->copy()->subDays(6)->startOfDay();

        return [
            'week_start' => $weekStart,
            'saturday' => $saturday,
            'sunday' => $sunday,
        ];
    }

    /**
     * Return the current/upcoming weekly window dates.
     *
     * @return array{week_start: Carbon, saturday: Carbon, sunday: Carbon}
     */
    public function nextWeekend(?CarbonInterface $at = null): array
    {
        return $this->activeWeekend($at);
    }

    /**
     * Describe the current weekly window status for UI rendering.
     *
     * @return array{
     *     is_open: bool,
     *     today_date: string,
     *     current_week_start: string,
     *     current_saturday: string,
     *     current_sunday: string,
     *     next_saturday: string,
     *     next_sunday: string
     * }
     */
    public function status(?CarbonInterface $at = null): array
    {
        $local = $this->nowLocal($at);
        $active = $this->activeWeekend($local);

        return [
            'is_open' => true,
            'today_date' => $local->toDateString(),
            'current_week_start' => $active['week_start']->toDateString(),
            'current_saturday' => $active['saturday']->toDateString(),
            'current_sunday' => $active['sunday']->toDateString(),
            'next_saturday' => $active['saturday']->toDateString(),
            'next_sunday' => $active['sunday']->toDateString(),
        ];
    }

    /**
     * Enumerate every weekly window (Monday–Sunday WIB, anchored by Sunday in that calendar month).
     *
     * @return list<array{
     *     week_number: int,
     *     week_start: string,
     *     saturday: string,
     *     sunday: string,
     *     label: string,
     *     is_open_now: bool,
     *     is_elapsed: bool
     * }>
     */
    public function weekendsInMonth(int $year, int $month, ?CarbonInterface $at = null): array
    {
        $tz = $this->timezone();
        $nowLocal = $this->nowLocal($at);
        $firstDay = Carbon::create($year, $month, 1, 0, 0, 0, $tz);
        $lastDay = $firstDay->copy()->endOfMonth()->startOfDay();

        $cursor = $firstDay->isSunday()
            ? $firstDay->copy()
            : $firstDay->copy()->next(CarbonInterface::SUNDAY);

        $weekends = [];
        $weekNumber = 1;
        while ($cursor->lte($lastDay)) {
            $sunday = $cursor->copy()->startOfDay();
            $saturday = $sunday->copy()->subDay()->startOfDay();
            $weekStart = $sunday->copy()->subDays(6)->startOfDay();
            $windowEnd = $sunday->copy()->endOfDay();

            $weekends[] = [
                'week_number' => $weekNumber,
                'week_start' => $weekStart->toDateString(),
                'saturday' => $saturday->toDateString(),
                'sunday' => $sunday->toDateString(),
                'label' => sprintf(
                    'Minggu %d (%s–%s)',
                    $weekNumber,
                    $weekStart->format('d/m'),
                    $sunday->format('d/m'),
                ),
                'is_open_now' => $nowLocal->betweenIncluded($weekStart, $windowEnd),
                'is_elapsed' => $nowLocal->gt($windowEnd),
            ];

            $cursor->addWeek();
            $weekNumber++;
        }

        return $weekends;
    }
}
