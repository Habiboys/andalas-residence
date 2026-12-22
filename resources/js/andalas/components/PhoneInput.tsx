import { useEffect, useState } from 'react';

export type CountryCallingCode = {
    iso: string;
    name: string;
    dial: string;
};

export const COUNTRY_CALLING_CODES: CountryCallingCode[] = [
    { iso: 'ID', name: 'Indonesia', dial: '+62' },
    { iso: 'MY', name: 'Malaysia', dial: '+60' },
    { iso: 'SG', name: 'Singapura', dial: '+65' },
    { iso: 'BN', name: 'Brunei Darussalam', dial: '+673' },
    { iso: 'TL', name: 'Timor-Leste', dial: '+670' },
    { iso: 'TH', name: 'Thailand', dial: '+66' },
    { iso: 'PH', name: 'Filipina', dial: '+63' },
    { iso: 'VN', name: 'Vietnam', dial: '+84' },
    { iso: 'KH', name: 'Kamboja', dial: '+855' },
    { iso: 'LA', name: 'Laos', dial: '+856' },
    { iso: 'MM', name: 'Myanmar', dial: '+95' },
    { iso: 'JP', name: 'Jepang', dial: '+81' },
    { iso: 'KR', name: 'Korea Selatan', dial: '+82' },
    { iso: 'CN', name: 'Tiongkok', dial: '+86' },
    { iso: 'TW', name: 'Taiwan', dial: '+886' },
    { iso: 'HK', name: 'Hong Kong', dial: '+852' },
    { iso: 'IN', name: 'India', dial: '+91' },
    { iso: 'PK', name: 'Pakistan', dial: '+92' },
    { iso: 'BD', name: 'Bangladesh', dial: '+880' },
    { iso: 'LK', name: 'Sri Lanka', dial: '+94' },
    { iso: 'NP', name: 'Nepal', dial: '+977' },
    { iso: 'AF', name: 'Afganistan', dial: '+93' },
    { iso: 'SA', name: 'Arab Saudi', dial: '+966' },
    { iso: 'AE', name: 'Uni Emirat Arab', dial: '+971' },
    { iso: 'QA', name: 'Qatar', dial: '+974' },
    { iso: 'KW', name: 'Kuwait', dial: '+965' },
    { iso: 'OM', name: 'Oman', dial: '+968' },
    { iso: 'JO', name: 'Yordania', dial: '+962' },
    { iso: 'PS', name: 'Palestina', dial: '+970' },
    { iso: 'YE', name: 'Yaman', dial: '+967' },
    { iso: 'EG', name: 'Mesir', dial: '+20' },
    { iso: 'TR', name: 'Turki', dial: '+90' },
    { iso: 'SD', name: 'Sudan', dial: '+249' },
    { iso: 'MA', name: 'Maroko', dial: '+212' },
    { iso: 'DZ', name: 'Aljazair', dial: '+213' },
    { iso: 'NG', name: 'Nigeria', dial: '+234' },
    { iso: 'KE', name: 'Kenya', dial: '+254' },
    { iso: 'GH', name: 'Ghana', dial: '+233' },
    { iso: 'TZ', name: 'Tanzania', dial: '+255' },
    { iso: 'UG', name: 'Uganda', dial: '+256' },
    { iso: 'RW', name: 'Rwanda', dial: '+250' },
    { iso: 'ET', name: 'Etiopia', dial: '+251' },
    { iso: 'ZA', name: 'Afrika Selatan', dial: '+27' },
    { iso: 'AU', name: 'Australia', dial: '+61' },
    { iso: 'NZ', name: 'Selandia Baru', dial: '+64' },
    { iso: 'PG', name: 'Papua Nugini', dial: '+675' },
    { iso: 'US', name: 'Amerika Serikat / Kanada', dial: '+1' },
    { iso: 'GB', name: 'Inggris (UK)', dial: '+44' },
    { iso: 'DE', name: 'Jerman', dial: '+49' },
    { iso: 'NL', name: 'Belanda', dial: '+31' },
    { iso: 'FR', name: 'Prancis', dial: '+33' },
    { iso: 'IT', name: 'Italia', dial: '+39' },
    { iso: 'ES', name: 'Spanyol', dial: '+34' },
    { iso: 'PT', name: 'Portugal', dial: '+351' },
    { iso: 'CH', name: 'Swiss', dial: '+41' },
    { iso: 'BE', name: 'Belgia', dial: '+32' },
    { iso: 'SE', name: 'Swedia', dial: '+46' },
    { iso: 'NO', name: 'Norwegia', dial: '+47' },
    { iso: 'RU', name: 'Rusia', dial: '+7' },
    { iso: 'UZ', name: 'Uzbekistan', dial: '+998' },
    { iso: 'BR', name: 'Brasil', dial: '+55' },
    { iso: 'MX', name: 'Meksiko', dial: '+52' },
];

