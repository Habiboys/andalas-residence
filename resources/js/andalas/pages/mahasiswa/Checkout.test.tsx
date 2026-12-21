import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import Checkout from './Checkout';

it('renders both Check-Out Sendiri and Check-Out Sekamar buttons enabled when no active request exists', () => {
    const html = renderToStaticMarkup(
        <Checkout checkout={[]} roommates_count={3} requires_go_inspection />,
    );

    expect(html).toContain('Check-Out Sendiri');
    expect(html).toContain('Check-Out Sekamar');
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>[^<]*Check-Out Sekamar/);
});

it('disables Check-Out Sekamar when a roommate has already submitted room checkout', () => {
    const html = renderToStaticMarkup(
        <Checkout
            checkout={[]}
            roommates_count={3}
            active_room_checkout={{
                group_id: 'grp-1',
                requested_by_id: 'u-other',
                requested_by_name: 'Nadia Putri',
                is_mine: false,
                status: 'diajukan',
            }}
        />,
    );

    expect(html).toContain('Nadia Putri');
    expect(html).toMatch(/disabled=""[^>]*>[\s\S]*?Check-Out Sekamar/);
});

it('hides Check-Out Sekamar and student dormitory wording for ASN residents', () => {
    const html = renderToStaticMarkup(
        <Checkout
            checkout={[]}
            roommates_count={1}
            requires_go_inspection={false}
            is_asn
        />,
    );

    expect(html).toContain('Ajukan Check-Out Unit');
    expect(html).not.toContain('Check-Out Sekamar');
    expect(html).not.toContain('surat bebas asrama');
});
