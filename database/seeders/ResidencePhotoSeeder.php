<?php

namespace Database\Seeders;

use App\Models\Gedung;
use App\Models\Kamar;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;

class ResidencePhotoSeeder extends Seeder
{
    public const BUILDING_PHOTO_FILES = [
        'A' => 'rpx.jpg',
        'B' => 'rusunawa.jpg',
        'C' => 'pupera1.jpg',
        'D' => 'menpera.jpg',
        'E' => 'rsm.jpg',
        'F' => 'gedungorange.jpg',
        'G' => 'menperaHijau.jpg',
        'H' => 'pupera3.jpg',
        'Nakes' => 'nakes.jpg',
        'ASN' => 'asn.jpg',
    ];

    public const ROOM_PHOTO_FILES = [
        'A' => ['rpx-1.jpg'],
        'B' => ['rusunawa-1.jpg', 'rusunawa-2.jpg'],
        'C' => ['puperaputri-1.jpg', 'puperaputri-2.jpg'],
        'D' => ['menpera-1.jpg', 'menpera-2.jpg'],
        'E' => ['rms-1.jpg', 'rms-2.jpg'],
        'F' => ['oren-1.jpg', 'oren-2.jpg'],
        'G' => ['hijau-1.jpg', 'hijau-2.jpg'],
        'H' => ['puperaputera-1.jpg'],
        'Nakes' => ['nakes-1.jpg', 'nakes-2.jpg'],
        'ASN' => ['asn-1.jpg', 'asn-2.jpg', 'asn-3.jpg', 'asn-4.jpg'],
    ];

    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $disk = Storage::disk('public');

        foreach (self::BUILDING_PHOTO_FILES as $kodeGedung => $file) {
            $source = database_path('seeders/data/photos/buildings/'.$file);
            if (! file_exists($source)) {
                continue;
            }

            $storagePath = 'seed/residence/buildings/'.$file;
            if (! $disk->exists($storagePath)) {
                $disk->put($storagePath, (string) file_get_contents($source));
            }

            $buildingIds = Gedung::query()
                ->where('kode_gedung', $kodeGedung)
                ->get(['id', 'foto', 'photos'])
                ->filter(function (Gedung $building): bool {
                    $foto = $building->foto;
                    $gallery = is_array($building->photos) ? $building->photos : [];
                    $fotoIsDefault = $foto === null || $foto === '' || $foto === 'seed/residence/building.jpg' || str_starts_with($foto, 'seed/residence/buildings/');
                    $galleryIsDefault = $gallery === [] || collect($gallery)->every(
                        fn (mixed $item): bool => is_string($item) && ($item === 'seed/residence/building.jpg' || str_starts_with($item, 'seed/residence/buildings/'))
                    );

                    return $fotoIsDefault && $galleryIsDefault;
                })
                ->pluck('id')
                ->all();

            if ($buildingIds !== []) {
                Gedung::query()->whereIn('id', $buildingIds)->update([
                    'foto' => $storagePath,
                    'photos' => json_encode([$storagePath], JSON_THROW_ON_ERROR),
                ]);
            }
        }

        foreach (self::ROOM_PHOTO_FILES as $kodeGedung => $files) {
            $storagePaths = [];
            foreach ($files as $file) {
                $source = database_path('seeders/data/photos/rooms/'.$file);
                if (! file_exists($source)) {
                    continue;
                }
                $storagePath = 'seed/residence/rooms/'.$file;
                if (! $disk->exists($storagePath)) {
                    $disk->put($storagePath, (string) file_get_contents($source));
                }
                $storagePaths[] = $storagePath;
            }

            if ($storagePaths === []) {
                continue;
            }

            $roomIds = Kamar::query()
                ->whereHas('lantai.gedung', fn ($query) => $query->where('kode_gedung', $kodeGedung))
                ->get(['id', 'foto', 'photos'])
                ->filter(function (Kamar $room): bool {
                    $foto = $room->foto;
                    $gallery = is_array($room->photos) ? $room->photos : [];
                    $fotoIsDefault = $foto === null || $foto === '' || $foto === 'seed/residence/room.jpg' || str_starts_with($foto, 'seed/residence/rooms/');
                    $galleryIsDefault = $gallery === [] || collect($gallery)->every(
                        fn (mixed $item): bool => is_string($item) && ($item === 'seed/residence/room.jpg' || str_starts_with($item, 'seed/residence/rooms/'))
                    );

                    return $fotoIsDefault && $galleryIsDefault;
                })
                ->pluck('id')
                ->all();

            if ($roomIds !== []) {
                foreach (array_chunk($roomIds, 200) as $chunk) {
                    Kamar::query()->whereIn('id', $chunk)->update([
                        'foto' => $storagePaths[0],
                        'photos' => json_encode($storagePaths, JSON_THROW_ON_ERROR),
                    ]);
                }
            }
        }

        foreach ([Gedung::class => 'building', Kamar::class => 'room'] as $model => $image) {
            $path = 'seed/residence/'.$image.'.jpg';
            $source = database_path('seeders/data/photos/'.$image.'.jpg');
            if (! $disk->exists($path) && file_exists($source)) {
                $disk->put($path, (string) file_get_contents($source));
            }

            $model::query()
                ->where(function ($query): void {
                    $query->whereNull('foto')->orWhere('foto', '');
                })
                ->where(function ($query): void {
                    $query->whereNull('photos')->orWhereJsonLength('photos', 0);
                })
                ->update(['foto' => $path, 'photos' => json_encode([$path], JSON_THROW_ON_ERROR)]);
        }
    }
}
