<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PendingRoomPlacement extends BaseModel
{
    public const STATUS_WAITING = 'menunggu';

    public const STATUS_APPLIED = 'terpasang';

    public const STATUS_CANCELLED = 'dibatalkan';

    protected $fillable = [
        'gedung_id',
        'kamar_id',
        'periode_id',
        'identifier',
        'normalized_identifier',
        'identifier_type',
        'status',
        'catatan',
        'created_by',
        'matched_user_id',
        'penempatan_kamar_id',
        'applied_at',
    ];

    protected function casts(): array
    {
        return [
            'applied_at' => 'datetime',
        ];
    }

    public static function normalizeIdentifier(string $value): string
    {
        return mb_strtolower(trim($value), 'UTF-8');
    }

    public static function detectType(string $value): string
    {
        return str_contains(trim($value), '@') ? 'email' : 'nim';
    }

    /** @return BelongsTo<Gedung, $this> */
    public function gedung(): BelongsTo
    {
        return $this->belongsTo(Gedung::class);
    }

    /** @return BelongsTo<Kamar, $this> */
    public function kamar(): BelongsTo
    {
        return $this->belongsTo(Kamar::class);
    }

    /** @return BelongsTo<Periode, $this> */
    public function periode(): BelongsTo
    {
        return $this->belongsTo(Periode::class);
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** @return BelongsTo<User, $this> */
    public function matchedUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'matched_user_id');
    }

    /** @return BelongsTo<PenempatanKamar, $this> */
    public function placement(): BelongsTo
    {
        return $this->belongsTo(PenempatanKamar::class, 'penempatan_kamar_id');
    }
}
