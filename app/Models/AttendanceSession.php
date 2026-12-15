<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property Carbon $opens_at
 * @property Carbon $expires_at
 * @property Carbon|null $closed_at
 */
class AttendanceSession extends BaseModel
{
    protected $fillable = [
        'kegiatan_id', 'facilitator_id', 'qr_token_hash', 'qr_token', 'opens_at', 'expires_at', 'closed_at',
        'facilitator_latitude', 'facilitator_longitude', 'facilitator_accuracy_meters', 'facilitator_located_at',
        'anchor_latitude', 'anchor_longitude', 'radius_meters', 'maximum_accuracy_meters', 'manual_location',
    ];

    protected $hidden = ['qr_token', 'qr_token_hash'];

    /** @return HasMany<AttendanceParticipant, $this> */
    public function participants(): HasMany
    {
        return $this->hasMany(AttendanceParticipant::class);
    }

    protected function casts(): array
    {
        return [
            'qr_token' => 'encrypted',
            'facilitator_latitude' => 'float',
            'facilitator_longitude' => 'float',
            'facilitator_accuracy_meters' => 'float',
            'facilitator_located_at' => 'datetime',
            'opens_at' => 'datetime',
            'expires_at' => 'datetime',
            'closed_at' => 'datetime',
            'anchor_latitude' => 'float',
            'anchor_longitude' => 'float',
            'radius_meters' => 'integer',
            'maximum_accuracy_meters' => 'integer',
            'manual_location' => 'boolean',
        ];
    }

    /** @return BelongsTo<Kegiatan, $this> */
    public function kegiatan(): BelongsTo
    {
        return $this->belongsTo(Kegiatan::class);
    }

    /** @return BelongsTo<User, $this> */
    public function facilitator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'facilitator_id');
    }

    /** @return HasMany<AttendanceAttempt, $this> */
    public function attempts(): HasMany
    {
        return $this->hasMany(AttendanceAttempt::class);
    }

    /** @return HasMany<ActivityAttendance, $this> */
    public function attendances(): HasMany
    {
        return $this->hasMany(ActivityAttendance::class);
    }
}
