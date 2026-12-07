<?php

namespace App\Services;

use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Symfony\Component\HttpFoundation\StreamedResponse;

class MonthlyAttendanceExcelExporter
{
    /**
     * Stream an .xlsx monthly attendance recap workbook matching the operational layout.
     *
     * @param  array<string, mixed>  $recap
     */
    public function download(array $recap): StreamedResponse
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        $sheetTitle = mb_substr('Rekap '.$recap['month_label'], 0, 31);
        $sheet->setTitle($sheetTitle);

        $daysInMonth = (int) $recap['days_in_month'];
        $muslim = $recap['muslim'];
        $nonMuslim = $recap['non_muslim'];
        $buildingName = (string) ($recap['gedung']['nama_gedung'] ?? 'Asrama');

        // Title Banner
        $sheet->setCellValue('A1', "REKAP ABSENSI MAHASISWA BINAAN — {$buildingName} ({$recap['month_label']})");
        $sheet->getStyle('A1')->getFont()->setBold(true)->setSize(13);

        // ── Table 1: Muslim Daily Recap ──
        $headerRow1 = 3;
        $headerRow2 = 4;
        $sheet->setCellValue("A{$headerRow1}", 'No');
        $sheet->setCellValue("B{$headerRow1}", 'Nama Lengkap');
        $sheet->setCellValue("C{$headerRow1}", 'NIM');
        $sheet->setCellValue("D{$headerRow1}", 'Kamar');
        $sheet->mergeCells("A{$headerRow1}:A{$headerRow2}");
        $sheet->mergeCells("B{$headerRow1}:B{$headerRow2}");
        $sheet->mergeCells("C{$headerRow1}:C{$headerRow2}");
        $sheet->mergeCells("D{$headerRow1}:D{$headerRow2}");

        $firstDayColIdx = 5; // E
        $lastDayColIdx = $firstDayColIdx + $daysInMonth - 1;
        $firstDayCol = Coordinate::stringFromColumnIndex($firstDayColIdx);
        $lastDayCol = Coordinate::stringFromColumnIndex($lastDayColIdx);

        $sheet->setCellValue("{$firstDayCol}{$headerRow1}", 'Tanggal');
        $sheet->mergeCells("{$firstDayCol}{$headerRow1}:{$lastDayCol}{$headerRow1}");
        for ($d = 1; $d <= $daysInMonth; $d++) {
            $col = Coordinate::stringFromColumnIndex($firstDayColIdx + $d - 1);
            $sheet->setCellValue("{$col}{$headerRow2}", $d);
            $sheet->getColumnDimension($col)->setWidth(4.2);
        }

        $summaryHeaders = [
            'Jumlah Hadir',
            'Jumlah Alfa',
            'Jumlah Sakit',
            'Jumlah Pulkam & Izin',
            'Status',
        ];
        foreach ($summaryHeaders as $offset => $label) {
            $col = Coordinate::stringFromColumnIndex($lastDayColIdx + 1 + $offset);
            $sheet->setCellValue("{$col}{$headerRow1}", $label);
            $sheet->mergeCells("{$col}{$headerRow1}:{$col}{$headerRow2}");
            $sheet->getColumnDimension($col)->setWidth($offset === 4 ? 18 : 13);
        }

        $lastCol = Coordinate::stringFromColumnIndex($lastDayColIdx + count($summaryHeaders));
        $this->styleHeaderRange($sheet, "A{$headerRow1}:{$lastCol}{$headerRow2}");

