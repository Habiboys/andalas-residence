<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Controllers\RolePageController;
use App\Models\Gedung;
use App\Models\MahasiswaProfil;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Symfony\Component\HttpFoundation\StreamedResponse;

class FinanceBillingRecapController extends Controller
{
    public function index(Request $request): Response
    {
        $this->authorizeFinanceAccess($request);

        $filters = [
            'search' => trim((string) $request->query('search', '')),
            'clearing_status' => trim((string) $request->query('clearing_status', 'all')),
            'gedung_id' => trim((string) $request->query('gedung_id', '')),
            'angkatan' => trim((string) $request->query('angkatan', '')),
            'status_huni' => trim((string) $request->query('status_huni', 'all')),
        ];

        $allRows = $this->buildRows();
        $filtered = $this->applyFilters($allRows, $filters);

        $stats = [
            'total_penghuni' => count($allRows),
            'total_belum_lunas' => count(array_filter($allRows, fn (array $r): bool => $r['clearing_status'] === 'belum_lunas')),
            'total_menunggu_verifikasi' => count(array_filter($allRows, fn (array $r): bool => $r['clearing_status'] === 'menunggu_verifikasi')),
            'total_clear_ukt' => count(array_filter($allRows, fn (array $r): bool => $r['clearing_status'] === 'lunas')),
            'nominal_tunggakan' => (int) round(array_sum(array_column($allRows, 'sisa_tunggakan'))),
            'nominal_pending_verifikasi' => (int) round(array_sum(array_column($allRows, 'pending_verifikasi_nominal'))),
            'filtered_count' => count($filtered),
            'filtered_tunggakan' => (int) round(array_sum(array_column($filtered, 'sisa_tunggakan'))),
        ];

        $cohorts = array_values(array_unique(array_filter(
            array_map(fn (array $r): string => (string) ($r['angkatan'] ?? ''), $allRows),
            fn (string $yr): bool => $yr !== '',
        )));
        rsort($cohorts);

        $user = $request->user();
        $role = $user->getRoleNames()->first() ?? 'admin_layanan';

        return Inertia::render('admin/rekap-tagihan', [
            'initialUser' => app(RolePageController::class)->userPayload($request),
            'role' => $role,
            'page' => 'rekap-tagihan',
            'rows' => $filtered,
            'stats' => $stats,
            'filters' => $filters,
            'buildings' => Gedung::orderBy('kode_gedung')->get(['id', 'kode_gedung', 'nama_gedung']),
            'cohorts' => $cohorts,
            'can_verify' => $user->can('pembayaran.verify'),
            'verifikasi_url' => $user->hasRole('admin_layanan')
                ? route('admin_layanan.verifikasi-pembayaran')
                : ($user->hasAnyRole(['staff_admin', 'superadmin']) ? route('admin.verifikasi-pembayaran') : null),
            'export_url' => route('keuangan.rekap-tagihan.export'),
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $this->authorizeFinanceAccess($request);

        $filters = [
            'search' => trim((string) $request->query('search', '')),
            'clearing_status' => trim((string) $request->query('clearing_status', 'all')),
            'gedung_id' => trim((string) $request->query('gedung_id', '')),
            'angkatan' => trim((string) $request->query('angkatan', '')),
            'status_huni' => trim((string) $request->query('status_huni', 'all')),
        ];

        $rows = $this->applyFilters($this->buildRows(), $filters);

        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Rekap Clearing UKT');

        $headers = [
            'No',
            'NIM / Identitas',
            'Nama Penghuni',
            'Angkatan',
            'Fakultas',
            'Program Studi',
            'No. HP / WhatsApp',
            'Gedung',
            'Kamar',
            'Status Huni',
            'Total Tagihan (Rp)',
            'Total Dibayar Terverifikasi (Rp)',
            'Menunggu Verifikasi (Rp)',
            'Sisa Tunggakan (Rp)',
            'Status Clearing UKT',
        ];

        foreach ($headers as $colIndex => $label) {
            $cell = $sheet->getCell([$colIndex + 1, 1]);
            $cell->setValue($label);
        }

        $sheet->getStyle('A1:O1')->applyFromArray([
            'font' => ['bold' => true, 'color' => ['rgb' => 'FFFFFF']],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => '155E3D']],
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER],
        ]);
        $sheet->getRowDimension(1)->setRowHeight(24);