const DEFAULT_DIAL_CODE = '+62';
const CUSTOM_DIAL_OPTION = 'custom';

const CODES_BY_LENGTH = [...COUNTRY_CALLING_CODES].sort(
    (a, b) => b.dial.length - a.dial.length,
);

const KNOWN_DIAL_SET = new Set(COUNTRY_CALLING_CODES.map((c) => c.dial));

export type ParsedPhone = {
    dialCode: string;
    localNumber: string;
    isCustom: boolean;
};

export function parsePhoneNumber(
    raw?: string | null,
    fallbackDial = DEFAULT_DIAL_CODE,
): ParsedPhone {
    const trimmed = (raw ?? '').trim();
    if (!trimmed) {
        return {
            dialCode: fallbackDial,
            localNumber: '',
            isCustom: !KNOWN_DIAL_SET.has(fallbackDial),
        };
    }

    const compact = trimmed.replace(/[\s()-]+/g, '');

    if (compact.startsWith('+')) {
        const matched = CODES_BY_LENGTH.find((c) => compact.startsWith(c.dial));
        if (matched) {
            return {
                dialCode: matched.dial,
                localNumber: compact
                    .slice(matched.dial.length)
                    .replace(/\D/g, ''),
                isCustom: false,
            };
        }

        const customMatch = /^\+(\d{1,3})(\d*)$/.exec(compact);
        if (customMatch) {
            return {
                dialCode: `+${customMatch[1]}`,
                localNumber: customMatch[2],
                isCustom: true,
            };
        }
    }

    const digitsOnly = compact.replace(/\D/g, '');
    if (digitsOnly.startsWith('00') && digitsOnly.length > 4) {
        return parsePhoneNumber(`+${digitsOnly.slice(2)}`, fallbackDial);
    }

    if (digitsOnly.startsWith('0')) {
        return {
            dialCode: DEFAULT_DIAL_CODE,
            localNumber: digitsOnly.replace(/^0+/, ''),
            isCustom: false,
        };
    }

    if (digitsOnly.startsWith('62') && digitsOnly.length >= 10) {
        return {
            dialCode: '+62',
            localNumber: digitsOnly.slice(2).replace(/^0+/, ''),
            isCustom: false,
        };
    }

    return {
        dialCode: fallbackDial,
        localNumber: digitsOnly,
        isCustom: !KNOWN_DIAL_SET.has(fallbackDial),
    };
}

export function composePhoneNumber(
    dialCode: string,
    localInput: string,
): string {
    const cleanDialDigits = dialCode.replace(/\D/g, '').slice(0, 4);
    const localDigits = localInput.replace(/\D/g, '').replace(/^0+/, '');
    if (!localDigits) {
        return '';
    }
    const prefix = cleanDialDigits ? `+${cleanDialDigits}` : DEFAULT_DIAL_CODE;
    const maxLocalLength = Math.max(1, 15 - (prefix.length - 1));

    return `${prefix}${localDigits.slice(0, maxLocalLength)}`;
}

export function toWhatsappDigits(phone?: string | null): string | null {
    const trimmed = (phone ?? '').trim();
    if (!trimmed) {
        return null;
    }
    const digits = trimmed.replace(/\D/g, '');
    if (!digits) {
        return null;
    }
    if (trimmed.startsWith('+')) {
        return digits;
    }
    if (digits.startsWith('00') && digits.length > 4) {
        return digits.slice(2);
    }
    if (digits.startsWith('0')) {
        return `62${digits.slice(1)}`;
    }

    return digits;
}

export type PhoneInputProps = {
    value: string;
    onChange: (value: string) => void;
    id?: string;
    name?: string;
    required?: boolean;
    disabled?: boolean;
    placeholder?: string;
    className?: string;
    selectClassName?: string;
    inputClassName?: string;
    defaultCountryCode?: string;
    'aria-label'?: string;
};

