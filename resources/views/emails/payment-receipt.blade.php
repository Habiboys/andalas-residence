<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>E-Receipt Pembayaran - Andalas Residence</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    @php
        $isPaid = (bool) ($receipt['is_paid'] ?? false);
        $fmt = static fn (float $n): string => number_format($n, 0, ',', '.');
        $fmtDec = static fn (float $n): string => number_format($n, 2, ',', '.');
    @endphp
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f5;padding:28px 12px;">
        <tr>
            <td align="center">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e4e4e7;">
                    {{-- Header --}}
                    <tr>
                        <td style="padding:22px 28px 16px 28px;border-bottom:1px solid #111827;">
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                                <tr>
                                    <td valign="top">
                                        <div style="font-size:15px;font-weight:700;color:#111827;letter-spacing:0.2px;">Andalas Residence</div>
                                        <div style="font-size:12px;color:#52525b;margin-top:2px;">Universitas Andalas</div>
                                    </td>
                                    <td valign="top" align="right" style="font-size:11px;color:#52525b;">
                                        <div>E-Receipt Pembayaran</div>
                                        <div style="margin-top:2px;">{{ $receipt['timestamp'] }}</div>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    {{-- Body --}}
                    <tr>
                        <td style="padding:24px 28px;">
                            {{-- Amount & Status --}}
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;border-bottom:1px solid #e4e4e7;padding-bottom:18px;">
                                <tr>
                                    <td valign="middle">
                                        <div style="font-size:12px;color:#52525b;margin-bottom:4px;">
                                            {{ $isPaid ? 'Total Pembayaran Lunas' : 'Nominal Pembayaran Diajukan' }}
                                        </div>
                                        <div style="font-size:24px;font-weight:700;color:#111827;letter-spacing:-0.3px;">
                                            Rp {{ $fmtDec((float) $receipt['amount_paid']) }}
                                        </div>
                                        <div style="font-size:12px;color:#52525b;margin-top:4px;">
                                            No. Transaksi: <strong style="color:#111827;">{{ $receipt['order_code'] }}</strong>
                                        </div>
                                    </td>
                                    <td valign="top" align="right">
                                        @if ($isPaid)
                                            <span style="display:inline-block;padding:5px 10px;border:1px solid #15803d;background-color:#f0fdf4;color:#166534;font-size:11px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">
                                                LUNAS
                                            </span>
                                        @else
                                            <span style="display:inline-block;padding:5px 10px;border:1px solid #b45309;background-color:#fffbeb;color:#92400e;font-size:11px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">
                                                MENUNGGU VERIFIKASI BANK
                                            </span>
                                        @endif
                                    </td>
                                </tr>
                            </table>

                            {{-- Customer & Billing Details --}}
                            <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#52525b;margin-bottom:8px;">
                                Informasi Penghuni &amp; Tagihan
                            </div>
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #e4e4e7;margin-bottom:20px;">
                                <tr>
                                    <td style="padding:7px 0;font-size:13px;color:#52525b;border-bottom:1px solid #f4f4f5;width:38%;">Nama</td>
                                    <td style="padding:7px 0;font-size:13px;color:#111827;font-weight:600;border-bottom:1px solid #f4f4f5;text-align:right;">{{ $receipt['customer_name'] }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:7px 0;font-size:13px;color:#52525b;border-bottom:1px solid #f4f4f5;">{{ ! empty($receipt['is_asn']) ? 'NIP / Identitas' : 'NIM / Identitas' }}</td>
                                    <td style="padding:7px 0;font-size:13px;color:#111827;border-bottom:1px solid #f4f4f5;text-align:right;">{{ $receipt['identity_number'] }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:7px 0;font-size:13px;color:#52525b;border-bottom:1px solid #f4f4f5;">No. Telepon</td>
                                    <td style="padding:7px 0;font-size:13px;color:#111827;border-bottom:1px solid #f4f4f5;text-align:right;">{{ $receipt['customer_phone'] }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:7px 0;font-size:13px;color:#52525b;border-bottom:1px solid #f4f4f5;vertical-align:top;">{{ ! empty($receipt['is_asn']) ? 'Gedung / Unit' : 'Gedung / Kamar' }}</td>
                                    <td style="padding:7px 0;font-size:13px;color:#111827;border-bottom:1px solid #f4f4f5;text-align:right;">{{ $receipt['room_label'] }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:7px 0;font-size:13px;color:#52525b;border-bottom:1px solid #f4f4f5;">No. Tagihan / Pengajuan</td>
                                    <td style="padding:7px 0;font-size:13px;color:#111827;font-weight:600;border-bottom:1px solid #f4f4f5;text-align:right;">{{ $receipt['invoice_number'] }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:7px 0;font-size:13px;color:#52525b;border-bottom:1px solid #f4f4f5;">Metode Pembayaran</td>
                                    <td style="padding:7px 0;font-size:13px;color:#111827;border-bottom:1px solid #f4f4f5;text-align:right;">{{ $receipt['payment_method'] }}</td>
                                </tr>
                                @if (! empty($receipt['target_account']))
                                    <tr>
                                        <td style="padding:7px 0;font-size:13px;color:#52525b;border-bottom:1px solid #f4f4f5;vertical-align:top;">Rekening Tujuan</td>
                                        <td style="padding:7px 0;font-size:13px;color:#111827;border-bottom:1px solid #f4f4f5;text-align:right;">{{ $receipt['target_account'] }}</td>
                                    </tr>
                                @endif
                                @if (! empty($receipt['sender_name']))
                                    <tr>
                                        <td style="padding:7px 0;font-size:13px;color:#52525b;border-bottom:1px solid #f4f4f5;">Pengirim</td>
                                        <td style="padding:7px 0;font-size:13px;color:#111827;border-bottom:1px solid #f4f4f5;text-align:right;">{{ $receipt['sender_name'] }}</td>
                                    </tr>
                                @endif
                            </table>

                            {{-- Line Items --}}
                            <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#52525b;margin-bottom:8px;">
                                Rincian Pembayaran
                            </div>
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #111827;border-bottom:1px solid #111827;margin-bottom:16px;">
                                <tr>
                                    <td style="padding:8px 0;font-size:12px;font-weight:700;color:#111827;border-bottom:1px solid #e4e4e7;">Uraian</td>
                                    <td align="center" style="padding:8px 8px;font-size:12px;font-weight:700;color:#111827;border-bottom:1px solid #e4e4e7;width:52px;">Qty</td>
                                    <td align="right" style="padding:8px 0;font-size:12px;font-weight:700;color:#111827;border-bottom:1px solid #e4e4e7;width:120px;">Subtotal</td>
                                </tr>
                                @foreach ($receipt['items'] as $item)
                                    <tr>
                                        <td style="padding:8px 0;font-size:13px;color:#18181b;border-bottom:1px solid #f4f4f5;vertical-align:top;">
                                            <div>{{ $item['name'] }}</div>
                                            @if (! empty($item['detail']))
                                                <div style="font-size:11px;color:#71717a;margin-top:2px;">{{ $item['detail'] }}</div>
                                            @endif
                                        </td>
                                        <td align="center" style="padding:8px 8px;font-size:13px;color:#52525b;border-bottom:1px solid #f4f4f5;vertical-align:top;">{{ $item['qty'] }}</td>
                                        <td align="right" style="padding:8px 0;font-size:13px;color:#111827;border-bottom:1px solid #f4f4f5;vertical-align:top;white-space:nowrap;">Rp {{ $fmt((float) $item['price']) }}</td>
                                    </tr>
                                @endforeach
                            </table>

                            {{-- Totals --}}
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;">
                                <tr>
                                    <td style="padding:4px 0;font-size:13px;color:#52525b;">Total Tagihan</td>
                                    <td align="right" style="padding:4px 0;font-size:13px;color:#111827;">Rp {{ $fmt((float) $receipt['invoice_total']) }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:4px 0;font-size:13px;color:#52525b;">Total Terverifikasi Lunas</td>
                                    <td align="right" style="padding:4px 0;font-size:13px;color:#111827;">Rp {{ $fmt((float) $receipt['invoice_paid']) }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:4px 0 8px 0;font-size:13px;color:#52525b;border-bottom:1px solid #e4e4e7;">Sisa Tagihan</td>
                                    <td align="right" style="padding:4px 0 8px 0;font-size:13px;color:#111827;border-bottom:1px solid #e4e4e7;">Rp {{ $fmt((float) $receipt['remaining']) }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:10px 0 0 0;font-size:14px;font-weight:700;color:#111827;">Nominal Transaksi Ini</td>
                                    <td align="right" style="padding:10px 0 0 0;font-size:15px;font-weight:700;color:#111827;">Rp {{ $fmt((float) $receipt['amount_paid']) }}</td>
                                </tr>
                            </table>

                            <p style="margin:0 0 18px 0;font-size:13px;line-height:1.6;color:#27272a;">
                                @if ($isPaid)
                                    Terima kasih. Pembayaran Anda telah diverifikasi lunas dan tercatat resmi pada sistem Andalas Residence.
                                @else
                                    Terima kasih. Bukti pembayaran Anda telah kami terima dan sedang dalam proses verifikasi oleh bagian keuangan Andalas Residence.
                                @endif
                            </p>

                            <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 18px 0;">
                                <tr>
                                    <td style="background-color:#15803d;">
                                        <a href="{{ $receipt['portal_url'] }}" style="display:inline-block;padding:10px 18px;font-size:13px;font-weight:600;color:#ffffff;text-decoration:none;">
                                            Buka Detail Pembayaran di Portal
                                        </a>
                                    </td>
                                </tr>
                            </table>

                            <div style="font-size:12px;color:#71717a;">
                                Kode Referensi: <strong style="color:#18181b;">{{ $receipt['short_reference'] }}</strong>
                            </div>
                        </td>
                    </tr>

                    {{-- Footer --}}
                    <tr>
                        <td style="padding:14px 28px;border-top:1px solid #e4e4e7;font-size:11px;color:#71717a;line-height:1.5;">
                            <div>{{ $receipt['address'] }} &middot; Telp: {{ $receipt['phone'] }}</div>
                            <div style="margin-top:4px;">Email ini dikirim secara otomatis oleh Sistem Informasi Andalas Residence, Universitas Andalas. Mohon tidak membalas email ini secara langsung.</div>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
