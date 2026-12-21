<?php

namespace App\Models;

use App\Services\RoomEligibility;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property list<string>|null $photos
 * @property list<string>|null $allowed_categories
 * @property list<array{type: string, enabled: bool, max_capacity: int|null, facilities: string, capacity_unit?: 'keluarga'|'orang', gender?: 'campur'|'laki_laki'|'perempuan'}>|null $room_types
 */
class Gedung extends BaseModel
{
    /** @var list<string> */
    public const GO_INSPECTION_CODES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

    protected static function booted(): void
    {
        static::saving(function (Gedung $building): void {
            $building->gender_peruntukan = RoomEligibility::buildingGender($building);
        });
    }

    protected $table = 'gedung';

    protected $fillable = ['kode_gedung', 'nama_gedung', 'gender_peruntukan', 'alamat', 'deskripsi', 'foto', 'photos', 'allowed_categories', 'room_types'];

    protected function casts(): array
    {
        return ['photos' => 'array', 'allowed_categories' => 'array', 'room_types' => 'array'];
    }

    public function requiresGoInspection(): bool
    {
        return in_array(strtoupper(trim((string) $this->kode_gedung)), self::GO_INSPECTION_CODES, true);
    }

    public function isAsnBuilding(): bool
    {
        if (strtoupper(trim((string) $this->kode_gedung)) === 'ASN') {
            return true;
        }

        if (is_array($this->allowed_categories) && $this->allowed_categories !== []) {
            $normalized = array_values(array_unique(array_map(
                fn (mixed $cat): string => strtolower(trim((string) $cat)),
                $this->allowed_categories,
            )));

            return $normalized === ['asn'];
        }

        return false;
    }

    public function supportsStudentCoaching(): bool
    {
        return $this->requiresGoInspection();
    }

    /**
     * @param  Builder<Gedung>  $query
     * @return Builder<Gedung>
     */
    public function scopeRequiresGoInspection(Builder $query): Builder
    {
        $codes = array_merge(self::GO_INSPECTION_CODES, array_map('strtolower', self::GO_INSPECTION_CODES));

        return $query->whereIn('kode_gedung', $codes);
    }

    /** @return HasMany<Lantai, $this> */
    public function lantai(): HasMany
    {
        return $this->hasMany(Lantai::class);
    }

    public function fasilitasUmum(): HasMany
    {
        return $this->hasMany(FasilitasUmum::class);
    }
}
