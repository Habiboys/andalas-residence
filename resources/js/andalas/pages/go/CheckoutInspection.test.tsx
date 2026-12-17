import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import CheckoutInspection from './CheckoutInspection';
import { InspectionResultView } from '../../components/organisms/InspectionResultView';
import GoRoomMonitoring from './GoRoomMonitoring';

it('renders mobile room cards instead of a table and omits Simpan sementara', () => {
    const html = renderToStaticMarkup(
        <CheckoutInspection
            checkout={[
                {
                    id: 'co-1',
                    status: 'diajukan',
                    scope: 'room',
                    occupant_names: ['Aulia Rahma', 'Siti Aminah'],
                    room_active_occupants: 2,
                    room_pending_checkouts: 2,
                    all_room_occupants_checked_out: true,
                    requires_go_inspection: true,
                    mahasiswa: { user: { nama: 'Aulia Rahma' } },
                    placement: {
                        kamar: {
                            nomor_kamar: '2A.05',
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
            ]}
        />,
    );

    expect(html).not.toContain('<table');
    expect(html).toContain('Inspeksi Check-out');
    expect(html).toContain('Kamar 2A.05');
    expect(html).toContain('(A) RPX');
    expect(html).toContain('Aulia Rahma, Siti Aminah');
    expect(html).toContain('Check-Out Sekamar');
    expect(html).toContain('Periksa Kamar');
    expect(html).not.toContain('Simpan sementara');
});

it('shows exemption banner for GO assigned to Nakes or ASN buildings', () => {
    const html = renderToStaticMarkup(
        <CheckoutInspection checkout={[]} go_building_exempt />,
    );

    expect(html).toContain('Asrama A sampai H');
    expect(html).toContain('Nakes dan ASN');
});

it('renders structured inspection result with readiness banner, items, and cleanliness', () => {
    const html = renderToStaticMarkup(
        <InspectionResultView
            inspection={{
                status: 'selesai',
                ready_for_checkin: false,
                catatan: 'Perlu ganti lampu kamar mandi.',
                inspector: { nama: 'Petugas GO A' },
                inspected_at: '2026-12-17T08:30:00Z',
                checklist_data: {
                    building_code: 'A',
                    building_label: '(A) RPX',
                    items: [
                        {
                            key: 'item_kunci_pintu',
                            label: 'Kunci Pintu',
                            condition: 'kurang',
                            missing_qty: 1,
                        },
                        {
                            key: 'item_lampu_kamar',
                            label: 'Lampu Kamar',
                            condition: 'rusak',
                            note: 'Mati total',
                        },
                    ],
                    cleanliness: [
                        {
                            key: 'clean_lantai',
                            label: 'Lantai',
                            status: 'bersih',
                        },
                        {
                            key: 'clean_westafel',
                            label: 'Westafel',
                            status: 'tidak_bersih',
                        },
                    ],
                },
                findings: [
                    {
                        id: 'f-1',
                        description: 'Lampu kamar mati',
                        severity: 'rusak_ringan',
                    },
                ],
            }}
        />,
    );

    expect(html).toContain('Tidak Ready untuk Check-in');
    expect(html).toContain('Petugas GO A');
    expect(html).toContain('Pengecekan Barang');
    expect(html).toContain('Kurang 1');
    expect(html).toContain('Rusak');
    expect(html).toContain('Pengecekan Kebersihan');
    expect(html).toContain('Bersih');
    expect(html).toContain('Tidak Bersih');
    expect(html).toContain('Perlu ganti lampu kamar mandi.');
    expect(html).toContain('Lampu kamar mati');
});

it('renders GO-focused room monitoring without admin Detail Gedung/Lantai actions', () => {
    const html = renderToStaticMarkup(
        <GoRoomMonitoring
            gedung={[
                {
                    id: 'g-a',
                    kode_gedung: 'A',
                    nama_gedung: '(A) RPX',
                    lantai: [
                        {
                            id: 'l-1',
                            nomor_lantai: 1,
                            nama_lantai: 'Lantai 1',
                            kamar: [
                                {
                                    id: 'k-1',
                                    nomor_kamar: '1A.01',
                                    kapasitas: 2,
                                    status: 'penuh',
                                    okupansi: 2,
                                    go_inspection_status: 'uninspected',
                                    go_checkout_request_id: 'co-1',
                                    go_pending_occupants: ['Aulia'],
                                },
                                {
                                    id: 'k-2',
                                    nomor_kamar: '1A.02',
                                    kapasitas: 2,
                                    status: 'kosong',
                                    okupansi: 0,
                                    go_inspection_status: 'ready',
                                    go_checkout_request_id: 'co-2',
                                },
                            ],
                        },
                    ],
                },
            ]}
        />,
    );

    expect(html).toContain('Monitoring Kamar');
    expect(html).toContain('Belum Diinspeksi');
    expect(html).toContain('Ready Check-in');
    expect(html).toContain('1A.01');
    expect(html).not.toContain('Detail Gedung');
    expect(html).not.toContain('Detail Lantai');
});
