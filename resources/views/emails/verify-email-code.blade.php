<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Kode Verifikasi Email - Andalas Residence</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f5;padding:28px 12px;">
        <tr>
            <td align="center">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e4e4e7;">
                    <tr>
                        <td style="padding:24px 28px 16px 28px;border-bottom:1px solid #111827;">
                            <div style="font-size:15px;font-weight:700;color:#111827;letter-spacing:0.2px;">Andalas Residence</div>
                            <div style="font-size:12px;color:#52525b;margin-top:2px;">Universitas Andalas</div>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:24px 28px;">
                            <h1 style="margin:0 0 12px 0;font-size:18px;font-weight:700;color:#111827;">
                                Verifikasi Alamat Email Anda
                            </h1>
                            <p style="margin:0 0 10px 0;font-size:14px;line-height:1.6;color:#18181b;">
                                Yth. <strong>{{ $recipientName }}</strong>,
                            </p>
                            <p style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#27272a;">
                                Gunakan kode verifikasi 6 digit berikut untuk mengonfirmasi alamat email akun Andalas Residence Anda:
                            </p>

                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px 0;">
                                <tr>
                                    <td align="center" style="padding:18px 16px;border:1px solid #111827;background-color:#fafafa;">
                                        <span style="font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:700;letter-spacing:10px;color:#111827;padding-left:10px;">{{ $code }}</span>
                                    </td>
                                </tr>
                            </table>

                            <p style="margin:0 0 10px 0;font-size:13px;line-height:1.6;color:#27272a;">
                                Kode ini berlaku selama <strong>{{ $ttlMinutes }} menit</strong> dan hanya dapat digunakan satu kali. Demi keamanan, jangan bagikan kode ini kepada siapa pun.
                            </p>
                            <p style="margin:0;font-size:12px;line-height:1.55;color:#52525b;">
                                Jika Anda tidak merasa mendaftar atau mengubah alamat email di Andalas Residence, abaikan email ini.
                            </p>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:14px 28px;border-top:1px solid #e4e4e7;font-size:11px;color:#71717a;line-height:1.5;">
                            Email ini dikirim otomatis oleh Sistem Informasi Andalas Residence, Universitas Andalas.
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
