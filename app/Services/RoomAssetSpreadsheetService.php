<?php

namespace App\Services;

use Illuminate\Support\Collection;
use PhpOffice\PhpSpreadsheet\Cell\DataValidation;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Symfony\Component\HttpFoundation\StreamedResponse;

class RoomAssetSpreadsheetService
{
    /** @var list<array{label: string, range: string, fill: string}> */
    private const GROUP_HEADERS = [
        ['label' => 'Kasur', 'range' => 'B2:E2', 'fill' => 'E8F5E9'],
        ['label' => 'Dipan', 'range' => 'F2:I2', 'fill' => 'E3F2FD'],
        ['label' => 'Meja belajar', 'range' => 'J2:L2', 'fill' => 'FFF8E1'],
        ['label' => 'Kursi belajar', 'range' => 'M2:O2', 'fill' => 'F3E5F5'],
        ['label' => 'Lemari pakaian', 'range' => 'P2:R2', 'fill' => 'E0F2F1'],
        ['label' => 'Lampu kamar', 'range' => 'S2:U2', 'fill' => 'FFF3E0'],
    ];

    /** @var array<string, string> */
    private const SUB_HEADERS = [
        'B3' => 'Jumlah yang ada',
        'C3' => 'Jenis (Spring Bed/Busa)',
        'D3' => 'Jumlah Kurang (Jika kekurangan / Pergantian kasur dikamar tersebut)',
        'E3' => 'Catatan (Opsional)',
        'F3' => 'Jumlah yang ada',
        'G3' => 'Jenis (Dipan Besi/Kayu/Spring Bed)',
        'H3' => 'Jumlah Kurang (Jika kekurangan / perbaikan dipan dikamar tersebut)',
        'I3' => 'Catatan (Opsional)',
        'J3' => 'Jumlah yang ada',
        'K3' => 'Jumlah Kurang (Jika kekurangan / perbaikan meja dikamar tersebut)',
        'L3' => 'Catatan (Opsional)',
        'M3' => 'Jumlah yang ada',
        'N3' => 'Jumlah Kurang (Jika kekurangan / perbaikan kursi dikamar tersebut)',
        'O3' => 'Catatan (Opsional)',
        'P3' => 'Jumlah yang ada',
        'Q3' => 'Jumlah Kurang (Jika kekurangan / perbaikan lemari dikamar tersebut dari jumlah default)',
        'R3' => 'Catatan (Opsional)',
        'S3' => 'Jumlah yang ada',
        'T3' => 'Jumlah Kurang (Jika kekurangan lampu dikamar tersebut)',
        'U3' => 'Catatan (Opsional)',
    ];

