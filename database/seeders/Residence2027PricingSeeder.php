<?php

namespace Database\Seeders;

use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\ResidenceRate;
use App\Services\ResidencePolicyService;
use App\Services\RoomEligibility;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class Residence2027PricingSeeder extends Seeder
{
    /**
     * Latest official 2027 building pricing catalog from Pak Zul (Daftar Harga Kamar Asrama 2027).
     *
     * Note: On Asrama Oren (F) Standar, the source PDF printed "15.000.000" for 6-month per-person
     * next to 2.500.000/year and 5.250.000/6-month-room; normalized to 1.500.000 to match every
     * other 2.500.000/year dorm tier (RPX, Menpera, RMS, Hijau).
     *
     * @return array<string, array{
     *     room_types: array<string, array{enabled: bool, max_capacity: int|null, capacity_unit: string, gender?: string, facilities: string}>,
     *     rates: list<array{tipe_kamar: string, unit: string, amount: int, room_amount: int|null, student_amount: int|null, facilities: string}>
     * }>
     */
    public static function catalog(): array
    {
        return [
            'A' => [
                'room_types' => [
                    'standar' => ['enabled' => true, 'max_capacity' => 2, 'capacity_unit' => 'orang', 'facilities' => 'Dipan, Lemari, Meja Belajar'],
                    'umum' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'orang', 'facilities' => 'Dipan, Lemari, Meja Belajar'],
                ],
                'rates' => [
                    ['tipe_kamar' => 'standar', 'unit' => 'year', 'amount' => 2500000, 'room_amount' => 5000000, 'student_amount' => null, 'facilities' => 'Dipan, Lemari, Meja Belajar'],
                    ['tipe_kamar' => 'standar', 'unit' => 'semester', 'amount' => 1500000, 'room_amount' => 2750000, 'student_amount' => null, 'facilities' => 'Dipan, Lemari, Meja Belajar'],
                    ['tipe_kamar' => 'standar', 'unit' => 'month', 'amount' => 300000, 'room_amount' => 450000, 'student_amount' => null, 'facilities' => 'Dipan, Lemari, Meja Belajar'],
                    ['tipe_kamar' => 'standar', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 75000, 'facilities' => 'Dipan, Lemari, Meja Belajar'],
                    ['tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 100000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => 'Dipan, Lemari, Meja Belajar'],
                ],
            ],
            'B' => [
                'room_types' => [
                    'premium' => ['enabled' => true, 'max_capacity' => 2, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, AC, Spring Bed, Full Furniture'],
                    'medium' => ['enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                    'standar' => ['enabled' => true, 'max_capacity' => 2, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, Spring Bed, Full Furniture'],
                    'umum' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                ],
                'rates' => [
                    ['tipe_kamar' => 'premium', 'unit' => 'year', 'amount' => 7500000, 'room_amount' => 15000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, AC, Spring Bed, Full Furniture'],
                    ['tipe_kamar' => 'premium', 'unit' => 'semester', 'amount' => 4000000, 'room_amount' => 7750000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, AC, Spring Bed, Full Furniture'],
                    ['tipe_kamar' => 'premium', 'unit' => 'month', 'amount' => 625000, 'room_amount' => 1300000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, AC, Spring Bed, Full Furniture'],
                    ['tipe_kamar' => 'premium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 200000, 'facilities' => 'Kamar Mandi Dalam, AC, Spring Bed, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'year', 'amount' => 5000000, 'room_amount' => 20000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'semester', 'amount' => 2750000, 'room_amount' => 10250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'month', 'amount' => 450000, 'room_amount' => 1200000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 150000, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                    ['tipe_kamar' => 'standar', 'unit' => 'year', 'amount' => 6000000, 'room_amount' => 12000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Spring Bed, Full Furniture'],
                    ['tipe_kamar' => 'standar', 'unit' => 'semester', 'amount' => 3250000, 'room_amount' => 6250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Spring Bed, Full Furniture'],
                    ['tipe_kamar' => 'standar', 'unit' => 'month', 'amount' => 550000, 'room_amount' => 1050000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Spring Bed, Full Furniture'],
                    ['tipe_kamar' => 'standar', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 100000, 'facilities' => 'Kamar Mandi Dalam, Spring Bed, Full Furniture'],
                    ['tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 300000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                ],
            ],
            'C' => [
                'room_types' => [
                    'medium' => ['enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    'umum' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                ],
                'rates' => [
                    ['tipe_kamar' => 'medium', 'unit' => 'year', 'amount' => 3000000, 'room_amount' => 12000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'semester', 'amount' => 1750000, 'room_amount' => 6250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'month', 'amount' => 300000, 'room_amount' => 1500000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 75000, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 100000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                ],
            ],
            'D' => [
                'room_types' => [
                    'standar' => ['enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    'umum' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                ],
                'rates' => [
                    ['tipe_kamar' => 'standar', 'unit' => 'year', 'amount' => 2500000, 'room_amount' => 10000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'standar', 'unit' => 'semester', 'amount' => 1500000, 'room_amount' => 5250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'standar', 'unit' => 'month', 'amount' => 300000, 'room_amount' => 1000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'standar', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 75000, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 100000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                ],
            ],
            'E' => [
                'room_types' => [
                    'medium' => ['enabled' => true, 'max_capacity' => 2, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, Full Furniture'],
                    'standar' => ['enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, Meja, Lemari, Dipan'],
                    'umum' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, Full Furniture'],
                ],
                'rates' => [
                    ['tipe_kamar' => 'medium', 'unit' => 'year', 'amount' => 6000000, 'room_amount' => 12000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'semester', 'amount' => 3250000, 'room_amount' => 6250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'month', 'amount' => 300000, 'room_amount' => 1000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 75000, 'facilities' => 'Kamar Mandi Dalam, Full Furniture'],
                    ['tipe_kamar' => 'standar', 'unit' => 'year', 'amount' => 2500000, 'room_amount' => 10000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Meja, Lemari, Dipan'],
                    ['tipe_kamar' => 'standar', 'unit' => 'semester', 'amount' => 1500000, 'room_amount' => 5250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Meja, Lemari, Dipan'],
                    ['tipe_kamar' => 'standar', 'unit' => 'month', 'amount' => 300000, 'room_amount' => 1000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Meja, Lemari, Dipan'],
                    ['tipe_kamar' => 'standar', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 75000, 'facilities' => 'Kamar Mandi Dalam, Meja, Lemari, Dipan'],
                    ['tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 100000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => 'Kamar Mandi Dalam, Full Furniture'],
                ],
            ],
            'F' => [
                'room_types' => [
                    'medium' => ['enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, Full Furniture, AC'],
                    'standar' => ['enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                    'umum' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                ],
                'rates' => [
                    ['tipe_kamar' => 'medium', 'unit' => 'year', 'amount' => 3250000, 'room_amount' => 13000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, AC'],
                    ['tipe_kamar' => 'medium', 'unit' => 'semester', 'amount' => 1750000, 'room_amount' => 6750000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, AC'],
                    ['tipe_kamar' => 'medium', 'unit' => 'month', 'amount' => 350000, 'room_amount' => 1100000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, AC'],
                    ['tipe_kamar' => 'medium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 100000, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, AC'],
                    ['tipe_kamar' => 'standar', 'unit' => 'year', 'amount' => 2500000, 'room_amount' => 10000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                    ['tipe_kamar' => 'standar', 'unit' => 'semester', 'amount' => 1500000, 'room_amount' => 5250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                    ['tipe_kamar' => 'standar', 'unit' => 'month', 'amount' => 300000, 'room_amount' => 1000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                    ['tipe_kamar' => 'standar', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 75000, 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                    ['tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 100000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                ],
            ],
            'G' => [
                'room_types' => [
                    'medium' => ['enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Luar, Full Furniture, AC'],
                    'standar' => ['enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Luar, Meja, Lemari, Dipan'],
                    'umum' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Luar, Meja, Lemari, Dipan'],
                ],
                'rates' => [
                    ['tipe_kamar' => 'medium', 'unit' => 'year', 'amount' => 3000000, 'room_amount' => 12000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture, AC'],
                    ['tipe_kamar' => 'medium', 'unit' => 'semester', 'amount' => 1750000, 'room_amount' => 6250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture, AC'],
                    ['tipe_kamar' => 'medium', 'unit' => 'month', 'amount' => 300000, 'room_amount' => 1250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture, AC'],
                    ['tipe_kamar' => 'medium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 75000, 'facilities' => 'Kamar Mandi Luar, Full Furniture, AC'],
                    ['tipe_kamar' => 'standar', 'unit' => 'year', 'amount' => 2500000, 'room_amount' => 10000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Meja, Lemari, Dipan'],
                    ['tipe_kamar' => 'standar', 'unit' => 'semester', 'amount' => 1500000, 'room_amount' => 5250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Meja, Lemari, Dipan'],
                    ['tipe_kamar' => 'standar', 'unit' => 'month', 'amount' => 275000, 'room_amount' => 1000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Meja, Lemari, Dipan'],
                    ['tipe_kamar' => 'standar', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 75000, 'facilities' => 'Kamar Mandi Luar, Meja, Lemari, Dipan'],
                    ['tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 100000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => 'Kamar Mandi Luar, Meja, Lemari, Dipan'],
                ],
            ],
            'H' => [
                'room_types' => [
                    'premium' => ['enabled' => true, 'max_capacity' => 2, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                    'medium' => ['enabled' => true, 'max_capacity' => 2, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                    'umum' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'orang', 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                ],
                'rates' => [
                    ['tipe_kamar' => 'premium', 'unit' => 'year', 'amount' => 7500000, 'room_amount' => 15000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                    ['tipe_kamar' => 'premium', 'unit' => 'semester', 'amount' => 4000000, 'room_amount' => 7750000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                    ['tipe_kamar' => 'premium', 'unit' => 'month', 'amount' => 700000, 'room_amount' => 1250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                    ['tipe_kamar' => 'premium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 200000, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'year', 'amount' => 6000000, 'room_amount' => 12000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                    ['tipe_kamar' => 'medium', 'unit' => 'semester', 'amount' => 3250000, 'room_amount' => 6250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                    ['tipe_kamar' => 'medium', 'unit' => 'month', 'amount' => 650000, 'room_amount' => 1000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                    ['tipe_kamar' => 'medium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 100000, 'facilities' => 'Kamar Mandi Dalam, Meja, Dipan, Lemari'],
                    ['tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 300000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                ],
            ],
            'NAKES' => [
                'room_types' => [
                    'premium' => ['enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'gender' => 'perempuan', 'facilities' => 'Kamar Mandi Luar, AC, Full Furniture'],
                    'medium' => ['enabled' => true, 'max_capacity' => 4, 'capacity_unit' => 'orang', 'gender' => 'perempuan', 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    'umum' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'keluarga', 'gender' => 'campur', 'facilities' => 'Kamar Mandi Luar, AC, Full Furniture'],
                    'umum_vip' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'keluarga', 'gender' => 'campur', 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                ],
                'rates' => [
                    ['tipe_kamar' => 'premium', 'unit' => 'year', 'amount' => 3750000, 'room_amount' => 15000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, AC, Full Furniture'],
                    ['tipe_kamar' => 'premium', 'unit' => 'semester', 'amount' => 2000000, 'room_amount' => 7750000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, AC, Full Furniture'],
                    ['tipe_kamar' => 'premium', 'unit' => 'month', 'amount' => 400000, 'room_amount' => 1500000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, AC, Full Furniture'],
                    ['tipe_kamar' => 'premium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 200000, 'facilities' => 'Kamar Mandi Luar, AC, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'year', 'amount' => 3000000, 'room_amount' => 12000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'semester', 'amount' => 1750000, 'room_amount' => 6250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'month', 'amount' => 300000, 'room_amount' => 1250000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'medium', 'unit' => 'day', 'amount' => 0, 'room_amount' => null, 'student_amount' => 150000, 'facilities' => 'Kamar Mandi Luar, Full Furniture'],
                    ['tipe_kamar' => 'umum', 'unit' => 'day', 'amount' => 250000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => 'Kamar Mandi Luar, AC, Full Furniture'],
                    ['tipe_kamar' => 'umum_vip', 'unit' => 'day', 'amount' => 300000, 'room_amount' => null, 'student_amount' => 0, 'facilities' => 'Kamar Mandi Dalam, AC, Full Furniture'],
                ],
            ],
            'ASN' => [
                'room_types' => [
                    'premium' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'keluarga', 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                    'medium' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'keluarga', 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                    'standar' => ['enabled' => true, 'max_capacity' => 1, 'capacity_unit' => 'keluarga', 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                ],
                'rates' => [
                    ['tipe_kamar' => 'premium', 'unit' => 'year', 'amount' => 10800000, 'room_amount' => 10800000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                    ['tipe_kamar' => 'premium', 'unit' => 'semester', 'amount' => 5500000, 'room_amount' => 5500000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                    ['tipe_kamar' => 'premium', 'unit' => 'month', 'amount' => 1000000, 'room_amount' => 1000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                    ['tipe_kamar' => 'medium', 'unit' => 'year', 'amount' => 9600000, 'room_amount' => 9600000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                    ['tipe_kamar' => 'medium', 'unit' => 'semester', 'amount' => 5000000, 'room_amount' => 5000000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                    ['tipe_kamar' => 'medium', 'unit' => 'month', 'amount' => 900000, 'room_amount' => 900000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                    ['tipe_kamar' => 'standar', 'unit' => 'year', 'amount' => 8400000, 'room_amount' => 8400000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                    ['tipe_kamar' => 'standar', 'unit' => 'semester', 'amount' => 4500000, 'room_amount' => 4500000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                    ['tipe_kamar' => 'standar', 'unit' => 'month', 'amount' => 800000, 'room_amount' => 800000, 'student_amount' => null, 'facilities' => 'Kamar Mandi Dalam, Full Furniture, Dapur, 2 Kamar, 1 Ruang Tamu'],
                ],
            ],
        ];
    }

    public function run(): void
    {
        if (! Schema::hasTable('gedung') || ! Schema::hasTable('residence_rates')) {
            return;
        }

        $catalog = self::catalog();
        $buildings = Gedung::all()->keyBy(fn (Gedung $g): string => strtoupper(trim((string) $g->kode_gedung)));

        DB::transaction(function () use ($catalog, $buildings): void {
            foreach ($catalog as $code => $spec) {
                $building = $buildings->get($code);
                if (! $building) {
                    continue;
                }

                $existingTypes = collect(is_array($building->room_types) ? $building->room_types : [])
                    ->keyBy('type');
                $defaultGender = RoomEligibility::buildingGender($building);
                $updatedTypes = [];

                foreach ($existingTypes as $type => $def) {
                    if (isset($spec['room_types'][$type])) {
                        $patch = $spec['room_types'][$type];
                        $updatedTypes[$type] = [
                            ...$def,
                            'type' => $type,
                            'enabled' => $patch['enabled'],
                            'max_capacity' => $patch['max_capacity'],
                            'capacity_unit' => $patch['capacity_unit'],
                            'gender' => $patch['gender'] ?? ($def['gender'] ?? $defaultGender),
                            'facilities' => $patch['facilities'],
                        ];
                    } else {
                        $updatedTypes[$type] = $def;
                    }
                }

                foreach ($spec['room_types'] as $type => $patch) {
                    if (! isset($updatedTypes[$type])) {
                        $updatedTypes[$type] = [
                            'type' => $type,
                            'enabled' => $patch['enabled'],
                            'max_capacity' => $patch['max_capacity'],
                            'capacity_unit' => $patch['capacity_unit'],
                            'gender' => $patch['gender'] ?? $defaultGender,
                            'facilities' => $patch['facilities'],
                        ];
                    }
                }

                $building->update(['room_types' => array_values($updatedTypes)]);

                foreach ($spec['rates'] as $rate) {
                    ResidenceRate::updateOrCreate(
                        [
                            'gedung_id' => $building->id,
                            'category' => ResidenceRate::DEFAULT_CATEGORY,
                            'tipe_kamar' => $rate['tipe_kamar'],
                            'unit' => $rate['unit'],
                        ],
                        $rate,
                    );

                    if ($rate['unit'] === 'year' && Schema::hasTable('kamar')) {
                        Kamar::query()
                            ->whereHas('lantai', fn ($q) => $q->where('gedung_id', $building->id))
                            ->where('tipe_kamar', $rate['tipe_kamar'])
                            ->update(['tarif_per_periode' => $rate['amount']]);
                    }
                }
            }
        });

        if (Schema::hasTable('residence_policies')) {
            app(ResidencePolicyService::class)->syncPublishedPolicyRates();
        }
    }
}
