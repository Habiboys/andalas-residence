import { useForm } from '@inertiajs/react';
import {
    AlertCircle,
    BedDouble,
    CalendarDays,
    CheckCircle2,
    Sparkles,
} from 'lucide-react';
import { useMemo } from 'react';
import { store as storeTemporaryStay } from '@/actions/App/Http/Controllers/TemporaryStayController';
import { formatRupiah } from '../lib/format';
import {
    estimateRoomCost,
    type PublicBookingCatalog,
    type PublicBookingRoom,
} from './PublicStayBookingSection';
import { PublicStayRoomPicker } from './PublicStayRoomPicker';
import { FormField, inputClass, selectClass } from './ui';

const UNIT_LABELS: Record<string, string> = {
    day: 'Per Hari',
    month: 'Per Bulan',
    semester: 'Per 6 Bulan',
    year: 'Per Tahun',
};

function todayIso(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');

    return `${y}-${m}-${d}`;
}

function addDaysIso(days: number): string {
    const dt = new Date();
    dt.setDate(dt.getDate() + days);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');

    return `${y}-${m}-${d}`;
}

export function OfficerPublicStayForm({
    catalog = {},
    allowSummerCourse = true,
    onSuccess,
}: {
    catalog?: PublicBookingCatalog;
    allowSummerCourse?: boolean;
    onSuccess?: () => void;
}) {
    const initialEarliest =
        catalog.non_student?.earliest_starts_at ||
        catalog.summer_course?.earliest_starts_at ||
        todayIso();
    const initialEnds =
        catalog.non_student?.default_ends_at ||
        catalog.summer_course?.default_ends_at ||
        addDaysIso(1);

    const form = useForm({
        stay_kind: 'non_student' as 'non_student' | 'summer_course',
        nama: '',
        nim_nip: '',
        email: '',
        no_hp: '',
        gender: 'laki_laki' as 'laki_laki' | 'perempuan',
        institution: '',
        guest_count: '1',
        kamar_ids: [] as string[],
        rate_unit: 'day',
        starts_at: initialEarliest,
        ends_at: initialEnds,
        notes: '',
    });

    const activeKind = allowSummerCourse ? form.data.stay_kind : 'non_student';
    const activeCatalog = catalog[activeKind] ?? {
        open: false,
        month_days: 30,
        day_basis: 'nights',
        rooms: [],
    };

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
            activeKind === 'summer_course'
                ? ['day']
                : ['day', 'month', 'semester', 'year'];
        if (selectedRooms.length === 0) {
            return standard;
        }
        const common = standard.filter((unit) =>
            selectedRooms.every((room) => Number(room.rates[unit] ?? 0) > 0),
        );

        return common.length > 0 ? common : ['day'];
    }, [selectedRooms, activeKind]);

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
            return {
                ...prev,
                kamar_ids: exists
                    ? prev.kamar_ids.filter((id) => id !== roomId)
                    : [...prev.kamar_ids, roomId],
            };
        });
    };

    const firstError = Object.values(
        form.errors as Record<string, string | undefined>,
    ).find(Boolean);

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            stay_kind: activeKind,
            kamar_id: data.kamar_ids[0] ?? '',
            guest_count: Math.max(1, Number(data.guest_count) || 1),
            rate_unit: effectiveUnit,
        }));
        form.post(storeTemporaryStay.url(), {
            preserveScroll: true,
            onSuccess: () => {
                form.reset(
                    'nama',
                    'nim_nip',
                    'email',
                    'no_hp',
                    'institution',
                    'kamar_ids',
                    'notes',
                );
                onSuccess?.();
            },
        });
    };

    return (
        <div className="space-y-5">
            {allowSummerCourse ? (
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() =>
                            form.setData((prev) => ({
                                ...prev,
                                stay_kind: 'non_student',
                                kamar_ids: [],
                                rate_unit: 'day',
                            }))
                        }
                        className={`btn btn-sm rounded-full ${
                            activeKind === 'non_student'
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
                                stay_kind: 'summer_course',
                                kamar_ids: [],
                                rate_unit: 'day',
                            }))
                        }
                        className={`btn btn-sm rounded-full ${
                            activeKind === 'summer_course'
                                ? 'btn-primary'
                                : 'btn-outline bg-base-100'
                        }`}
                    >
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        Summer Course / Kegiatan
                    </button>
                </div>
            ) : (
                <div className="alert alert-info py-2.5 text-xs">
                    <span>
                        Menampilkan kamar kosong pada gedung penugasan Anda
                        untuk pendaftaran <strong>Sewa Umum / Harian</strong>.
                    </span>
                </div>
            )}

            {!activeCatalog.open || activeCatalog.rooms.length === 0 ? (
                <div className="alert alert-warning text-sm">
                    <AlertCircle className="size-5 shrink-0" />
                    <span>
                        Belum ada kamar kosong dengan tarif aktif untuk jalur{' '}
                        <strong>
                            {activeKind === 'summer_course'
                                ? 'Summer Course / Kegiatan'
                                : 'Sewa Umum / Harian'}
                        </strong>
                        . Pastikan harga gedung sudah diatur dan ada kamar
                        kosong pada lantai yang dibuka.
                    </span>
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
                            label="Nama Lengkap Penyewa / Penanggung Jawab"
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
                            error={form.errors.nim_nip}
                        >
                            <input
                                required
                                className={inputClass}
                                placeholder="NIK 16 digit atau No. Paspor"
                                value={form.data.nim_nip}
                                onChange={(e) =>
                                    form.setData('nim_nip', e.target.value)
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
                            label="Email (Opsional)"
                            error={form.errors.email}
                        >
                            <input
                                type="email"
                                className={inputClass}
                                placeholder="nama@email.com"
                                value={form.data.email}
                                onChange={(e) =>
                                    form.setData('email', e.target.value)
                                }
                            />
                        </FormField>
                        <FormField
                            label="Nomor WhatsApp / HP (Opsional)"
                            error={form.errors.no_hp}
                        >
                            <input
                                className={inputClass}
                                placeholder="Contoh: 081234567890"
                                value={form.data.no_hp}
                                onChange={(e) =>
                                    form.setData('no_hp', e.target.value)
                                }
                            />
                        </FormField>
                        <FormField
                            label={
                                activeKind === 'summer_course'
                                    ? 'Instansi / Kampus Penyelenggara'
                                    : 'Instansi / Asal (Opsional)'
                            }
                            error={form.errors.institution}
                        >
                            <input
                                required={activeKind === 'summer_course'}
                                className={inputClass}
                                placeholder={
                                    activeKind === 'summer_course'
                                        ? 'Contoh: Summer Course Fakultas Pertanian'
                                        : 'Contoh: Tamu Akademik / Perorangan'
                                }
                                value={form.data.institution}
                                onChange={(e) =>
                                    form.setData('institution', e.target.value)
                                }
                            />
                        </FormField>
                        <FormField
                            label="Tanggal Masuk"
                            error={form.errors.starts_at}
                        >
                            <input
                                required
                                type="date"
                                min={todayIso()}
                                className={inputClass}
                                value={form.data.starts_at}
                                onChange={(e) =>
                                    form.setData('starts_at', e.target.value)
                                }
                            />
                        </FormField>
                        <FormField
                            label="Tanggal Keluar"
                            error={form.errors.ends_at}
                        >
                            <input
                                required
                                type="date"
                                min={form.data.starts_at || todayIso()}
                                className={inputClass}
                                value={form.data.ends_at}
                                onChange={(e) =>
                                    form.setData('ends_at', e.target.value)
                                }
                            />
                        </FormField>
                        <div className="grid grid-cols-2 gap-3">
                            <FormField
                                label="Satuan Tarif"
                                error={form.errors.rate_unit}
                            >
                                <select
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
                            <FormField
                                label="Jumlah Orang"
                                error={form.errors.guest_count}
                            >
                                <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    className={inputClass}
                                    value={form.data.guest_count}
                                    onChange={(e) =>
                                        form.setData(
                                            'guest_count',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                        </div>
                    </div>

                    <div className="border-base-200 border-t pt-5">
                        <PublicStayRoomPicker
                            rooms={genderRooms}
                            selectedRoomIds={form.data.kamar_ids}
                            onToggleRoom={toggleRoom}
                            onClearAll={() => form.setData('kamar_ids', [])}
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
                                    Ringkasan {selectedRooms.length} Kamar
                                    Dipilih
                                </p>
                                <ul className="text-base-content/80 space-y-0.5 pl-6 text-xs">
                                    {selectedRooms.map((room) => (
                                        <li key={room.id}>
                                            <strong>
                                                {room.building_name} · Kamar{' '}
                                                {room.nomor_kamar}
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
                            Setelah dicatat, buka detail pengajuan pada tabel di
                            bawah untuk unggah bukti transfer atau serah kunci.
                        </p>
                        <button
                            type="submit"
                            disabled={
                                form.processing || selectedRooms.length === 0
                            }
                            className="btn btn-primary"
                        >
                            {form.processing
                                ? 'Menyimpan...'
                                : selectedRooms.length > 1
                                  ? `Daftarkan ${selectedRooms.length} Kamar`
                                  : activeKind === 'summer_course'
                                    ? 'Daftarkan Summer Course'
                                    : 'Daftarkan Penyewa Umum'}
                        </button>
                    </div>
                </form>
            )}
        </div>
    );
}
