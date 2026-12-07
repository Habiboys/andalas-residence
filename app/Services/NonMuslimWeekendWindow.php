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
        $local = $this->nowLocal($at);

        return $local->isSaturday() || $local->isSunday();
    }

    /**
     * Return the Saturday and Sunday dates for the active weekend (when today is Saturday or Sunday WIB).
     *
     * @return array{saturday: Carbon, sunday: Carbon}|null
     */
    public function activeWeekend(?CarbonInterface $at = null): ?array
    {
        $local = $this->nowLocal($at);
        if (! $this->isOpen($local)) {
            return null;
        }

        $saturday = $local->isSaturday()
            ? $local->copy()->startOfDay()
            : $local->copy()->subDay()->startOfDay();

        return [
            'saturday' => $saturday,
            'sunday' => $saturday->copy()->addDay()->startOfDay(),
        ];
    }

    /**
     * Return the upcoming Saturday and Sunday dates (or the current weekend if open now).
     *
     * @return array{saturday: Carbon, sunday: Carbon}
     */
    public function nextWeekend(?CarbonInterface $at = null): array
    {
        $active = $this->activeWeekend($at);
        if ($active !== null) {
            return $active;
        }

        $local = $this->nowLocal($at)->startOfDay();
        $saturday = $local->copy()->next(CarbonInterface::SATURDAY)->startOfDay();

        return [
            'saturday' => $saturday,
            'sunday' => $saturday->copy()->addDay()->startOfDay(),
        ];
    }

    /**
     * Describe the current weekend status for UI rendering.
     *
     * @return array{
     *     is_open: bool,
     *     today_date: string,
     *     current_saturday: string|null,
     *     current_sunday: string|null,
     *     next_saturday: string,
     *     next_sunday: string
     * }
     */
    public function status(?CarbonInterface $at = null): array
    {
        $local = $this->nowLocal($at);
        $active = $this->activeWeekend($local);
        $next = $this->nextWeekend($local);

        return [
            'is_open' => $active !== null,
            'today_date' => $local->toDateString(),
            'current_saturday' => $active !== null ? $active['saturday']->toDateString() : null,
            'current_sunday' => $active !== null ? $active['sunday']->toDateString() : null,
            'next_saturday' => $next['saturday']->toDateString(),
            'next_sunday' => $next['sunday']->toDateString(),
        ];
    }

    /**
     * Enumerate every Saturday-Sunday weekend belonging to a calendar month (anchored by Sunday in that month).
     *
     * @return list<array{
     *     week_number: int,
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
            $windowStart = $saturday->copy()->startOfDay();
            $windowEnd = $sunday->copy()->endOfDay();

            $weekends[] = [
                'week_number' => $weekNumber,
                'saturday' => $saturday->toDateString(),
                'sunday' => $sunday->toDateString(),
                'label' => sprintf(
                    'Minggu %d (%s–%s)',
                    $weekNumber,
                    $saturday->format('d/m'),
                    $sunday->format('d/m'),
                ),
                'is_open_now' => $nowLocal->betweenIncluded($windowStart, $windowEnd),
                'is_elapsed' => $nowLocal->gt($windowEnd),
            ];

            $cursor->addWeek();
            $weekNumber++;
        }

        return $weekends;
    }
}
