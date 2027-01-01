<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class NewAcademicYearBinaanNoticeMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public string $recipientName,
        public string $periodName,
        public string $noticeBody,
        public string $portalUrl,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "PEMBERITAHUAN UNTUK MAHASISWA BINAAN ANDALAS RESIDENCE - Pendaftaran TA {$this->periodName}",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.new-academic-year-binaan',
            with: [
                'recipientName' => $this->recipientName,
                'periodName' => $this->periodName,
                'noticeBody' => $this->noticeBody,
                'portalUrl' => $this->portalUrl,
            ],
        );
    }
}