    /**
     * Download the blank Excel (.xlsx) template matching the official Aset Per Kamar structure.
     *
     * @param  list<string>  $sampleRooms
     */
    public function downloadTemplate(array $sampleRooms = [], ?string $buildingLabel = null): StreamedResponse
    {
        $spreadsheet = $this->buildWorkbook([], $sampleRooms, $buildingLabel, includeInstructionRow: true);
        $filename = 'template-aset-per-kamar.xlsx';

        return response()->streamDownload(static function () use ($spreadsheet): void {
            $writer = new Xlsx($spreadsheet);
            $writer->save('php://output');
            $spreadsheet->disconnectWorksheets();
        }, $filename, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }

    /**
     * Download filled Aset Per Kamar Excel export matching the exact template structure.
     *
     * @param  Collection<int, array<string, mixed>>  $rows
     */
    public function downloadExport(Collection $rows, ?string $buildingLabel = null): StreamedResponse
    {
        $spreadsheet = $this->buildWorkbook($rows->all(), [], $buildingLabel, includeInstructionRow: false);
        $slug = $buildingLabel
            ? preg_replace('/[^a-z0-9]+/i', '-', strtolower($buildingLabel))
            : 'semua-gedung';
        $filename = 'aset-per-kamar-'.trim((string) $slug, '-').'.xlsx';

        return response()->streamDownload(static function () use ($spreadsheet): void {
            $writer = new Xlsx($spreadsheet);
            $writer->save('php://output');
            $spreadsheet->disconnectWorksheets();
        }, $filename, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }

    /**
     * Detect whether raw sheet rows match the 2-row grouped Aset Per Kamar matrix format.
     * Returns the 0-based index of the group header row (the row containing "Nomor Kamar" / "Nomo Kamar" and "Kasur"),
     * or null if not detected.
     *
     * @param  array<int, array<int, mixed>>  $rows
     */
    public function detectMatrixHeaderRow(array $rows): ?int
    {
        $limit = min(5, count($rows));
        for ($i = 0; $i < $limit; $i++) {
            $row = $rows[$i] ?? [];
            $colA = strtolower(trim((string) ($row[0] ?? '')));
            $colB = strtolower(trim((string) ($row[1] ?? '')));
            $colF = strtolower(trim((string) ($row[5] ?? '')));
            $colJ = strtolower(trim((string) ($row[9] ?? '')));

            $isRoomCol = str_contains($colA, 'nomor kamar') || str_contains($colA, 'nomo kamar');
            if ($isRoomCol && str_contains($colB, 'kasur') && str_contains($colF, 'dipan') && str_contains($colJ, 'meja')) {
                return $i;
            }
        }

        return null;
    }

    /**
     * @param  array<int, array<string, mixed>>  $rows
     * @param  list<string>  $sampleRooms
     */
    private function buildWorkbook(array $rows, array $sampleRooms, ?string $buildingLabel, bool $includeInstructionRow): Spreadsheet
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Aset Per Kamar');

        if ($includeInstructionRow) {
            $scopeText = $buildingLabel ? " ({$buildingLabel})" : '';
            $sheet->setCellValue('A1', "Template Impor Aset Per Kamar{$scopeText} — Isi mulai baris ke-4. Kolom Catatan bersifat opsional.");
            $sheet->mergeCells('A1:U1');
            $sheet->getStyle('A1')->applyFromArray([
                'font' => ['italic' => true, 'size' => 10, 'color' => ['rgb' => '1B5E20']],
                'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => 'F1F8E9']],
                'alignment' => ['vertical' => Alignment::VERTICAL_CENTER],
            ]);
            $sheet->getRowDimension(1)->setRowHeight(22);
        } else {
            $title = $buildingLabel ? "Daftar Aset Per Kamar — {$buildingLabel}" : 'Daftar Aset Per Kamar — Andalas Residence';
            $sheet->setCellValue('A1', $title);
            $sheet->mergeCells('A1:U1');
            $sheet->getStyle('A1')->applyFromArray([
                'font' => ['bold' => true, 'size' => 12, 'color' => ['rgb' => '0F5132']],
                'alignment' => ['vertical' => Alignment::VERTICAL_CENTER],
            ]);
            $sheet->getRowDimension(1)->setRowHeight(24);
        }

        // Row 2 & 3 merged headers matching the client's exact Excel template
        $sheet->setCellValue('A2', 'Nomor Kamar');
        $sheet->mergeCells('A2:A3');
        $sheet->getStyle('A2:A3')->applyFromArray([
            'font' => ['bold' => true, 'size' => 10, 'color' => ['rgb' => '1E293B']],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => 'E2E8F0']],
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER, 'wrapText' => true],
        ]);

        foreach (self::GROUP_HEADERS as $group) {
            $startCell = explode(':', $group['range'])[0];
            $sheet->setCellValue($startCell, $group['label']);
            $sheet->mergeCells($group['range']);
            $sheet->getStyle($group['range'])->applyFromArray([
                'font' => ['bold' => true, 'size' => 10, 'color' => ['rgb' => '0F172A']],
                'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => $group['fill']]],
                'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER],
            ]);
        }

        foreach (self::SUB_HEADERS as $cell => $label) {
            $sheet->setCellValue($cell, $label);
        }

        $sheet->getStyle('B3:U3')->applyFromArray([
            'font' => ['bold' => true, 'size' => 9, 'color' => ['rgb' => '334155']],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => 'F8FAFC']],
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER, 'wrapText' => true],
        ]);

        $sheet->getRowDimension(2)->setRowHeight(24);
        $sheet->getRowDimension(3)->setRowHeight(44);

        $rowIndex = 4;
        if ($rows !== []) {
            foreach ($rows as $item) {
                $sheet->setCellValue("A{$rowIndex}", (string) ($item['nomor_kamar'] ?? ''));
                $sheet->setCellValue("B{$rowIndex}", $item['has_inventory'] ? (int) ($item['kasur_jumlah'] ?? 0) : '');
                $sheet->setCellValue("C{$rowIndex}", (string) ($item['kasur_jenis'] ?? ''));
                $sheet->setCellValue("D{$rowIndex}", $item['has_inventory'] ? (int) ($item['kasur_kurang'] ?? 0) : '');
                $sheet->setCellValue("E{$rowIndex}", (string) ($item['kasur_catatan'] ?? ''));

                $sheet->setCellValue("F{$rowIndex}", $item['has_inventory'] ? (int) ($item['dipan_jumlah'] ?? 0) : '');
                $sheet->setCellValue("G{$rowIndex}", (string) ($item['dipan_jenis'] ?? ''));
                $sheet->setCellValue("H{$rowIndex}", $item['has_inventory'] ? (int) ($item['dipan_kurang'] ?? 0) : '');
                $sheet->setCellValue("I{$rowIndex}", (string) ($item['dipan_catatan'] ?? ''));

                $sheet->setCellValue("J{$rowIndex}", $item['has_inventory'] ? (int) ($item['meja_jumlah'] ?? 0) : '');
                $sheet->setCellValue("K{$rowIndex}", $item['has_inventory'] ? (int) ($item['meja_kurang'] ?? 0) : '');
                $sheet->setCellValue("L{$rowIndex}", (string) ($item['meja_catatan'] ?? ''));

                $sheet->setCellValue("M{$rowIndex}", $item['has_inventory'] ? (int) ($item['kursi_jumlah'] ?? 0) : '');
                $sheet->setCellValue("N{$rowIndex}", $item['has_inventory'] ? (int) ($item['kursi_kurang'] ?? 0) : '');
                $sheet->setCellValue("O{$rowIndex}", (string) ($item['kursi_catatan'] ?? ''));

                $sheet->setCellValue("P{$rowIndex}", $item['has_inventory'] ? (int) ($item['lemari_jumlah'] ?? 0) : '');
                $sheet->setCellValue("Q{$rowIndex}", $item['has_inventory'] ? (int) ($item['lemari_kurang'] ?? 0) : '');
                $sheet->setCellValue("R{$rowIndex}", (string) ($item['lemari_catatan'] ?? ''));

                $sheet->setCellValue("S{$rowIndex}", $item['has_inventory'] ? (int) ($item['lampu_jumlah'] ?? 0) : '');
                $sheet->setCellValue("T{$rowIndex}", $item['has_inventory'] ? (int) ($item['lampu_kurang'] ?? 0) : '');
                $sheet->setCellValue("U{$rowIndex}", (string) ($item['lampu_catatan'] ?? ''));
                $rowIndex++;
            }
        } elseif ($sampleRooms !== []) {
            foreach ($sampleRooms as $roomNumber) {
                $sheet->setCellValue("A{$rowIndex}", $roomNumber);
                $rowIndex++;
            }
        }

        $lastBorderRow = max(15, $rowIndex - 1);
        $sheet->getStyle("A2:U{$lastBorderRow}")->applyFromArray([
            'borders' => [
                'allBorders' => [
                    'borderStyle' => Border::BORDER_THIN,
                    'color' => ['rgb' => 'CBD5E1'],
                ],
            ],
        ]);

        // Add helpful dropdown validation for Jenis Kasur (Col C) and Jenis Dipan (Col G)
        $validationEnd = max(200, $lastBorderRow);
        $kasurValidation = $sheet->getCell('C4')->getDataValidation();
        $kasurValidation->setType(DataValidation::TYPE_LIST);
        $kasurValidation->setErrorStyle(DataValidation::STYLE_INFORMATION);
        $kasurValidation->setAllowBlank(true);
        $kasurValidation->setShowDropDown(true);
        $kasurValidation->setFormula1('"Spring Bed,Busa"');
        for ($r = 4; $r <= $validationEnd; $r++) {
            $sheet->getCell("C{$r}")->setDataValidation(clone $kasurValidation);
        }

        $dipanValidation = $sheet->getCell('G4')->getDataValidation();
        $dipanValidation->setType(DataValidation::TYPE_LIST);
        $dipanValidation->setErrorStyle(DataValidation::STYLE_INFORMATION);
        $dipanValidation->setAllowBlank(true);
        $dipanValidation->setShowDropDown(true);
        $dipanValidation->setFormula1('"Dipan Besi,Kayu,Spring Bed"');
        for ($r = 4; $r <= $validationEnd; $r++) {
            $sheet->getCell("G{$r}")->setDataValidation(clone $dipanValidation);
        }

        $widths = [
            'A' => 15,
            'B' => 14, 'C' => 18, 'D' => 18, 'E' => 22,
            'F' => 14, 'G' => 22, 'H' => 18, 'I' => 22,
            'J' => 14, 'K' => 18, 'L' => 22,
            'M' => 14, 'N' => 18, 'O' => 22,
            'P' => 14, 'Q' => 18, 'R' => 22,
            'S' => 14, 'T' => 18, 'U' => 22,
        ];
        foreach ($widths as $col => $width) {
            $sheet->getColumnDimension($col)->setWidth($width);
        }

        $sheet->freezePane('B4');

        return $spreadsheet;
    }
}
