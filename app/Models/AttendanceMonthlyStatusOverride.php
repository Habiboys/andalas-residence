<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AttendanceMonthlyStatusOverride extends BaseModel
{
    protected $table = 'attendance_monthly_status_overrides';

    protected $fillable = [
        'gedung_id',
        'mahasiswa_id',
        'month',
        'mode',
        'status_key',
        'updated_by',
    ];

    public const VALID_STATUS_KEYS = [
        'reward',
        'bebas_iqob',
        'dapat_iqob',
        'belum_ada_sesi',
    ];

    public function gedung(): BelongsTo
    {
        return $this->belongsTo(Gedung::class);
    }

    public function mahasiswa(): BelongsTo
    {
        return $this->belongsTo(MahasiswaProfil::class, 'mahasiswa_id');
    }

    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
