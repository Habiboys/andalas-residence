<?php

namespace App\Mail;

use App\Models\Pembayaran;
use App\Services\LandingContentService;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Carbon;

class PaymentReceiptMail extends Mailable
{
    use Queueable, SerializesModels;

    /** @var array<string, mixed> */
    public array $receipt;

    public function __construct(public Pembayaran $pembayaran)
    {
        $this->receipt = $this->buildReceiptData($pembayaran);
    }

    public function envelope(): Envelope
    {
        $isPaid = $this->pembayaran->status === 'lunas';
        $statusLabel = $isPaid ? 'Pembayaran Lunas' : 'Bukti Pembayaran Diterima';

        return new Envelope(
            subject: '[E-Receipt] Andalas Residence - '.$statusLabel.' ('.$this->pembayaran->kode_transaksi.')',
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.payment-receipt',
            with: ['receipt' => $this->receipt],
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function buildReceiptData(Pembayaran $pembayaran): array
    {
        $pembayaran->loadMissing([
            'mahasiswa.user',
            'tagihan.items',
            'tagihan.registration.reservedRoom.lantai.gedung',
            'tagihan.registration.placement.kamar.lantai.gedung',
            'tagihan.registration.application',
        ]);

        $invoice = $pembayaran->tagihan;
        $registration = $invoice?->registration;
        $student = $pembayaran->mahasiswa;
        $user = $student?->user;
        $room = $registration?->placement !== null
            ? $registration->placement->kamar
            : $registration?->reservedRoom;
        $building = $room?->lantai?->gedung;

        $siteSettings = [];
        try {
            $siteSettings = LandingContentService::settings()['site'] ?? [];
        } catch (\Throwable) {
            $siteSettings = [];
        }

        $tz = (string) config('residence.timezone', 'Asia/Jakarta');
        $rawPaidAt = $pembayaran->tanggal_bayar ?? $pembayaran->created_at ?? now();
        $paidAt = Carbon::parse($rawPaidAt)->timezone($tz);

        $items = [];
        $itemsQtyTotal = 0;
        $itemsSubtotal = 0.0;

        if ($invoice && $invoice->items->isNotEmpty()) {
            foreach ($invoice->items as $item) {
                $qty = max(1, (int) $item->kuantitas);
                $lineTotal = (float) $item->kuantitas * (float) $item->harga_satuan;
                $items[] = [
                    'name' => (string) $item->deskripsi,
                    'detail' => $qty > 1 ? 'Rp '.number_format((float) $item->harga_satuan, 0, ',', '.').' × '.$qty : null,
                    'qty' => $qty,
                    'price' => $lineTotal,
                ];
                $itemsQtyTotal += $qty;
                $itemsSubtotal += $lineTotal;
            }
        } else {
            $jenisLabel = match ($pembayaran->jenis_pembayaran) {
                'sewa_asrama' => 'Sewa Asrama Andalas Residence',
                'cicilan' => 'Pembayaran Cicilan Sewa Asrama',
                'denda_kerusakan' => 'Biaya Perbaikan / Denda Kerusakan',
                default => 'Pembayaran Layanan Asrama',
            };
            $items[] = [
                'name' => $jenisLabel,
                'detail' => $pembayaran->termin_ke ? 'Termin ke-'.$pembayaran->termin_ke : null,
                'qty' => 1,
                'price' => (float) $pembayaran->nominal,
            ];
            $itemsQtyTotal = 1;
            $itemsSubtotal = (float) $pembayaran->nominal;
        }

        $invoiceTotal = $invoice ? (float) $invoice->total : (float) $pembayaran->nominal;
        $invoicePaid = $invoice ? (float) $invoice->total_dibayar : ($pembayaran->status === 'lunas' ? (float) $pembayaran->nominal : 0.0);
        $remaining = max(0.0, $invoiceTotal - $invoicePaid);

        $methodLabel = match ($pembayaran->metode_pembayaran) {
            'virtual_account' => 'VIRTUAL ACCOUNT',
            'tunai' => 'TUNAI / LOKET',
            'qris' => 'QRIS',
            default => 'TRANSFER BANK',
        };
        if (filled($pembayaran->nama_bank)) {
            $methodLabel .= ' ('.strtoupper((string) $pembayaran->nama_bank).')';
        }

        $receiptCode = $invoice?->nomor ?: $pembayaran->kode_transaksi;
        $shortQueueNumber = preg_replace('/[^A-Z0-9]/', '', strtoupper((string) $pembayaran->kode_transaksi)) ?: '0000';
        $shortQueueNumber = strlen($shortQueueNumber) > 8 ? substr($shortQueueNumber, -8) : $shortQueueNumber;

        $portalUrl = $registration?->application?->booking_token
            ? route('public-booking.show', ['token' => $registration->application->booking_token])
            : ($invoice ? route('mahasiswa.tagihan.show', ['tagihan' => $invoice->id]) : url('/'));

        $customerPhone = $user !== null ? $user->no_hp : null;
        if ($customerPhone === null && $registration?->application !== null) {
            $customerPhone = $registration->application->applicant_phone;
        }

        return [
            'order_code' => $pembayaran->kode_transaksi,
            'invoice_number' => $receiptCode,
            'short_reference' => $shortQueueNumber,
            'timestamp' => $paidAt->format('d-m-Y | H:i').' WIB',
            'is_paid' => $pembayaran->status === 'lunas',
            'status_stamp' => $pembayaran->status === 'lunas' ? 'LUNAS' : 'MENUNGGU VERIFIKASI',
            'organization' => (string) ($siteSettings['name'] ?? 'Andalas Residence - Universitas Andalas'),
            'phone' => (string) ($siteSettings['phone'] ?? '0811-6699-634'),
            'address' => (string) ($siteSettings['address'] ?? 'Gedung Asrama Roesma / M. Syaff, Kampus Limau Manis, Kec. Pauh, Kota Padang, Sumatera Barat 25163'),
            'amount_paid' => (float) $pembayaran->nominal,
            'customer_name' => $user !== null ? $user->nama : 'Penghuni Asrama',
            'identity_number' => $user !== null ? $user->nim_nip : '-',
            'customer_phone' => (string) ($customerPhone ?? '-'),
            'room_label' => $room
                ? trim(($building?->nama_gedung ? $building->nama_gedung.' · ' : '').'Kamar '.$room->nomor_kamar)
                : '-',
            'items' => $items,
            'items_qty_total' => $itemsQtyTotal,
            'items_subtotal' => $itemsSubtotal,
            'invoice_total' => $invoiceTotal,
            'invoice_paid' => $invoicePaid,
            'remaining' => $remaining,
            'payment_method' => $methodLabel,
            'target_account' => $pembayaran->rekening_tujuan,
            'sender_name' => $pembayaran->atas_nama_pengirim,
            'portal_url' => $portalUrl,
        ];
    }
}