        foreach ($rows as $idx => $row) {
            $rowNum = $idx + 2;
            $statusLabel = match ($row['clearing_status']) {
                'lunas' => 'CLEAR UKT (LUNAS)',
                'menunggu_verifikasi' => 'MENUNGGU VERIFIKASI BUKTI',
                default => 'BELUM LUNAS (ADA TUNGGAKAN)',
            };

            $sheet->setCellValue([1, $rowNum], $idx + 1);
            $sheet->setCellValueExplicit([2, $rowNum], (string) $row['nim_nip'], DataType::TYPE_STRING);
            $sheet->setCellValue([3, $rowNum], (string) $row['nama']);
            $sheet->setCellValue([4, $rowNum], (string) ($row['angkatan'] ?? '-'));
            $sheet->setCellValue([5, $rowNum], (string) ($row['fakultas'] ?? '-'));
            $sheet->setCellValue([6, $rowNum], (string) ($row['prodi'] ?? '-'));
            $sheet->setCellValueExplicit([7, $rowNum], (string) ($row['no_hp'] ?? '-'), DataType::TYPE_STRING);
            $sheet->setCellValue([8, $rowNum], (string) ($row['gedung_nama'] ?? '-'));
            $sheet->setCellValueExplicit([9, $rowNum], (string) ($row['kamar_nomor'] ?? '-'), DataType::TYPE_STRING);
            $sheet->setCellValue([10, $rowNum], strtoupper((string) $row['status_huni']));
            $sheet->setCellValue([11, $rowNum], (float) $row['total_tagihan']);
            $sheet->setCellValue([12, $rowNum], (float) $row['total_dibayar']);
            $sheet->setCellValue([13, $rowNum], (float) $row['pending_verifikasi_nominal']);
            $sheet->setCellValue([14, $rowNum], (float) $row['sisa_tunggakan']);
            $sheet->setCellValue([15, $rowNum], $statusLabel);
        }

        if ($rows !== []) {
            $lastRow = count($rows) + 1;
            $sheet->getStyle("K2:N{$lastRow}")->getNumberFormat()->setFormatCode('#,##0');
        }

        foreach (range('A', 'O') as $col) {
            $sheet->getColumnDimension($col)->setAutoSize(true);
        }

        $suffix = $filters['clearing_status'] !== 'all' ? '-'.$filters['clearing_status'] : '';
        $filename = 'rekap-tagihan-clearing-ukt'.$suffix.'-'.now()->format('Ymd-His').'.xlsx';

        return response()->streamDownload(function () use ($spreadsheet): void {
            $writer = new Xlsx($spreadsheet);
            $writer->save('php://output');
            $spreadsheet->disconnectWorksheets();
        }, $filename, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }

