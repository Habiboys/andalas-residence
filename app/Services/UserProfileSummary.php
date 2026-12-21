<?php

namespace App\Services;

use App\Enums\ClientProfileCategory;
use App\Models\User;

class UserProfileSummary
{
    /** @return array{category: string, residence: string, account: string, sections: list<array{title: string, fields: array<string, string|null>}>} */
    public function forUser(User $user): array
    {
        $user->loadMissing('roles', 'mahasiswaProfil.prodi.departemen.faculty', 'mahasiswaProfil.city.province', 'mahasiswaProfil.periode', 'mahasiswaProfil.penempatanKamar.kamar.lantai.gedung');
        $student = $user->mahasiswaProfil;
        $life = app(ResidenceLifecycle::class);
        $category = match ($user->client_profile_category) {
            ClientProfileCategory::Student => 'Mahasiswa lokal',
            ClientProfileCategory::LocalKipk => 'Mahasiswa lokal KIP-K',
            ClientProfileCategory::LocalNonKipk => 'Mahasiswa lokal non-KIP-K',
            ClientProfileCategory::InternationalStudent => 'Mahasiswa internasional berbayar',
            ClientProfileCategory::InternationalFreeFacility => 'Mahasiswa internasional fasilitas gratis',
            ClientProfileCategory::NonStudent => 'Nonmahasiswa',
            ClientProfileCategory::Asn => 'ASN / Dosen (Rusun ASN)',
            ClientProfileCategory::Parent => 'Orang tua',
            default => 'Petugas internal',
        };
        $isAsn = $user->client_profile_category === ClientProfileCategory::Asn;
        $residence = $student ? match ($life->state($student)) {
            'binaan' => 'Penghuni aktif — binaan',
            'hunian' => $isAsn ? 'Penghuni aktif — Rusun ASN' : 'Penghuni aktif — hunian biasa',
            'alumni' => $isAsn ? 'Pernah menghuni Rusun ASN' : 'Alumni asrama',
            'riwayat_perlu_verifikasi' => 'Riwayat hunian perlu verifikasi',
            default => 'Belum pernah tinggal',
        } : 'Tidak berlaku';
        $account = $user->status === 'aktif' ? 'Aktif' : match ($user->inactive_reason) {
            'letter_issued' => 'Nonaktif setelah surat terbit — dapat daftar kembali',
            'admin_blocked' => 'Nonaktif oleh admin',
            default => 'Nonaktif',
        };
        $roleLabel = $user->roles->pluck('name')->map(function (string $role) use ($isAsn): string {
            if ($role === 'mahasiswa' && $isAsn) {
                return 'ASN / Dosen';
            }

            return ucfirst(str_replace('_', ' ', $role));
        })->implode(', ');
        $sections = [
            ['title' => 'Identitas dan akun', 'fields' => [
                'Nama lengkap' => $user->nama,
                ($isAsn ? 'NIP / Nomor identitas' : 'NIM / Nomor identitas') => $user->hasPendingNim() ? 'Belum diisi (dapat dilengkapi nanti)' : $user->nim_nip,
                'Email' => $user->email,
                ...($student ? ['Email pribadi' => $student->email_pribadi ?? ($user->sso_id ? null : $user->email)] : []),
                'Nomor telepon' => $user->no_hp,
                ...($student && ! $isAsn ? ['No. HP / WA Orang Tua / Wali' => $student->no_hp_orang_tua] : []),
                'Jenis kelamin' => $user->gender ? ucfirst(str_replace('_', ' ', $user->gender)) : null,
                ...($student ? ['Agama' => $student->agamaLabel()] : []),
                'Peran akses' => $roleLabel,
                'Status akun' => $account,
                'Kategori akun' => $category,
            ]],
        ];
        if ($student) {
            $placement = $student->penempatanKamar->firstWhere('status', 'aktif');
            $legacy = $life->legacy($student);
            $academicFields = $isAsn
                ? [
                    'Unit kerja / instansi' => $student->unit_kerja,
                    'Jalur hunian' => 'Rusun ASN (khusus ASN / Dosen)',
                ]
                : ($student->is_external_campus
                    ? [
                        'Asal kampus' => $student->external_campus_name ?? 'Luar Kampus UNAND',
                        'Program studi / jurusan' => $student->external_program_name,
                        'Angkatan' => $student->angkatan === null ? null : (string) $student->angkatan,
                    ]
                    : [
                        'Angkatan' => $student->angkatan === null ? null : (string) $student->angkatan,
                        'Fakultas' => $student->prodi?->departemen?->faculty?->name,
                        'Departemen' => $student->prodi?->departemen?->name,
                        'Program studi' => $student->prodi?->name,
                        'Jenjang' => $student->prodi?->jenjang,
                        ...($student->prodi && in_array($student->prodi->jenjang, ['S2', 'S3'], true) ? [
                            'Jalur pendaftaran asrama' => 'Internasional / S2 / S3',
                        ] : []),
                    ]);
            $originFields = $student->is_international
                ? [
                    'Negara asal' => $student->origin_country,
                    'Kota asal' => $student->origin_city,
                ]
                : [
                    'Kota / kabupaten' => $student->city?->name,
                    'Provinsi' => $student->city?->province?->name,
                ];
            $sections[] = ['title' => $isAsn ? 'Data kepegawaian dan asal' : 'Data akademik dan asal', 'fields' => [
                ...$academicFields,
                ($student->isInternationalOrPostgrad() ? 'NIK / Nomor Passport' : 'NIK') => $student->nik,
                'Alamat lengkap' => $student->alamat,
                ...$originFields,
            ]];
            $sections[] = ['title' => 'Status dan riwayat hunian', 'fields' => [
                'Status hunian' => $residence,
                'Status administrasi hunian' => ucfirst(str_replace('_', ' ', $student->status_huni)),
                ...(! $isAsn ? ['KIP-K untuk penerimaan aktif' => $life->isKipk($student) ? 'Memenuhi syarat KIP-K' : 'Tidak memenuhi syarat KIP-K pada penerimaan aktif'] : []),
                'Periode hunian tercatat' => $student->periode?->nama_periode,
                'Gedung saat ini' => $placement?->kamar?->lantai?->gedung?->nama_gedung,
                'Lantai' => $placement ? (string) $placement->kamar?->lantai?->nomor_lantai : null,
                ($isAsn ? 'Nomor unit' : 'Nomor kamar') => $placement?->kamar?->nomor_kamar,
                ($isAsn ? 'Tipe unit' : 'Tipe kamar') => $placement?->kamar?->tipe_kamar,
                'Mulai hunian aktif' => $placement?->tanggal_mulai?->format('d-m-Y'),
                'Selesai hunian aktif' => $placement?->tanggal_selesai?->format('d-m-Y'),
                ...(! $isAsn ? ['Arsip alumni lama' => $legacy ? 'Terdata dalam arsip alumni' : 'Tidak terdata dalam arsip alumni lama'] : []),
                'Riwayat masa tinggal berakhir' => $life->hasEndedStay($student) ? 'Ada' : 'Belum ada',
            ]];
        }

        return compact('category', 'residence', 'account', 'sections');
    }
}
