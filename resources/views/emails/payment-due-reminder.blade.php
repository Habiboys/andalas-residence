<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{{ $headline }} - Andalas Residence</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f5;padding:28px 12px;">
        <tr>
            <td align="center">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e4e4e7;">
                    <tr>
                        <td style="padding:24px 28px 16px 28px;border-bottom:1px solid #111827;">
                            <div style="font-size:15px;font-weight:700;color:#111827;letter-spacing:0.2px;">Andalas Residence</div>
                            <div style="font-size:12px;color:#52525b;margin-top:2px;">Universitas Andalas</div>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:24px 28px;">
                            <h1 style="margin:0 0 12px 0;font-size:18px;font-weight:700;color:#111827;line-height:1.35;">
                                {{ $headline }}
                            </h1>
                            <p style="margin:0 0 10px 0;font-size:14px;line-height:1.6;color:#18181b;">
                                Yth. <strong>{{ $recipientName }}</strong>,
                            </p>
                            <p style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#27272a;">
                                {{ $statusNote }}
                            </p>

                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #111827;border-bottom:1px solid #111827;margin-bottom:20px;">
                                <tr>
                                    <td style="padding:9px 0;font-size:13px;color:#52525b;border-bottom:1px solid #e4e4e7;width:44%;">Nomor Tagihan</td>
                                    <td style="padding:9px 0;font-size:13px;color:#111827;font-weight:600;border-bottom:1px solid #e4e4e7;text-align:right;">{{ $invoiceNumber }}</td>
                                </tr>
                                @if (! empty($roomLabel))
                                    <tr>
                                        <td style="padding:9px 0;font-size:13px;color:#52525b;border-bottom:1px solid #e4e4e7;">Kamar / Hunian</td>
                                        <td style="padding:9px 0;font-size:13px;color:#111827;border-bottom:1px solid #e4e4e7;text-align:right;">{{ $roomLabel }}</td>
                                    </tr>
                                @endif
                                <tr>
                                    <td style="padding:9px 0;font-size:13px;color:#52525b;border-bottom:1px solid #e4e4e7;">Tahap Pembayaran</td>
                                    <td style="padding:9px 0;font-size:13px;color:#111827;border-bottom:1px solid #e4e4e7;text-align:right;">
                                        {{ $terminKe !== null ? 'Termin '.$terminKe : 'Pelunasan Tagihan' }}
                                    </td>
                                </tr>
                                <tr>
                                    <td style="padding:9px 0;font-size:13px;color:#52525b;border-bottom:1px solid #e4e4e7;">Jatuh Tempo</td>
                                    <td style="padding:9px 0;font-size:13px;color:#111827;font-weight:600;border-bottom:1px solid #e4e4e7;text-align:right;">{{ $dueDateLabel }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:10px 0;font-size:14px;color:#111827;font-weight:700;{{ $showRemainingTotal ? 'border-bottom:1px solid #e4e4e7;' : '' }}">
                                        {{ $terminKe !== null ? 'Nominal Termin '.$terminKe : 'Nominal Harus Dibayar' }}
                                    </td>
                                    <td style="padding:10px 0;font-size:15px;color:#111827;font-weight:700;text-align:right;{{ $showRemainingTotal ? 'border-bottom:1px solid #e4e4e7;' : '' }}">
                                        {{ $amountDueFormatted }}
                                    </td>
                                </tr>
                                @if ($showRemainingTotal)
                                    <tr>
                                        <td style="padding:8px 0;font-size:12px;color:#52525b;">Total Sisa Tagihan Belum Diajukan</td>
                                        <td style="padding:8px 0;font-size:12px;color:#27272a;text-align:right;">{{ $remainingTotalFormatted }}</td>
                                    </tr>
                                @endif
                            </table>

                            @if (! empty($bankAccounts))
                                <div style="margin-bottom:20px;">
                                    <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.4px;color:#111827;margin-bottom:6px;">
                                        Rekening Tujuan Transfer Resmi
                                    </div>
                                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                                        @foreach ($bankAccounts as $account)
                                            <tr>
                                                <td style="padding:3px 0;font-size:13px;color:#18181b;">
                                                    {{ $account['bank_name'] }} &mdash; <strong>{{ $account['account_number'] }}</strong> (a.n. {{ $account['account_name'] }})
                                                </td>
                                            </tr>
                                        @endforeach
                                    </table>
                                    <p style="margin:6px 0 0 0;font-size:12px;line-height:1.5;color:#52525b;">
                                        Cantumkan nomor tagihan <strong>{{ $invoiceNumber }}</strong> pada berita transfer, lalu unggah bukti transfer melalui portal Andalas Residence.
                                    </p>
                                </div>
                            @endif

                            <table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0;">
                                <tr>
                                    <td style="background-color:#111827;">
                                        <a href="{{ $portalUrl }}" style="display:inline-block;padding:11px 20px;font-size:13px;font-weight:600;color:#ffffff;text-decoration:none;">
                                            Lihat Tagihan &amp; Unggah Bukti
                                        </a>
                                    </td>
                                </tr>
                            </table>

                            <p style="margin:0 0 10px 0;font-size:12px;line-height:1.55;color:#52525b;">
                                Abaikan email ini apabila Anda baru saja mengunggah bukti pembayaran dan sedang menunggu verifikasi pengelola.
                            </p>
                            <p style="margin:0;font-size:11px;line-height:1.5;color:#71717a;word-break:break-all;">
                                Jika tombol tidak berfungsi, salin dan buka tautan berikut: {{ $portalUrl }}
                            </p>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:14px 28px;border-top:1px solid #e4e4e7;font-size:11px;color:#71717a;line-height:1.5;">
                            Email ini dikirim secara otomatis oleh Sistem Informasi Andalas Residence, Universitas Andalas. Mohon tidak membalas email ini secara langsung.
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
