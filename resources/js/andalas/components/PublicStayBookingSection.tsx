import { useForm } from '@inertiajs/react';
import {
    AlertCircle,
    BedDouble,
    CalendarDays,
    CheckCircle2,
    Sparkles,
} from 'lucide-react';
import { useMemo } from 'react';
import { formatRupiah } from '../lib/format';
import { PublicStayRoomPicker } from './PublicStayRoomPicker';
import { FormField, inputClass, selectClass } from './ui';

export type PublicBookingRoom = {
    id: string;
    nomor_kamar: string;
    tipe_kamar: string;
    type_name?: string;
    kapasitas: number;
    available_places: number;
    building_id: string;
    building_name: string;
    building_code: string;
    gender: string;
    capacity_unit?: string;
    floor_name: string;
    foto?: string | null;
    photos?: string[];
    facilities?: string[];
    rates: Record<string, number>;
};

export type PublicBookingCategoryCatalog = {
    open: boolean;
    month_days: number;
    day_basis: string;
    earliest_starts_at?: string;
    default_ends_at?: string;
    working_hours_note?: string;
    rooms: PublicBookingRoom[];
};

export type PublicBookingCatalog = Record<string, PublicBookingCategoryCatalog>;

const UNIT_LABELS: Record<string, string> = {
    day: 'Per Hari',
    month: 'Per Bulan',
    semester: 'Per 6 Bulan',
    year: 'Per Tahun',
};

function formatDateIso(dt: Date): string {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');

    return `${y}-${m}-${d}`;
}

function addDaysToIso(iso: string, days: number): string {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, (d || 1) + days);

    return formatDateIso(dt);
}

function nextWeekdayDate(dt: Date): Date {
    const next = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 1);
    while (next.getDay() === 0 || next.getDay() === 6) {
        next.setDate(next.getDate() + 1);
    }

    return next;
}

function computeClientEarliestWorkdayIso(): string {
    const now = new Date();
    const day = now.getDay();
    const isWorkday = day >= 1 && day <= 5;
    const withinCutoff = isWorkday && now.getHours() < 16;

    const firstNext = nextWeekdayDate(now);
    const earliest = withinCutoff ? firstNext : nextWeekdayDate(firstNext);

    return formatDateIso(earliest);
}

function isWeekendIso(iso: string): boolean {
    if (!iso) {
        return false;
    }
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const day = dt.getDay();

    return day === 0 || day === 6;
}

export function estimateRoomCost(
    room: PublicBookingRoom,
    unit: string,
    diffDays: number,
    monthDays: number,
): number {
    const unitPrice = Number(room.rates[unit] ?? 0);
    if (unitPrice <= 0) return 0;
    if (unit === 'day') return unitPrice * diffDays;
    if (unit === 'month') {
        return unitPrice * Math.max(1, Math.ceil(diffDays / monthDays));
    }

    return unitPrice;
}

