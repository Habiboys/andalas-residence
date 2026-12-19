<?php

namespace App\Http\Controllers;

use App\Models\Gedung;
use App\Services\ResidentHistoryQuery;
use Illuminate\Http\Request;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ResidentHistoryController extends Controller
{
    public function export(Request $request, ResidentHistoryQuery $query): StreamedResponse
    {
        abort_unless(
            $request->user()->hasAnyRole(['superadmin', 'staff_admin', 'admin_layanan', 'pimpinan']),
            403,
        );

        $year = trim((string) $request->query('year', ''));
        $gedungId = trim((string) $request->query('gedung_id', ''));
        $status = trim((string) $request->query('status', ''));
        $search = trim((string) $request->query('search', ''));

        $data = $query->fetch([
            'year' => $year,
            'gedung_id' => $gedungId,
            'status' => $status,
            'search' => $search,
        ]);

        $records = $data['records'];
        $summary = $data['yearly_summary'];

        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Riwayat Penghuni');

        $selectedGedung = $gedungId !== '' ? Gedung::whereKey($gedungId)->first() : null;
        $buildingLabel = $selectedGedung !== null ? $selectedGedung->nama_gedung : 'Semua Asrama';
        $yearLabel = $year !== '' ? $year : 'Semua Tahun';

        $sheet->setCellValue('A1', 'RIWAYAT PENGHUNI PER TAHUN & ASRAMA — ANDALAS RESIDENCE');
        $sheet->getStyle('A1')->getFont()->setBold(true)->setSize(13);
        $sheet->setCellValue(
            'A2',
            'Diekspor: '.now()->format('d/m/Y H:i')." WIB · Tahun: {$yearLabel} · Asrama: {$buildingLabel} · Total: ".count($records).' data'
        );
        $sheet->getStyle('A2')->getFont()->setItalic(true)->setSize(10)->getColor()->setARGB('FF4B5563');

        $headers = [
            'No',
            'Tahun',
            'Periode',
            'Asrama / Gedung',
            'Kamar',
            'NIM / NIP',
            'Nama Lengkap',
            'Kategori',
            'Program Studi',
            'Angkatan',
            'Tanggal Masuk',
            'Tanggal Keluar',
            'Status',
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

        $statusLabels = [
            'aktif' => 'Aktif Menghuni',
            'berakhir' => 'Selesai / Keluar',
            'arsip' => 'Arsip Lama',
        ];

        $rowNum = $headerRow + 1;
        foreach ($records as $index => $row) {
            $sheet->setCellValue("A{$rowNum}", $index + 1);
            $sheet->setCellValue("B{$rowNum}", $row['year']);
            $sheet->setCellValue("C{$rowNum}", $row['period_label']);
            $sheet->setCellValue("D{$rowNum}", $row['gedung_nama']);
            $sheet->setCellValueExplicit("E{$rowNum}", (string) $row['kamar_nomor'], DataType::TYPE_STRING);
            $sheet->setCellValueExplicit("F{$rowNum}", (string) $row['nim_nip'], DataType::TYPE_STRING);
            $sheet->setCellValue("G{$rowNum}", $row['nama']);
            $sheet->setCellValue("H{$rowNum}", $row['kategori']);
            $sheet->setCellValue("I{$rowNum}", $row['prodi']);
            $sheet->setCellValue("J{$rowNum}", (string) $row['angkatan']);
            $sheet->setCellValue("K{$rowNum}", $row['tanggal_mulai'] ?? '-');
            $sheet->setCellValue("L{$rowNum}", $row['tanggal_selesai'] ?? '-');
            $sheet->setCellValue("M{$rowNum}", $statusLabels[$row['status']] ?? ucfirst((string) $row['status']));
            $rowNum++;
        }

        $lastDataRow = max($headerRow, $rowNum - 1);
        $sheet->getStyle("A{$headerRow}:{$lastCol}{$lastDataRow}")->getBorders()->getAllBorders()
            ->setBorderStyle(Border::BORDER_THIN)
            ->getColor()->setARGB('FFD1D5DB');

        $widths = [
            'A' => 6, 'B' => 10, 'C' => 20, 'D' => 24, 'E' => 12,
            'F' => 18, 'G' => 28, 'H' => 22, 'I' => 24, 'J' => 12,
            'K' => 15, 'L' => 15, 'M' => 18,
        ];
        foreach ($widths as $col => $width) {
            $sheet->getColumnDimension($col)->setWidth($width);
        }

        // Second sheet: Yearly summary per building
        $summarySheet = $spreadsheet->createSheet();
        $summarySheet->setTitle('Rekap per Tahun');
        $summarySheet->setCellValue('A1', 'REKAP JUMLAH PENGHUNI PER TAHUN & ASRAMA');
        $summarySheet->getStyle('A1')->getFont()->setBold(true)->setSize(12);
        $sumHeaders = ['Tahun', 'Asrama / Gedung', 'Total Penghuni', 'Aktif', 'Selesai / Keluar', 'Arsip Lama'];
        foreach ($sumHeaders as $idx => $label) {
            $col = Coordinate::stringFromColumnIndex($idx + 1);
            $summarySheet->setCellValue("{$col}3", $label);
        }
        $sumHeaderStyle = $summarySheet->getStyle('A3:F3');
        $sumHeaderStyle->getFont()->setBold(true)->getColor()->setARGB('FFFFFFFF');
        $sumHeaderStyle->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FF15803D');
        $sRow = 4;
        foreach ($summary as $item) {
            $summarySheet->setCellValue("A{$sRow}", $item['year']);
            $summarySheet->setCellValue("B{$sRow}", $item['gedung_nama']);
            $summarySheet->setCellValue("C{$sRow}", $item['total']);
            $summarySheet->setCellValue("D{$sRow}", $item['aktif']);
            $summarySheet->setCellValue("E{$sRow}", $item['berakhir']);
            $summarySheet->setCellValue("F{$sRow}", $item['arsip']);
            $sRow++;
        }
        foreach (['A' => 10, 'B' => 26, 'C' => 16, 'D' => 12, 'E' => 18, 'F' => 14] as $col => $width) {
            $summarySheet->getColumnDimension($col)->setWidth($width);
        }

        $spreadsheet->setActiveSheetIndex(0);
        $filename = 'riwayat-penghuni-'.now()->format('Ymd-Hi').'.xlsx';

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
