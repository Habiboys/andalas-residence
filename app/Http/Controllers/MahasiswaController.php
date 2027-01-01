<?php

namespace App\Http\Controllers;

use App\Actions\Dev\ResetResidentAccounts;
use App\Actions\Fortify\CreateNewUser;
use App\Actions\Registration\CreateTemporaryStay;
use App\Models\Gedung;
use App\Models\MahasiswaProfil;
use App\Services\AuditLogService;
use App\Services\ResidenceBuildingAccess;
use App\Services\StudentCohort;
use App\Services\UserProfileSummary;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Symfony\Component\HttpFoundation\StreamedResponse;

class MahasiswaController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $this->authorizePermission($request, 'mahasiswa.create');

        $request->validate(['status_huni' => ['prohibited']]);
        $user = app(CreateNewUser::class)->create([
            ...$request->all(),
            'password_confirmation' => $request->input('password'),
        ]);
        $mhs = $user->mahasiswaProfil;
        $validated = ['nama' => $user->nama];

        AuditLogService::log($request->user(), 'create_mahasiswa', $mhs, null, $mhs->toArray(), $request);

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Data penghuni {$validated['nama']} berhasil ditambahkan.",
        ]);
    }

    public function update(Request $request, MahasiswaProfil $mahasiswa): RedirectResponse
    {
        $this->authorizePermission($request, 'mahasiswa.update');

        if ($request->user()->hasRole('fasilitator') && ! $request->user()->hasRole('superadmin')) {
            $buildingIds = ResidenceBuildingAccess::ids($request->user());
            $inAssignedBuilding = $buildingIds !== [] && (
                $mahasiswa->penempatanKamar()
                    ->where('status', 'aktif')
                    ->whereHas('kamar.lantai', fn ($floors) => $floors->whereIn('gedung_id', $buildingIds))
                    ->exists()
                || $mahasiswa->residenceRegistrations()
                    ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
                    ->whereNull('ended_at')
                    ->whereNull('keys_returned_at')
                    ->whereHas('reservedRoom.lantai', fn ($floors) => $floors->whereIn('gedung_id', $buildingIds))
                    ->exists()
            );

            abort_unless($inAssignedBuilding, 403, 'Anda hanya dapat mengubah data penghuni pada gedung penugasan Anda.');
        }

        $targetCategory = $request->input('client_profile_category', $mahasiswa->user->client_profile_category?->value);
        $isNonStudent = in_array($targetCategory, ['non_student', 'asn'], true);
        $academicChanged = $request->filled('prodi_id') || $request->filled('faculty_id') || $request->filled('departemen_id');

        $validated = $request->validate([
            'nim_nip' => 'sometimes|nullable|string|max:50|unique:users,nim_nip,'.$mahasiswa->user_id,
            'nama' => 'sometimes|string|max:150',
            'email' => 'sometimes|email|unique:users,email,'.$mahasiswa->user_id,
            'password' => 'nullable|string|min:8',
            'no_hp' => 'nullable|string|max:20',
            'no_hp_orang_tua' => 'nullable|string|max:20',
            'faculty_id' => [Rule::excludeIf($isNonStudent), Rule::requiredIf($academicChanged && ! $isNonStudent), 'nullable', 'uuid', 'exists:faculty,id'],
            'departemen_id' => [Rule::excludeIf($isNonStudent), Rule::requiredIf($academicChanged && ! $isNonStudent), 'nullable', 'uuid', Rule::exists('departemen', 'id')->where('faculty_id', $request->input('faculty_id'))],
            'prodi_id' => [Rule::excludeIf($isNonStudent), Rule::requiredIf($academicChanged && ! $isNonStudent), 'nullable', 'uuid', Rule::exists('prodi', 'id')->where('departemen_id', $request->input('departemen_id'))],
            'periode_id' => 'prohibited',
            'client_profile_category' => ['sometimes', Rule::in(['student', 'local_kipk', 'local_non_kipk', 'international_student', 'international_free_facility', 'non_student', 'asn'])],
            'gender' => 'sometimes|in:laki_laki,perempuan',
            'agama' => ['sometimes', 'nullable', Rule::in(array_keys(MahasiswaProfil::RELIGIONS))],

            'status_huni' => 'prohibited',
        ]);

        $category = $validated['client_profile_category'] ?? $mahasiswa->user->client_profile_category?->value;
        $effectiveNim = trim((string) ($validated['nim_nip'] ?? $mahasiswa->user->nim_nip ?? ''));
        if (in_array($category, ['non_student', 'asn'], true)) {
            $validated['angkatan'] = null;
        } elseif ($effectiveNim !== '' && preg_match('/^\d{4,50}$/D', $effectiveNim) === 1) {
            $validated['angkatan'] = StudentCohort::fromNim($effectiveNim);
        } elseif (array_key_exists('nim_nip', $validated) && filled($validated['nim_nip']) && ! $mahasiswa->is_external_campus && ! $mahasiswa->is_international) {
            $validated['angkatan'] = StudentCohort::fromNim($effectiveNim);
        } else {
            $validated['angkatan'] = $mahasiswa->angkatan;
        }
        if ($isNonStudent) {
            $validated['prodi_id'] = null;
        } elseif (! $academicChanged) {
            unset($validated['prodi_id']);
        }

        DB::transaction(function () use ($validated, $mahasiswa, $isNonStudent) {
            $mahasiswa = MahasiswaProfil::query()->lockForUpdate()->findOrFail($mahasiswa->id);
            if (isset($validated['client_profile_category']) && $validated['client_profile_category'] !== $mahasiswa->user->client_profile_category?->value
                && $mahasiswa->residenceRegistrations()->whereIn('status', ['submitted', 'verified', 'accepted'])->exists()) {
                throw ValidationException::withMessages(['client_profile_category' => 'Kategori tidak dapat diubah saat pendaftaran sedang diproses atau sudah diterima.']);
            }
            $userData = array_filter(Arr::only($validated, ['nim_nip', 'nama', 'email', 'no_hp', 'client_profile_category', 'gender']));
            if (! empty($validated['password'])) {
                $userData['password'] = Hash::make($validated['password']);
            }
            if ($userData) {
                $mahasiswa->user->update($userData);
            }

            $profilData = Arr::only($validated, ['prodi_id', 'angkatan']);
            if (array_key_exists('no_hp_orang_tua', $validated)) {
                $profilData['no_hp_orang_tua'] = $isNonStudent ? null : (filled($validated['no_hp_orang_tua']) ? trim((string) $validated['no_hp_orang_tua']) : null);
            }
            if (filled($validated['agama'] ?? null)) {
                $profilData['agama'] = $validated['agama'];
            }
            if ($profilData) {
                $mahasiswa->update($profilData);
            }
        });

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Data penghuni {$mahasiswa->user?->nama} diperbarui.",
        ]);
    }

    public function destroy(Request $request, MahasiswaProfil $mahasiswa): RedirectResponse
    {
        $this->authorizePermission($request, 'mahasiswa.delete');

        $mahasiswa->loadMissing('user');
        $residentName = $mahasiswa->user?->nama ?? 'Penghuni';
        $before = [
            'mahasiswa_id' => $mahasiswa->id,
            'user_id' => $mahasiswa->user_id,
            'nama' => $residentName,
            'nim_nip' => $mahasiswa->user?->nim_nip,
            'email' => $mahasiswa->user?->email,
        ];

        $result = app(ResetResidentAccounts::class)->deleteSingleResident($mahasiswa);

        AuditLogService::log($request->user(), 'delete_mahasiswa', $mahasiswa, $before, [
            'deleted_counts' => $result['deleted_counts'],
            'rooms_recalculated' => $result['rooms_recalculated'],
        ], $request);

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => "Data penghuni {$residentName} berhasil dihapus.",
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $this->authorizeAnyPermission($request, ['mahasiswa.view', 'registration.review']);

        $isFacilitator = $request->user()->hasRole('fasilitator') && ! $request->user()->hasRole('superadmin');
        $scopedBuildingIds = $isFacilitator ? ResidenceBuildingAccess::ids($request->user()) : null;

        $search = mb_strtolower(trim((string) $request->query('search', '')));
        $gedungId = trim((string) $request->query('gedung_id', ''));
        if ($scopedBuildingIds !== null) {
            if ($gedungId === '__unassigned__' || ($gedungId !== '' && ! in_array($gedungId, $scopedBuildingIds, true))) {
                $gedungId = '';
            }
        }
        $categoryFilter = trim((string) $request->query('category', ''));
        $residenceFilter = trim((string) $request->query('residence', ''));
        $prodiFilter = trim((string) $request->query('prodi', ''));
        $angkatanFilter = trim((string) $request->query('angkatan', ''));
        $statusHuniFilter = trim((string) $request->query('status_huni', ''));

        $profileSummary = app(UserProfileSummary::class);

        $residents = MahasiswaProfil::query()
            ->whereDoesntHave('user.roles', fn ($query) => $query->where('name', CreateTemporaryStay::OCCUPANT_ROLE))
            ->with([
                'user.roles',
                'prodi.departemen.faculty',
                'city.province',
                'periode',
                'penempatanKamar' => fn ($query) => $query->with('kamar.lantai.gedung')->latest('tanggal_mulai'),
                'residenceRegistrations' => fn ($query) => $query
                    ->whereIn('status', ['submitted', 'verified', 'accepted'])
                    ->with('reservedRoom.lantai.gedung')
                    ->latest(),
            ])
            ->get()
            ->map(function (MahasiswaProfil $student) use ($profileSummary): array {
                $student->user->setRelation('mahasiswaProfil', $student);
                $summary = $profileSummary->forUser($student->user);
                $activePlacement = $student->penempatanKamar->firstWhere('status', 'aktif');
                $openRegistration = $student->residenceRegistrations->first(fn ($reg) => $reg->reservedRoom !== null);
                $room = $activePlacement !== null ? $activePlacement->kamar : $openRegistration?->reservedRoom;
                $building = $room?->lantai?->gedung;

                return [
                    'student' => $student,
                    'summary' => $summary,
                    'gedung_id' => $building?->id,
                    'gedung_nama' => $building !== null ? $building->nama_gedung : '',
                    'kamar_nomor' => $room !== null ? $room->nomor_kamar : '',
                ];
            })
            ->filter(function (array $row) use ($scopedBuildingIds, $search, $gedungId, $categoryFilter, $residenceFilter, $prodiFilter, $angkatanFilter, $statusHuniFilter): bool {
                /** @var MahasiswaProfil $student */
                $student = $row['student'];
                $summary = $row['summary'];

                if ($scopedBuildingIds !== null) {
                    if ($row['gedung_id'] === null || ! in_array($row['gedung_id'], $scopedBuildingIds, true)) {
                        return false;
                    }
                }

                if ($gedungId === '__unassigned__') {
                    if ($row['gedung_id'] !== null) {
                        return false;
                    }
                } elseif ($gedungId !== '' && $row['gedung_id'] !== $gedungId) {
                    return false;
                }
                if ($categoryFilter !== '' && $summary['category'] !== $categoryFilter) {
                    return false;
                }
                if ($residenceFilter !== '' && $summary['residence'] !== $residenceFilter) {
                    return false;
                }
                $prodiName = $student->prodi !== null ? $student->prodi->name : '';
                if ($prodiFilter !== '' && $prodiName !== $prodiFilter) {
                    return false;
                }
                if ($angkatanFilter !== '' && (string) ($student->angkatan ?? '') !== $angkatanFilter) {
                    return false;
                }
                if ($statusHuniFilter !== '' && (string) ($student->status_huni ?? '') !== $statusHuniFilter) {
                    return false;
                }
                if ($search !== '') {
                    $haystack = mb_strtolower(implode(' ', [
                        $student->user->nim_nip ?? '',
                        $student->user->nama,
                        $student->user->email,
                        $prodiName,
                        (string) ($student->angkatan ?? ''),
                        $row['gedung_nama'],
                        $row['kamar_nomor'],
                    ]));
                    if (! str_contains($haystack, $search)) {
                        return false;
                    }
                }

                return true;
            })
            ->values();

        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Data Penghuni');

        $selectedGedung = ($gedungId !== '' && $gedungId !== '__unassigned__')
            ? Gedung::query()->whereKey($gedungId)->first()
            : null;
        if ($scopedBuildingIds !== null && $selectedGedung === null) {
            $scopedNames = Gedung::query()->whereIn('id', $scopedBuildingIds)->orderBy('kode_gedung')->pluck('nama_gedung')->all();
            $buildingLabel = $scopedNames !== [] ? implode(', ', $scopedNames) : 'Asrama Penugasan';
        } else {
            $buildingLabel = $gedungId === '__unassigned__'
                ? 'Belum Ditempatkan'
                : ($selectedGedung !== null ? $selectedGedung->nama_gedung : ($gedungId !== '' ? 'Asrama Terpilih' : 'Semua Asrama'));
        }

        $sheet->setCellValue('A1', 'DATA PENGHUNI ASRAMA — ANDALAS RESIDENCE');
        $sheet->getStyle('A1')->getFont()->setBold(true)->setSize(13);
        $sheet->setCellValue('A2', 'Diekspor: '.now()->format('d/m/Y H:i')." WIB · Asrama: {$buildingLabel} · Total: {$residents->count()} penghuni");
        $sheet->getStyle('A2')->getFont()->setItalic(true)->setSize(10)->getColor()->setARGB('FF4B5563');

        $headers = [
            'No',
            'NIM / NIP / Identitas',
            'Nama Lengkap',
            'Email',
            'No. HP',
            'No. HP / WA Orang Tua',
            'Jenis Kelamin',
            'Kategori Penghuni',
            'Asrama / Gedung',
            'Kamar',
            'Program Studi',
            'Angkatan',
            'Status Hunian',
            'Status Administrasi',
        ];

        $headerRow = 4;
        foreach ($headers as $idx => $label) {
            $col = Coordinate::stringFromColumnIndex($idx + 1);
            $sheet->setCellValue("{$col}{$headerRow}", $label);
        }
        $lastCol = Coordinate::stringFromColumnIndex(count($headers));
        $headerStyle = $sheet->getStyle("A{$headerRow}:{$lastCol}{$headerRow}");
        $headerStyle->getFont()->setBold(true)->getColor()->setARGB('FFFFFFFF');
        $headerStyle->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FF15803D');
        $headerStyle->getAlignment()
            ->setHorizontal(Alignment::HORIZONTAL_CENTER)
            ->setVertical(Alignment::VERTICAL_CENTER)
            ->setWrapText(true);
        $sheet->getRowDimension($headerRow)->setRowHeight(24);

        $genderLabels = [
            'laki_laki' => 'Laki-laki',
            'perempuan' => 'Perempuan',
        ];
        $statusLabels = [
            'aktif' => 'Aktif',
            'calon' => 'Calon Penghuni',
            'keluar' => 'Sudah Keluar',
            'nonaktif' => 'Nonaktif',
        ];

        $rowNum = $headerRow + 1;
        foreach ($residents as $index => $item) {
            /** @var MahasiswaProfil $student */
            $student = $item['student'];
            $summary = $item['summary'];
            $gender = $student->user->gender ?? '';
            $statusHuni = (string) ($student->status_huni ?? 'calon');
            $prodiName = $student->prodi !== null ? $student->prodi->name : '-';

            $sheet->setCellValue("A{$rowNum}", $index + 1);
            $sheet->setCellValueExplicit("B{$rowNum}", (string) ($student->user->nim_nip ?? '-'), DataType::TYPE_STRING);
            $sheet->setCellValue("C{$rowNum}", $student->user->nama);
            $sheet->setCellValue("D{$rowNum}", $student->user->email);
            $sheet->setCellValueExplicit("E{$rowNum}", (string) ($student->user->no_hp ?? '-'), DataType::TYPE_STRING);
            $sheet->setCellValueExplicit("F{$rowNum}", (string) ($student->no_hp_orang_tua ?: '-'), DataType::TYPE_STRING);
            $sheet->setCellValue("G{$rowNum}", $genderLabels[$gender] ?? '-');
            $sheet->setCellValue("H{$rowNum}", $summary['category']);
            $sheet->setCellValue("I{$rowNum}", $item['gedung_nama'] !== '' ? $item['gedung_nama'] : '-');
            $sheet->setCellValueExplicit("J{$rowNum}", $item['kamar_nomor'] !== '' ? $item['kamar_nomor'] : '-', DataType::TYPE_STRING);
            $sheet->setCellValue("K{$rowNum}", $prodiName);
            $sheet->setCellValue("L{$rowNum}", (string) ($student->angkatan ?? '-'));
            $sheet->setCellValue("M{$rowNum}", $summary['residence']);
            $sheet->setCellValue("N{$rowNum}", array_key_exists($statusHuni, $statusLabels) ? $statusLabels[$statusHuni] : ucfirst($statusHuni));

            $rowNum++;
        }

        $lastDataRow = max($headerRow, $rowNum - 1);
        $sheet->getStyle("A{$headerRow}:{$lastCol}{$lastDataRow}")->getBorders()->getAllBorders()
            ->setBorderStyle(Border::BORDER_THIN)
            ->getColor()->setARGB('FFD1D5DB');

        $widths = [
            'A' => 6,
            'B' => 18,
            'C' => 28,
            'D' => 28,
            'E' => 16,
            'F' => 18,
            'G' => 14,
            'H' => 24,
            'I' => 24,
            'J' => 12,
            'K' => 26,
            'L' => 11,
            'M' => 22,
            'N' => 18,
        ];
        foreach ($widths as $col => $width) {
            $sheet->getColumnDimension($col)->setWidth($width);
        }

        $filename = 'data-penghuni-'.now()->format('Ymd-Hi').'.xlsx';

        return new StreamedResponse(function () use ($spreadsheet): void {
            $writer = new Xlsx($spreadsheet);
            $writer->save('php://output');
        }, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
            'Cache-Control' => 'private, no-store',
        ]);
    }
}
