<?php

namespace App\Http\Controllers;

use App\Models\Aset;
use App\Models\FasilitasUmum;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\RoomAssetInventory;
use App\Models\RoomInspectionFinding;
use App\Models\StokAset;
use App\Models\User;
use App\Services\AuditLogService;
use App\Services\ResidenceBuildingAccess;
use App\Services\RoomAssetSpreadsheetService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\IOFactory;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AsetController extends Controller
{
    private const IMPORT_COLUMNS = ['kode_gedung', 'nomor_lantai', 'nomor_kamar', 'kode_stok', 'jumlah', 'kode_inventaris', 'kondisi'];

    public function store(Request $request): RedirectResponse
    {
        $this->authorizePermission($request, 'aset.create');
        $this->saveAsset($request->user(), $request->all());

        return back()->with('toast', ['type' => 'success', 'message' => 'Aset berhasil ditempatkan.']);
    }

    public function update(Request $request, Aset $aset): RedirectResponse
    {
        $this->authorizePermission($request, 'aset.update');
        $this->saveAsset($request->user(), $request->all(), $aset);

        return back()->with('toast', ['type' => 'success', 'message' => 'Pendataan aset diperbarui.']);
    }

    private function saveAsset(User $user, array $input, ?Aset $asset = null): Aset
    {
        $data = Validator::make($input, [
            'stok_aset_id' => ['required', 'uuid', 'exists:stok_aset,id'],
            'jumlah' => ['required', 'integer', 'min:1', 'max:1000000'],
            'kamar_id' => ['nullable', 'required_without:fasilitas_umum_id', 'prohibits:fasilitas_umum_id', 'uuid', 'exists:kamar,id'],
            'fasilitas_umum_id' => ['nullable', 'required_without:kamar_id', 'prohibits:kamar_id', 'uuid', 'exists:fasilitas_umum,id'],
            'kode_inventaris' => ['required', 'string', 'max:50', Rule::unique('aset', 'kode_inventaris')->ignore($asset)],
            'kondisi' => ['required', 'in:baik,rusak_ringan,rusak_berat,hilang'],
            'nilai_aset' => ['nullable', 'numeric', 'min:0'],
        ])->validate();
        $this->authorizeLocation($user, $data['kamar_id'] ?? null, $data['fasilitas_umum_id'] ?? null);
        if ($asset) {
            $this->authorizeLocation($user, $asset->kamar_id, $asset->fasilitas_umum_id);
            if ($asset->stok_aset_id && $asset->stok_aset_id !== $data['stok_aset_id']) {
                throw ValidationException::withMessages(['stok_aset_id' => 'Jenis stok pada pendataan yang sudah tersimpan tidak dapat diganti.']);
            }
        }

        return DB::transaction(function () use ($asset, $data): Aset {
            $stock = StokAset::lockForUpdate()->findOrFail($data['stok_aset_id']);
            $asset = $asset ? Aset::lockForUpdate()->findOrFail($asset->id) : new Aset;
            $allocated = (int) $stock->aset()->when($asset->exists, fn ($query) => $query->where('id', '!=', $asset->id))->sum('jumlah');
            if ($allocated + $data['jumlah'] > $stock->jumlah_total) {
                throw ValidationException::withMessages(['jumlah' => 'Jumlah melebihi stok tersedia ('.max(0, $stock->jumlah_total - $allocated).').']);
            }
            $asset->fill([...$data, 'nama_aset' => $stock->nama, 'kategori' => $stock->kategori])->save();

            return $asset;
        });
    }

    private function authorizeLocation(User $user, ?string $roomId, ?string $facilityId): void
    {
        if (! $user->hasRole('fasilitator') || $user->hasRole('superadmin')) {
            return;
        }
        $buildingId = $roomId ? Kamar::with('lantai')->findOrFail($roomId)->lantai->gedung_id : FasilitasUmum::findOrFail($facilityId)->gedung_id;
        abort_unless(ResidenceBuildingAccess::allows($user, $buildingId), 403);
    }

    public function destroy(Request $request, Aset $aset): RedirectResponse
    {
        $this->authorizePermission($request, 'aset.delete');
        $this->authorizeLocation($request->user(), $aset->kamar_id, $aset->fasilitas_umum_id);
        DB::transaction(function () use ($aset): void {
            StokAset::whereKey($aset->stok_aset_id)->lockForUpdate()->first();
            $asset = Aset::lockForUpdate()->findOrFail($aset->id);
            if ($asset->laporanKerusakan()->exists() || RoomInspectionFinding::where('aset_id', $asset->id)->exists()) {
                throw ValidationException::withMessages(['aset' => 'Aset memiliki riwayat kerusakan atau inspeksi dan tidak dapat dihapus.']);
            }
            $asset->delete();
        });

        return back()->with('toast', ['type' => 'success', 'message' => 'Pendataan aset dihapus; jumlah tersedia kembali ke stok.']);
    }

    public function saveRoomInventory(Request $request, Kamar $kamar): RedirectResponse
    {
        $this->authorizeAnyPermission($request, ['aset.create', 'aset.update']);
        $this->authorizeLocation($request->user(), $kamar->id, null);

        $data = $request->validate([
            'kasur_jumlah' => ['required', 'integer', 'min:0', 'max:100'],
            'kasur_jenis' => ['nullable', 'string', 'max:80'],
            'kasur_kurang' => ['required', 'integer', 'min:0', 'max:100'],
            'kasur_catatan' => ['nullable', 'string', 'max:1000'],
            'dipan_jumlah' => ['required', 'integer', 'min:0', 'max:100'],
            'dipan_jenis' => ['nullable', 'string', 'max:80'],
            'dipan_kurang' => ['required', 'integer', 'min:0', 'max:100'],
            'dipan_catatan' => ['nullable', 'string', 'max:1000'],
            'meja_jumlah' => ['required', 'integer', 'min:0', 'max:100'],
            'meja_kurang' => ['required', 'integer', 'min:0', 'max:100'],
            'meja_catatan' => ['nullable', 'string', 'max:1000'],
            'kursi_jumlah' => ['required', 'integer', 'min:0', 'max:100'],
            'kursi_kurang' => ['required', 'integer', 'min:0', 'max:100'],
            'kursi_catatan' => ['nullable', 'string', 'max:1000'],
            'lemari_jumlah' => ['required', 'integer', 'min:0', 'max:100'],
            'lemari_kurang' => ['required', 'integer', 'min:0', 'max:100'],
            'lemari_catatan' => ['nullable', 'string', 'max:1000'],
            'lampu_jumlah' => ['required', 'integer', 'min:0', 'max:100'],
            'lampu_kurang' => ['required', 'integer', 'min:0', 'max:100'],
            'lampu_catatan' => ['nullable', 'string', 'max:1000'],
        ]);

        $normalized = [
            'kasur_jumlah' => (int) $data['kasur_jumlah'],
            'kasur_jenis' => filled($data['kasur_jenis'] ?? null) ? trim((string) $data['kasur_jenis']) : null,
            'kasur_kurang' => (int) $data['kasur_kurang'],
            'kasur_catatan' => filled($data['kasur_catatan'] ?? null) ? trim((string) $data['kasur_catatan']) : null,
            'dipan_jumlah' => (int) $data['dipan_jumlah'],
            'dipan_jenis' => filled($data['dipan_jenis'] ?? null) ? trim((string) $data['dipan_jenis']) : null,
            'dipan_kurang' => (int) $data['dipan_kurang'],
            'dipan_catatan' => filled($data['dipan_catatan'] ?? null) ? trim((string) $data['dipan_catatan']) : null,
            'meja_jumlah' => (int) $data['meja_jumlah'],
            'meja_kurang' => (int) $data['meja_kurang'],
            'meja_catatan' => filled($data['meja_catatan'] ?? null) ? trim((string) $data['meja_catatan']) : null,
            'kursi_jumlah' => (int) $data['kursi_jumlah'],
            'kursi_kurang' => (int) $data['kursi_kurang'],
            'kursi_catatan' => filled($data['kursi_catatan'] ?? null) ? trim((string) $data['kursi_catatan']) : null,
            'lemari_jumlah' => (int) $data['lemari_jumlah'],
            'lemari_kurang' => (int) $data['lemari_kurang'],
            'lemari_catatan' => filled($data['lemari_catatan'] ?? null) ? trim((string) $data['lemari_catatan']) : null,
            'lampu_jumlah' => (int) $data['lampu_jumlah'],
            'lampu_kurang' => (int) $data['lampu_kurang'],
            'lampu_catatan' => filled($data['lampu_catatan'] ?? null) ? trim((string) $data['lampu_catatan']) : null,
            'updated_by' => $request->user()->id,
        ];

        $inventory = RoomAssetInventory::updateOrCreate(
            ['kamar_id' => $kamar->id],
            $normalized,
        );

        AuditLogService::log($request->user(), 'save_room_asset_inventory', $inventory, null, $normalized, $request);

        return back()->with('toast', [
            'type' => 'success',
            'message' => "Data aset Kamar {$kamar->nomor_kamar} berhasil disimpan.",
        ]);
    }

    public function template(Request $request, RoomAssetSpreadsheetService $spreadsheet): StreamedResponse
    {
        $this->authorizeAnyPermission($request, ['aset.create', 'aset.view']);

        $user = $request->user();
        $scoped = $user->hasRole('fasilitator') && ! $user->hasRole('superadmin');
        $allowedBuildingIds = $scoped ? ResidenceBuildingAccess::ids($user) : null;
        $requestedBuildingId = is_string($request->query('gedung_id')) ? trim($request->query('gedung_id')) : '';

        $targetBuilding = null;
        if ($scoped && count($allowedBuildingIds) === 1) {
            $targetBuilding = Gedung::find($allowedBuildingIds[0]);
        } elseif ($requestedBuildingId !== '') {
            if ($allowedBuildingIds !== null && ! in_array($requestedBuildingId, $allowedBuildingIds, true)) {
                abort(403);
            }
            $targetBuilding = Gedung::find($requestedBuildingId);
        }

        $sampleRooms = [];
        if ($targetBuilding !== null) {
            $sampleRooms = Kamar::query()
                ->whereHas('lantai', fn ($floors) => $floors->where('gedung_id', $targetBuilding->id))
                ->with('lantai:id,nomor_lantai')
                ->get(['id', 'lantai_id', 'nomor_kamar'])
                ->sort(fn (Kamar $a, Kamar $b): int => (($a->lantai?->nomor_lantai ?? 0) <=> ($b->lantai?->nomor_lantai ?? 0)) ?: strnatcasecmp($a->nomor_kamar, $b->nomor_kamar))
                ->pluck('nomor_kamar')
                ->values()
                ->all();
        }

        return $spreadsheet->downloadTemplate(
            sampleRooms: $sampleRooms,
            buildingLabel: $targetBuilding?->nama_gedung,
        );
    }

    public function export(Request $request, RoomAssetSpreadsheetService $spreadsheet): StreamedResponse
    {
        $this->authorizePermission($request, 'aset.view');

        $user = $request->user();
        $scoped = $user->hasRole('fasilitator') && ! $user->hasRole('superadmin');
        $allowedBuildingIds = $scoped ? ResidenceBuildingAccess::ids($user) : null;
        $requestedBuildingId = is_string($request->query('gedung_id')) ? trim($request->query('gedung_id')) : '';

        if ($requestedBuildingId !== '' && $allowedBuildingIds !== null && ! in_array($requestedBuildingId, $allowedBuildingIds, true)) {
            abort(403);
        }

        $targetBuilding = $requestedBuildingId !== ''
            ? Gedung::find($requestedBuildingId)
            : ($scoped && count($allowedBuildingIds) === 1 ? Gedung::find($allowedBuildingIds[0]) : null);

        $rows = Kamar::query()
            ->with(['lantai.gedung:id,kode_gedung,nama_gedung', 'assetInventory'])
            ->when($requestedBuildingId !== '', fn ($q) => $q->whereHas('lantai', fn ($f) => $f->where('gedung_id', $requestedBuildingId)))
            ->when($requestedBuildingId === '' && $scoped, fn ($q) => $q->whereHas('lantai', fn ($f) => $f->whereIn('gedung_id', $allowedBuildingIds)))
            ->get()
            ->sort(function (Kamar $a, Kamar $b): int {
                return strcmp((string) $a->lantai?->gedung?->kode_gedung, (string) $b->lantai?->gedung?->kode_gedung)
                    ?: ((int) ($a->lantai?->nomor_lantai ?? 0) <=> (int) ($b->lantai?->nomor_lantai ?? 0))
                    ?: strnatcasecmp($a->nomor_kamar, $b->nomor_kamar);
            })
            ->map(function (Kamar $room): array {
                $inv = $room->assetInventory;

                return [
                    'nomor_kamar' => $room->nomor_kamar,
                    'has_inventory' => $inv !== null,
                    'kasur_jumlah' => (int) ($inv?->kasur_jumlah ?? 0),
                    'kasur_jenis' => $inv?->kasur_jenis ?? '',
                    'kasur_kurang' => (int) ($inv?->kasur_kurang ?? 0),
                    'kasur_catatan' => $inv?->kasur_catatan ?? '',
                    'dipan_jumlah' => (int) ($inv?->dipan_jumlah ?? 0),
                    'dipan_jenis' => $inv?->dipan_jenis ?? '',
                    'dipan_kurang' => (int) ($inv?->dipan_kurang ?? 0),
                    'dipan_catatan' => $inv?->dipan_catatan ?? '',
                    'meja_jumlah' => (int) ($inv?->meja_jumlah ?? 0),
                    'meja_kurang' => (int) ($inv?->meja_kurang ?? 0),
                    'meja_catatan' => $inv?->meja_catatan ?? '',
                    'kursi_jumlah' => (int) ($inv?->kursi_jumlah ?? 0),
                    'kursi_kurang' => (int) ($inv?->kursi_kurang ?? 0),
                    'kursi_catatan' => $inv?->kursi_catatan ?? '',
                    'lemari_jumlah' => (int) ($inv?->lemari_jumlah ?? 0),
                    'lemari_kurang' => (int) ($inv?->lemari_kurang ?? 0),
                    'lemari_catatan' => $inv?->lemari_catatan ?? '',
                    'lampu_jumlah' => (int) ($inv?->lampu_jumlah ?? 0),
                    'lampu_kurang' => (int) ($inv?->lampu_kurang ?? 0),
                    'lampu_catatan' => $inv?->lampu_catatan ?? '',
                ];
            })
            ->values();

        return $spreadsheet->downloadExport($rows, $targetBuilding?->nama_gedung);
    }

    public function import(Request $request, RoomAssetSpreadsheetService $spreadsheet): RedirectResponse
    {
        $this->authorizePermission($request, 'aset.create');
        $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:5120'],
            'gedung_id' => ['nullable', 'uuid', 'exists:gedung,id'],
        ]);

        try {
            $path = $request->file('file')->getRealPath();
            $type = IOFactory::identify($path, ['Xlsx', 'Xls', 'Csv']);
            $reader = IOFactory::createReader($type);
            $reader->setReadDataOnly(true);
            $sheets = $reader->listWorksheetInfo($path);
            if (count($sheets) < 1) {
                throw ValidationException::withMessages(['file' => 'Berkas tidak memiliki lembar kerja (sheet) yang dapat dibaca.']);
            }
            $book = $reader->load($path);
            $rows = $book->getSheet(0)->toArray(null, false, false);
            $book->disconnectWorksheets();
        } catch (ValidationException $exception) {
            throw $exception;
        } catch (\Throwable $exception) {
            throw ValidationException::withMessages(['file' => 'Berkas tidak dapat dibaca. Gunakan Excel (.xlsx/.xls) atau CSV sesuai template.']);
        }

        $matrixHeaderIdx = $spreadsheet->detectMatrixHeaderRow($rows);
        if ($matrixHeaderIdx !== null) {
            $count = $this->importRoomAssetMatrix($request, $rows, $matrixHeaderIdx);

            return back()->with('toast', [
                'type' => 'success',
                'message' => "{$count} data aset per kamar berhasil diimpor.",
            ]);
        }

        $firstRow = array_map(fn ($value): string => trim((string) $value), array_slice($rows[0] ?? [], 0, 7));
        if ($firstRow === self::IMPORT_COLUMNS) {
            $count = $this->importLegacyStockAssets($request, array_slice($rows, 1));

            return back()->with('toast', ['type' => 'success', 'message' => $count.' pendataan aset berhasil diimpor.']);
        }

        throw ValidationException::withMessages([
            'file' => 'Format kolom tidak sesuai template. Silakan unduh dan gunakan template Excel Aset Per Kamar terbaru.',
        ]);
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function importRoomAssetMatrix(Request $request, array $rows, int $headerRowIdx): int
    {
        $user = $request->user();
        $scoped = $user->hasRole('fasilitator') && ! $user->hasRole('superadmin');
        $allowedBuildingIds = $scoped ? ResidenceBuildingAccess::ids($user) : null;
        $selectedBuildingId = is_string($request->input('gedung_id')) && trim($request->input('gedung_id')) !== ''
            ? trim((string) $request->input('gedung_id'))
            : null;

        if ($selectedBuildingId !== null && $allowedBuildingIds !== null && ! in_array($selectedBuildingId, $allowedBuildingIds, true)) {
            abort(403, 'Anda tidak memiliki akses ke gedung yang dipilih.');
        }

        $roomsQuery = Kamar::query()->with('lantai.gedung:id,kode_gedung,nama_gedung');
        if ($selectedBuildingId !== null) {
            $roomsQuery->whereHas('lantai', fn ($floors) => $floors->where('gedung_id', $selectedBuildingId));
        } elseif ($allowedBuildingIds !== null) {
            $roomsQuery->whereHas('lantai', fn ($floors) => $floors->whereIn('gedung_id', $allowedBuildingIds));
        }

        /** @var Collection<string, Collection<int, Kamar>> $roomsByNumber */
        $roomsByNumber = $roomsQuery->get()->groupBy(fn (Kamar $room): string => strtolower(trim($room->nomor_kamar)));

        $dataRows = array_slice($rows, $headerRowIdx + 2);

        return DB::transaction(function () use ($dataRows, $headerRowIdx, $roomsByNumber, $user, $request): int {
            $count = 0;
            foreach ($dataRows as $offset => $rawRow) {
                $slice = array_pad(array_slice($rawRow, 0, 21), 21, null);
                $excelRowNumber = $headerRowIdx + 3 + $offset;

                $roomNumberRaw = trim((string) ($slice[0] ?? ''));
                $assetCells = array_slice($slice, 1, 20);
                $hasAnyAssetValue = false;
                foreach ($assetCells as $cellValue) {
                    if ($cellValue !== null && trim((string) $cellValue) !== '') {
                        $hasAnyAssetValue = true;
                        break;
                    }
                }

                // Skip completely blank rows or pre-filled room rows left empty by user
                if ($roomNumberRaw === '' && ! $hasAnyAssetValue) {
                    continue;
                }
                if ($roomNumberRaw !== '' && ! $hasAnyAssetValue) {
                    continue;
                }
                if ($roomNumberRaw === '') {
                    throw ValidationException::withMessages([
                        'file' => "Baris {$excelRowNumber}: kolom Nomor Kamar wajib diisi.",
                    ]);
                }

                $count++;
                if ($count > 500) {
                    throw ValidationException::withMessages([
                        'file' => 'Maksimal 500 baris data kamar per satu kali impor.',
                    ]);
                }

                $matchedRooms = $roomsByNumber->get(strtolower($roomNumberRaw), collect());
                if ($matchedRooms->isEmpty()) {
                    throw ValidationException::withMessages([
                        'file' => "Baris {$excelRowNumber}: Nomor Kamar \"{$roomNumberRaw}\" tidak ditemukan pada gedung yang dipilih.",
                    ]);
                }
                if ($matchedRooms->count() > 1) {
                    throw ValidationException::withMessages([
                        'file' => "Baris {$excelRowNumber}: Nomor Kamar \"{$roomNumberRaw}\" ditemukan di lebih dari satu gedung. Pilih Gedung Tujuan terlebih dahulu sebelum mengimpor.",
                    ]);
                }

                /** @var Kamar $room */
                $room = $matchedRooms->first();

                $payload = [
                    'kasur_jumlah' => $this->parseNonNegativeInt($slice[1], $excelRowNumber, 'Kasur - Jumlah yang ada'),
                    'kasur_jenis' => $this->parseOptionalText($slice[2], 80, $excelRowNumber, 'Kasur - Jenis'),
                    'kasur_kurang' => $this->parseNonNegativeInt($slice[3], $excelRowNumber, 'Kasur - Jumlah Kurang'),
                    'kasur_catatan' => $this->parseOptionalText($slice[4], 1000, $excelRowNumber, 'Kasur - Catatan'),
                    'dipan_jumlah' => $this->parseNonNegativeInt($slice[5], $excelRowNumber, 'Dipan - Jumlah yang ada'),
                    'dipan_jenis' => $this->parseOptionalText($slice[6], 80, $excelRowNumber, 'Dipan - Jenis'),
                    'dipan_kurang' => $this->parseNonNegativeInt($slice[7], $excelRowNumber, 'Dipan - Jumlah Kurang'),
                    'dipan_catatan' => $this->parseOptionalText($slice[8], 1000, $excelRowNumber, 'Dipan - Catatan'),
                    'meja_jumlah' => $this->parseNonNegativeInt($slice[9], $excelRowNumber, 'Meja belajar - Jumlah yang ada'),
                    'meja_kurang' => $this->parseNonNegativeInt($slice[10], $excelRowNumber, 'Meja belajar - Jumlah Kurang'),
                    'meja_catatan' => $this->parseOptionalText($slice[11], 1000, $excelRowNumber, 'Meja belajar - Catatan'),
                    'kursi_jumlah' => $this->parseNonNegativeInt($slice[12], $excelRowNumber, 'Kursi belajar - Jumlah yang ada'),
                    'kursi_kurang' => $this->parseNonNegativeInt($slice[13], $excelRowNumber, 'Kursi belajar - Jumlah Kurang'),
                    'kursi_catatan' => $this->parseOptionalText($slice[14], 1000, $excelRowNumber, 'Kursi belajar - Catatan'),
                    'lemari_jumlah' => $this->parseNonNegativeInt($slice[15], $excelRowNumber, 'Lemari pakaian - Jumlah yang ada'),
                    'lemari_kurang' => $this->parseNonNegativeInt($slice[16], $excelRowNumber, 'Lemari pakaian - Jumlah Kurang'),
                    'lemari_catatan' => $this->parseOptionalText($slice[17], 1000, $excelRowNumber, 'Lemari pakaian - Catatan'),
                    'lampu_jumlah' => $this->parseNonNegativeInt($slice[18], $excelRowNumber, 'Lampu kamar - Jumlah yang ada'),
                    'lampu_kurang' => $this->parseNonNegativeInt($slice[19], $excelRowNumber, 'Lampu kamar - Jumlah Kurang'),
                    'lampu_catatan' => $this->parseOptionalText($slice[20], 1000, $excelRowNumber, 'Lampu kamar - Catatan'),
                    'updated_by' => $user->id,
                ];

                RoomAssetInventory::updateOrCreate(
                    ['kamar_id' => $room->id],
                    $payload,
                );
            }

            if ($count === 0) {
                throw ValidationException::withMessages([
                    'file' => 'Berkas belum berisi data aset kamar untuk diimpor. Isi minimal satu baris kamar beserta jumlah asetnya.',
                ]);
            }

            AuditLogService::log($user, 'import_room_asset_inventory', $user, null, ['imported_rooms' => $count], $request);

            return $count;
        });
    }

    private function parseNonNegativeInt(mixed $value, int $rowNumber, string $columnLabel): int
    {
        if ($value === null || trim((string) $value) === '' || trim((string) $value) === '-') {
            return 0;
        }
        if (is_numeric($value)) {
            $floatVal = (float) $value;
            if ($floatVal >= 0 && $floatVal <= 1000 && floor($floatVal) === $floatVal) {
                return (int) $floatVal;
            }
        }

        throw ValidationException::withMessages([
            'file' => "Baris {$rowNumber}: kolom \"{$columnLabel}\" harus berupa angka bulat 0 atau lebih.",
        ]);
    }

    private function parseOptionalText(mixed $value, int $maxLength, int $rowNumber, string $columnLabel): ?string
    {
        if ($value === null) {
            return null;
        }
        $trimmed = trim((string) $value);
        if ($trimmed === '' || $trimmed === '-') {
            return null;
        }
        if (mb_strlen($trimmed) > $maxLength) {
            throw ValidationException::withMessages([
                'file' => "Baris {$rowNumber}: kolom \"{$columnLabel}\" melebihi {$maxLength} karakter.",
            ]);
        }

        return $trimmed;
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function importLegacyStockAssets(Request $request, array $rows): int
    {
        return DB::transaction(function () use ($rows, $request): int {
            $count = 0;
            foreach ($rows as $index => $row) {
                if (! array_filter($row, fn ($value): bool => $value !== null && $value !== '')) {
                    continue;
                }
                $values = array_combine(self::IMPORT_COLUMNS, array_pad(array_slice($row, 0, 7), 7, null));
                $room = Kamar::where('nomor_kamar', (string) $values['nomor_kamar'])
                    ->whereHas('lantai', fn ($query) => $query->where('nomor_lantai', $values['nomor_lantai'])->whereHas('gedung', fn ($building) => $building->where('kode_gedung', $values['kode_gedung'])))->first();
                $stock = StokAset::where('kode', $values['kode_stok'])->first();
                if (! $room || ! $stock) {
                    throw ValidationException::withMessages(['file' => 'Baris '.($index + 2).': kamar atau kode stok tidak ditemukan.']);
                }
                try {
                    $this->saveAsset($request->user(), ['kamar_id' => $room->id, 'stok_aset_id' => $stock->id, 'jumlah' => $values['jumlah'], 'kode_inventaris' => (string) $values['kode_inventaris'], 'kondisi' => $values['kondisi'] ?: 'baik']);
                } catch (ValidationException $exception) {
                    throw ValidationException::withMessages(['file' => 'Baris '.($index + 2).': '.collect($exception->errors())->flatten()->implode(' ')]);
                }
                $count++;
            }
            if ($count === 0) {
                throw ValidationException::withMessages(['file' => 'Berkas tidak berisi data aset.']);
            }

            return $count;
        });
    }
}
