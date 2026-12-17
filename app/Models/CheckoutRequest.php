<?php

namespace App\Models;

use App\Enums\CheckoutRequestStatus;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * @property CheckoutRequestStatus $status
 * @property string $scope
 * @property string|null $requested_by
 * @property string|null $room_checkout_group_id
 * @property array<string, mixed>|null $finalization_checklist
 * @property-read RoomInspection|null $inspection
 */
class CheckoutRequest extends BaseModel
{
    public const SCOPE_INDIVIDUAL = 'individual';

    public const SCOPE_ROOM = 'room';

    protected $fillable = [
        'mahasiswa_id', 'penempatan_kamar_id', 'status', 'scope', 'requested_by',
        'room_checkout_group_id', 'alasan', 'diajukan_at', 'disetujui_at',
        'selesai_at', 'diproses_oleh', 'finalization_checklist',
    ];

    protected function casts(): array
    {
        return [
            'status' => CheckoutRequestStatus::class,
            'diajukan_at' => 'datetime',
            'disetujui_at' => 'datetime',
            'selesai_at' => 'datetime',
            'finalization_checklist' => 'array',
        ];
    }

    /** @return BelongsTo<MahasiswaProfil, $this> */
    public function mahasiswa(): BelongsTo
    {
        return $this->belongsTo(MahasiswaProfil::class);
    }

    /** @return BelongsTo<PenempatanKamar, $this> */
    public function placement(): BelongsTo
    {
        return $this->belongsTo(PenempatanKamar::class, 'penempatan_kamar_id');
    }

    /** @return BelongsTo<User, $this> */
    public function requestedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    /** @return BelongsTo<User, $this> */
    public function processedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'diproses_oleh');
    }

    /** @return HasOne<RoomInspection, $this> */
    public function inspection(): HasOne
    {
        return $this->hasOne(RoomInspection::class);
    }
}
