@php
    if (! isset($statusBadge, $lineItems, $letterhead)) {
        extract(app(\App\Services\BillingDocumentRenderer::class)->viewData(
            invoice: $invoice,
            title: $title ?? 'INVOICE TAGIHAN',
            number: $number ?? $invoice->nomor,
            payment: $payment ?? null,
            student: $student ?? null,
            registration: $registration ?? null,
            placement: $placement ?? null,
            jenis: $jenis ?? null,
        ));
    }
@endphp
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <title>{{ $title }} - {{ $number }}</title>
    <style>
        @page { margin: {{ $letterhead['margins']['top_pt'] }}pt {{ $letterhead['margins']['right_pt'] }}pt 42pt {{ $letterhead['margins']['left_pt'] }}pt; }
        body { font-family: {!! $letterhead['font_css'] !!}; font-size: 9.5pt; line-height: 1.38; color: #111111; margin: 0; }
        @include('pdf.partials.letterhead-styles', ['letterhead' => $letterhead])

        table { width: 100%; border-collapse: collapse; }
        .doc-banner { width: 100%; margin: 10pt 0 14pt; border-bottom: 0.9pt solid #111111; padding-bottom: 8pt; }
        .doc-banner td { border: 0; vertical-align: bottom; padding: 0; }
        .doc-title { font-size: 13.5pt; font-weight: bold; letter-spacing: 0.4pt; color: #111111; margin: 0; }
        .doc-subtitle { font-size: 8.8pt; color: #444444; margin: 1.5pt 0 0; }
        .doc-number { font-size: 9.2pt; color: #111111; margin: 3pt 0 0; }
        .status-cell { text-align: right; vertical-align: middle !important; width: 32%; }
        .status-badge {
            display: inline-block;
            padding: 3pt 9pt;
            font-size: 8.5pt;
            font-weight: bold;
            letter-spacing: 0.5pt;
            border: 0.9pt solid {{ $statusBadge['border'] }};
            background-color: {{ $statusBadge['bg'] }};
            color: {{ $statusBadge['color'] }};
        }

        .info-grid { width: 100%; margin-bottom: 14pt; table-layout: fixed; }
        .info-grid > tbody > tr > td,
        .info-grid > tr > td { vertical-align: top; padding: 0; }
        .section-heading {
            font-size: 8pt;
            font-weight: bold;
            text-transform: uppercase;
            letter-spacing: 0.5pt;
            color: #444444;
            border-bottom: 0.5pt solid #999999;
            padding-bottom: 2.5pt;
            margin: 0 0 5pt;
        }
        .meta-table { width: 100%; }
        .meta-table td { border: 0; padding: 1.5pt 0; vertical-align: top; font-size: 9pt; }
        .meta-label { width: 36%; color: #444444; }
        .meta-colon { width: 4%; color: #444444; }
        .meta-val { width: 60%; color: #111111; }

        .items-table { width: 100%; margin-bottom: 12pt; table-layout: fixed; }
        .items-table th {
            font-size: 8.8pt;
            font-weight: bold;
            color: #111111;
            text-align: left;
            padding: 5.5pt 4pt;
            border-top: 0.9pt solid #111111;
            border-bottom: 0.9pt solid #111111;
        }
        .items-table td {
            border-bottom: 0.5pt solid #bbbbbb;
            padding: 6.5pt 4pt;
            vertical-align: top;
            font-size: 9.2pt;
        }
        .item-desc { font-weight: bold; color: #111111; }
        .item-meta { font-size: 8.3pt; color: #444444; margin-top: 2pt; line-height: 1.35; }
        .text-center { text-align: center !important; }
        .text-right { text-align: right !important; }
        .nowrap { white-space: nowrap; }

        .summary-wrap { width: 100%; margin-bottom: 14pt; table-layout: fixed; }
        .summary-wrap > tbody > tr > td,
        .summary-wrap > tr > td { vertical-align: top; padding: 0; }
        .terbilang-cell { padding-top: 3pt !important; }
        .terbilang-label { font-size: 7.8pt; font-weight: bold; text-transform: uppercase; letter-spacing: 0.4pt; color: #555555; margin-bottom: 2pt; }
        .terbilang-text { font-size: 9pt; font-style: italic; color: #111111; }

        .totals-table { width: 100%; }
        .totals-table td { padding: 3.5pt 2pt; font-size: 9.2pt; border-bottom: 0.5pt solid #cccccc; }
        .totals-label { color: #333333; width: 56%; }
        .totals-amount { text-align: right; white-space: nowrap; width: 44%; color: #111111; }
        .totals-grand td {
            border-top: 0.9pt solid #111111;
            border-bottom: 1.4pt solid #111111;
            padding: 4.5pt 2pt;
            color: #111111;
            font-size: 9.8pt;
            font-weight: bold;
        }

        .payment-section {
            border-top: 0.6pt solid #999999;
            padding-top: 8pt;
            margin-bottom: 16pt;
            page-break-inside: avoid;
        }
        .payment-title {
            font-size: 8pt;
            font-weight: bold;
            text-transform: uppercase;
            letter-spacing: 0.5pt;
            color: #111111;
            margin: 0 0 5pt;
        }
        .bank-table { width: 100%; table-layout: fixed; }
        .bank-table td { border: 0; padding: 1.8pt 0; font-size: 9pt; vertical-align: top; color: #111111; }
        .bank-name { width: 38%; }
        .bank-number { font-weight: bold; width: 24%; }
        .bank-holder { color: #333333; width: 38%; }
        .payment-note { margin: 5pt 0 0; font-size: 8.4pt; color: #444444; line-height: 1.38; }

        .footer-grid { width: 100%; margin-top: 14pt; table-layout: fixed; page-break-inside: avoid; }
        .footer-grid td { border: 0; vertical-align: top; padding: 0; }
        .footer-note { font-size: 8pt; color: #444444; line-height: 1.4; }
        .footer-sign { text-align: center; font-size: 9pt; color: #111111; }
        .sign-spacer { height: 34pt; }
        .sign-line { border-top: 0.6pt solid #111111; display: inline-block; padding-top: 3pt; min-width: 135pt; font-weight: bold; }
    </style>
</head>
<body>
    @include('pdf.partials.letterhead', ['letterhead' => $letterhead])

    <table class="doc-banner">
        <tr>
            <td style="width: 68%;">
                <div class="doc-title">{{ $title }}</div>
                <div class="doc-subtitle">{{ $subtitle }}</div>
                <div class="doc-number">Nomor Dokumen: <strong>{{ $number }}</strong></div>
            </td>
            <td class="status-cell" style="width: 32%;">
                <span class="status-badge">{{ $statusBadge['label'] }}</span>
            </td>
        </tr>
    </table>

    <table class="info-grid">
        <tr>
            <td style="width: 48%;">
                <div class="section-heading">Ditagihkan Kepada</div>
                <table class="meta-table">
                    <tr>
                        <td class="meta-label">Nama</td>
                        <td class="meta-colon">:</td>
                        <td class="meta-val"><strong>{{ $student->user->nama }}</strong></td>
                    </tr>
                    <tr>
                        <td class="meta-label">NIM / NIP</td>
                        <td class="meta-colon">:</td>
                        <td class="meta-val">{{ $student->user->nim_nip }}</td>
                    </tr>
                    <tr>
                        <td class="meta-label">Kategori</td>
                        <td class="meta-colon">:</td>
                        <td class="meta-val">{{ $categoryLabel }}</td>
                    </tr>
                    @if (! empty($student->user->email))
                        <tr>
                            <td class="meta-label">Email</td>
                            <td class="meta-colon">:</td>
                            <td class="meta-val">{{ $student->user->email }}</td>
                        </tr>
                    @endif
                    @if (! empty($student->user->no_hp))
                        <tr>
                            <td class="meta-label">No. HP</td>
                            <td class="meta-colon">:</td>
                            <td class="meta-val">{{ $student->user->no_hp }}</td>
                        </tr>
                    @endif
                </table>
            </td>
            <td style="width: 4%;">&nbsp;</td>
            <td style="width: 48%;">
                <div class="section-heading">Informasi Tagihan &amp; Hunian</div>
                <table class="meta-table">
                    <tr>
                        <td class="meta-label">No. Tagihan</td>
                        <td class="meta-colon">:</td>
                        <td class="meta-val"><strong>{{ $invoice->nomor }}</strong></td>
                    </tr>
                    <tr>
                        <td class="meta-label">Tanggal Terbit</td>
                        <td class="meta-colon">:</td>
                        <td class="meta-val">{{ $issuedDate }}</td>
                    </tr>
                    <tr>
                        <td class="meta-label">Jatuh Tempo</td>
                        <td class="meta-colon">:</td>
                        <td class="meta-val">{{ $dueDate }}</td>
                    </tr>
                    <tr>
                        <td class="meta-label">Gedung / Kamar</td>
                        <td class="meta-colon">:</td>
                        <td class="meta-val">{{ $buildingName }} / {{ $roomNumber }} ({{ $roomType }})</td>
                    </tr>
                    <tr>
                        <td class="meta-label">Masa Tinggal</td>
                        <td class="meta-colon">:</td>
                        <td class="meta-val">{{ $stayPeriod }}</td>
                    </tr>
                    @if (! empty($billingBasisLabel))
                        <tr>
                            <td class="meta-label">Skema Hunian</td>
                            <td class="meta-colon">:</td>
                            <td class="meta-val">{{ $billingBasisLabel }}</td>
                        </tr>
                    @endif
                </table>
            </td>
        </tr>
    </table>

    <table class="items-table">
        <thead>
            <tr>
                <th class="text-center" style="width: 6%;">No</th>
                <th style="width: 46%;">Uraian Layanan / Hunian</th>
                <th class="text-center" style="width: 14%;">Durasi / Qty</th>
                <th class="text-right" style="width: 17%;">Tarif Satuan</th>
                <th class="text-right" style="width: 17%;">Jumlah</th>
            </tr>
        </thead>
        <tbody>
            @foreach ($lineItems as $index => $item)
                <tr>
                    <td class="text-center" style="width: 6%;">{{ $index + 1 }}</td>
                    <td style="width: 46%;">
                        <div class="item-desc">{{ $item['description'] }}</div>
                        @if ($item['meta'] !== '')
                            <div class="item-meta">{{ $item['meta'] }}</div>
                        @endif
                    </td>
                    <td class="text-center nowrap" style="width: 14%;">{{ $item['qty'] }}</td>
                    <td class="text-right nowrap" style="width: 17%;">Rp {{ number_format($item['unit_price'], 0, ',', '.') }}</td>
                    <td class="text-right nowrap" style="width: 17%;"><strong>Rp {{ number_format($item['subtotal'], 0, ',', '.') }}</strong></td>
                </tr>
            @endforeach
            @if ($adjustments->isNotEmpty())
                @foreach ($adjustments as $adj)
                    <tr>
                        <td class="text-center" style="width: 6%;">-</td>
                        <td colspan="3">
                            <div class="item-desc">Penyesuaian: {{ $adj->alasan ?? $adj->jenis }}</div>
                        </td>
                        <td class="text-right nowrap" style="width: 17%;">Rp {{ number_format((float) $adj->jumlah, 0, ',', '.') }}</td>
                    </tr>
                @endforeach
            @endif
        </tbody>
    </table>

    <table class="summary-wrap">
        <tr>
            <td class="terbilang-cell" style="width: 48%;">
                <div class="terbilang-label">{{ $isReceipt && $payment ? 'Terbilang Pembayaran' : 'Terbilang Total Tagihan' }}</div>
                <div class="terbilang-text">{{ $terbilang }}</div>
            </td>
            <td style="width: 4%;">&nbsp;</td>
            <td style="width: 48%;">
                <table class="totals-table">
                    <tr>
                        <td class="totals-label">Total Tagihan</td>
                        <td class="totals-amount">Rp {{ number_format($total, 0, ',', '.') }}</td>
                    </tr>
                    <tr>
                        <td class="totals-label">Total Dibayar (Terverifikasi)</td>
                        <td class="totals-amount">Rp {{ number_format($paid, 0, ',', '.') }}</td>
                    </tr>
                    <tr class="totals-grand">
                        <td style="width: 56%;">{{ $remaining > 0 ? 'Sisa Tagihan' : 'Status Pembayaran' }}</td>
                        <td class="totals-amount" style="width: 44%;">
                            @if ($remaining > 0)
                                Rp {{ number_format($remaining, 0, ',', '.') }}
                            @else
                                LUNAS (Rp 0)
                            @endif
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>

    @if ($payment)
        <div class="payment-section">
            <div class="payment-title">Rincian Pembayaran Diterima</div>
            <table class="meta-table">
                <tr>
                    <td class="meta-label" style="width: 24%;">Referensi Pembayaran</td>
                    <td class="meta-colon" style="width: 3%;">:</td>
                    <td class="meta-val" style="width: 73%;"><strong>{{ $payment->referensi }}</strong></td>
                </tr>
                <tr>
                    <td class="meta-label" style="width: 24%;">Tanggal Pembayaran</td>
                    <td class="meta-colon" style="width: 3%;">:</td>
                    <td class="meta-val" style="width: 73%;">{{ \App\Services\BillingDocumentRenderer::formatDate($payment->dibayar_pada) }}</td>
                </tr>
                <tr>
                    <td class="meta-label" style="width: 24%;">Jumlah Dibayarkan</td>
                    <td class="meta-colon" style="width: 3%;">:</td>
                    <td class="meta-val" style="width: 73%;"><strong>Rp {{ number_format((float) $payment->jumlah, 0, ',', '.') }}</strong></td>
                </tr>
            </table>
        </div>
    @elseif ($remaining > 0)
        <div class="payment-section">
            <div class="payment-title">Informasi Pembayaran Resmi</div>
            @if ($bankAccounts->isNotEmpty())
                <table class="bank-table">
                    @foreach ($bankAccounts as $account)
                        <tr>
                            <td class="bank-name" style="width: 38%;">{{ $account->bank_name }}</td>
                            <td class="bank-number" style="width: 24%;">{{ $account->account_number }}</td>
                            <td class="bank-holder" style="width: 38%;">a.n. {{ $account->account_name }}</td>
                        </tr>
                    @endforeach
                </table>
            @else
                <p class="payment-note">Silakan lakukan transfer ke rekening resmi Universitas Andalas / Andalas Residence yang tertera pada menu Tagihan di portal.</p>
            @endif
            <p class="payment-note">
                Mohon cantumkan nomor tagihan <strong>{{ $invoice->nomor }}</strong> pada berita transfer, lalu unggah bukti transfer melalui portal Andalas Residence untuk pengamanan penempatan kamar dan verifikasi keuangan.
            </p>
        </div>
    @endif

    <table class="footer-grid">
        <tr>
            <td class="footer-note" style="width: 56%;">
                <strong>Catatan:</strong><br>
                1. Dokumen ini diterbitkan secara elektronik oleh Sistem Informasi Andalas Residence Universitas Andalas.<br>
                2. Pembayaran dinyatakan lunas setelah dana terverifikasi oleh Bagian Keuangan Universitas Andalas.<br>
                3. Simpan dokumen ini sebagai bukti resmi administrasi hunian.
            </td>
            <td style="width: 4%;">&nbsp;</td>
            <td class="footer-sign" style="width: 40%;">
                Padang, {{ $printedDate }}<br>
                Bagian Administrasi
                <div class="sign-spacer"></div>
                <span class="sign-line">Andalas Residence</span>
            </td>
        </tr>
    </table>
</body>
</html>
