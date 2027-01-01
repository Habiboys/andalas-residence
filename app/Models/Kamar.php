<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * @property list<string>|null $photos
 * @property list<string>|null $condition_photos
 */
class Kamar extends BaseModel
{
    /** @var list<string> */
    public const UNAVAILABLE_STATUSES = ['maintenance', 'kotor'];

    protected $table = 'kamar';

    protected $fillable = ['lantai_id', 'nomor_kamar', 'kapasitas', 'status', 'tipe_kamar', 'tarif_per_periode', 'fasilitas', 'foto', 'photos', 'condition_photos', 'condition_notes'];

    protected function casts(): array
    {
        return [
            'photos' => 'array',
            'condition_photos' => 'array',
            'tarif_per_periode' => 'decimal:2',
        ];
    }

    public function isUnavailable(): bool
    {
        return in_array($this->status, self::UNAVAILABLE_STATUSES, true);
    }

    /** @return BelongsTo<Lantai, $this> */
    public function lantai(): BelongsTo
    {
        return $this->belongsTo(Lantai::class);
    }

    /** @return HasMany<PenempatanKamar, $this> */
    public function penempatanKamar(): HasMany
    {
        return $this->hasMany(PenempatanKamar::class);
    }

    /** @return HasMany<Aset, $this> */
    public function aset(): HasMany
    {
        return $this->hasMany(Aset::class);
    }

    /** @return HasOne<RoomAssetInventory, $this> */
    public function assetInventory(): HasOne
    {
        return $this->hasOne(RoomAssetInventory::class, 'kamar_id');
    }

    /** @return HasMany<RoomPreference, $this> */
    public function roomPreferences(): HasMany
    {
        return $this->hasMany(RoomPreference::class);
    }
}
