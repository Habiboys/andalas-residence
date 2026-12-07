<?php

use App\Models\Gedung;
use App\Models\Kamar;
use Database\Seeders\ResidenceMasterSeeder;
use Database\Seeders\ResidencePhotoSeeder;
use Illuminate\Support\Facades\Storage;

it('seeds a cover and gallery for every master building and room and can run repeatedly', function () {
    Storage::fake('public');
    $this->seed(ResidenceMasterSeeder::class);
    $this->seed(ResidencePhotoSeeder::class);

    foreach (ResidencePhotoSeeder::BUILDING_PHOTO_FILES as $code => $file) {
        $expectedPath = 'seed/residence/buildings/'.$file;
        $building = Gedung::where('kode_gedung', $code)->sole();
        expect($building->foto)->toBe($expectedPath)
            ->and($building->photos)->toBe([$expectedPath]);
        Storage::disk('public')->assertExists($expectedPath);
    }

    foreach (ResidencePhotoSeeder::ROOM_PHOTO_FILES as $code => $files) {
        $expectedPaths = array_map(fn (string $file): string => 'seed/residence/rooms/'.$file, $files);
        $rooms = Kamar::whereHas('lantai.gedung', fn ($query) => $query->where('kode_gedung', $code))->get();
        expect($rooms->count())->toBeGreaterThan(0);
        foreach ($rooms as $room) {
            expect($room->foto)->toBe($expectedPaths[0])
                ->and($room->photos)->toBe($expectedPaths);
        }
        foreach ($expectedPaths as $index => $storagePath) {
            Storage::disk('public')->assertExists($storagePath);
            $source = database_path('seeders/data/photos/rooms/'.$files[$index]);
            expect(getimagesize($source)['mime'])->toBe('image/jpeg');
        }
    }
});

it('preserves uploaded photos and ordered galleries when reseeded', function () {
    Storage::fake('public');
    $this->seed(ResidenceMasterSeeder::class);

    foreach ([Gedung::class => 'gedung', Kamar::class => 'kamar'] as $model => $directory) {
        $records = $model::limit(3)->get();
        $records[0]->update(['foto' => $directory.'/custom.jpg', 'photos' => null]);
        $records[1]->update(['foto' => $directory.'/cover.jpg', 'photos' => [$directory.'/cover.jpg', $directory.'/second.jpg']]);
        $records[2]->update(['foto' => null, 'photos' => [$directory.'/gallery.jpg']]);
        $before = $records->map(fn ($record) => $record->only(['foto', 'photos']))->all();

        $this->seed(ResidencePhotoSeeder::class);

        expect($records->map(fn ($record) => $record->fresh()->only(['foto', 'photos']))->all())->toBe($before);
    }
});
