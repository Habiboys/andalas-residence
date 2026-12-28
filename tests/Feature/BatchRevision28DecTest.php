<?php

use App\Enums\ClientProfileCategory;
use App\Models\AttendanceSession;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\JenisKegiatan;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\ResidenceRate;
use App\Models\RoomAssetInventory;
use App\Models\RoomType;
use App\Models\User;
use App\Services\MonthlyAttendanceRecapService;
use App\Services\RoomEligibility;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

beforeEach(function () {
    $this->withoutVite();
    $this->seed(RolePermissionSeeder::class);
    $this->travelTo(now()->setDate(2026, 12, 28)->setTime(10, 0, 0));
});

function rev28BuildingAndFacilitator(string $code = 'A', string $name = '(A) RPX'): array
{
    $building = Gedung::create([
        'kode_gedung' => $code,
        'nama_gedung' => $name,
        'gender_peruntukan' => 'perempuan',
        'room_types' => [
            ['type' => 'standar', 'enabled' => true, 'max_capacity' => 2, 'facilities' => 'Dipan, Lemari, Meja Belajar'],
        ],
    ]);
    $floor = Lantai::create([
        'gedung_id' => $building->id,
        'nomor_lantai' => 1,
        'nama_lantai' => 'Lantai 1',
    ]);
    $room = Kamar::create([
        'lantai_id' => $floor->id,
        'nomor_kamar' => '1A.01',
        'kapasitas' => 2,
        'tipe_kamar' => 'standar',
        'status' => 'kosong',
    ]);
    $facilitator = User::factory()->create(['status' => 'aktif']);
    $facilitator->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $facilitator->id, 'gedung_id' => $building->id]);

    return compact('building', 'floor', 'room', 'facilitator');
}

