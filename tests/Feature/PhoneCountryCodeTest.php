<?php

use App\Models\City;
use App\Models\Departemen;
use App\Models\Faculty;
use App\Models\Prodi;
use App\Models\Province;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;

test('users can register and update housing and profile phone numbers with international country codes', function () {
    $this->seed(RolePermissionSeeder::class);

    $faculty = Faculty::create(['name' => 'Teknik', 'code' => 'FT']);
    $dept = Departemen::create(['faculty_id' => $faculty->id, 'name' => 'Informatika']);
    $prodi = Prodi::create(['departemen_id' => $dept->id, 'name' => 'Sistem Informasi', 'jenjang' => 'S1']);
    $province = Province::create(['name' => 'Sumatera Barat']);
    $city = City::create(['province_id' => $province->id, 'name' => 'Kota Padang']);

    $this->post(route('register'), [
        'client_profile_category' => 'local_student',
        'nim_nip' => '2611529001',
        'nama' => 'Mahasiswa Kode Negara',
        'email' => 'mhs.kode@gmail.com',
        'no_hp' => '+6281234567890',
        'gender' => 'laki_laki',
        'agama' => 'islam',
        'faculty_id' => $faculty->id,
        'departemen_id' => $dept->id,
        'prodi_id' => $prodi->id,
        'password' => 'Password123!',
        'password_confirmation' => 'Password123!',
    ])->assertRedirect();

    $user = User::where('email', 'mhs.kode@gmail.com')->firstOrFail();
    $user->forceFill(['email_verified_at' => now()])->save();
    expect($user->no_hp)->toBe('+6281234567890');

    // Update housing profile with international country codes (+60 Malaysia & +81 Japan)
    $this->actingAs($user)
        ->post(route('residence.housing-profile'), [
            'nama' => 'Mahasiswa Kode Negara',
            'gender' => 'laki_laki',
            'agama' => 'islam',
            'prodi_id' => $prodi->id,
            'nik' => '1371010101019001',
            'no_hp' => '+60123456789',
            'no_hp_orang_tua' => '+819012345678',
            'city_id' => $city->id,
            'alamat' => 'Jl. Limau Manis No. 10',
        ])
        ->assertSessionHasNoErrors();

    expect($user->fresh()->no_hp)->toBe('+60123456789')
        ->and($user->mahasiswaProfil->fresh()->no_hp_orang_tua)->toBe('+819012345678');

    // Update settings profile with another country code (+65 Singapore)
    $this->actingAs($user)
        ->patch(route('profile.update'), [
            'name' => 'Mahasiswa Kode Negara',
            'email' => 'mhs.kode@gmail.com',
            'no_hp' => '+6591234567',
            'no_hp_orang_tua' => '+6281398765432',
        ])
        ->assertSessionHasNoErrors();

    expect($user->fresh()->no_hp)->toBe('+6591234567')
        ->and($user->mahasiswaProfil->fresh()->no_hp_orang_tua)->toBe('+6281398765432');
});
