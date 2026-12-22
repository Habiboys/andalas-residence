import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import {
    PhoneInput,
    composePhoneNumber,
    parsePhoneNumber,
    toWhatsappDigits,
} from './PhoneInput';

it('parses legacy Indonesian local numbers and international E.164 numbers accurately', () => {
    expect(parsePhoneNumber('081234567890')).toEqual({
        dialCode: '+62',
        localNumber: '81234567890',
        isCustom: false,
    });
    expect(parsePhoneNumber('+6281234567890')).toEqual({
        dialCode: '+62',
        localNumber: '81234567890',
        isCustom: false,
    });
    expect(parsePhoneNumber('+60 12-345 6789')).toEqual({
        dialCode: '+60',
        localNumber: '123456789',
        isCustom: false,
    });
    expect(parsePhoneNumber('+6737123456')).toEqual({
        dialCode: '+673',
        localNumber: '7123456',
        isCustom: false,
    });
    expect(parsePhoneNumber('+9991234567')).toEqual({
        dialCode: '+999',
        localNumber: '1234567',
        isCustom: true,
    });
});

it('composes compact E.164 phone numbers and strips leading zeros cleanly', () => {
    expect(composePhoneNumber('+62', '0812-3456-7890')).toBe('+6281234567890');
    expect(composePhoneNumber('+60', '0123456789')).toBe('+60123456789');
    expect(composePhoneNumber('+62', '')).toBe('');
});

it('normalizes both Indonesian local and international numbers for WhatsApp links', () => {
    expect(toWhatsappDigits('081234567890')).toBe('6281234567890');
    expect(toWhatsappDigits('+6281234567890')).toBe('6281234567890');
    expect(toWhatsappDigits('+60123456789')).toBe('60123456789');
    expect(toWhatsappDigits('+819012345678')).toBe('819012345678');
    expect(toWhatsappDigits('')).toBeNull();
});

it('renders a country code selector defaulting to Indonesia (+62) alongside the local number input', () => {
    const html = renderToStaticMarkup(
        <PhoneInput id="no_hp" name="no_hp" value="081234567890" onChange={() => {}} />,
    );
    expect(html).toContain('ID +62 — Indonesia');
    expect(html).toContain('MY +60 — Malaysia');
    expect(html).toContain('Lainnya (+...)');
    expect(html).toContain('value="81234567890"');
    expect(html).toContain('id="no_hp"');
});
