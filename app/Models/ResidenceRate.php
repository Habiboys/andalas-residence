<?php

namespace App\Models;

class ResidenceRate extends BaseModel
{
    public const DEFAULT_CATEGORY = 'default';

    protected $fillable = ['gedung_id', 'category', 'tipe_kamar', 'unit', 'unit_label', 'duration_days', 'amount', 'student_amount', 'room_amount', 'facilities'];
}
