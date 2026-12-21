<?php

use App\Enums\ClientProfileCategory;
use App\Enums\TagihanStatus;
use App\Mail\PaymentReceiptMail;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\MahasiswaProfil;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\Tagihan;
use App\Models\TagihanItem;
use App\Models\User;
use App\Services\UserProfileSummary;
use Database\Seeders\RolePermissionSeeder;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('exposes ASN building flags to ASN fasilitator across dashboard, residents, pre-placement, and checkout pages', function (): void {
    $asnBuilding = Gedung::firstOrCreate(
        ['kode_gedung' => 'ASN'],
        [
            'nama_gedung' => 'Rusun ASN',
            'gender_peruntukan' => 'campuran',
            'allowed_categories' => ['asn'],
        ],
    );
    $floor = Lantai::firstOrCreate(
        ['gedung_id' => $asnBuilding->id, 'nomor_lantai' => 1],
        ['nama_lantai' => 'Lantai 1'],
    );
    Kamar::firstOrCreate(
        ['lantai_id' => $floor->id, 'nomor_kamar' => 'ASN-101'],
        ['tipe_kamar' => 'asn', 'kapasitas' => 1, 'status' => 'kosong'],
    );

    $fasAsn = User::factory()->create(['nama' => 'Fasilitator ASN']);
    $fasAsn->assignRole('fasilitator');
    FasilitatorWilayah::create(['user_id' => $fasAsn->id, 'gedung_id' => $asnBuilding->id]);

    $this->actingAs($fasAsn)
        ->get('/fasilitator/dashboard')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('assigned_building.is_asn', true)
            ->where('assigned_building.supports_binaan', false)
            ->where('assigned_building.requires_go', false)
            ->where('initialUser.assigned_building_is_asn', true)
            ->where('initialUser.assigned_building_supports_binaan', false)
            ->where('initialUser.assigned_building_requires_go', false)
        );

    $this->actingAs($fasAsn)
        ->get('/fasilitator/mahasiswa')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('is_asn_building', true));

    $this->actingAs($fasAsn)
        ->get('/fasilitator/penempatan-penghuni')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('is_asn_building', true));

    $this->actingAs($fasAsn)
        ->get('/fasilitator/checkout-approval')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('is_asn_building', true)
            ->where('requires_go_building', false)
        );
});

it('exposes ASN resident flags and uses Rusun ASN unit terminology in profile summary and payment receipt email', function (): void {
    $asnBuilding = Gedung::firstOrCreate(
        ['kode_gedung' => 'ASN'],
        [
            'nama_gedung' => 'Rusun ASN',
            'gender_peruntukan' => 'campuran',
            'allowed_categories' => ['asn'],
        ],
    );
    $floor = Lantai::firstOrCreate(
        ['gedung_id' => $asnBuilding->id, 'nomor_lantai' => 2],
        ['nama_lantai' => 'Lantai 2'],
    );
    $unit = Kamar::firstOrCreate(
        ['lantai_id' => $floor->id, 'nomor_kamar' => 'ASN-201'],
        ['tipe_kamar' => 'asn', 'kapasitas' => 1, 'status' => 'penuh'],
    );

    $asnUser = User::factory()->create([
        'nama' => 'Dr. Andi Dosen',
        'nim_nip' => '198001012010121001',
        'email' => 'andi@unand.ac.id',
        'client_profile_category' => ClientProfileCategory::Asn,
    ]);
    $asnUser->assignRole('mahasiswa');

    $profile = MahasiswaProfil::create([
        'user_id' => $asnUser->id,
        'barcode_code' => 'BC-ASN-201',
        'unit_kerja' => 'Fakultas Teknik',
        'status_huni' => 'aktif',
    ]);
    PenempatanKamar::create([
        'mahasiswa_id' => $profile->id,
        'kamar_id' => $unit->id,
        'tanggal_mulai' => now()->toDateString(),
        'status' => 'aktif',
    ]);

    $this->actingAs($asnUser)
        ->get('/mahasiswa/detail-kamar')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('is_asn', true));

    $this->actingAs($asnUser)
        ->get('/mahasiswa/checkout')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('is_asn', true)
            ->where('requires_go_inspection', false)
        );

    $summary = app(UserProfileSummary::class)->forUser($asnUser->fresh(['mahasiswaProfil.penempatanKamar.kamar.lantai.gedung']));
    expect($summary['residence'])->toBe('Penghuni aktif — Rusun ASN');
    $fieldLabels = collect($summary['sections'])->flatMap(fn (array $section): array => array_keys($section['fields']))->all();
    expect($fieldLabels)
        ->toContain('Nomor unit', 'Tipe unit', 'NIP / Nomor identitas', 'Unit kerja / instansi')
        ->not->toContain('Arsip alumni lama', 'KIP-K untuk penerimaan aktif', 'No. HP / WA Orang Tua / Wali');

    $invoice = Tagihan::create([
        'nomor' => 'INV-ASN-0001',
        'mahasiswa_id' => $profile->id,
        'total' => 1200000,
        'total_dibayar' => 1200000,
        'status' => TagihanStatus::Lunas,
    ]);
    TagihanItem::create([
        'tagihan_id' => $invoice->id,
        'deskripsi' => 'Sewa Rusun ASN Unit ASN-201',
        'kuantitas' => 1,
        'harga_satuan' => 1200000,
        'jumlah' => 1200000,
    ]);
    $payment = Pembayaran::create([
        'tagihan_id' => $invoice->id,
        'mahasiswa_id' => $profile->id,
        'kode_transaksi' => 'PAY-ASN-001',
        'nominal' => 1200000,
        'jenis_pembayaran' => 'sewa_asrama',
        'metode_pembayaran' => 'transfer_bank',
        'status' => 'lunas',
    ]);

    $html = (new PaymentReceiptMail($payment->load('tagihan.items', 'mahasiswa.user', 'mahasiswa.penempatanKamar.kamar.lantai.gedung')))->render();
    expect($html)
        ->toContain('NIP / Identitas')
        ->toContain('Gedung / Unit')
        ->toContain('Unit ASN-201');
});
