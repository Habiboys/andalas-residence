<?php

namespace App\Http\Controllers;

use App\Actions\Billing\PostPayment;
use App\Enums\TagihanStatus;
use App\Models\DokumenTagihan;
use App\Models\KategoriTransaksi;
use App\Models\PaymentBankAccount;
use App\Models\Pembayaran;
use App\Models\ResidenceCashRefund;
use App\Models\Tagihan;
use App\Models\TransaksiKeuangan;
use App\Models\VirtualAccount;
use App\Services\AuditLogService;
use App\Services\BillingDocumentRenderer;
use App\Services\PaymentReceiptMailer;
use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflow;
use App\Services\ResidenceWorkflowAccess;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PembayaranController extends Controller
{
    public function show(Request $request, Tagihan $tagihan, ResidenceWorkflow $workflow): Response
    {
        $student = $request->user()->mahasiswaProfil;
        abort_unless($student !== null && $tagihan->mahasiswa_id === $student->id, 403);

        $tagihan->load([
            'items',
            'jadwalCicilan',
            'dokumen',
            'registration.reservedRoom.lantai.gedung',
            'registration.placement.kamar.lantai.gedung',
            'registration.periode',
            'registration.policy',
            'registration.documents',
            'registration.decisions',
        ]);

        $registration = $tagihan->registration;
        $registrationData = null;
        if ($registration) {
            $registration->setAttribute('payment_unlocked', $workflow->paymentUnlocked($registration));
            $registration->setAttribute('blockers', $registration->completed_at ? [] : $workflow->blockers($registration));
            $registrationData = $registration;
        }

        return Inertia::render('mahasiswa/tagihan-detail', [
            'role' => 'mahasiswa',
            'page' => 'tagihan',
            'initialUser' => app(RolePageController::class)->userPayload($request),
            'invoice' => $tagihan,
            'payments' => Pembayaran::where('tagihan_id', $tagihan->id)->latest()->get(),
            'virtual_accounts' => VirtualAccount::where('mahasiswa_id', $student->id)->where('aktif', true)->get(),
            'payment_accounts' => PaymentBankAccount::where('is_active', true)->orderBy('bank_name')->orderBy('account_number')->get(),
            'registration' => $registrationData,
            'registrationUrl' => route('mahasiswa.registration'),
            'invoicesUrl' => route('mahasiswa.tagihan'),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $this->authorizePermission($request, 'pembayaran.create');

        $mhs = $request->user()->mahasiswaProfil;
        abort_unless($mhs !== null, 403);

        $validated = $request->validate([
            'tagihan_id' => ['required', 'uuid', Rule::exists('tagihan', 'id')->where('mahasiswa_id', $mhs->id)],
            'jenis_pembayaran' => 'required|in:sewa_asrama,cicilan,denda_kerusakan,lainnya',
            'nominal' => 'required|numeric|min:1',
            'termin_ke' => 'nullable|integer|min:1',
            'metode_pembayaran' => 'nullable|string|max:50',
            'payment_bank_account_id' => ['nullable', 'uuid', Rule::exists('payment_bank_accounts', 'id')->where('is_active', true)],
            'rekening_tujuan' => 'nullable|string|max:200',
            'nama_bank' => 'nullable|string|max:50',
            'nomor_rekening_pengirim' => 'nullable|string|max:50',
            'atas_nama_pengirim' => 'nullable|string|max:150',
            'tanggal_bayar' => 'nullable|date',
            'bukti_transfer' => 'required|file|mimes:jpg,jpeg,png,pdf|max:5120',
        ]);

        DB::transaction(function () use ($request, $validated, $mhs): void {
            $invoice = Tagihan::query()->lockForUpdate()->whereKey($validated['tagihan_id'])->firstOrFail();
            $remaining = (float) $invoice->total - (float) $invoice->total_dibayar;
            $pendingTotal = (float) Pembayaran::where('tagihan_id', $invoice->id)
                ->where('status', 'menunggu_verifikasi')
                ->sum('nominal');
            $unsubmittedRemaining = max(0.0, $remaining - $pendingTotal);
            if (in_array($invoice->status, [TagihanStatus::Batal, TagihanStatus::Lunas], true)
                || $unsubmittedRemaining <= 0.005
                || (float) $validated['nominal'] > $unsubmittedRemaining + 0.005
                || (float) $validated['nominal'] <= 0) {
                throw ValidationException::withMessages(['nominal' => 'Nominal harus sesuai sisa tagihan yang belum lunas atau belum diajukan.']);
            }
            $scheduled = $invoice->jadwalCicilan()->where('status', '!=', 'diganti')->orderBy('termin_ke')->get();
            $covered = (float) $invoice->total_dibayar + $pendingTotal;
            $nextDue = $unsubmittedRemaining;
            $nextTermNumber = null;
            $cumulative = 0.0;
            foreach ($scheduled as $term) {
                $cumulative += (float) $term->jumlah;
                if ($cumulative > $covered + 0.005) {
                    $nextDue = min($unsubmittedRemaining, $cumulative - $covered);
                    $nextTermNumber = (int) $term->termin_ke;
                    break;
                }
            }
            if ($covered <= 0.005 && $invoice->amount_due_now !== null && (float) $invoice->amount_due_now > 0) {
                $nextDue = min($unsubmittedRemaining, (float) $invoice->amount_due_now);
            }
            $submittedNominal = (float) $validated['nominal'];
            if ($scheduled->isNotEmpty()) {
                if ($submittedNominal < $nextDue - 0.005) {
                    throw ValidationException::withMessages(['nominal' => 'Nominal pembayaran minimal sesuai tagihan termin saat ini.']);
                }
            } elseif (abs($submittedNominal - $nextDue) > 0.005) {
                throw ValidationException::withMessages(['nominal' => 'Bayar sesuai tagihan atau ajukan jadwal cicilan kepada admin layanan.']);
            }

            $registration = $invoice->registration;
            if ($registration) {
                if ($registration->isClosed()) {
                    throw ValidationException::withMessages(['tagihan_id' => 'Pendaftaran terkait tagihan ini telah dibatalkan atau ditolak.']);
                }
                if ($registration->workflow_version === 2 && ! app(ResidenceWorkflow::class)->paymentUnlocked($registration)) {
                    throw ValidationException::withMessages(['tagihan_id' => 'Unggah seluruh berkas wajib pendaftaran dan tetapkan skema pembiayaan terlebih dahulu sebelum melakukan pembayaran.']);
                }
                if (! $registration->completed_at && $covered <= 0.005 && $registration->reservation_expires_at?->isPast()) {
                    throw ValidationException::withMessages(['tagihan_id' => 'Reservasi sudah kedaluwarsa. Silakan mendaftar kembali.']);
                }
            }
            $hasActiveVirtualAccount = VirtualAccount::where('mahasiswa_id', $mhs->id)->where('aktif', true)->exists();
            $hasActiveBankAccounts = PaymentBankAccount::where('is_active', true)->exists();
            if (($validated['metode_pembayaran'] ?? null) === 'transfer_bank' && empty($validated['payment_bank_account_id']) && empty($validated['rekening_tujuan']) && ! $hasActiveVirtualAccount) {
                throw ValidationException::withMessages([
                    'payment_bank_account_id' => $hasActiveBankAccounts
                        ? 'Pilih rekening tujuan transfer resmi asrama terlebih dahulu.'
                        : 'Rekening tujuan pembayaran asrama belum diisi oleh admin/pengelola. Pembayaran belum dapat dilakukan hingga rekening resmi tersedia.',
                ]);
            }

            $path = null;
            if ($request->hasFile('bukti_transfer')) {
                $path = $request->file('bukti_transfer')->store('bukti-pembayaran', 'local');
            }

            $targetAccount = ! empty($validated['payment_bank_account_id'])
                ? PaymentBankAccount::find($validated['payment_bank_account_id'])
                : null;
            $rekeningTujuan = $targetAccount
                ? "{$targetAccount->bank_name} · {$targetAccount->account_number} · a.n. {$targetAccount->account_name}"
                : ($validated['rekening_tujuan'] ?? null);

            $payment = Pembayaran::create([
                'kode_transaksi' => 'PAY-'.now()->format('YmdHis').'-'.strtoupper(Str::random(4)),
                'mahasiswa_id' => $mhs->id,
                'tagihan_id' => $invoice->id,
                'jenis_pembayaran' => $validated['jenis_pembayaran'],
                'nominal' => $validated['nominal'],
                'termin_ke' => $validated['termin_ke'] ?? $nextTermNumber ?? 1,
                'metode_pembayaran' => $validated['metode_pembayaran'] ?? 'transfer_bank',
                'payment_bank_account_id' => $targetAccount?->id,
                'rekening_tujuan' => $rekeningTujuan,
                'nama_bank' => $validated['nama_bank'] ?? null,
                'nomor_rekening_pengirim' => filled($validated['nomor_rekening_pengirim'] ?? null)
                    ? trim((string) $validated['nomor_rekening_pengirim'])
                    : null,
                'atas_nama_pengirim' => $validated['atas_nama_pengirim'] ?? null,
                'bukti_transfer_path' => $path,
                'tanggal_bayar' => isset($validated['tanggal_bayar']) ? Carbon::parse($validated['tanggal_bayar']) : now(),
                'status' => 'menunggu_verifikasi',
            ]);

            if ($registration) {
                app(ResidenceWorkflow::class)->evaluate($registration->fresh());
            }

            DB::afterCommit(static function () use ($payment): void {
                app(PaymentReceiptMailer::class)->send($payment->fresh() ?? $payment);
            });
        });

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => 'Pembayaran berhasil diajukan dan menunggu verifikasi admin.',
        ]);
    }

    public function verify(Request $request, Pembayaran $pembayaran, PostPayment $postPayment): RedirectResponse
    {
        $this->authorizePermission($request, 'pembayaran.verify');

        $validated = $request->validate([
            'status' => 'required|in:lunas,ditolak',
            'catatan_verifikasi' => 'nullable|string',
        ]);

        $recordedOverpayment = 0.0;

        DB::transaction(function () use ($request, $pembayaran, $validated, $postPayment, &$recordedOverpayment): void {
            $pembayaran = Pembayaran::query()->lockForUpdate()->findOrFail($pembayaran->id);
            if ($pembayaran->status === 'lunas') {
                if ($validated['status'] !== 'lunas') {
                    throw ValidationException::withMessages(['status' => 'Pembayaran yang sudah dibukukan tidak dapat ditolak.']);
                }

                return;
            }
            if ($pembayaran->status !== 'menunggu_verifikasi') {
                throw ValidationException::withMessages(['status' => 'Pembayaran ini sudah selesai diverifikasi.']);
            }
            if ($validated['status'] === 'lunas' && $pembayaran->tagihan_id) {
                $invoice = Tagihan::query()->lockForUpdate()->findOrFail($pembayaran->tagihan_id);
                if ($invoice->status === TagihanStatus::Batal) {
                    throw ValidationException::withMessages(['status' => 'Invoice sudah dibatalkan sehingga pembayaran tidak dapat disahkan.']);
                }

                $remaining = max(0.0, round((float) $invoice->total - (float) $invoice->total_dibayar, 2));
                $paidNominal = round((float) $pembayaran->nominal, 2);
                $appliedAmount = round(min($paidNominal, $remaining), 2);
                $overpaymentAmount = round($paidNominal - $appliedAmount, 2);

                if ($appliedAmount > 0.005) {
                    $postPayment->handle($pembayaran->kode_transaksi, $pembayaran->mahasiswa_id, ($pembayaran->tanggal_bayar ?? now())->toDateTimeString(), [
                        ['tagihan_id' => $invoice->id, 'jumlah' => $appliedAmount],
                    ]);
                }

                if ($overpaymentAmount > 0.005) {
                    $recordedOverpayment = $overpaymentAmount;
                    ResidenceCashRefund::firstOrCreate(
                        ['pembayaran_id' => $pembayaran->id],
                        [
                            'residence_registration_id' => $invoice->registration?->id,
                            'tagihan_id' => $invoice->id,
                            'amount' => $overpaymentAmount,
                            'status' => 'due',
                            'notes' => 'Kelebihan pembayaran transaksi '.$pembayaran->kode_transaksi
                                .' (bayar Rp '.number_format($paidNominal, 0, ',', '.')
                                .', sisa tagihan Rp '.number_format($remaining, 0, ',', '.').').',
                        ],
                    );
                }
            }
            $pembayaran->update([
                'status' => $validated['status'],
                'catatan_verifikasi' => $validated['catatan_verifikasi'] ?? null,
                'diverifikasi_oleh' => $request->user()->id,
                'tanggal_bayar' => $validated['status'] === 'lunas' ? ($pembayaran->tanggal_bayar ?? now()) : $pembayaran->tanggal_bayar,
            ]);

            if ($registration = $pembayaran->tagihan?->registration) {
                $workflow = app(ResidenceWorkflow::class);
                $freshReg = $registration->fresh();
                if ($validated['status'] === 'ditolak') {
                    $policyDeadline = $freshReg->policy
                        ? app(ResidencePolicyService::class)->registrationDeadline($freshReg->policy)
                        : null;
                    if (! $freshReg->completed_at && $policyDeadline && $policyDeadline->isFuture()) {
                        $freshReg->update(['reservation_expires_at' => $policyDeadline]);
                        $freshReg->refresh();
                    } elseif (! $freshReg->completed_at && $freshReg->reservation_expires_at && $freshReg->reservation_expires_at->lt(now()->addHours(6))) {
                        $hours = max(24, (int) ($freshReg->periode?->reservation_hours ?? 24));
                        $freshReg->update(['reservation_expires_at' => now()->addHours($hours)]);
                        $freshReg->refresh();
                    }
                    $workflow->notify(
                        $freshReg,
                        'Bukti pembayaran ditolak',
                        trim((string) ($validated['catatan_verifikasi'] ?? '')) ?: 'Bukti pembayaran belum sesuai. Silakan periksa kembali dan unggah ulang bukti transfer yang valid.',
                    );
                } elseif ($validated['status'] === 'lunas') {
                    $overpaymentNote = $recordedOverpayment > 0.005
                        ? ' Kelebihan bayar sebesar Rp '.number_format($recordedOverpayment, 0, ',', '.').' telah dicatat pada daftar pengembalian dana.'
                        : '';
                    $workflow->notify(
                        $freshReg,
                        'Pembayaran diverifikasi (Lunas)',
                        'Pembayaran Anda sebesar Rp '.number_format((float) $pembayaran->nominal, 0, ',', '.').' telah disetujui oleh pengelola.'.$overpaymentNote,
                    );
                }
                $workflow->evaluate($freshReg);
            }
            if ($validated['status'] === 'lunas') {
                $kategori = KategoriTransaksi::where('tipe', 'pemasukan')
                    ->where('nama_kategori', 'like', '%Sewa%')
                    ->first()
                    ?? KategoriTransaksi::firstOrCreate(['nama_kategori' => 'Penerimaan Sewa Asrama', 'tipe' => 'pemasukan']);

                if (! TransaksiKeuangan::where('pembayaran_mahasiswa_id', $pembayaran->id)->exists()) {
                    TransaksiKeuangan::create([
                        'nomor_bukti' => 'TRX-PAY-'.$pembayaran->kode_transaksi,
                        'kategori_id' => $kategori->id,
                        'pembayaran_mahasiswa_id' => $pembayaran->id,
                        'tipe' => 'pemasukan',
                        'nominal' => $pembayaran->nominal,
                        'deskripsi' => 'Pembayaran '.$pembayaran->jenis_pembayaran.' — '.$pembayaran->kode_transaksi,
                        'tanggal_transaksi' => ($pembayaran->tanggal_bayar ?? now())->toDateString(),
                        'dicatat_oleh' => $request->user()->id,
                    ]);
                }

                DB::afterCommit(static function () use ($pembayaran): void {
                    app(PaymentReceiptMailer::class)->send($pembayaran->fresh() ?? $pembayaran);
                });
            }

        });

        AuditLogService::log($request->user(), 'verify_pembayaran', $pembayaran, null, $pembayaran->fresh()->toArray(), $request);

        $toastMessage = $validated['status'] === 'lunas'
            ? ($recordedOverpayment > 0.005
                ? 'Pembayaran disahkan (lunas). Kelebihan bayar Rp '.number_format($recordedOverpayment, 0, ',', '.').' otomatis masuk ke daftar pengembalian dana.'
                : 'Pembayaran disetujui (lunas).')
            : 'Pembayaran ditolak.';

        return redirect()->back()->with('toast', [
            'type' => 'success',
            'message' => $toastMessage,
        ]);
    }

    public function document(Request $request, DokumenTagihan $document): StreamedResponse
    {
        abort_unless($request->user()->can('pembayaran.verify')
            || $document->tagihan->mahasiswa_id === $request->user()->mahasiswaProfil?->id, 403);

        app(BillingDocumentRenderer::class)->ensureLatest($document);
        abort_unless(Storage::disk('local')->exists($document->path), 404);

        return Storage::disk('local')->download($document->path, $document->nomor.'.pdf');
    }

    public function downloadBukti(Request $request, Pembayaran $pembayaran): StreamedResponse
    {
        $registration = $pembayaran->tagihan?->registration;
        abort_unless(
            $request->user()->can('pembayaran.download_bukti')
            || $pembayaran->mahasiswa_id === $request->user()->mahasiswaProfil?->id
            || ($registration && ResidenceWorkflowAccess::officer($request->user(), $registration)),
            403,
        );

        abort_unless($pembayaran->bukti_transfer_path !== null, 404);
        abort_unless(Storage::disk('local')->exists($pembayaran->bukti_transfer_path), 404);

        return Storage::disk('local')->response($pembayaran->bukti_transfer_path);
    }

    public function export(Request $request): StreamedResponse
    {
        $this->authorizePermission($request, 'pembayaran.verify');

        $search = trim((string) $request->query('search', ''));
        $status = (string) $request->query('status', '');
        $validStatuses = ['menunggu_verifikasi', 'lunas', 'ditolak', 'kadaluarsa'];
        if (! in_array($status, $validStatuses, true)) {
            $status = '';
        }

        $payments = Pembayaran::query()
            ->with(['mahasiswa.user:id,nama,nim_nip', 'tagihan:id,nomor', 'verifikator:id,nama'])
            ->when($search !== '', function (EloquentBuilder $query) use ($search): void {
                $query->where(function (EloquentBuilder $inner) use ($search): void {
                    $inner->where('kode_transaksi', 'like', "%{$search}%")
                        ->orWhereHas('mahasiswa.user', function (EloquentBuilder $userQuery) use ($search): void {
                            $userQuery->where('nama', 'like', "%{$search}%")
                                ->orWhere('nim_nip', 'like', "%{$search}%");
                        })
                        ->orWhereHas('tagihan', fn (EloquentBuilder $invoiceQuery) => $invoiceQuery->where('nomor', 'like', "%{$search}%"));
                });
            })
            ->when($status !== '', fn (EloquentBuilder $query) => $query->where('status', $status))
            ->latest('created_at')
            ->get();

        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Verifikasi Pembayaran');

        $statusLabels = [
            'menunggu_verifikasi' => 'Menunggu Verifikasi',
            'lunas' => 'Lunas',
            'ditolak' => 'Ditolak',
            'kadaluarsa' => 'Kedaluwarsa',
        ];

        $sheet->setCellValue('A1', 'DATA VERIFIKASI PEMBAYARAN — ANDALAS RESIDENCE');
        $sheet->getStyle('A1')->getFont()->setBold(true)->setSize(13);
        $filterNote = 'Diekspor: '.now()->format('d/m/Y H:i').' WIB';
        if ($status !== '') {
            $filterNote .= ' · Status: '.$statusLabels[$status];
        }
        if ($search !== '') {
            $filterNote .= ' · Pencarian: '.$search;
        }
        $sheet->setCellValue('A2', $filterNote);
        $sheet->getStyle('A2')->getFont()->setItalic(true)->setSize(10)->getColor()->setARGB('FF4B5563');

        $headers = [
            'No',
            'Kode Transaksi',
            'No. Tagihan',
            'Nama Penghuni',
            'NIM / Identitas',
            'Nominal (Rp)',
            'Status',
            'Rekening Tujuan',
            'Bank Pengirim',
            'No. Rekening Pengirim',
            'Atas Nama Pengirim',
            'Waktu Transfer',
            'Verifikator',
            'Catatan Verifikasi',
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

        $row = $headerRow + 1;
        $totalLunas = 0.0;
        $totalSemua = 0.0;

        foreach ($payments as $index => $payment) {
            $nominal = (float) $payment->nominal;
            $totalSemua += $nominal;
            if ($payment->status === 'lunas') {
                $totalLunas += $nominal;
            }

            $tagihanNomor = $payment->tagihan !== null ? $payment->tagihan->nomor : '-';
            $residentUser = $payment->mahasiswa !== null ? $payment->mahasiswa->user : null;
            $verifikatorNama = $payment->verifikator !== null ? $payment->verifikator->nama : '-';
            $statusKey = (string) $payment->status;
            $statusLabel = array_key_exists($statusKey, $statusLabels) ? $statusLabels[$statusKey] : $statusKey;

            $sheet->setCellValue("A{$row}", $index + 1);
            $sheet->setCellValueExplicit("B{$row}", (string) ($payment->kode_transaksi ?? '-'), DataType::TYPE_STRING);
            $sheet->setCellValueExplicit("C{$row}", $tagihanNomor, DataType::TYPE_STRING);
            $sheet->setCellValue("D{$row}", $residentUser !== null ? $residentUser->nama : '-');
            $sheet->setCellValueExplicit("E{$row}", $residentUser !== null ? (string) ($residentUser->nim_nip ?? '-') : '-', DataType::TYPE_STRING);
            $sheet->setCellValue("F{$row}", $nominal);
            $sheet->getStyle("F{$row}")->getNumberFormat()->setFormatCode('#,##0');
            $sheet->setCellValue("G{$row}", $statusLabel);
            $sheet->setCellValue("H{$row}", (string) ($payment->rekening_tujuan ?? '-'));
            $sheet->setCellValue("I{$row}", (string) ($payment->nama_bank ?? '-'));
            $sheet->setCellValueExplicit("J{$row}", (string) ($payment->nomor_rekening_pengirim ?? '-'), DataType::TYPE_STRING);
            $sheet->setCellValue("K{$row}", (string) ($payment->atas_nama_pengirim ?? '-'));
            $sheet->setCellValue("L{$row}", $payment->tanggal_bayar ? Carbon::parse($payment->tanggal_bayar)->format('d/m/Y H:i') : '-');
            $sheet->setCellValue("M{$row}", $verifikatorNama);
            $sheet->setCellValue("N{$row}", (string) ($payment->catatan_verifikasi ?? '-'));

            $statusStyle = $sheet->getStyle("G{$row}");
            $statusStyle->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            $statusStyle->getFont()->setBold(true);
            if ($payment->status === 'lunas') {
                $statusStyle->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FFDCFCE7');
                $statusStyle->getFont()->getColor()->setARGB('FF166534');
            } elseif ($payment->status === 'menunggu_verifikasi') {
                $statusStyle->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FFFEF3C7');
                $statusStyle->getFont()->getColor()->setARGB('FF92400E');
            } elseif ($payment->status === 'ditolak') {
                $statusStyle->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FFFEE2E2');
                $statusStyle->getFont()->getColor()->setARGB('FF991B1B');
            }

            $row++;
        }

        // Summary footer row
        $sheet->setCellValue("A{$row}", 'Total Nominal (Semua Baris)');
        $sheet->mergeCells("A{$row}:E{$row}");
        $sheet->setCellValue("F{$row}", $totalSemua);
        $sheet->getStyle("F{$row}")->getNumberFormat()->setFormatCode('#,##0');
        $sheet->setCellValue("G{$row}", 'Total Lunas: Rp '.number_format($totalLunas, 0, ',', '.'));
        $sheet->mergeCells("G{$row}:{$lastCol}{$row}");
        $sheet->getStyle("A{$row}:{$lastCol}{$row}")->getFont()->setBold(true);
        $sheet->getStyle("A{$row}:{$lastCol}{$row}")->getFill()
            ->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FFF3F4F6');

        $sheet->getStyle("A{$headerRow}:{$lastCol}{$row}")->getBorders()->getAllBorders()
            ->setBorderStyle(Border::BORDER_THIN)
            ->getColor()->setARGB('FFD1D5DB');

        $widths = [
            'A' => 6,
            'B' => 24,
            'C' => 20,
            'D' => 28,
            'E' => 18,
            'F' => 16,
            'G' => 20,
            'H' => 34,
            'I' => 16,
            'J' => 20,
            'K' => 24,
            'L' => 18,
            'M' => 22,
            'N' => 32,
        ];
        foreach ($widths as $col => $width) {
            $sheet->getColumnDimension($col)->setWidth($width);
        }

        $filename = 'verifikasi-pembayaran-'.now()->format('Ymd-Hi').'.xlsx';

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