        $row = 5;
        foreach ($muslim['rows'] as $student) {
            $sheet->setCellValue("A{$row}", $student['no']);
            $sheet->setCellValue("B{$row}", $student['nama']);
            $sheet->setCellValue("C{$row}", $student['nim']);
            $sheet->setCellValue("D{$row}", $student['room']);

            for ($d = 1; $d <= $daysInMonth; $d++) {
                $col = Coordinate::stringFromColumnIndex($firstDayColIdx + $d - 1);
                $code = (string) ($student['days'][$d] ?? '');
                $displayCode = $code === 'OPEN' ? '' : $code;
                $sheet->setCellValue("{$col}{$row}", $displayCode);
                if ($displayCode !== '') {
                    $this->styleAttendanceCode($sheet, "{$col}{$row}", $displayCode);
                }
            }

            $hadirCol = Coordinate::stringFromColumnIndex($lastDayColIdx + 1);
            $alfaCol = Coordinate::stringFromColumnIndex($lastDayColIdx + 2);
            $sakitCol = Coordinate::stringFromColumnIndex($lastDayColIdx + 3);
            $izinCol = Coordinate::stringFromColumnIndex($lastDayColIdx + 4);
            $statusCol = Coordinate::stringFromColumnIndex($lastDayColIdx + 5);

            $sheet->setCellValue("{$hadirCol}{$row}", $student['hadir']);
            $sheet->setCellValue("{$alfaCol}{$row}", $student['alfa']);
            $sheet->setCellValue("{$sakitCol}{$row}", $student['sakit']);
            $sheet->setCellValue("{$izinCol}{$row}", $student['pulkam_izin']);
            $sheet->setCellValue("{$statusCol}{$row}", $student['status_label']);
            $this->styleStatusCell($sheet, "{$statusCol}{$row}", (string) $student['status_key']);

            $row++;
        }

        // Daily Present Footer Row (Jumlah Hadir Perhari)
        $sheet->setCellValue("A{$row}", 'Jumlah Hadir Perhari');
        $sheet->mergeCells("A{$row}:D{$row}");
        foreach ($muslim['days'] as $dayMeta) {
            $col = Coordinate::stringFromColumnIndex($firstDayColIdx + ((int) $dayMeta['day']) - 1);
            $sheet->setCellValue("{$col}{$row}", $dayMeta['has_session'] ? (int) $dayMeta['present_count'] : '');
        }
        $sheet->getStyle("A{$row}:{$lastCol}{$row}")->getFont()->setBold(true);
        $sheet->getStyle("A{$row}:{$lastCol}{$row}")->getFill()
            ->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FFF3F4F6');
        $this->applyThinBorders($sheet, "A{$headerRow1}:{$lastCol}{$row}");

        // ── Table 2: Non-Muslim Weekly Recap ──
        $nmStart = $row + 3;
        $sheet->setCellValue("A{$nmStart}", 'REKAP ABSENSI IBADAH MAHASISWA BINAAN NON-MUSLIM');
        $sheet->getStyle("A{$nmStart}")->getFont()->setBold(true)->setSize(12);

        $nmHeader1 = $nmStart + 1;
        $nmHeader2 = $nmStart + 2;
        $weekends = $nonMuslim['weekends'];
        $weekCount = max(1, count($weekends));

        $sheet->setCellValue("A{$nmHeader1}", 'No');
        $sheet->setCellValue("B{$nmHeader1}", 'Nama Lengkap');
        $sheet->setCellValue("C{$nmHeader1}", 'NIM');
        $sheet->setCellValue("D{$nmHeader1}", 'Agama');
        $sheet->mergeCells("A{$nmHeader1}:A{$nmHeader2}");
        $sheet->mergeCells("B{$nmHeader1}:B{$nmHeader2}");
        $sheet->mergeCells("C{$nmHeader1}:C{$nmHeader2}");
        $sheet->mergeCells("D{$nmHeader1}:D{$nmHeader2}");

        $firstWeekCol = Coordinate::stringFromColumnIndex(5);
        $lastWeekColIdx = 5 + $weekCount - 1;
        $lastWeekCol = Coordinate::stringFromColumnIndex($lastWeekColIdx);
        $sheet->setCellValue("{$firstWeekCol}{$nmHeader1}", 'Minggu Ke');
        $sheet->mergeCells("{$firstWeekCol}{$nmHeader1}:{$lastWeekCol}{$nmHeader1}");

