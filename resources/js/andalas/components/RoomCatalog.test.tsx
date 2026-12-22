import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import RoomCatalog, { roomPrice, type CatalogRoom } from './RoomCatalog';
import RoomInvitations, { InviteRoommateButton } from './RoomInvitations';
import FloorAvailability from './FloorAvailability';
import RoomPhotoEditor from './RoomPhotoEditor';

const room: CatalogRoom = {
    id: 'room-1',
    nomor_kamar: '101',
    tipe_kamar: 'standar',
    tarif_per_periode: '2500000',
    foto: 'kamar/101.jpg',
    kapasitas: 2,
    available_places: 1,
    facilities: 'Dipan, Lemari',
    lantai: {
        id: 'floor-1',
        gedung_id: 'building-1',
        nama_lantai: 'Lantai 1',
        gedung: { nama_gedung: 'Gedung A' },
    },
};

it('shows hotel style room cards with photos facilities capacity price and selection', () => {
    const html = renderToStaticMarkup(
        <RoomCatalog
            rooms={[room]}
            rates={[]}
            selected={room.id}
            onSelect={() => {}}
            unit="year"
            basis="person"
        />,
    );
    for (const text of [
        'Kamar 101',
        'Dipan',
        'Lemari',
        '/storage/kamar/101.jpg',
        'Gedung A',
        'Sisa 1 tempat',
        'Terpilih',
        'Filter gedung',
        'Filter tipe kamar',
        'Harga terendah',
    ])
        expect(html).toContain(text);
    expect(html).toContain('aria-pressed="true"');
});

it('does not offer whole room booking when another place is already occupied or reserved', () => {
    const html = renderToStaticMarkup(
        <RoomCatalog
            rooms={[room]}
            rates={[
                {
                    gedung_id: 'building-1',
                    tipe_kamar: 'standar',
                    unit: 'year',
                    amount: '2500000',
                    room_amount: '5000000',
                },
            ]}
            selected=""
            onSelect={() => {}}
            unit="year"
            basis="room"
        />,
    );
    expect(html).toContain('disabled=""');
    expect(html).toContain('Sewa seluruh kamar memerlukan kamar kosong.');
});

it('uses student daily rates and refuses missing whole room prices', () => {
    const rates = [
        {
            gedung_id: 'building-1',
            tipe_kamar: 'umum',
            unit: 'day',
            amount: '100000',
            student_amount: '75000',
        },
    ];
    expect(roomPrice(room, rates, 'day', 'person')).toBe(75000);
    expect(roomPrice(room, rates, 'day', 'person', false)).toBe(100000);
    expect(roomPrice(room, rates, 'year', 'room')).toBe(0);
    expect(roomPrice(room, [], 'month', 'person')).toBe(0);
});

it('offers roommate invitations through a closed modal rather than inline fields', () => {
    const html = renderToStaticMarkup(
        <InviteRoommateButton registrationId="registration-1" />,
    );
    expect(html).toContain('Ajak calon penghuni lain');
    expect(html).not.toContain('<input');
});

it('shows incoming invitations with explicit accept and reject actions', () => {
    const html = renderToStaticMarkup(
        <RoomInvitations
            invitations={[
                {
                    id: 'invite-1',
                    incoming: true,
                    status: 'pending',
                    expires_at: '2026-10-18T12:00:00+07:00',
                    sender_name: 'Teman',
                    invitee_name: 'Saya',
                    room_number: '101',
                    building_name: 'Gedung A',
                    floor_name: 'Lantai 1',
                    rate_unit: 'year',
                },
            ]}
        />,
    );
    expect(html).toContain('Dari Teman');
    expect(html).toContain('Terima undangan');
    expect(html).toContain('Tolak');
    expect(html).not.toContain('<input');
});

it('shows floor release status and priority without edit fields until requested', () => {
    const html = renderToStaticMarkup(
        <FloorAvailability
            floors={[
                {
                    id: 'floor-1',
                    nomor_lantai: 1,
                    nama_lantai: 'Lantai 1',
                    booking_open: false,
                    booking_priority: 2,
                },
            ]}
        />,
    );
    expect(html).toContain('Prioritas 2');
    expect(html).toContain('Ditutup untuk pilihan baru');
    expect(html).toContain('Atur lantai');
    expect(html).not.toContain('<input');
});

it('renders a direct next-step button in the top selection bar when onReview is provided', () => {
    const html = renderToStaticMarkup(
        <RoomCatalog
            rooms={[room]}
            rates={[]}
            selected={room.id}
            onSelect={() => {}}
            onReview={() => {}}
            unit="year"
            basis="person"
        />,
    );
    expect(html).toContain('Lanjut ke Tahap Selanjutnya');
});

it('hides Umum rooms for student roles and never shows daily tariff fallback when yearly rate is selected', () => {
    const umumRoom: CatalogRoom = {
        ...room,
        id: 'room-umum',
        nomor_kamar: 'NK.102',
        tipe_kamar: 'umum',
        tarif_per_periode: '250000',
        lantai: {
            id: 'floor-nk',
            gedung_id: 'building-nk',
            nama_lantai: 'Lantai 1',
            gedung: { nama_gedung: 'Rusun Nakes' },
        },
    };
    const dailyOnlyRoom: CatalogRoom = {
        ...room,
        id: 'room-daily-only',
        nomor_kamar: '202',
        tipe_kamar: 'medium',
        tarif_per_periode: '250000',
        lantai: {
            id: 'floor-2',
            gedung_id: 'building-2',
            nama_lantai: 'Lantai 1',
            gedung: { nama_gedung: 'Gedung B' },
        },
    };
    const rates = [
        {
            gedung_id: 'building-1',
            tipe_kamar: 'standar',
            unit: 'year',
            amount: '2500000',
        },
        {
            gedung_id: 'building-2',
            tipe_kamar: 'medium',
            unit: 'day',
            amount: '250000',
        },
    ];

    expect(roomPrice(dailyOnlyRoom, rates, 'year', 'person', true)).toBe(0);
    expect(roomPrice(dailyOnlyRoom, rates, 'day', 'person', true)).toBe(250000);

    const html = renderToStaticMarkup(
        <RoomCatalog
            rooms={[umumRoom, dailyOnlyRoom, room]}
            rates={rates}
            selected=""
            onSelect={() => {}}
            unit="year"
            basis="person"
            isStudent={true}
        />,
    );
    expect(html).not.toContain('NK.102');
    expect(html).toContain('Kamar 101');
    expect(html).toContain('2.500.000');
    expect(html).not.toContain('250.000');
});

it('uses a submit action when saving room photos for the catalog', () => {
    const html = renderToStaticMarkup(
        <RoomPhotoEditor room={{ id: room.id, foto: room.foto }} initialOpen />,
    );
    expect(html).toMatch(/<button type="submit"[^>]*>Simpan foto<\/button>/);
});

vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@inertiajs/react')>()),
    usePage: () => ({
        props: {
            roomTypeCatalog: [
                {
                    id: 'standar',
                    code: 'standar',
                    name: 'Standar',
                    active: true,
                },
            ],
        },
    }),
}));