export function PhoneInput({
    value,
    onChange,
    id,
    name,
    required = false,
    disabled = false,
    placeholder = '81234567890',
    className = '',
    selectClassName = '',
    inputClassName = '',
    defaultCountryCode = DEFAULT_DIAL_CODE,
    'aria-label': ariaLabel,
}: PhoneInputProps) {
    const initial = parsePhoneNumber(value, defaultCountryCode);
    const [dialCode, setDialCode] = useState<string>(initial.dialCode);
    const [isCustom, setIsCustom] = useState<boolean>(initial.isCustom);

    useEffect(() => {
        if (!value || value.trim() === '') {
            return;
        }
        const compact = value.trim().replace(/[\s()-]+/g, '');
        if (
            isCustom &&
            dialCode.length > 1 &&
            compact.startsWith(dialCode)
        ) {
            return;
        }
        const parsed = parsePhoneNumber(value, dialCode);
        setDialCode(parsed.dialCode);
        setIsCustom(parsed.isCustom);
    }, [value]);

    const compactValue = (value ?? '').trim().replace(/[\s()-]+/g, '');
    const localValue = !compactValue
        ? ''
        : isCustom && dialCode.length > 1 && compactValue.startsWith(dialCode)
          ? compactValue.slice(dialCode.length).replace(/\D/g, '')
          : parsePhoneNumber(value, dialCode).localNumber;

    function handleSelectChange(next: string) {
        if (next === CUSTOM_DIAL_OPTION) {
            setIsCustom(true);
            const fallback = isCustom ? dialCode : '+';
            setDialCode(fallback);
            return;
        }
        setIsCustom(false);
        setDialCode(next);
        if (localValue) {
            onChange(composePhoneNumber(next, localValue));
        }
    }

    function handleCustomDialChange(rawDial: string) {
        const digits = rawDial.replace(/\D/g, '').slice(0, 4);
        const formatted = digits ? `+${digits}` : '+';
        setDialCode(formatted);
        if (localValue && digits) {
            onChange(composePhoneNumber(formatted, localValue));
        }
    }

    function handleLocalChange(rawInput: string) {
        const trimmed = rawInput.trim();
        if (trimmed.startsWith('+')) {
            const parsed = parsePhoneNumber(trimmed, dialCode);
            setDialCode(parsed.dialCode);
            setIsCustom(parsed.isCustom);
            onChange(composePhoneNumber(parsed.dialCode, parsed.localNumber));
            return;
        }

        const effectiveDial =
            dialCode.replace(/\D/g, '').length > 0
                ? dialCode
                : DEFAULT_DIAL_CODE;
        onChange(composePhoneNumber(effectiveDial, rawInput));
    }

    const selectValue = isCustom ? CUSTOM_DIAL_OPTION : dialCode;

    return (
        <div className={`flex w-full items-stretch gap-1.5 ${className}`.trim()}>
            <select
                aria-label={
                    ariaLabel
                        ? `Kode negara ${ariaLabel}`
                        : 'Kode negara nomor telepon'
                }
                disabled={disabled}
                value={selectValue}
                onChange={(e) => handleSelectChange(e.target.value)}
                className={`select select-bordered w-[7.25rem] shrink-0 px-2.5 text-sm sm:w-[8.25rem] ${selectClassName}`.trim()}
            >
                {COUNTRY_CALLING_CODES.map((country) => (
                    <option
                        key={`${country.iso}-${country.dial}`}
                        value={country.dial}
                    >
                        {country.iso} {country.dial} — {country.name}
                    </option>
                ))}
                <option value={CUSTOM_DIAL_OPTION}>Lainnya (+...)</option>
            </select>

            {isCustom && (
                <input
                    type="tel"
                    inputMode="numeric"
                    aria-label="Kode negara manual"
                    disabled={disabled}
                    placeholder="+62"
                    maxLength={5}
                    value={dialCode}
                    onChange={(e) => handleCustomDialChange(e.target.value)}
                    className={`input input-bordered w-20 shrink-0 px-2 text-center text-sm ${inputClassName}`.trim()}
                />
            )}

            <input
                id={id}
                name={name}
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                required={required}
                disabled={disabled}
                aria-label={ariaLabel}
                maxLength={16}
                placeholder={placeholder}
                value={localValue}
                onChange={(e) => handleLocalChange(e.target.value)}
                className={`input input-bordered min-w-0 flex-1 ${inputClassName}`.trim()}
            />
        </div>
    );
}
