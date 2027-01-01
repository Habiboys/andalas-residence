<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property Carbon|null $tanggal_mulai
 * @property Carbon|null $tanggal_selesai
 * @property Carbon|null $registration_opened_at
 * @property Carbon|null $binaan_notified_at
 */
class Periode extends BaseModel
{
    protected $table = 'periode';

    protected $fillable = [
        'nama_periode',
        'status',
        'tanggal_mulai',
        'tanggal_selesai',
        'angkatan_maba',
        'reservation_hours',
        'registration_opened_at',
        'binaan_notified_at',
    ];

    protected function casts(): array
    {
        return [
            'angkatan_maba' => 'integer',
            'reservation_hours' => 'integer',
            'tanggal_mulai' => 'date',
            'tanggal_selesai' => 'date',
            'registration_opened_at' => 'datetime',
            'binaan_notified_at' => 'datetime',
        ];
    }

    public function isUpcomingOpen(): bool
    {
        return $this->status !== 'aktif' && $this->registration_opened_at !== null;
    }

    /** @return HasMany<MahasiswaProfil, $this> */
    public function mahasiswaProfil(): HasMany
    {
        return $this->hasMany(MahasiswaProfil::class);
    }

    /** @return HasMany<ResidenceRegistration, $this> */
    public function residenceRegistrations(): HasMany
    {
        return $this->hasMany(ResidenceRegistration::class);
    }
}