        foreach ($weekends as $idx => $weekend) {
            $col = Coordinate::stringFromColumnIndex(5 + $idx);
            $sheet->setCellValue("{$col}{$nmHeader2}", $weekend['week_number']);
        }

        $nmHadirCol = Coordinate::stringFromColumnIndex($lastWeekColIdx + 1);
        $nmAlfaCol = Coordinate::stringFromColumnIndex($lastWeekColIdx + 2);
        $nmStatusCol = Coordinate::stringFromColumnIndex($lastWeekColIdx + 3);
        $sheet->setCellValue("{$nmHadirCol}{$nmHeader1}", 'Jumlah Hadir');
        $sheet->setCellValue("{$nmAlfaCol}{$nmHeader1}", 'Jumlah Alfa');
        $sheet->setCellValue("{$nmStatusCol}{$nmHeader1}", 'Status');
        $sheet->mergeCells("{$nmHadirCol}{$nmHeader1}:{$nmHadirCol}{$nmHeader2}");
        $sheet->mergeCells("{$nmAlfaCol}{$nmHeader1}:{$nmAlfaCol}{$nmHeader2}");
        $sheet->mergeCells("{$nmStatusCol}{$nmHeader1}:{$nmStatusCol}{$nmHeader2}");

        $this->styleHeaderRange($sheet, "A{$nmHeader1}:{$nmStatusCol}{$nmHeader2}");

        $nmRow = $nmHeader2 + 1;
        foreach ($nonMuslim['rows'] as $student) {
            $sheet->setCellValue("A{$nmRow}", $student['no']);
            $sheet->setCellValue("B{$nmRow}", $student['nama']);
            $sheet->setCellValue("C{$nmRow}", $student['nim']);
            $sheet->setCellValue("D{$nmRow}", $student['agama_label']);

            foreach ($student['weeks'] as $idx => $week) {
                $col = Coordinate::stringFromColumnIndex(5 + $idx);
                $code = $week['code'] === 'OPEN' ? '' : (string) $week['code'];
                $sheet->setCellValue("{$col}{$nmRow}", $code);
                if ($code !== '') {
                    $this->styleAttendanceCode($sheet, "{$col}{$nmRow}", $code);
                }
            }

            $sheet->setCellValue("{$nmHadirCol}{$nmRow}", $student['hadir']);
            $sheet->setCellValue("{$nmAlfaCol}{$nmRow}", $student['alfa']);
            $sheet->setCellValue("{$nmStatusCol}{$nmRow}", $student['status_label']);
            $this->styleStatusCell($sheet, "{$nmStatusCol}{$nmRow}", (string) $student['status_key']);
            $nmRow++;
        }

        $this->applyThinBorders($sheet, "A{$nmHeader1}:{$nmStatusCol}".max($nmHeader2, $nmRow - 1));

        $sheet->getColumnDimension('A')->setWidth(6);
        $sheet->getColumnDimension('B')->setWidth(30);
        $sheet->getColumnDimension('C')->setWidth(16);
        $sheet->getColumnDimension('D')->setWidth(16);

        // ── Sheet 2: Non-Muslim Detailed Worship Submissions ──
        $detailSheet = $spreadsheet->createSheet();
        $detailSheet->setTitle('Ibadah Non-Muslim');
        $detailHeaders = ['No', 'Nama Lengkap', 'NIM', 'Agama', 'Tanggal Ibadah', 'Jam Ibadah', 'Ringkasan Kegiatan Ibadah', 'Status'];
        foreach ($detailHeaders as $idx => $label) {
            $col = Coordinate::stringFromColumnIndex($idx + 1);
            $detailSheet->setCellValue("{$col}1", $label);
        }
        $this->styleHeaderRange($detailSheet, 'A1:H1');

