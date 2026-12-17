<?php

namespace App\Models;

use App\Enums\RoomInspectionStatus;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property RoomInspectionStatus $status
 * @property bool|null $ready_for_checkin
 * @property array<string, mixed>|null $checklist_data
 * @property list<array<string, mixed>>|null $asset_checks
 */
class RoomInspection extends BaseModel
{
    protected $fillable = [
        'checkout_request_id',
        'inspector_id',
        'status',
        'ready_for_checkin',
        'catatan',
        'checklist_data',
        'asset_checks',
        'inspected_at',
    ];

    protected function casts(): array
    {
        return [
            'status' => RoomInspectionStatus::class,
            'ready_for_checkin' => 'boolean',
            'checklist_data' => 'array',
            'asset_checks' => 'array',
            'inspected_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<CheckoutRequest, $this> */
    public function checkoutRequest(): BelongsTo
    {
        return $this->belongsTo(CheckoutRequest::class);
    }

    /** @return BelongsTo<User, $this> */
    public function inspector(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return HasMany<RoomInspectionFinding, $this> */
    public function findings(): HasMany
    {
        return $this->hasMany(RoomInspectionFinding::class);
    }
}
