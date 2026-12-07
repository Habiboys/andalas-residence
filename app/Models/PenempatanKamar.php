<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;

/**
 * @property Carbon|null $tanggal_mulai
 * @property Carbon|null $tanggal_selesai
 * @property Carbon|null $relocated_at
 */
class PenempatanKamar extends BaseModel
{
    public const IMPORT_PAYMENT_CONFIRMATION_2026 = [
        'status' => 'confirmed_paid',
        'source' => 'checkin_excel_2026',
        'confirmation_basis' => 'owner_confirmed_checkin',
        'reconciliation_status' => 'pending',
        'amount' => null,
        'paid_at' => null,
    ];

    protected $table = 'penempatan_kamar';

    protected $fillable = [
        'mahasiswa_id', 'kamar_id', 'periode_id', 'tanggal_mulai',
        'tanggal_selesai', 'status', 'diproses_oleh', 'catatan',
        'import_payment_confirmation', 'relocated_at',
    ];

    /** @return HasOne<ResidenceRegistration, $this> */
    public function registration(): HasOne
    {
        return $this->hasOne(ResidenceRegistration::class, 'penempatan_kamar_id');
    }

    protected function casts(): array
    {
        return [
            'tanggal_mulai' => 'date',
            'relocated_at' => 'datetime',
            'tanggal_selesai' => 'date',
            'import_payment_confirmation' => 'array',
        ];
    }

    /** @return BelongsTo<MahasiswaProfil, $this> */
    public function mahasiswa(): BelongsTo
    {
        return $this->belongsTo(MahasiswaProfil::class, 'mahasiswa_id');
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

    /** @return HasMany<CheckoutRequest, $this> */
    public function checkoutRequests(): HasMany
    {
        return $this->hasMany(CheckoutRequest::class);
    }
}