        $dRow = 2;
        foreach ($nonMuslim['submissions'] as $idx => $sub) {
            $detailSheet->setCellValue("A{$dRow}", $idx + 1);
            $detailSheet->setCellValue("B{$dRow}", $sub['nama']);
            $detailSheet->setCellValue("C{$dRow}", $sub['nim']);
            $detailSheet->setCellValue("D{$dRow}", $sub['agama_label']);
            $detailSheet->setCellValue("E{$dRow}", $sub['worship_date']);
            $detailSheet->setCellValue("F{$dRow}", $sub['worship_time'] ?: '-');
            $detailSheet->setCellValue("G{$dRow}", $sub['ringkasan_ibadah'] ?: '-');
            $detailSheet->setCellValue("H{$dRow}", $sub['is_present'] ? 'Hadir' : 'Alfa');
            $dRow++;
        }
        $this->applyThinBorders($detailSheet, 'A1:H'.max(1, $dRow - 1));
        $detailSheet->getColumnDimension('A')->setWidth(6);
        $detailSheet->getColumnDimension('B')->setWidth(28);
        $detailSheet->getColumnDimension('C')->setWidth(16);
        $detailSheet->getColumnDimension('D')->setWidth(16);
        $detailSheet->getColumnDimension('E')->setWidth(15);
        $detailSheet->getColumnDimension('F')->setWidth(13);
        $detailSheet->getColumnDimension('G')->setWidth(52);
        $detailSheet->getColumnDimension('H')->setWidth(12);

        $safeBuilding = preg_replace('/[^A-Za-z0-9_-]+/', '-', $buildingName) ?: 'asrama';
        $filename = sprintf('rekap-absensi-%s-%s.xlsx', strtolower(trim($safeBuilding, '-')), $recap['month']);

        return new StreamedResponse(function () use ($spreadsheet): void {
            $writer = new Xlsx($spreadsheet);
            $writer->save('php://output');
        }, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    private function styleHeaderRange(Worksheet $sheet, string $range): void
    {
        $style = $sheet->getStyle($range);
        $style->getFont()->setBold(true)->getColor()->setARGB('FFFFFFFF');
        $style->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FF15803D');
        $style->getAlignment()
            ->setHorizontal(Alignment::HORIZONTAL_CENTER)
            ->setVertical(Alignment::VERTICAL_CENTER)
            ->setWrapText(true);
    }

    private function styleAttendanceCode(Worksheet $sheet, string $cell, string $code): void
    {
        $colors = [
            'H' => ['fill' => 'FFDCFCE7', 'font' => 'FF166534'],
            'A' => ['fill' => 'FFFEE2E2', 'font' => 'FF991B1B'],
            'S' => ['fill' => 'FFFEF9C3', 'font' => 'FF854D0E'],
            'P' => ['fill' => 'FFDBEAFE', 'font' => 'FF1E40AF'],
            'I' => ['fill' => 'FFE0E7FF', 'font' => 'FF3730A3'],
        ];
        $style = $sheet->getStyle($cell);
        $style->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
        if (isset($colors[$code])) {
            $style->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB($colors[$code]['fill']);
            $style->getFont()->setBold(true)->getColor()->setARGB($colors[$code]['font']);
        }
    }

    private function styleStatusCell(Worksheet $sheet, string $cell, string $statusKey): void
    {
        $style = $sheet->getStyle($cell);
        $style->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
        $style->getFont()->setBold(true);
        if ($statusKey === 'dapat_iqob') {
            $style->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FFFEE2E2');
            $style->getFont()->getColor()->setARGB('FF991B1B');
        } elseif ($statusKey === 'reward') {
            $style->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FFDCFCE7');
            $style->getFont()->getColor()->setARGB('FF166534');
        } elseif ($statusKey === 'bebas_iqob') {
            $style->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FFDBEAFE');
            $style->getFont()->getColor()->setARGB('FF1E40AF');
        }
    }

    private function applyThinBorders(Worksheet $sheet, string $range): void
    {
        $sheet->getStyle($range)->getBorders()->getAllBorders()
            ->setBorderStyle(Border::BORDER_THIN)
            ->getColor()->setARGB('FFD1D5DB');
    }
}
