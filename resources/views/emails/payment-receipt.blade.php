<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>[E-Receipt] {{ $receipt['organization'] }}</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f3f4f6;padding:24px 12px;">
        <tr>
            <td align="center">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#111827;color:#f9fafb;border-radius:16px;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,0.18);">
                    {{-- Top Order & Timestamp Bar --}}
                    <tr>
                        <td style="padding:24px 24px 12px 24px;">
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                                <tr>
                                    <td valign="top" style="font-size:12px;color:#9ca3af;">
                                        #Transaksi
                                        <div style="margin-top:4px;font-size:14px;font-weight:700;color:#ffffff;letter-spacing:0.3px;">
                                            {{ $receipt['order_code'] }}
                                        </div>
                                    </td>
                                    <td valign="top" align="right" style="font-size:12px;color:#d1d5db;white-space:nowrap;">
                                        {{ $receipt['timestamp'] }}
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    {{-- Organization Info Box --}}
                    <tr>
                        <td style="padding:8px 24px 16px 24px;">
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#1f2937;border:1px solid #374151;border-radius:12px;">
                                <tr>
                                    <td style="padding:16px 18px;">
                                        <div style="text-align:center;font-size:15px;font-weight:700;color:#ffffff;margin-bottom:12px;">
                                            {{ $receipt['organization'] }}
                                        </div>
                                        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:12px;line-height:1.55;">
                                            <tr>
                                                <td width="92" valign="top" style="color:#9ca3af;padding-bottom:6px;">No. Telepon</td>
                                                <td width="10" valign="top" style="color:#9ca3af;padding-bottom:6px;">:</td>
                                                <td valign="top" style="color:#60a5fa;font-weight:600;padding-bottom:6px;">{{ $receipt['phone'] }}</td>
                                            </tr>
                                            <tr>
                                                <td width="92" valign="top" style="color:#9ca3af;">Alamat</td>
                                                <td width="10" valign="top" style="color:#9ca3af;">:</td>
                                                <td valign="top" style="color:#d1d5db;">{{ $receipt['address'] }}</td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    {{-- Hero Total Dibayar --}}
                    <tr>
                        <td align="center" style="padding:10px 24px 18px 24px;">
                            <div style="font-size:12px;color:#9ca3af;margin-bottom:6px;">
                                {{ $receipt['is_paid'] ? 'Total Dibayar' : 'Nominal Pembayaran Diajukan' }}
                            </div>
                            <div style="font-size:28px;font-weight:800;color:#ffffff;letter-spacing:-0.4px;">
                                Rp {{ number_format((float) $receipt['amount_paid'], 2, ',', '.') }}
                            </div>
                        </td>
                    </tr>

                    {{-- Resident / Order Information Box --}}
                    <tr>
                        <td style="padding:0 24px 14px 24px;">
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#1f2937;border:1px solid #374151;border-radius:12px;">
                                <tr>
                                    <td style="padding:16px 18px;">
                                        <div style="font-size:13px;font-weight:700;color:#ffffff;margin-bottom:10px;">
                                            Informasi Penghuni &amp; Tagihan
                                        </div>
                                        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:12px;line-height:1.6;">
                                            <tr>
                                                <td width="110" valign="top" style="color:#9ca3af;">Nama Penghuni</td>
                                                <td width="10" valign="top" style="color:#9ca3af;">:</td>
                                                <td valign="top" style="color:#f9fafb;font-weight:600;">{{ $receipt['customer_name'] }}</td>
                                            </tr>
                                            <tr>
                                                <td width="110" valign="top" style="color:#9ca3af;">NIM / NIP</td>
                                                <td width="10" valign="top" style="color:#9ca3af;">:</td>
                                                <td valign="top" style="color:#f9fafb;">{{ $receipt['identity_number'] }}</td>
                                            </tr>
                                            <tr>
                                                <td width="110" valign="top" style="color:#9ca3af;">No. Telepon</td>
                                                <td width="10" valign="top" style="color:#9ca3af;">:</td>
                                                <td valign="top" style="color:#f9fafb;">{{ $receipt['customer_phone'] }}</td>
                                            </tr>
                                            <tr>
                                                <td width="110" valign="top" style="color:#9ca3af;">Gedung / Kamar</td>
                                                <td width="10" valign="top" style="color:#9ca3af;">:</td>
                                                <td valign="top" style="color:#f9fafb;">{{ $receipt['room_label'] }}</td>
                                            </tr>
                                            <tr>
                                                <td width="110" valign="top" style="color:#9ca3af;">No. Tagihan</td>
                                                <td width="10" valign="top" style="color:#9ca3af;">:</td>
                                                <td valign="top" style="color:#f9fafb;">{{ $receipt['invoice_number'] }}</td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    {{-- Itemized Details Box --}}
                    <tr>
                        <td style="padding:0 24px 14px 24px;">
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#1f2937;border:1px solid #374151;border-radius:12px;">
                                <tr>
                                    <td style="padding:16px 18px;">
                                        <div style="font-size:13px;font-weight:700;color:#ffffff;margin-bottom:10px;">
                                            Rincian Pembayaran
                                        </div>
                                        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:12px;">
                                            <tr>
                                                <th align="left" style="color:#9ca3af;font-weight:600;padding-bottom:8px;border-bottom:1px solid #374151;">Uraian</th>
                                                <th align="center" width="46" style="color:#9ca3af;font-weight:600;padding-bottom:8px;border-bottom:1px solid #374151;">Qty</th>
                                                <th align="right" width="110" style="color:#9ca3af;font-weight:600;padding-bottom:8px;border-bottom:1px solid #374151;">Nominal</th>
                                            </tr>
                                            @foreach ($receipt['items'] as $item)
                                                <tr>
                                                    <td valign="top" style="padding:8px 8px 8px 0;color:#f9fafb;font-weight:600;">
                                                        {{ $item['name'] }}
                                                        @if (! empty($item['detail']))
                                                            <div style="font-size:11px;font-weight:400;color:#9ca3af;margin-top:2px;">
                                                                {{ $item['detail'] }}
                                                            </div>
                                                        @endif
                                                    </td>
                                                    <td valign="top" align="center" style="padding:8px 4px;color:#d1d5db;">
                                                        {{ $item['qty'] }}x
                                                    </td>
                                                    <td valign="top" align="right" style="padding:8px 0;color:#f9fafb;white-space:nowrap;">
                                                        {{ number_format((float) $item['price'], 0, ',', '.') }}
                                                    </td>
                                                </tr>
                                            @endforeach
                                            <tr>
                                                <td style="padding-top:10px;border-top:1px solid #374151;color:#ffffff;font-weight:700;">Total Item</td>
                                                <td align="center" style="padding-top:10px;border-top:1px solid #374151;color:#ffffff;font-weight:700;">{{ $receipt['items_qty_total'] }}</td>
                                                <td align="right" style="padding-top:10px;border-top:1px solid #374151;color:#ffffff;font-weight:700;white-space:nowrap;">
                                                    {{ number_format((float) $receipt['items_subtotal'], 0, ',', '.') }}
                                                </td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    {{-- Total Breakdown Box --}}
                    <tr>
                        <td style="padding:0 24px 16px 24px;">
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#1f2937;border:1px solid #374151;border-radius:12px;">
                                <tr>
                                    <td style="padding:16px 18px;">
                                        <div style="font-size:13px;font-weight:700;color:#ffffff;margin-bottom:10px;">
                                            Ringkasan Total
                                        </div>
                                        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:12px;line-height:1.7;">
                                            <tr>
                                                <td style="color:#d1d5db;">Total Tagihan</td>
                                                <td align="right" style="color:#f9fafb;white-space:nowrap;">Rp {{ number_format((float) $receipt['invoice_total'], 0, ',', '.') }}</td>
                                            </tr>
                                            <tr>
                                                <td style="color:#d1d5db;">Total Terverifikasi Lunas</td>
                                                <td align="right" style="color:#f9fafb;white-space:nowrap;">Rp {{ number_format((float) $receipt['invoice_paid'], 0, ',', '.') }}</td>
                                            </tr>
                                            <tr>
                                                <td style="color:#d1d5db;">Sisa Tagihan</td>
                                                <td align="right" style="color:#f9fafb;white-space:nowrap;">Rp {{ number_format((float) $receipt['remaining'], 0, ',', '.') }}</td>
                                            </tr>
                                            <tr>
                                                <td style="padding-top:10px;border-top:1px solid #374151;color:#ffffff;font-weight:700;">Nominal Transaksi Ini</td>
                                                <td align="right" style="padding-top:10px;border-top:1px solid #374151;color:#ffffff;font-weight:700;white-space:nowrap;">
                                                    Rp {{ number_format((float) $receipt['amount_paid'], 0, ',', '.') }}
                                                </td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    {{-- Payment Method & Stamp --}}
                    <tr>
                        <td style="padding:4px 24px 16px 24px;">
                            <div style="font-size:12px;color:#9ca3af;margin-bottom:6px;">Metode Pembayaran</div>
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                                <tr>
                                    <td valign="top" style="font-size:13px;font-weight:700;color:#ffffff;">
                                        {{ $receipt['payment_method'] }}
                                        @if (! empty($receipt['target_account']))
                                            <div style="font-size:11px;font-weight:400;color:#9ca3af;margin-top:3px;">
                                                Tujuan: {{ $receipt['target_account'] }}
                                            </div>
                                        @endif
                                        @if (! empty($receipt['sender_name']))
                                            <div style="font-size:11px;font-weight:400;color:#9ca3af;margin-top:2px;">
                                                Pengirim: {{ $receipt['sender_name'] }}
                                            </div>
                                        @endif
                                    </td>
                                    <td valign="top" align="right" style="font-size:14px;font-weight:700;color:#ffffff;white-space:nowrap;">
                                        Rp {{ number_format((float) $receipt['amount_paid'], 0, ',', '.') }}
                                    </td>
                                </tr>
                            </table>

                            {{-- Visual Status Stamp --}}
                            <div style="text-align:center;margin-top:18px;">
                                @if ($receipt['is_paid'])
                                    <span style="display:inline-block;padding:6px 18px;border:2px solid #ef4444;border-radius:999px;color:#fecaca;background-color:rgba(220,38,38,0.22);font-size:12px;font-weight:800;letter-spacing:2px;">
                                        ● LUNAS ●
                                    </span>
                                @else
                                    <span style="display:inline-block;padding:6px 18px;border:2px solid #f59e0b;border-radius:999px;color:#fde68a;background-color:rgba(245,158,11,0.18);font-size:11px;font-weight:800;letter-spacing:1.2px;">
                                        MENUNGGU VERIFIKASI BANK
                                    </span>
                                @endif
                            </div>
                        </td>
                    </tr>

                    {{-- Large Bottom Reference Callout (Mie Gacoan Style) --}}
                    <tr>
                        <td align="center" style="padding:12px 24px 28px 24px;border-top:1px dashed #374151;">
                            <div style="font-size:12px;color:#9ca3af;margin-bottom:6px;">
                                Kode Referensi E-Receipt:
                            </div>
                            <div style="font-size:32px;font-weight:800;color:#ffffff;letter-spacing:2px;margin-bottom:8px;">
                                {{ $receipt['short_reference'] }}
                            </div>
                            <div style="font-size:12px;color:#d1d5db;margin-bottom:16px;">
                                @if ($receipt['is_paid'])
                                    Terima kasih atas pembayaran Anda. Pembayaran telah terverifikasi lunas oleh pengelola Andalas Residence.
                                @else
                                    Terima kasih, bukti pembayaran Anda telah kami terima dan sedang dalam proses verifikasi oleh bagian keuangan Andalas Residence.
                                @endif
                            </div>
                            <a href="{{ $receipt['portal_url'] }}" style="display:inline-block;padding:10px 20px;background-color:#15803d;color:#ffffff;text-decoration:none;font-size:12px;font-weight:700;border-radius:8px;">
                                Buka Detail Pembayaran di Portal
                            </a>
                        </td>
                    </tr>
                </table>

                <p style="margin-top:14px;font-size:11px;color:#6b7280;text-align:center;">
                    Email ini dikirim otomatis oleh Sistem Informasi Andalas Residence Universitas Andalas.
                </p>
            </td>
        </tr>
    </table>
</body>
</html>
