<?php

namespace App\Support;

use Illuminate\Support\Str;

class GoInspectionChecklist
{
    public const ITEM_CONDITIONS = [
        'lengkap' => 'Lengkap',
        'kurang' => 'Kurang',
        'rusak' => 'Rusak',
        'tidak_punya' => 'Memang Tidak Punya',
    ];

    public const CLEANLINESS_STATUSES = [
        'bersih' => 'Bersih',
        'tidak_bersih' => 'Tidak Bersih',
    ];

    /**
     * Building-specific GO checkout inspection checklists (Asrama A-H).
     *
     * @var array<string, array{label: string, items: list<string>, cleanliness: list<string>}>
     */
    private const TEMPLATES = [
        'A' => [
            'label' => '(A) RPX',
            'items' => [
                'Kunci Pintu',
                'Kunci Lemari',
                'Lampu Kamar',
                'Kursi',
                'Kasur',
                'Jemuran',
            ],
            'cleanliness' => [
                'Kamar Mandi Umum',
                'Westafel',
                'Kamar Penghuni',
                'Jendela',
                'Lemari dan Laci',
                'Meja Belajar',
                'Kasur',
                'Lantai',
                'Plafon',
            ],
        ],
        'B' => [
            'label' => '(B) Rusunawa',
            'items' => [
                'Kunci Lemari',
                'Kunci Laci',
                'Kunci Pintu Utama',
                'Kunci Pintu Belakang',
                'Lampu Kamar',
                'Lampu Belakang',
                'Lampu Kamar Mandi',
                'Kursi',
                'Bantal',
                'Kasur',
                'Jemuran',
                'Remot AC',
                'AC',
            ],
            'cleanliness' => [
                'Kamar Mandi',
                'Westafel',
                'Kamar Utama',
                'Jendela Depan',
                'Jendela Belakang',
                'Lemari dan Laci',
                'Kasur',
                'Lantai',
                'Plafon',
            ],
        ],
        'C' => [
            'label' => '(C) Pupera Putri',
            'items' => [
                'Kunci Pintu Utama',
                'Kunci Lemari',
                'Kunci Laci',
                'Kasur',
                'Lampu Kamar',
                'Meja',
                'Kursi',
                'Jemuran',
                'Kunci Pintu Belakang',
            ],
            'cleanliness' => [
                'Kamar Mandi Umum',
                'Westafel',
                'Kamar Penghuni',
                'Jendela',
                'Lemari dan Laci',
                'Kasur',
                'Meja Belajar',
                'Lantai',
                'Plafon',
            ],
        ],
        'D' => [
            'label' => '(D) Menpera',
            'items' => [
                'Kunci Pintu Utama',
                'Kunci Lemari',
                'Kunci Laci',
                'Kasur',
                'Lampu Kamar',
                'Meja',
                'Kursi',
                'Jemuran',
            ],
            'cleanliness' => [
                'Kamar Mandi Umum',
                'Westafel',
                'Kamar Penghuni',
                'Jendela',
                'Lemari dan Laci',
                'Kasur',
                'Meja Belajar',
                'Lantai',
                'Plafon',
            ],
        ],
        'E' => [
            'label' => '(E) RMS',
            'items' => [
                'Kunci Lemari',
                'Kunci Laci',
                'Kunci Pintu Utama',
                'Lampu Kamar',
                'Lampu Belakang',
                'Lampu Kamar Mandi',
                'Kursi',
                'Kasur',
                'Jemuran',
                'Meja Belajar',
            ],
            'cleanliness' => [
                'Kamar Mandi',
                'Westafel',
                'Kamar Utama',
                'Jendela Depan',
                'Jendela Belakang',
                'Lemari dan Laci',
                'Kasur',
                'Bantal',
                'Lantai',
                'Plafon',
            ],
        ],
        'F' => [
            'label' => '(F) Oren',
            'items' => [
                'Kunci Pintu Utama',
                'Lampu Kamar',
                'Lampu Belakang',
                'Lampu Kamar Mandi',
                'Kunci Lemari',
                'Kasur',
                'Meja Belajar',
                'Kursi',
                'Remot AC',
                'AC',
            ],
            'cleanliness' => [
                'Kamar Mandi',
                'Westafel',
                'Kamar Utama',
                'Jendela',
                'Lemari',
                'Meja Belajar',
                'Lantai',
                'Plafon',
            ],
        ],
        'G' => [
            'label' => '(G) Hijau',
            'items' => [
                'Kunci Pintu Utama',
                'Kunci Lemari',
                'Kunci Laci',
                'Kasur',
                'Lampu Kamar',
                'Kursi',
                'Jemuran',
                'Remot AC',
                'AC',
            ],
            'cleanliness' => [
                'Kamar Mandi Umum',
                'Kamar Penghuni',
                'Jendela',
                'Lemari dan Laci',
                'Kasur',
                'Meja Belajar',
                'Lantai',
                'Plafon',
            ],
        ],
        'H' => [
            'label' => '(H) Pupera Putera',
            'items' => [
                'Kunci Pintu Utama',
                'Lampu Kamar',
                'Lampu Belakang',
                'Lampu Kamar Mandi',
                'Kunci Lemari',
                'Kasur',
                'Meja Belajar',
                'Kursi',
                'Remot AC',
                'AC',
            ],
            'cleanliness' => [
                'Kamar Mandi',
                'Kamar Utama',
                'Jendela',
                'Lemari',
                'Meja Belajar',
                'Lantai',
                'Plafon',
            ],
        ],
    ];

    /**
     * @return array<string, array{code: string, label: string, items: list<array{key: string, label: string}>, cleanliness: list<array{key: string, label: string}>}>
     */
    public static function all(): array
    {
        $result = [];
        foreach (array_keys(self::TEMPLATES) as $code) {
            $result[$code] = self::forBuilding($code);
        }

        return $result;
    }

    /**
     * @return array{code: string, label: string, items: list<array{key: string, label: string}>, cleanliness: list<array{key: string, label: string}>}
     */
    public static function forBuilding(?string $buildingCode): array
    {
        $normalized = strtoupper(trim((string) $buildingCode));
        $template = self::TEMPLATES[$normalized] ?? self::TEMPLATES['A'];
        $code = isset(self::TEMPLATES[$normalized]) ? $normalized : 'A';

        return [
            'code' => $code,
            'label' => $template['label'],
            'items' => self::toEntries($template['items'], 'item'),
            'cleanliness' => self::toEntries($template['cleanliness'], 'clean'),
        ];
    }

    /**
     * @param  list<string>  $labels
     * @return list<array{key: string, label: string}>
     */
    private static function toEntries(array $labels, string $prefix): array
    {
        return array_values(array_map(
            fn (string $label): array => [
                'key' => $prefix.'_'.Str::slug($label, '_'),
                'label' => $label,
            ],
            $labels,
        ));
    }
}
