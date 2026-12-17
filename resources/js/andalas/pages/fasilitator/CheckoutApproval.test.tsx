import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import CheckoutApproval from './CheckoutApproval';

it('splits checkout requests into Per Kamar and Per Orang tables and keeps Finalisasi button enabled before GO inspection', () => {
    const html = renderToStaticMarkup(
        <CheckoutApproval
            checkout={[
                {
                    id: 'co-room-1',
                    status: 'diajukan',
                    scope: 'room',
                    room_checkout_group_id: 'grp-1',
                    requires_go_inspection: true,
                    occupant_names: ['Budi', 'Andi'],
                    mahasiswa: { user: { nama: 'Budi', nim_nip: '260001' } },
                    placement: {
                        kamar: {
                            nomor_kamar: '1A.01',
                            lantai: {
                                gedung: {
                                    kode_gedung: 'A',
                                    nama_gedung: '(A) RPX',
                                },
                            },
                        },
                    },
                    inspection: { status: 'menunggu' },
                },
                {
                    id: 'co-room-2',
                    status: 'diajukan',
                    scope: 'room',
                    room_checkout_group_id: 'grp-1',
                    requires_go_inspection: true,
                    occupant_names: ['Budi', 'Andi'],
                    mahasiswa: { user: { nama: 'Andi', nim_nip: '260002' } },
                    placement: {
                        kamar: {
                            nomor_kamar: '1A.01',
                            lantai: {
                                gedung: {
                                    kode_gedung: 'A',
                                    nama_gedung: '(A) RPX',
                                },
                            },
                        },
                    },
                    inspection: { status: 'menunggu' },
                },
                {
                    id: 'co-solo-1',
                    status: 'diajukan',
                    scope: 'individual',
                    requires_go_inspection: false,
                    mahasiswa: { user: { nama: 'Sari', nim_nip: '198801' } },
                    placement: {
                        kamar: {
                            nomor_kamar: '2N.04',
                            lantai: {
                                gedung: {
                                    kode_gedung: 'Nakes',
                                    nama_gedung: 'Asrama Nakes',
                                },
                            },
                        },
                    },
                    inspection: null,
                },
            ]}
        />,
    );

    expect(html).toContain('Check-out Per Kamar');
    expect(html).toContain('Check-out Per Orang');
    expect(html).toContain('Budi, Andi');
    expect(html).toContain('Belum dicek GO');
    expect(html).toContain('Tanpa cek GO');
    expect(html).toContain('Finalisasi Check-out');
    expect(html).not.toContain('disabled=""');
});