export function PublicStayBookingSection({
    catalog = {},
    supportPhone,
}: {
    catalog?: PublicBookingCatalog;
    supportPhone?: string;
}) {
    const earliestStartsAt =
        catalog.non_student?.earliest_starts_at ||
        catalog.summer_course?.earliest_starts_at ||
        computeClientEarliestWorkdayIso();
    const defaultEndsAt =
        catalog.non_student?.default_ends_at ||
        catalog.summer_course?.default_ends_at ||
        addDaysToIso(earliestStartsAt, 1);

    const form = useForm({
        kind: 'non_student' as 'non_student' | 'summer_course',
        nama: '',
        identity_number: '',
        email: '',
        no_hp: '',
        gender: 'laki_laki' as 'laki_laki' | 'perempuan',
        institution: '',
        kamar_ids: [] as string[],
        rate_unit: 'day',
        starts_at: earliestStartsAt,
        ends_at: defaultEndsAt,
        notes: '',
    });

    const activeCatalog = catalog[form.data.kind] ?? {
        open: false,
        month_days: 30,
        day_basis: 'nights',
        earliest_starts_at: earliestStartsAt,
        default_ends_at: defaultEndsAt,
        rooms: [],
    };
    const minStartsAt = activeCatalog.earliest_starts_at || earliestStartsAt;
    const startsOnWeekend = isWeekendIso(form.data.starts_at);
    const startsTooEarly =
        Boolean(form.data.starts_at) && form.data.starts_at < minStartsAt;

    const genderRooms = useMemo(
        () =>
            activeCatalog.rooms.filter(
                (room) =>
                    room.gender === 'campur' ||
                    room.gender === form.data.gender,
            ),
        [activeCatalog.rooms, form.data.gender],
    );

    const selectedRooms = useMemo(
        () =>
            form.data.kamar_ids
                .map((id) => genderRooms.find((room) => room.id === id))
                .filter((room): room is PublicBookingRoom => Boolean(room)),
        [genderRooms, form.data.kamar_ids],
    );

    const availableUnits = useMemo(() => {
        const standard =
            form.data.kind === 'summer_course'
                ? ['day']
                : ['day', 'month', 'semester', 'year'];
        if (selectedRooms.length === 0) {
            return standard;
        }
        const common = standard.filter((unit) =>
            selectedRooms.every((room) => Number(room.rates[unit] ?? 0) > 0),
        );

        return common.length > 0 ? common : ['day'];
    }, [selectedRooms, form.data.kind]);

    const effectiveUnit = availableUnits.includes(form.data.rate_unit)
        ? form.data.rate_unit
        : availableUnits[0];

    const diffDays = useMemo(() => {
        if (!form.data.starts_at || !form.data.ends_at) return 1;
        const ms =
            Date.parse(form.data.ends_at) - Date.parse(form.data.starts_at);
        const raw = Math.max(1, Math.ceil(ms / 86_400_000));

        return activeCatalog.day_basis === 'inclusive_days' ? raw + 1 : raw;
    }, [form.data.starts_at, form.data.ends_at, activeCatalog.day_basis]);

    const estimatedTotal = useMemo(
        () =>
            selectedRooms.reduce(
                (sum, room) =>
                    sum +
                    estimateRoomCost(
                        room,
                        effectiveUnit,
                        diffDays,
                        activeCatalog.month_days,
                    ),
                0,
            ),
        [selectedRooms, effectiveUnit, diffDays, activeCatalog.month_days],
    );

    const toggleRoom = (roomId: string) => {
        form.setData((prev) => {
            const exists = prev.kamar_ids.includes(roomId);
            const nextIds = exists
                ? prev.kamar_ids.filter((id) => id !== roomId)
                : [...prev.kamar_ids, roomId];
            return {
                ...prev,
                kamar_ids: nextIds,
            };
        });
    };

    const cleanPhone = (supportPhone || '0811-6699634').trim();
    const waDigits = cleanPhone.replace(/[^0-9]/g, '').replace(/^0/, '62');
    const firstError = Object.values(
        form.errors as Record<string, string | undefined>,
    ).find(Boolean);

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            kamar_id: data.kamar_ids[0] ?? '',
            rate_unit: effectiveUnit,
        }));
        form.post('/pengajuan-hunian', {
            preserveScroll: true,
        });
    };

    return (
        <section
            id="pengajuan-umum-summer"
            className="bg-mist border-base-300 scroll-mt-24 border-y py-16 md:py-20"
        >
            <div className="mx-auto max-w-7xl px-4 md:px-6">
                <div className="max-w-3xl">
                    <p className="text-primary text-xs font-bold tracking-[0.18em] uppercase">
                        Pemesanan Langsung Tanpa Akun
                    </p>
                    <h2 className="font-display mt-2 text-3xl leading-tight md:text-4xl">
                        Pengajuan Sewa Umum &amp; Summer Course
                    </h2>
                    <p className="text-muted mt-3 text-sm leading-6 md:text-base">
                        Pilih kategori hunian, tentukan tanggal menginap, lalu
                        pilih satu atau beberapa kamar kosong yang tersedia.
                        Sistem langsung menahan kamar Anda dan menerbitkan
                        rincian tagihan secara otomatis.
                    </p>
                </div>

                <div className="mt-8 flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() =>
                            form.setData((prev) => ({
                                ...prev,
                                kind: 'non_student',
                                kamar_ids: [],
                                rate_unit: 'day',
                            }))
                        }
                        className={`btn btn-sm rounded-full ${
                            form.data.kind === 'non_student'
                                ? 'btn-primary'
                                : 'btn-outline bg-base-100'
                        }`}
                    >
                        Sewa Umum / Harian
                    </button>
                    <button
                        type="button"
                        onClick={() =>
                            form.setData((prev) => ({
                                ...prev,
                                kind: 'summer_course',
                                kamar_ids: [],
                                rate_unit: 'day',
                            }))
                        }
                        className={`btn btn-sm rounded-full ${
                            form.data.kind === 'summer_course'
                                ? 'btn-primary'
                                : 'btn-outline bg-base-100'
                        }`}
                    >
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        Summer Course / Kegiatan
                    </button>
                </div>

                <div className="border-base-300 bg-base-100 mt-6 rounded-2xl border p-6 shadow-xs md:p-8">
                    {!activeCatalog.open || activeCatalog.rooms.length === 0 ? (
                        <div className="space-y-3 text-sm">
                            <div className="flex items-start gap-2.5">
                                <AlertCircle className="text-warning mt-0.5 size-5 shrink-0" />
                                <div>
                                    <p className="font-semibold">
                                        Pemesanan online untuk jalur{' '}
                                        {form.data.kind === 'summer_course'
                                            ? 'Summer Course'
                                            : 'Sewa Umum / Harian'}{' '}
                                        sedang belum dibuka atau belum ada kamar
                                        kosong tersedia.
                                    </p>
                                    <p className="text-muted mt-1 leading-6">
                                        Untuk kebutuhan mendesak atau rombongan
                                        kegiatan, silakan hubungi pengelola via{' '}
                                        <a
                                            href={`https://wa.me/${waDigits}`}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="link link-primary font-medium"
                                        >
                                            WhatsApp ({cleanPhone})
                                        </a>
                                        .
                                    </p>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="space-y-6">
                            {firstError && (
                                <div
                                    role="alert"
                                    className="alert alert-error text-sm"
                                >
                                    <AlertCircle className="size-4 shrink-0" />
                                    <span>{firstError}</span>
                                </div>
                            )}

                            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                                <FormField
                                    label="Nama Lengkap Pemohon"
                                    error={form.errors.nama}
                                >
                                    <input
                                        required
                                        className={inputClass}
                                        placeholder="Nama sesuai KTP / Paspor"
                                        value={form.data.nama}
                                        onChange={(e) =>
                                            form.setData('nama', e.target.value)
                                        }
                                    />
                                </FormField>
                                <FormField
                                    label="Nomor Identitas (NIK / Paspor)"
                                    error={form.errors.identity_number}
                                >
                                    <input
                                        required
                                        className={inputClass}
                                        placeholder="NIK 16 digit atau No. Paspor"
                                        value={form.data.identity_number}
                                        onChange={(e) =>
                                            form.setData(
                                                'identity_number',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                                <FormField
                                    label="Jenis Kelamin Penghuni"
                                    error={form.errors.gender}
                                >
                                    <select
                                        className={selectClass}
                                        value={form.data.gender}
                                        onChange={(e) =>
                                            form.setData((prev) => ({
                                                ...prev,
                                                gender: e.target.value as
                                                    | 'laki_laki'
                                                    | 'perempuan',
                                                kamar_ids: [],
                                            }))
                                        }
                                    >
                                        <option value="laki_laki">
                                            Laki-laki (Putra)
                                        </option>
                                        <option value="perempuan">
                                            Perempuan (Putri)
                                        </option>
                                    </select>
                                </FormField>
                                <FormField
                                    label="Email Aktif"
                                    error={form.errors.email}
                                >
                                    <input
                                        required
                                        type="email"
                                        className={inputClass}
                                        placeholder="nama@email.com"
                                        value={form.data.email}
                                        onChange={(e) =>
                                            form.setData(
                                                'email',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                                <FormField
                                    label="Nomor WhatsApp / HP"
                                    error={form.errors.no_hp}
                                >
                                    <input
                                        required
                                        className={inputClass}
                                        placeholder="Contoh: 081234567890"
                                        value={form.data.no_hp}
                                        onChange={(e) =>
                                            form.setData(
                                                'no_hp',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                                <FormField
                                    label={
                                        form.data.kind === 'summer_course'
                                            ? 'Instansi / Kampus Penyelenggara'
                                            : 'Instansi / Asal (Opsional)'
                                    }
                                    error={form.errors.institution}
                                >
                                    <input
                                        required={
                                            form.data.kind === 'summer_course'
                                        }
                                        className={inputClass}
                                        placeholder={
                                            form.data.kind === 'summer_course'
                                                ? 'Contoh: Summer Course Fakultas Pertanian'
                                                : 'Contoh: Tamu Akademik / Perorangan'
                                        }
                                        value={form.data.institution}
                                        onChange={(e) =>
                                            form.setData(
                                                'institution',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                                <FormField
                                    label="Tanggal Masuk"
                                    error={
                                        form.errors.starts_at ||
                                        (startsOnWeekend
                                            ? 'Tanggal masuk hanya tersedia pada hari kerja (Senin–Jumat, 08.00–16.00 WIB).'
                                            : startsTooEarly
                                              ? `Tanggal masuk paling cepat mulai ${minStartsAt} (H+1 hari kerja).`
                                              : undefined)
                                    }
                                    hint="Paling cepat H+1 hari kerja (Senin–Jumat, 08.00–16.00 WIB)."
                                >
                                    <input
                                        required
                                        type="date"
                                        min={minStartsAt}
                                        className={inputClass}
                                        value={form.data.starts_at}
                                        onChange={(e) => {
                                            const nextStart = e.target.value;
                                            form.setData((prev) => ({
                                                ...prev,
                                                starts_at: nextStart,
                                                ends_at:
                                                    nextStart &&
                                                    (!prev.ends_at ||
                                                        prev.ends_at <=
                                                            nextStart)
                                                        ? addDaysToIso(
                                                              nextStart,
                                                              1,
                                                          )
                                                        : prev.ends_at,
                                            }));
                                        }}
                                    />
                                </FormField>
                                <FormField
                                    label="Tanggal Keluar"
                                    error={form.errors.ends_at}
                                >
                                    <input
                                        required
                                        type="date"
                                        min={
                                            form.data.starts_at
                                                ? addDaysToIso(
                                                      form.data.starts_at,
                                                      1,
                                                  )
                                                : addDaysToIso(minStartsAt, 1)
                                        }
                                        className={inputClass}
                                        value={form.data.ends_at}
                                        onChange={(e) =>
                                            form.setData(
                                                'ends_at',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                                <FormField
                                    label="Satuan Tarif"
                                    error={form.errors.rate_unit}
                                >
                                    <select
                                        aria-label="Satuan tarif"
                                        className={selectClass}
                                        value={effectiveUnit}
                                        onChange={(e) =>
                                            form.setData(
                                                'rate_unit',
                                                e.target.value,
                                            )
                                        }
                                    >
                                        {availableUnits.map((unit) => (
                                            <option key={unit} value={unit}>
                                                {UNIT_LABELS[unit] ?? unit}
                                            </option>
                                        ))}
                                    </select>
                                </FormField>
                            </div>

                            {/* Visual Multi-Room Picker */}
                            <div className="border-base-200 border-t pt-5">
                                <PublicStayRoomPicker
                                    rooms={genderRooms}
                                    selectedRoomIds={form.data.kamar_ids}
                                    onToggleRoom={toggleRoom}
                                    onClearAll={() =>
                                        form.setData('kamar_ids', [])
                                    }
                                    rateUnit={effectiveUnit}
                                    error={
                                        form.errors.kamar_ids ||
                                        (
                                            form.errors as Record<
                                                string,
                                                string | undefined
                                            >
                                        ).kamar_id
                                    }
                                />
                            </div>

                            {selectedRooms.length > 0 && (
                                <div className="border-primary/30 bg-primary/5 flex flex-wrap items-start justify-between gap-4 rounded-xl border p-4">
                                    <div className="space-y-1.5 text-sm">
                                        <p className="flex items-center gap-2 font-semibold">
                                            <BedDouble className="text-primary size-4" />
                                            Ringkasan {selectedRooms.length}{' '}
                                            Kamar Dipilih
                                        </p>
                                        <ul className="text-base-content/80 space-y-0.5 pl-6 text-xs">
                                            {selectedRooms.map((room) => (
                                                <li key={room.id}>
                                                    <strong>
                                                        {room.building_name} ·
                                                        Kamar {room.nomor_kamar}
                                                    </strong>{' '}
                                                    ({room.floor_name}) —{' '}
                                                    {formatRupiah(
                                                        estimateRoomCost(
                                                            room,
                                                            effectiveUnit,
                                                            diffDays,
                                                            activeCatalog.month_days,
                                                        ),
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                        <p className="text-muted flex items-center gap-2 pt-1 text-xs">
                                            <CalendarDays className="size-3.5" />
                                            Durasi: {diffDays} hari · Satuan:{' '}
                                            <strong>
                                                {UNIT_LABELS[effectiveUnit] ??
                                                    effectiveUnit}
                                            </strong>
                                        </p>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-muted text-xs">
                                            Estimasi Total Tagihan (
                                            {selectedRooms.length} kamar)
                                        </p>
                                        <p className="text-primary text-2xl font-bold">
                                            {formatRupiah(estimatedTotal)}
                                        </p>
                                    </div>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-4">
                                <p className="text-muted flex items-center gap-1.5 text-xs">
                                    <CheckCircle2 className="text-primary size-4 shrink-0" />
                                    Semua kamar terpilih langsung ditahan
                                    sementara dan tagihan terbit otomatis.
                                </p>
                                <button
                                    type="submit"
                                    disabled={
                                        form.processing ||
                                        selectedRooms.length === 0 ||
                                        startsOnWeekend ||
                                        startsTooEarly
                                    }
                                    className="btn btn-primary"
                                >
                                    {form.processing
                                        ? 'Memproses pemesanan...'
                                        : selectedRooms.length > 1
                                          ? `Pesan ${selectedRooms.length} Kamar & Terbitkan Tagihan`
                                          : 'Pesan Kamar & Terbitkan Tagihan'}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
        </section>
    );
}
