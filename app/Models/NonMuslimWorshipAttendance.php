<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property Carbon $weekend_saturday
 * @property Carbon $weekend_sunday
 * @property Carbon $worship_date
 * @property Carbon|null $submitted_at
 * @property Carbon|null $corrected_at
 */
class NonMuslimWorshipAttendance extends BaseModel
{
    protected $table = 'non_muslim_worship_attendances';

    protected $fillable = [
        'mahasiswa_id',
        'gedung_id',
        'weekend_saturday',
        'weekend_sunday',
        'worship_date',
        'worship_time',
        'selfie_path',
        'ringkasan_ibadah',
        'submitted_at',
        'is_present',
        'correction_reason',
        'corrected_by',
        'corrected_at',
    ];

    protected function casts(): array
    {
        return [
            'weekend_saturday' => 'date',
            'weekend_sunday' => 'date',
            'worship_date' => 'date',
            'submitted_at' => 'datetime',
            'is_present' => 'boolean',
            'corrected_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<MahasiswaProfil, $this> */
    public function mahasiswa(): BelongsTo
    {
        return $this->belongsTo(MahasiswaProfil::class, 'mahasiswa_id');
    }

    /** @return BelongsTo<Gedung, $this> */
    public function gedung(): BelongsTo
    {
        return $this->belongsTo(Gedung::class, 'gedung_id');
    }

    /** @return BelongsTo<User, $this> */
    public function corrector(): BelongsTo
    {
        return $this->belongsTo(User::class, 'corrected_by');
    }
}
