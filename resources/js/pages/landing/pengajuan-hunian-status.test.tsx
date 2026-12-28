import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import PengajuanHunianStatus from './pengajuan-hunian-status';

vi.mock('@inertiajs/react', () => ({
    Head: ({ children }: { children?: ReactNode }) => <>{children}</>,
    Link: ({
        href,
        children,
        ...props
    }: {
        href: string;
        children: ReactNode;
    }) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
    useForm: (initial: Record<string, unknown>) => ({
        data: initial,
        setData: vi.fn(),
        post: vi.fn(),
        processing: false,
        errors: {},
    }),
}));

vi.mock('@/andalas/components/LandingLayout', () => ({
    default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const baseBooking = {
    token: 'tok-123',
    number: 'PUB-20261228-ABCDE',
    kind: 'non_student',
    institution: 'Perorangan / Umum',
    email: 'amaunand123@gmail.com',
    phone: '+62812313123',
    applicant_name: 'Nuha',
    identity_number: '1231312',
    starts_at: '2026-12-29',
    ends_at: '2026-12-30',
    rate_unit: 'day',
    allocation_status: 'admin_occupied',
    status: 'accepted',
    reservation_expires_at: null,
    expired: false,
    room: {
        nomor_kamar: '2B.09',
        tipe_kamar: 'standar',
        gedung: '(F) Oren',
        lantai: 'Lantai 2',
    },
    rooms: [
        {
            id: 'r-1',
            nomor_kamar: '2B.09',
            tipe_kamar: 'standar',
            gedung: '(F) Oren',
            lantai: 'Lantai 2',
            invoice_total: 100000,
        },
    ],
    invoice: {
        id: 'inv-1',
        nomor: 'REG-123',
        total: 100000,
        total_dibayar: 0,
        remaining: 100000,
        status: 'belum_bayar',
        items: [
            {
                deskripsi: 'Hunian (F) Oren / 2B.09',
                kuantitas: 1,
                harga_satuan: 100000,
                subtotal: 100000,
            },
        ],
        payments: [
            {
                id: 'pay-1',
                kode_transaksi: 'PUB-PAY-123',
                nominal: 100000,
                status: 'menunggu_verifikasi',
                rekening_tujuan: 'BSI',
                created_at: '2026-12-28T06:00:00Z',
            },
        ],
    },
};

it('shows Gmail shortcut button for E-Receipt after payment proof is uploaded', () => {
    const html = renderToStaticMarkup(
        <PengajuanHunianStatus booking={baseBooking} />,
    );

    expect(html).toContain('Bukti pembayaran telah diterima!');
    expect(html).toContain('Buka Gmail untuk Lihat E-Receipt');
    expect(html).toContain(
        'https://mail.google.com/mail/u/0/#search/Andalas+Residence',
    );
    expect(html).toContain('amaunand123@gmail.com');
});

it('shows UNAND Outlook shortcut button when payment is verified lunas', () => {
    const html = renderToStaticMarkup(
        <PengajuanHunianStatus
            booking={{
                ...baseBooking,
                email: 'peserta@unand.ac.id',
                invoice: {
                    ...baseBooking.invoice,
                    status: 'lunas',
                    total_dibayar: 100000,
                    remaining: 0,
                    payments: [
                        {
                            ...baseBooking.invoice.payments[0],
                            status: 'lunas',
                        },
                    ],
                },
            }}
        />,
    );

    expect(html).toContain('Pembayaran lunas &amp; terkonfirmasi!');
    expect(html).toContain('Buka Email UNAND untuk Lihat E-Receipt');
    expect(html).toContain('https://outlook.office.com/mail/');
});

it('does not show E-Receipt email shortcut before payment is submitted', () => {
    const html = renderToStaticMarkup(
        <PengajuanHunianStatus
            booking={{
                ...baseBooking,
                allocation_status: 'held',
                invoice: {
                    ...baseBooking.invoice,
                    payments: [],
                },
            }}
        />,
    );

    expect(html).not.toContain('Lihat E-Receipt');
});