    private function authorizeFinanceAccess(Request $request): void
    {
        $user = $request->user();
        abort_unless(
            $user !== null && (
                $user->hasAnyRole(['superadmin', 'staff_admin', 'admin_layanan', 'pimpinan'])
                || $user->can('pembayaran.verify')
                || $user->can('keuangan.view')
            ),
            403,
        );
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function buildRows(): array
    {
        $students = MahasiswaProfil::query()
            ->where(function ($query): void {
                $query->whereHas('tagihan', fn ($q) => $q->where('status', '!=', 'batal'))
                    ->orWhereHas('penempatanKamar')
                    ->orWhereHas('residenceRegistrations', fn ($q) => $q->whereNotIn('status', ['draft', 'rejected', 'cancelled']));
            })
            ->with([
                'user:id,nama,nim_nip,email,no_hp,client_profile_category',
                'prodi.departemen.faculty:id,name',
                'periode:id,nama_periode',
                'penempatanKamar' => fn ($q) => $q->with('kamar.lantai.gedung:id,kode_gedung,nama_gedung')->latest('tanggal_mulai'),
                'residenceRegistrations' => fn ($q) => $q->with('reservedRoom.lantai.gedung:id,kode_gedung,nama_gedung')->whereNotIn('status', ['draft', 'rejected', 'cancelled'])->latest(),
                'tagihan' => fn ($q) => $q->where('status', '!=', 'batal')->with(['pembayaran' => fn ($p) => $p->latest()])->latest(),
            ])
            ->get();

        $rows = [];
        foreach ($students as $student) {
            $user = $student->user;
            if ($user === null) {
                continue;
            }

            $activePlacement = $student->penempatanKamar->firstWhere('status', 'aktif')
                ?? $student->penempatanKamar->first();
            $latestReg = $student->residenceRegistrations->first();
            $room = $activePlacement !== null ? $activePlacement->kamar : $latestReg?->reservedRoom;
            $building = $room?->lantai?->gedung;

            $invoices = $student->tagihan;
            $totalTagihan = (float) $invoices->sum('total');
            $totalDibayar = (float) $invoices->sum('total_dibayar');
            $sisaTunggakan = max(0.0, round($totalTagihan - $totalDibayar, 2));

            $pendingNominal = 0.0;
            $pendingCount = 0;
            $invoiceRows = [];
            foreach ($invoices as $inv) {
                foreach ($inv->pembayaran as $payment) {
                    if ($payment->status === 'menunggu_verifikasi') {
                        $pendingNominal += (float) $payment->nominal;
                        $pendingCount++;
                    }
                }
                $invoiceRows[] = [
                    'id' => $inv->id,
                    'nomor' => $inv->nomor,
                    'total' => (int) round((float) $inv->total),
                    'total_dibayar' => (int) round((float) $inv->total_dibayar),
                    'sisa' => (int) round(max(0.0, (float) $inv->total - (float) $inv->total_dibayar)),
                    'status' => $inv->status->value,
                    'jatuh_tempo' => $inv->jatuh_tempo !== null ? Carbon::parse($inv->jatuh_tempo)->toDateString() : null,
                ];
            }

            $clearingStatus = match (true) {
                $sisaTunggakan <= 0.0 => 'lunas',
                $pendingCount > 0 => 'menunggu_verifikasi',
                default => 'belum_lunas',
            };

            $faculty = $student->prodi?->departemen?->faculty;
            $prodi = $student->prodi;
            $periode = $student->periode;

            $rows[] = [
                'id' => $student->id,
                'nim_nip' => $user->nim_nip ?? '-',
                'nama' => $user->nama,
                'email' => $student->email_pribadi ?: $user->email,
                'no_hp' => $user->no_hp ?? '',
                'angkatan' => $student->angkatan,
                'fakultas' => $student->is_external_campus
                    ? ($student->external_campus_name ?? 'Kampus Luar')
                    : ($faculty !== null ? $faculty->name : '-'),
                'prodi' => $student->is_external_campus
                    ? ($student->external_program_name ?? '-')
                    : ($prodi !== null ? $prodi->name : '-'),
                'status_huni' => (string) ($student->status_huni ?? 'calon'),
                'gedung_id' => $building?->id,
                'gedung_nama' => $building !== null ? $building->nama_gedung : '-',
                'kamar_nomor' => $room !== null ? $room->nomor_kamar : '-',
                'periode_nama' => $periode !== null ? $periode->nama_periode : '-',
                'invoice_count' => count($invoiceRows),
                'total_tagihan' => (int) round($totalTagihan),
                'total_dibayar' => (int) round($totalDibayar),
                'sisa_tunggakan' => (int) round($sisaTunggakan),
                'pending_verifikasi_nominal' => (int) round($pendingNominal),
                'pending_verifikasi_count' => $pendingCount,
                'clearing_status' => $clearingStatus,
                'invoices' => $invoiceRows,
            ];
        }

        usort($rows, function (array $a, array $b): int {
            $debtCmp = $b['sisa_tunggakan'] <=> $a['sisa_tunggakan'];
            if ($debtCmp !== 0) {
                return $debtCmp;
            }

            return strcmp((string) $a['nama'], (string) $b['nama']);
        });

        return $rows;
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @param  array<string, string>  $filters
     * @return list<array<string, mixed>>
     */
    private function applyFilters(array $rows, array $filters): array
    {
        return array_values(array_filter($rows, function (array $row) use ($filters): bool {
            if ($filters['clearing_status'] !== '' && $filters['clearing_status'] !== 'all' && $row['clearing_status'] !== $filters['clearing_status']) {
                return false;
            }
            if ($filters['gedung_id'] !== '' && (string) ($row['gedung_id'] ?? '') !== $filters['gedung_id']) {
                return false;
            }
            if ($filters['angkatan'] !== '' && (string) ($row['angkatan'] ?? '') !== $filters['angkatan']) {
                return false;
            }
            if ($filters['status_huni'] !== '' && $filters['status_huni'] !== 'all' && $row['status_huni'] !== $filters['status_huni']) {
                return false;
            }
            if ($filters['search'] !== '') {
                $needle = mb_strtolower($filters['search'], 'UTF-8');
                $invoiceNumbers = implode(' ', array_column(is_array($row['invoices'] ?? null) ? $row['invoices'] : [], 'nomor'));
                $haystack = mb_strtolower(
                    implode(' ', [
                        (string) $row['nim_nip'],
                        (string) $row['nama'],
                        (string) ($row['no_hp'] ?? ''),
                        (string) ($row['gedung_nama'] ?? ''),
                        (string) ($row['kamar_nomor'] ?? ''),
                        (string) ($row['prodi'] ?? ''),
                        $invoiceNumbers,
                    ]),
                    'UTF-8',
                );
                if (! str_contains($haystack, $needle)) {
                    return false;
                }
            }

            return true;
        }));
    }
}