it('allows facilitator to add a new room type with pricing and edit room facilities on their assigned building (Gambar 1)', function () {
    $fx = rev28BuildingAndFacilitator();
    $otherBuilding = Gedung::create([
        'kode_gedung' => 'B',
        'nama_gedung' => '(B) Sani',
        'gender_peruntukan' => 'perempuan',
    ]);

    // Forbidden on another building
    $this->actingAs($fx['facilitator'])
        ->post(route('andalas.kamar.room-types.store'), [
            'gedung_id' => $otherBuilding->id,
            'name' => 'Deluxe AC',
            'amount_year' => 5000000,
        ])
        ->assertForbidden();

    // Validation requires at least one rate
    $this->actingAs($fx['facilitator'])
        ->post(route('andalas.kamar.room-types.store'), [
            'gedung_id' => $fx['building']->id,
            'name' => 'Deluxe AC',
        ])
        ->assertSessionHasErrors('amount_year');

    // Add new room type with yearly + monthly rates
    $this->actingAs($fx['facilitator'])
        ->post(route('andalas.kamar.room-types.store'), [
            'gedung_id' => $fx['building']->id,
            'name' => 'Deluxe AC',
            'max_capacity' => 2,
            'facilities' => 'AC, Dipan, Kasur Spring Bed',
            'amount_year' => 5500000,
            'amount_month' => 550000,
            'room_amount_year' => 10000000,
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    expect(RoomType::where('code', 'deluxe_ac')->where('active', true)->exists())->toBeTrue();
    expect(RoomEligibility::allowsType($fx['building']->fresh(), 'deluxe_ac', 2))->toBeTrue();
    expect(ResidenceRate::where('gedung_id', $fx['building']->id)->where('tipe_kamar', 'deluxe_ac')->where('unit', 'year')->value('amount'))->toEqual(5500000);
    expect(ResidenceRate::where('gedung_id', $fx['building']->id)->where('tipe_kamar', 'deluxe_ac')->where('unit', 'month')->value('amount'))->toEqual(550000);

    // Upgrade room to new type and edit custom facilities
    $this->actingAs($fx['facilitator'])
        ->put(route('andalas.kamar.update', $fx['room']), [
            'nomor_kamar' => '1A.01',
            'kapasitas' => 2,
            'tipe_kamar' => 'deluxe_ac',
            'status' => 'kosong',
            'manage_facilities' => true,
            'fasilitas' => 'AC, Kamar Mandi Dalam, Wi-Fi, ac',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $updatedRoom = $fx['room']->fresh();
    expect($updatedRoom->tipe_kamar)->toBe('deluxe_ac')
        ->and($updatedRoom->fasilitas)->toBe('AC, Kamar Mandi Dalam, Wi-Fi')
        ->and(RoomEligibility::roomFacilities($fx['building']->fresh(), 'deluxe_ac', $updatedRoom))
        ->toBe('AC, Kamar Mandi Dalam, Wi-Fi');

    // Clearing all facilities overrides building default cleanly
    $this->actingAs($fx['facilitator'])
        ->put(route('andalas.kamar.update', $updatedRoom), [
            'manage_facilities' => true,
            'fasilitas' => '',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    expect($updatedRoom->fresh()->fasilitas)->toBe('')
        ->and(RoomEligibility::roomFacilities($fx['building']->fresh(), 'deluxe_ac', $updatedRoom->fresh()))
        ->toBe('');
});

it('downloads the new room asset Excel template and imports room inventory matrix atomically (Gambar 2 & 3)', function () {
    $fx = rev28BuildingAndFacilitator();
    $room2 = Kamar::create([
        'lantai_id' => $fx['floor']->id,
        'nomor_kamar' => '1A.02',
        'kapasitas' => 2,
        'tipe_kamar' => 'standar',
        'status' => 'kosong',
    ]);

    // Download new Excel (.xlsx) template
    $response = $this->actingAs($fx['facilitator'])
        ->get(route('andalas.aset.template'))
        ->assertOk();
    expect($response->headers->get('content-type'))
        ->toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    $tmpTemplate = tempnam(sys_get_temp_dir(), 'tpl').'.xlsx';
    file_put_contents($tmpTemplate, $response->streamedContent());
    $book = IOFactory::load($tmpTemplate);
    $sheet = $book->getSheet(0);
    expect($sheet->getCell('A2')->getValue())->toBe('Nomor Kamar')
        ->and($sheet->getCell('B2')->getValue())->toBe('Kasur')
        ->and($sheet->getCell('F2')->getValue())->toBe('Dipan')
        ->and($sheet->getCell('J2')->getValue())->toBe('Meja belajar')
        ->and($sheet->getCell('M2')->getValue())->toBe('Kursi belajar')
        ->and($sheet->getCell('P2')->getValue())->toBe('Lemari pakaian')
        ->and($sheet->getCell('S2')->getValue())->toBe('Lampu kamar')
        ->and($sheet->getCell('A4')->getValue())->toBe('1A.01')
        ->and($sheet->getCell('A5')->getValue())->toBe('1A.02');
    $book->disconnectWorksheets();
    @unlink($tmpTemplate);

    // Build an Excel file matching the client's exact uploaded template (including "Nomo Kamar" header)
    $uploadBook = new Spreadsheet;
    $uploadSheet = $uploadBook->getActiveSheet();
    $uploadSheet->fromArray([
        ['Nomo Kamar', 'Kasur', '', '', '', 'Dipan', '', '', '', 'Meja belajar', '', '', 'Kursi belajar', '', '', 'Lemari pakaian', '', '', 'Lampu kamar', '', ''],
        ['', 'Jumlah yang ada', 'Jenis (Spring Beb/Busa)', 'Jumlah Kurang', 'Catatan (Opsional)', 'Jumlah yang ada', 'Jenis (Dipan Besi/Kayu/Spring Bed)', 'Jumlah Kurang', 'Catatan (Opsional)', 'Jumlah yang ada', 'Jumlah Kurang', 'Catatan (Opsional)', 'Jumlah yang ada', 'Jumlah Kurang', 'Catatan (Opsional)', 'Jumlah yang ada', 'Jumlah Kurang', 'Catatan (Opsional)', 'Jumlah yang ada', 'Jumlah Kurang', 'Catatan (Opsional)'],
        ['1A.01', 2, 'Spring Bed', 0, '', 2, 'Dipan Besi', 1, 'Baut longgar', 2, 0, '', 2, 0, '', 2, 0, '', 1, 1, 'Mati 1'],
        ['1A.02', 2, 'Busa', 1, 'Kempes', 2, 'Kayu', 0, '', 2, 0, '', 2, 0, '', 1, 1, 'Kurang 1', 2, 0, ''],
    ], null, 'A2');

    $tmpUpload = tempnam(sys_get_temp_dir(), 'imp').'.xlsx';
    (new Xlsx($uploadBook))->save($tmpUpload);
    $uploadBook->disconnectWorksheets();

    $uploadedFile = new UploadedFile(
        $tmpUpload,
        'aset-kamar.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        null,
        true,
    );

    $this->actingAs($fx['facilitator'])
        ->post(route('andalas.aset.import'), ['file' => $uploadedFile])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    @unlink($tmpUpload);

    $inv1 = RoomAssetInventory::where('kamar_id', $fx['room']->id)->firstOrFail();
    expect($inv1->kasur_jumlah)->toBe(2)
        ->and($inv1->kasur_jenis)->toBe('Spring Bed')
        ->and($inv1->dipan_jenis)->toBe('Dipan Besi')
        ->and($inv1->dipan_kurang)->toBe(1)
        ->and($inv1->dipan_catatan)->toBe('Baut longgar')
        ->and($inv1->lampu_kurang)->toBe(1);

    $inv2 = RoomAssetInventory::where('kamar_id', $room2->id)->firstOrFail();
    expect($inv2->kasur_jenis)->toBe('Busa')
        ->and($inv2->lemari_kurang)->toBe(1);

    // Manual edit via drawer endpoint + Excel export
    $this->actingAs($fx['facilitator'])
        ->put(route('andalas.aset.room-inventory.save', $fx['room']), [
            'kasur_jumlah' => 2,
            'kasur_jenis' => 'Spring Bed',
            'kasur_kurang' => 0,
            'kasur_catatan' => 'Baru diganti',
            'dipan_jumlah' => 2,
            'dipan_jenis' => 'Dipan Besi',
            'dipan_kurang' => 0,
            'dipan_catatan' => '',
            'meja_jumlah' => 2,
            'meja_kurang' => 0,
            'meja_catatan' => '',
            'kursi_jumlah' => 2,
            'kursi_kurang' => 0,
            'kursi_catatan' => '',
            'lemari_jumlah' => 2,
            'lemari_kurang' => 0,
            'lemari_catatan' => '',
            'lampu_jumlah' => 2,
            'lampu_kurang' => 0,
            'lampu_catatan' => '',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    expect($inv1->fresh()->kasur_catatan)->toBe('Baru diganti')
        ->and($inv1->fresh()->lampu_jumlah)->toBe(2);

    $this->actingAs($fx['facilitator'])
        ->get(route('andalas.aset.export'))
        ->assertOk();

    // Atomic rollback when an invalid room number exists in the Excel file
    $badBook = new Spreadsheet;
    $badBook->getActiveSheet()->fromArray([
        ['Nomor Kamar', 'Kasur', '', '', '', 'Dipan', '', '', '', 'Meja belajar', '', '', 'Kursi belajar', '', '', 'Lemari pakaian', '', '', 'Lampu kamar', '', ''],
        ['', 'Jumlah yang ada', 'Jenis', 'Jumlah Kurang', 'Catatan', 'Jumlah yang ada', 'Jenis', 'Jumlah Kurang', 'Catatan', 'Jumlah yang ada', 'Jumlah Kurang', 'Catatan', 'Jumlah yang ada', 'Jumlah Kurang', 'Catatan', 'Jumlah yang ada', 'Jumlah Kurang', 'Catatan', 'Jumlah yang ada', 'Jumlah Kurang', 'Catatan'],
        ['1A.01', 9, 'Busa', 0, '', 2, 'Kayu', 0, '', 2, 0, '', 2, 0, '', 2, 0, '', 2, 0, ''],
        ['KAMAR-TIDAK-ADA', 2, 'Busa', 0, '', 2, 'Kayu', 0, '', 2, 0, '', 2, 0, '', 2, 0, '', 2, 0, ''],
    ], null, 'A2');
    $tmpBad = tempnam(sys_get_temp_dir(), 'bad').'.xlsx';
    (new Xlsx($badBook))->save($tmpBad);
    $badBook->disconnectWorksheets();

    $badFile = new UploadedFile(
        $tmpBad,
        'aset-bad.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        null,
        true,
    );

    $this->actingAs($fx['facilitator'])
        ->post(route('andalas.aset.import'), ['file' => $badFile])
        ->assertSessionHasErrors('file');
    @unlink($tmpBad);

    // 1A.01 remains unchanged (not 9) because transaction rolled back
    expect($inv1->fresh()->kasur_jumlah)->toBe(2);
});

it('allows facilitator to initiate a past activity and manage attendance in Kelola Rekap (Gambar 4)', function () {
    $fx = rev28BuildingAndFacilitator();
    $period = Periode::create([
        'nama_periode' => '2026/2027',
        'status' => 'aktif',
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2027-07-31',
        'angkatan_maba' => 2026,
    ]);
    $subuh = JenisKegiatan::firstOrCreate(
        ['nama' => 'Sholat Subuh'],
        ['wajib' => true, 'is_other' => false],
    );

    $studentUser = User::factory()->create([
        'nama' => 'Binaan Lampau',
        'nim_nip' => '2611521099',
        'gender' => 'perempuan',
        'status' => 'aktif',
        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
    ]);
    $studentUser->assignRole('mahasiswa');
    $profile = MahasiswaProfil::create([
        'user_id' => $studentUser->id,
        'barcode_code' => 'BC-'.Str::uuid(),
        'angkatan' => 2026,
        'agama' => 'islam',
        'status_huni' => 'aktif',
    ]);
    PenempatanKamar::create([
        'mahasiswa_id' => $profile->id,
        'kamar_id' => $fx['room']->id,
        'periode_id' => $period->id,
        'tanggal_mulai' => '2026-08-15',
        'status' => 'aktif',
    ]);

    // Reject future date when initiating a past activity
    $this->actingAs($fx['facilitator'])
        ->post(route('andalas.kegiatan.store'), [
            'jenis_kegiatan_id' => $subuh->id,
            'is_past_activity' => true,
            'past_date' => '2026-12-30',
        ])
        ->assertSessionHasErrors('past_date');

    // Create past activity on 2026-12-20 without needing live GPS/QR duration
    $this->actingAs($fx['facilitator'])
        ->post(route('andalas.kegiatan.store'), [
            'jenis_kegiatan_id' => $subuh->id,
            'lokasi' => 'Masjid Nurul Ilmi',
            'is_past_activity' => true,
            'past_date' => '2026-12-20',
        ])
        ->assertRedirect(route('fasilitator.jadwal-kegiatan'))
        ->assertSessionHasNoErrors()
        ->assertSessionMissing('activity_session_id');

    $session = AttendanceSession::sole();
    expect($session->closed_at)->not->toBeNull()
        ->and($session->opens_at->copy()->timezone('Asia/Jakarta')->toDateString())->toBe('2026-12-20')
        ->and($session->participants()->where('mahasiswa_id', $profile->id)->exists())->toBeTrue();

    // Day 20 is unlocked (has_session = true) in Kelola Rekap
    $recap = app(MonthlyAttendanceRecapService::class)->buildingRecap($fx['building'], '2026-12');
    $day20 = collect($recap['muslim']['days'])->firstWhere('day', 20);
    expect($day20['has_session'])->toBeTrue();

    // Facilitator can update attendance for that past date via Kelola Rekap
    $this->actingAs($fx['facilitator'])
        ->postJson(route('andalas.absensi.rekap.spreadsheet'), [
            'gedung_id' => $fx['building']->id,
            'month' => '2026-12',
            'mode' => 'muslim',
            'changes' => [
                ['mahasiswa_id' => $profile->id, 'date' => '2026-12-20', 'code' => 'H'],
            ],
        ])
        ->assertOk();

    $updatedRecap = app(MonthlyAttendanceRecapService::class)->buildingRecap($fx['building'], '2026-12');
    $studentRow = collect($updatedRecap['muslim']['rows'])->firstWhere('mahasiswa_id', $profile->id);
    expect($studentRow['days'][20])->toBe('H')
        ->and($studentRow['hadir'])->toBe(1);
});
