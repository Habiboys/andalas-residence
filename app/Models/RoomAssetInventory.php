<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RoomAssetInventory extends BaseModel
{
    protected $table = 'kamar_aset_inventaris';

    protected $fillable = [
        'kamar_id',
        'kasur_jumlah',
        'kasur_jenis',
        'kasur_kurang',
        'kasur_catatan',
        'dipan_jumlah',
        'dipan_jenis',
        'dipan_kurang',
        'dipan_catatan',
        'meja_jumlah',
        'meja_kurang',
        'meja_catatan',
        'kursi_jumlah',
        'kursi_kurang',
        'kursi_catatan',
        'lemari_jumlah',
        'lemari_kurang',
        'lemari_catatan',
        'lampu_jumlah',
        'lampu_kurang',
        'lampu_catatan',
        'updated_by',
    ];

    protected function casts(): array
    {
        return [
            'kasur_jumlah' => 'integer',
            'kasur_kurang' => 'integer',
            'dipan_jumlah' => 'integer',
            'dipan_kurang' => 'integer',
            'meja_jumlah' => 'integer',
            'meja_kurang' => 'integer',
            'kursi_jumlah' => 'integer',
            'kursi_kurang' => 'integer',
            'lemari_jumlah' => 'integer',
            'lemari_kurang' => 'integer',
            'lampu_jumlah' => 'integer',
            'lampu_kurang' => 'integer',
        ];
    }

    /** @return BelongsTo<Kamar, $this> */
    public function kamar(): BelongsTo
    {
        return $this->belongsTo(Kamar::class);
    }

    /** @return BelongsTo<User, $this> */
    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
