import { Head, router, useForm } from '@inertiajs/react';
import {
    Banknote,
    Building2,
    Calculator,
    Pencil,
    Plus,
    Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
    Button,
    ConfirmDialog,
    FormField,
    Modal,
    inputClass,
    selectClass,
} from '@/andalas/components/ui';
import { formatRupiah } from '@/andalas/lib/format';

type RoomTypeOption = {
    code: string;
    name: string;
    has_rooms?: boolean;
    gender?: string;
    capacity_unit?: string;
};

type BuildingOption = {
    id: string;
    kode_gedung: string;
    nama_gedung: string;
    gender: string;
    room_types: RoomTypeOption[];
};

type RateRow = {
    id: string;
    gedung_id: string;
    kode_gedung: string;
    nama_gedung: string;
    category: string;
    tipe_kamar: string;
    unit: string;
    unit_label?: string | null;
    duration_days?: number | null;
    amount: number;
    room_amount: number | null;
    student_amount: number | null;
};

type CategoryOption = {
    value: string;
    label: string;
};

const STANDARD_UNITS = ['day', 'month', 'semester', 'year'] as const;

const UNIT_PRESETS: Array<{
    code: string;
    label: string;
    durationDays: number;
}> = [
    { code: 'day', label: 'Per Hari', durationDays: 1 },
    { code: 'week', label: 'Per Minggu', durationDays: 7 },
    { code: 'two_weeks', label: 'Per 2 Minggu', durationDays: 14 },
    { code: 'month', label: 'Per Bulan', durationDays: 30 },
    { code: 'quarter', label: 'Per 3 Bulan', durationDays: 90 },
    { code: 'semester', label: 'Per 6 Bulan', durationDays: 180 },
    { code: 'year', label: 'Per Tahun', durationDays: 365 },
];

const UNIT_LABELS: Record<string, string> = {
    day: 'Harian',
    week: 'Mingguan',
    two_weeks: 'Per 2 Minggu',
    month: 'Bulanan',
    quarter: 'Per 3 Bulan',
    semester: 'Per 6 Bulan',
    year: 'Tahunan',
};

const GENDER_LABELS: Record<string, string> = {
    laki_laki: 'Putra',
    perempuan: 'Putri',
    campur: 'Campur',
};

function rateUnitDisplay(rate: {
    unit: string;
    unit_label?: string | null;
}): string {
    return rate.unit_label?.trim() || UNIT_LABELS[rate.unit] || rate.unit;
}

function slugifyUnitCode(raw: string): string {
    return raw
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 20);
}

function findComboRates(
    rates: RateRow[],
    gedungId: string,
    tipeKamar: string,
    category: string,
) {
    const byUnit: Record<string, RateRow | undefined> = {};
    for (const unit of STANDARD_UNITS) {
        byUnit[unit] = rates.find(
            (r) =>
                r.gedung_id === gedungId &&
                r.tipe_kamar === tipeKamar &&
                r.category === category &&
                r.unit === unit,
        );
    }
    return byUnit;
}

export default function PricingSettings({
    buildings = [],
    roomTypes = [],
    rates = [],
    categories = [],
}: {
    buildings?: BuildingOption[];
    roomTypes?: RoomTypeOption[];
    rates?: RateRow[];
    categories?: CategoryOption[];
}) {
    const [matrixCategory, setMatrixCategory] = useState('default');
    const [matrixSearch, setMatrixSearch] = useState('');
    const [deleteTarget, setDeleteTarget] = useState<RateRow | null>(null);
    const [editorModalOpen, setEditorModalOpen] = useState(false);
    const [addModalOpen, setAddModalOpen] = useState(false);
    const [unitPreset, setUnitPreset] = useState<string>('week');

    const firstBuilding = buildings[0];
    const initialGedungId = firstBuilding?.id ?? '';
    const initialType =
        firstBuilding?.room_types[0]?.code ?? roomTypes[0]?.code ?? '';
    const initialRates = findComboRates(
        rates,
        initialGedungId,
        initialType,
        'default',
    );

    const form = useForm({
        category: 'default',
        gedung_id: initialGedungId,
        tipe_kamar: initialType,
        day_amount: initialRates.day ? String(initialRates.day.amount) : '',
        day_student_amount:
            initialRates.day?.student_amount != null
                ? String(initialRates.day.student_amount)
                : '',
        day_room_amount:
            initialRates.day?.room_amount != null
                ? String(initialRates.day.room_amount)
                : '',
        month_amount: initialRates.month
            ? String(initialRates.month.amount)
            : '',
        month_room_amount:
            initialRates.month?.room_amount != null
                ? String(initialRates.month.room_amount)
                : '',
        semester_amount: initialRates.semester
            ? String(initialRates.semester.amount)
            : '',
        semester_room_amount:
            initialRates.semester?.room_amount != null
                ? String(initialRates.semester.room_amount)
                : '',
        year_amount: initialRates.year ? String(initialRates.year.amount) : '',
        year_room_amount:
            initialRates.year?.room_amount != null
                ? String(initialRates.year.room_amount)
                : '',
        auto_fill_semester: true,
        sync_policies: true,
    });

    const addForm = useForm({
        category: 'default',
        gedung_id: initialGedungId,
        tipe_kamar: initialType,
        unit: 'week',
        unit_label: 'Per Minggu',
        duration_days: '7',
        amount: '',
        room_amount: '',
        student_amount: '',
        sync_policies: true,
    });

    const categoryLabelMap = useMemo(
        () => Object.fromEntries(categories.map((c) => [c.value, c.label])),
        [categories],
    );

    const selectedBuilding = buildings.find(
        (b) => b.id === form.data.gedung_id,
    );
    const selectableTypes =
        selectedBuilding && selectedBuilding.room_types.length > 0
            ? selectedBuilding.room_types
            : roomTypes;

    const addSelectedBuilding = buildings.find(
        (b) => b.id === addForm.data.gedung_id,
    );
    const addSelectableTypes =
        addSelectedBuilding && addSelectedBuilding.room_types.length > 0
            ? addSelectedBuilding.room_types
            : roomTypes;

    const activeComboRates = useMemo(
        () =>
            findComboRates(
                rates,
                form.data.gedung_id,
                form.data.tipe_kamar,
                form.data.category,
            ),
        [rates, form.data.gedung_id, form.data.tipe_kamar, form.data.category],
    );

    const loadComboIntoEditor = (
        gedungId: string,
        tipeKamar: string,
        category: string,
        openModal = false,
    ) => {
        const combo = findComboRates(rates, gedungId, tipeKamar, category);
        form.clearErrors();
        form.setData((prev) => ({
            ...prev,
            category,
            gedung_id: gedungId,
            tipe_kamar: tipeKamar,
            day_amount: combo.day ? String(combo.day.amount) : '',
            day_student_amount:
                combo.day?.student_amount != null
                    ? String(combo.day.student_amount)
                    : '',
            day_room_amount:
                combo.day?.room_amount != null
                    ? String(combo.day.room_amount)
                    : '',
            month_amount: combo.month ? String(combo.month.amount) : '',
            month_room_amount:
                combo.month?.room_amount != null
                    ? String(combo.month.room_amount)
                    : '',
            semester_amount: combo.semester
                ? String(combo.semester.amount)
                : '',
            semester_room_amount:
                combo.semester?.room_amount != null
                    ? String(combo.semester.room_amount)
                    : '',
            year_amount: combo.year ? String(combo.year.amount) : '',
            year_room_amount:
                combo.year?.room_amount != null
                    ? String(combo.year.room_amount)
                    : '',
            auto_fill_semester: !combo.semester,
        }));
        if (openModal) {
            setEditorModalOpen(true);
        }
    };

    const ratesSignature = JSON.stringify(rates);
    useEffect(() => {
        loadComboIntoEditor(
            form.data.gedung_id,
            form.data.tipe_kamar,
            form.data.category,
        );
        // Keep active batch editor fields synced immediately when rates are saved or deleted.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ratesSignature]);

    const buildingMatrixRows = useMemo(() => {
        const q = matrixSearch.trim().toLowerCase();
        const items: Array<{
            key: string;
            building: BuildingOption;
            typeCode: string;
            typeName: string;
            typeGender: string;
            capacityUnit: string;
            day: RateRow | undefined;
            month: RateRow | undefined;
            semester: RateRow | undefined;
            year: RateRow | undefined;
            extraRates: RateRow[];
            derivedSemesterAmount: number | null;
            derivedSemesterRoom: number | null;
        }> = [];

        for (const building of buildings) {
            if (
                matrixCategory === 'asn' &&
                building.kode_gedung.toUpperCase() !== 'ASN'
            ) {
                continue;
            }
            if (
                q &&
                !`${building.nama_gedung} ${building.kode_gedung}`
                    .toLowerCase()
                    .includes(q)
            ) {
                continue;
            }
            const typesToShow =
                building.room_types.length > 0
                    ? building.room_types
                    : roomTypes;
            for (const rt of typesToShow) {
                const pick = (unit: string) => {
                    const specific = rates.find(
                        (r) =>
                            r.gedung_id === building.id &&
                            r.tipe_kamar === rt.code &&
                            r.category === matrixCategory &&
                            r.unit === unit,
                    );
                    if (specific) return specific;
                    if (matrixCategory !== 'default') {
                        return rates.find(
                            (r) =>
                                r.gedung_id === building.id &&
                                r.tipe_kamar === rt.code &&
                                r.category === 'default' &&
                                r.unit === unit,
                        );
                    }
                    return undefined;
                };

                const day = pick('day');
                const month = pick('month');
                const semester = pick('semester');
                const year = pick('year');

                const customUnitMap = new Map<string, RateRow>();
                for (const r of rates) {
                    if (
                        r.gedung_id !== building.id ||
                        r.tipe_kamar !== rt.code ||
                        (STANDARD_UNITS as readonly string[]).includes(r.unit)
                    ) {
                        continue;
                    }
                    if (r.category === matrixCategory) {
                        customUnitMap.set(r.unit, r);
                    } else if (
                        matrixCategory !== 'default' &&
                        r.category === 'default' &&
                        !customUnitMap.has(r.unit)
                    ) {
                        customUnitMap.set(r.unit, r);
                    }
                }

                const derivedSemesterAmount =
                    !semester &&
                    year &&
                    year.amount > 0 &&
                    !['local_kipk', 'summer_course'].includes(matrixCategory)
                        ? Math.round(year.amount / 2)
                        : null;
                const derivedSemesterRoom =
                    !semester &&
                    year?.room_amount &&
                    year.room_amount > 0 &&
                    !['local_kipk', 'summer_course'].includes(matrixCategory)
                        ? Math.round(year.room_amount / 2)
                        : null;

                items.push({
                    key: `${building.id}-${rt.code}`,
                    building,
                    typeCode: rt.code,
                    typeName: rt.name,
                    typeGender: rt.gender ?? building.gender,
                    capacityUnit: rt.capacity_unit ?? 'orang',
                    day,
                    month,
                    semester,
                    year,
                    extraRates: Array.from(customUnitMap.values()),
                    derivedSemesterAmount,
                    derivedSemesterRoom,
                });
            }
        }

        return items;
    }, [buildings, roomTypes, rates, matrixCategory, matrixSearch]);

    const openAddModal = (
        gedungId?: string,
        tipeKamar?: string,
        category?: string,
    ) => {
        const targetBuildingId = gedungId ?? form.data.gedung_id ?? initialGedungId;
        const targetBuilding = buildings.find((b) => b.id === targetBuildingId);
        const targetType =
            tipeKamar ??
            targetBuilding?.room_types[0]?.code ??
            form.data.tipe_kamar ??
            initialType;
        const targetCategory = category ?? matrixCategory ?? 'default';

        setUnitPreset('week');
        addForm.clearErrors();
        addForm.setData({
            category: targetCategory,
            gedung_id: targetBuildingId,
            tipe_kamar: targetType,
            unit: 'week',
            unit_label: 'Per Minggu',
            duration_days: '7',
            amount: '',
            room_amount: '',
            student_amount: '',
            sync_policies: true,
        });
        setAddModalOpen(true);
    };

    const handleUnitPresetChange = (presetCode: string) => {
        setUnitPreset(presetCode);
        if (presetCode === 'custom') {
            addForm.setData((prev) => ({
                ...prev,
                unit: '',
                unit_label: '',
                duration_days: '',
            }));
            return;
        }
        const matched = UNIT_PRESETS.find((item) => item.code === presetCode);
        if (matched) {
            addForm.setData((prev) => ({
                ...prev,
                unit: matched.code,
                unit_label: matched.label,
                duration_days: String(matched.durationDays),
            }));
        }
    };

    const handleAddRateSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        addForm.transform((data) => ({
            ...data,
            unit:
                data.unit.trim() !== ''
                    ? slugifyUnitCode(data.unit)
                    : slugifyUnitCode(data.unit_label),
            duration_days:
                data.duration_days === '' ? null : Number(data.duration_days),
            amount: data.amount === '' ? 0 : Number(data.amount),
            room_amount:
                data.room_amount === '' ? null : Number(data.room_amount),
            student_amount:
                data.unit === 'day' && data.student_amount !== ''
                    ? Number(data.student_amount)
                    : null,
        }));
        addForm.post('/admin/pengaturan-harga', {
            preserveScroll: true,
            onSuccess: () => {
                setAddModalOpen(false);
                addForm.reset('amount', 'room_amount', 'student_amount');
            },
        });
    };

    const handleBatchSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        form.post('/admin/pengaturan-harga/batch', {
            preserveScroll: true,
            onSuccess: () => setEditorModalOpen(false),
        });
    };

    const handleDelete = () => {
        if (!deleteTarget) return;
        router.delete(`/admin/pengaturan-harga/${deleteTarget.id}`, {
            preserveScroll: true,
            onFinish: () => setDeleteTarget(null),
        });
    };

    const computedHalfYearPerson =
        Number(form.data.year_amount) > 0
            ? Math.round(Number(form.data.year_amount) / 2)
            : 0;
    const computedHalfYearRoom =
        Number(form.data.year_room_amount) > 0
            ? Math.round(Number(form.data.year_room_amount) / 2)
            : 0;

    return (
        <div className="space-y-6">
            <Head title="Pengaturan Harga Gedung" />

            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="flex items-center gap-2 text-2xl font-bold">
                        <Banknote className="text-primary size-6" />
                        Pengaturan Harga Gedung
                    </h1>
                    <p className="text-base-content/70 mt-1 max-w-3xl text-sm">
                        Kelola seluruh harga gedung (Per Hari, Per Bulan, Per 6
                        Bulan, Per Tahun, maupun satuan tambahan seperti
                        Mingguan atau Kustom) dari satu matriks terpadu.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() =>
                            loadComboIntoEditor(
                                form.data.gedung_id || initialGedungId,
                                form.data.tipe_kamar || initialType,
                                matrixCategory,
                                true,
                            )
                        }
                        className="gap-1.5"
                    >
                        <Pencil className="size-4" aria-hidden="true" />
                        Atur Harga Gedung
                    </Button>
                    <Button
                        type="button"
                        onClick={() => openAddModal()}
                        className="gap-1.5"
                    >
                        <Plus className="size-4" aria-hidden="true" />
                        Tambah Tarif
                    </Button>
                </div>
            </div>

            <div className="alert alert-info text-xs sm:text-sm">
                <Calculator className="size-4 shrink-0" />
                <div>
                    <strong>
                        Sinkronisasi otomatis ke Beranda &amp; Pendaftaran:
                    </strong>{' '}
                    Tarif <strong>Default (Semua Kategori)</strong> digunakan
                    sebagai acuan seluruh kategori kecuali Anda menambahkan
                    tarif khusus per kategori. Tarif{' '}
                    <strong>Per 6 Bulan</strong> otomatis bernilai{' '}
                    <strong>Tahunan ÷ 2</strong> untuk mahasiswa hunian
                    (non-maba) bila tidak diisi secara khusus.
                </div>
            </div>

            {/* Section 1: Matriks Ringkasan Harga per Gedung */}
            <section className="border-base-300 bg-base-100 space-y-4 rounded-2xl border p-5 shadow-xs">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h2 className="flex items-center gap-2 text-base font-semibold">
                            <Building2 className="text-primary size-4" />
                            Matriks Harga per Gedung
                        </h2>
                        <p className="text-base-content/60 text-xs">
                            Klik <strong>Atur Harga</strong> untuk mengubah
                            tarif 4 satuan utama sekaligus, atau klik{' '}
                            <strong>Tambah Tarif</strong> untuk menambahkan
                            satuan tarif tambahan/kustom.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <select
                            aria-label="Pilih kategori matriks"
                            className="select select-bordered select-sm"
                            value={matrixCategory}
                            onChange={(e) => setMatrixCategory(e.target.value)}
                        >
                            {categories.map((c) => (
                                <option key={c.value} value={c.value}>
                                    {c.label}
                                </option>
                            ))}
                        </select>
                        <input
                            type="search"
                            aria-label="Cari gedung"
                            className="input input-bordered input-sm w-48"
                            placeholder="Cari nama / kode gedung..."
                            value={matrixSearch}
                            onChange={(e) => setMatrixSearch(e.target.value)}
                        />
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="table-sm table w-full">
                        <thead className="bg-base-200/70">
                            <tr>
                                <th>Gedung</th>
                                <th>Tipe Kamar</th>
                                <th className="text-right">Per Hari</th>
                                <th className="text-right">Per Bulan</th>
                                <th className="text-right">Per 6 Bulan</th>
                                <th className="text-right">Per Tahun</th>
                                <th>Tarif Tambahan</th>
                                <th className="text-right">Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {buildingMatrixRows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={8}
                                        className="text-base-content/60 py-8 text-center text-sm"
                                    >
                                        Tidak ada gedung yang cocok dengan
                                        filter.
                                    </td>
                                </tr>
                            ) : (
                                buildingMatrixRows.map((row) => (
                                    <tr key={row.key}>
                                        <td>
                                            <div className="font-semibold">
                                                {row.building.nama_gedung}
                                            </div>
                                            <div className="text-base-content/55 text-xs">
                                                Kode {row.building.kode_gedung}{' '}
                                                ·{' '}
                                                {GENDER_LABELS[
                                                    row.building.gender
                                                ] ?? row.building.gender}
                                            </div>
                                        </td>
                                        <td>
                                            <span className="font-medium">
                                                {row.typeName}
                                            </span>
                                            <div className="text-base-content/60 text-[11px]">
                                                {GENDER_LABELS[
                                                    row.typeGender
                                                ] ?? row.typeGender}
                                                {row.capacityUnit === 'keluarga'
                                                    ? ' · Maks. 1 Keluarga'
                                                    : ''}
                                            </div>
                                        </td>
                                        <td className="text-right whitespace-nowrap">
                                            {row.day ? (
                                                <div>
                                                    {row.day.amount > 0 ? (
                                                        <span className="font-semibold">
                                                            {formatRupiah(
                                                                row.day.amount,
                                                            )}
                                                        </span>
                                                    ) : row.day
                                                          .student_amount !=
                                                          null &&
                                                      row.day.student_amount >
                                                          0 ? (
                                                        <span className="font-semibold">
                                                            {formatRupiah(
                                                                row.day
                                                                    .student_amount,
                                                            )}
                                                            <span className="text-base-content/60 block text-[11px] font-normal">
                                                                Khusus Mahasiswa
                                                            </span>
                                                        </span>
                                                    ) : (
                                                        <span className="text-base-content/40">
                                                            —
                                                        </span>
                                                    )}
                                                    {row.day.amount > 0 &&
                                                        row.day
                                                            .student_amount !=
                                                            null &&
                                                        row.day.student_amount >
                                                            0 && (
                                                            <span className="text-base-content/60 block text-[11px]">
                                                                Mhs:{' '}
                                                                {formatRupiah(
                                                                    row.day
                                                                        .student_amount,
                                                                )}
                                                            </span>
                                                        )}
                                                </div>
                                            ) : (
                                                <span className="text-base-content/40">
                                                    —
                                                </span>
                                            )}
                                        </td>
                                        <td className="text-right whitespace-nowrap">
                                            {row.month ? (
                                                <div>
                                                    <span className="font-semibold">
                                                        {formatRupiah(
                                                            row.month.amount,
                                                        )}
                                                    </span>
                                                    {row.month.room_amount !=
                                                        null &&
                                                        row.month.room_amount >
                                                            0 && (
                                                            <span className="text-base-content/60 block text-[11px]">
                                                                1 kamar:{' '}
                                                                {formatRupiah(
                                                                    row.month
                                                                        .room_amount,
                                                                )}
                                                            </span>
                                                        )}
                                                </div>
                                            ) : (
                                                <span className="text-base-content/40">
                                                    —
                                                </span>
                                            )}
                                        </td>
                                        <td className="text-right whitespace-nowrap">
                                            {row.semester ? (
                                                <div>
                                                    <span className="text-primary font-semibold">
                                                        {formatRupiah(
                                                            row.semester.amount,
                                                        )}
                                                    </span>
                                                    {row.semester.room_amount !=
                                                        null &&
                                                        row.semester
                                                            .room_amount >
                                                            0 && (
                                                            <span className="text-base-content/60 block text-[11px]">
                                                                1 kamar:{' '}
                                                                {formatRupiah(
                                                                    row.semester
                                                                        .room_amount,
                                                                )}
                                                            </span>
                                                        )}
                                                </div>
                                            ) : row.derivedSemesterAmount !=
                                              null ? (
                                                <div>
                                                    <span className="text-primary/80 font-medium">
                                                        {formatRupiah(
                                                            row.derivedSemesterAmount,
                                                        )}
                                                    </span>
                                                    <span className="text-base-content/55 block text-[11px]">
                                                        Otomatis (÷ 2)
                                                        {row.derivedSemesterRoom
                                                            ? ` · 1 kamar: ${formatRupiah(row.derivedSemesterRoom)}`
                                                            : ''}
                                                    </span>
                                                </div>
                                            ) : (
                                                <span className="text-base-content/40">
                                                    —
                                                </span>
                                            )}
                                        </td>
                                        <td className="text-right whitespace-nowrap">
                                            {row.year ? (
                                                <div>
                                                    <span className="font-semibold">
                                                        {formatRupiah(
                                                            row.year.amount,
                                                        )}
                                                    </span>
                                                    {row.year.room_amount !=
                                                        null &&
                                                        row.year.room_amount >
                                                            0 && (
                                                            <span className="text-base-content/60 block text-[11px]">
                                                                1 kamar:{' '}
                                                                {formatRupiah(
                                                                    row.year
                                                                        .room_amount,
                                                                )}
                                                            </span>
                                                        )}
                                                </div>
                                            ) : (
                                                <span className="text-base-content/40">
                                                    —
                                                </span>
                                            )}
                                        </td>
                                        <td>
                                            {row.extraRates.length > 0 ? (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {row.extraRates.map(
                                                        (extra) => (
                                                            <span
                                                                key={extra.id}
                                                                className="border-base-300 bg-base-200/60 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs"
                                                            >
                                                                <span className="font-medium">
                                                                    {rateUnitDisplay(
                                                                        extra,
                                                                    )}
                                                                    :
                                                                </span>
                                                                <span>
                                                                    {formatRupiah(
                                                                        extra.amount,
                                                                    )}
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    className="text-error/80 hover:text-error ml-0.5"
                                                                    aria-label={`Hapus tarif ${rateUnitDisplay(extra)} ${row.building.nama_gedung}`}
                                                                    onClick={() =>
                                                                        setDeleteTarget(
                                                                            extra,
                                                                        )
                                                                    }
                                                                >
                                                                    <Trash2 className="size-3" />
                                                                </button>
                                                            </span>
                                                        ),
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-base-content/40 text-xs">
                                                    —
                                                </span>
                                            )}
                                        </td>
                                        <td className="text-right whitespace-nowrap">
                                            <div className="inline-flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    className="btn btn-primary btn-outline btn-xs gap-1"
                                                    onClick={() =>
                                                        loadComboIntoEditor(
                                                            row.building.id,
                                                            row.typeCode,
                                                            matrixCategory,
                                                            true,
                                                        )
                                                    }
                                                >
                                                    <Pencil className="size-3" />
                                                    Atur Harga
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-xs"
                                                    title="Tambah tarif satuan lain untuk baris ini"
                                                    aria-label={`Tambah tarif lain ${row.building.nama_gedung} ${row.typeName}`}
                                                    onClick={() =>
                                                        openAddModal(
                                                            row.building.id,
                                                            row.typeCode,
                                                            matrixCategory,
                                                        )
                                                    }
                                                >
                                                    <Plus className="size-3.5" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* Modal Editor Cepat 4 Satuan Utama */}
            <Modal
                open={editorModalOpen}
                onClose={() => setEditorModalOpen(false)}
                title="Editor Tarif Gedung (4 Satuan Utama Sekaligus)"
                width="w-11/12 max-w-5xl"
            >
                {editorModalOpen && (
                    <>
                        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <p className="text-base-content/65 max-w-2xl text-xs">
                        Pilih kategori, gedung, dan tipe kamar lalu isi harga
                        Harian, Bulanan, Per 6 Bulan, dan Tahunan dalam satu
                        kali simpan. Klik ikon tempat sampah pada satuan
                        tertentu bila ingin menghapus tarif yang tersimpan.
                    </p>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                            setEditorModalOpen(false);
                            openAddModal(
                                form.data.gedung_id,
                                form.data.tipe_kamar,
                                form.data.category,
                            );
                        }}
                    >
                        <Plus className="size-3.5" aria-hidden="true" />
                        Tambah Satuan Lain
                    </Button>
                </div>

                <form onSubmit={handleBatchSubmit} className="space-y-5">
                    <div className="grid gap-4 md:grid-cols-3">
                        <FormField
                            label="Kategori Penghuni"
                            error={form.errors.category}
                        >
                            <select
                                className={selectClass}
                                value={form.data.category}
                                onChange={(e) => {
                                    const nextCat = e.target.value;
                                    const asnBuilding = buildings.find(
                                        (b) =>
                                            b.kode_gedung.toUpperCase() ===
                                            'ASN',
                                    );
                                    const targetBuildingId =
                                        nextCat === 'asn' && asnBuilding
                                            ? asnBuilding.id
                                            : form.data.gedung_id;
                                    loadComboIntoEditor(
                                        targetBuildingId,
                                        form.data.tipe_kamar,
                                        nextCat,
                                    );
                                }}
                            >
                                {categories.map((cat) => (
                                    <option key={cat.value} value={cat.value}>
                                        {cat.label}
                                    </option>
                                ))}
                            </select>
                        </FormField>

                        <FormField label="Gedung" error={form.errors.gedung_id}>
                            <select
                                className={selectClass}
                                value={form.data.gedung_id}
                                onChange={(e) => {
                                    const building = buildings.find(
                                        (b) => b.id === e.target.value,
                                    );
                                    const nextType =
                                        building?.room_types[0]?.code ??
                                        form.data.tipe_kamar;
                                    loadComboIntoEditor(
                                        e.target.value,
                                        nextType,
                                        form.data.category,
                                    );
                                }}
                            >
                                {buildings.map((building) => (
                                    <option
                                        key={building.id}
                                        value={building.id}
                                    >
                                        {building.nama_gedung.includes(
                                            `(${building.kode_gedung})`,
                                        )
                                            ? building.nama_gedung
                                            : `(${building.kode_gedung}) ${building.nama_gedung}`}
                                    </option>
                                ))}
                            </select>
                        </FormField>

                        <FormField
                            label="Tipe Kamar"
                            error={form.errors.tipe_kamar}
                        >
                            <select
                                className={selectClass}
                                value={form.data.tipe_kamar}
                                onChange={(e) =>
                                    loadComboIntoEditor(
                                        form.data.gedung_id,
                                        e.target.value,
                                        form.data.category,
                                    )
                                }
                            >
                                {selectableTypes.map((type) => (
                                    <option key={type.code} value={type.code}>
                                        {type.name}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                        {/* Per Hari */}
                        <div className="border-base-300 bg-base-200/30 space-y-3 rounded-xl border p-4">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-primary text-xs font-bold tracking-wider uppercase">
                                    Tarif Per Hari
                                </p>
                                {activeComboRates.day && (
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-xs text-error px-1"
                                        aria-label="Hapus tarif harian"
                                        title="Hapus tarif harian tersimpan"
                                        onClick={() =>
                                            setDeleteTarget(
                                                activeComboRates.day!,
                                            )
                                        }
                                    >
                                        <Trash2 className="size-3.5" />
                                    </button>
                                )}
                            </div>
                            <FormField
                                label="Per Orang / Umum (Rp)"
                                error={form.errors.day_amount}
                            >
                                <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    className={inputClass}
                                    placeholder="Contoh: 100000"
                                    value={form.data.day_amount}
                                    onChange={(e) =>
                                        form.setData(
                                            'day_amount',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                            <FormField
                                label="Khusus Mahasiswa (Rp, opsional)"
                                error={form.errors.day_student_amount}
                            >
                                <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    className={inputClass}
                                    placeholder="Contoh: 75000"
                                    value={form.data.day_student_amount}
                                    onChange={(e) =>
                                        form.setData(
                                            'day_student_amount',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                        </div>

                        {/* Per Bulan */}
                        <div className="border-base-300 bg-base-200/30 space-y-3 rounded-xl border p-4">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-primary text-xs font-bold tracking-wider uppercase">
                                    Tarif Per Bulan
                                </p>
                                {activeComboRates.month && (
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-xs text-error px-1"
                                        aria-label="Hapus tarif bulanan"
                                        title="Hapus tarif bulanan tersimpan"
                                        onClick={() =>
                                            setDeleteTarget(
                                                activeComboRates.month!,
                                            )
                                        }
                                    >
                                        <Trash2 className="size-3.5" />
                                    </button>
                                )}
                            </div>
                            <FormField
                                label="Per Orang / Slot (Rp)"
                                error={form.errors.month_amount}
                            >
                                <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    className={inputClass}
                                    placeholder="Contoh: 300000"
                                    value={form.data.month_amount}
                                    onChange={(e) =>
                                        form.setData(
                                            'month_amount',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                            <FormField
                                label="Per Kamar / Eksklusif (Rp, opsional)"
                                error={form.errors.month_room_amount}
                            >
                                <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    className={inputClass}
                                    placeholder="Opsional"
                                    value={form.data.month_room_amount}
                                    onChange={(e) =>
                                        form.setData(
                                            'month_room_amount',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                        </div>

                        {/* Per 6 Bulan */}
                        <div className="border-primary/30 bg-primary/5 space-y-3 rounded-xl border p-4">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-primary text-xs font-bold tracking-wider uppercase">
                                    Tarif Per 6 Bulan (Non-Maba)
                                </p>
                                {activeComboRates.semester && (
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-xs text-error px-1"
                                        aria-label="Hapus tarif 6 bulan"
                                        title="Hapus tarif per 6 bulan tersimpan"
                                        onClick={() =>
                                            setDeleteTarget(
                                                activeComboRates.semester!,
                                            )
                                        }
                                    >
                                        <Trash2 className="size-3.5" />
                                    </button>
                                )}
                            </div>
                            <FormField
                                label="Per Orang / Slot (Rp)"
                                error={form.errors.semester_amount}
                            >
                                <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    className={inputClass}
                                    placeholder={
                                        computedHalfYearPerson > 0
                                            ? `Otomatis: ${computedHalfYearPerson}`
                                            : 'Kosongkan = Tahunan ÷ 2'
                                    }
                                    value={form.data.semester_amount}
                                    onChange={(e) =>
                                        form.setData(
                                            'semester_amount',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                            <FormField
                                label="Per Kamar / Eksklusif (Rp, opsional)"
                                error={form.errors.semester_room_amount}
                            >
                                <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    className={inputClass}
                                    placeholder={
                                        computedHalfYearRoom > 0
                                            ? `Otomatis: ${computedHalfYearRoom}`
                                            : 'Opsional'
                                    }
                                    value={form.data.semester_room_amount}
                                    onChange={(e) =>
                                        form.setData(
                                            'semester_room_amount',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                        </div>

                        {/* Per Tahun */}
                        <div className="border-base-300 bg-base-200/30 space-y-3 rounded-xl border p-4">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-primary text-xs font-bold tracking-wider uppercase">
                                    Tarif Per Tahun
                                </p>
                                {activeComboRates.year && (
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-xs text-error px-1"
                                        aria-label="Hapus tarif tahunan"
                                        title="Hapus tarif tahunan tersimpan"
                                        onClick={() =>
                                            setDeleteTarget(
                                                activeComboRates.year!,
                                            )
                                        }
                                    >
                                        <Trash2 className="size-3.5" />
                                    </button>
                                )}
                            </div>
                            <FormField
                                label="Per Orang / Slot (Rp)"
                                error={form.errors.year_amount}
                            >
                                <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    className={inputClass}
                                    placeholder="Contoh: 2500000"
                                    value={form.data.year_amount}
                                    onChange={(e) =>
                                        form.setData(
                                            'year_amount',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                            <FormField
                                label="Per Kamar / Eksklusif (Rp, opsional)"
                                error={form.errors.year_room_amount}
                            >
                                <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    className={inputClass}
                                    placeholder="Contoh: 10000000"
                                    value={form.data.year_room_amount}
                                    onChange={(e) =>
                                        form.setData(
                                            'year_room_amount',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                        </div>
                    </div>

                    <div className="border-base-200 flex flex-wrap items-center justify-between gap-4 border-t pt-4">
                        <div className="flex flex-wrap items-center gap-5 text-sm">
                            <label className="inline-flex cursor-pointer items-center gap-2">
                                <input
                                    type="checkbox"
                                    className="checkbox checkbox-sm checkbox-primary"
                                    checked={form.data.auto_fill_semester}
                                    onChange={(e) =>
                                        form.setData(
                                            'auto_fill_semester',
                                            e.target.checked,
                                        )
                                    }
                                />
                                <span>
                                    Otomatis isi Per 6 Bulan (= Tahunan ÷ 2
                                    {computedHalfYearPerson > 0
                                        ? `: ${formatRupiah(computedHalfYearPerson)}/orang`
                                        : ''}
                                    ) bila kolom 6 Bulan dikosongkan
                                </span>
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-2">
                                <input
                                    type="checkbox"
                                    className="checkbox checkbox-sm checkbox-primary"
                                    checked={form.data.sync_policies}
                                    onChange={(e) =>
                                        form.setData(
                                            'sync_policies',
                                            e.target.checked,
                                        )
                                    }
                                />
                                <span>
                                    Sinkronkan langsung ke kebijakan aktif &amp;
                                    Beranda
                                </span>
                            </label>
                        </div>

                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setEditorModalOpen(false)}
                                disabled={form.processing}
                            >
                                Batal
                            </Button>
                            <Button type="submit" disabled={form.processing}>
                                {form.processing
                                    ? 'Menyimpan...'
                                    : 'Simpan Harga Gedung'}
                            </Button>
                        </div>
                    </div>
                </form>
                    </>
                )}
            </Modal>

            {/* Modal Tambah Tarif (Satuan Standar / Tambahan / Kustom) */}
            <Modal
                open={addModalOpen}
                onClose={() => setAddModalOpen(false)}
                title="Tambah Tarif Baru"
                width="max-w-xl"
            >
                {addModalOpen && (
                <form onSubmit={handleAddRateSubmit} className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField
                            label="Kategori Penghuni"
                            error={addForm.errors.category}
                        >
                            <select
                                className={selectClass}
                                value={addForm.data.category}
                                onChange={(e) => {
                                    const nextCat = e.target.value;
                                    const asnBuilding = buildings.find(
                                        (b) =>
                                            b.kode_gedung.toUpperCase() ===
                                            'ASN',
                                    );
                                    addForm.setData((prev) => ({
                                        ...prev,
                                        category: nextCat,
                                        gedung_id:
                                            nextCat === 'asn' && asnBuilding
                                                ? asnBuilding.id
                                                : prev.gedung_id,
                                    }));
                                }}
                            >
                                {categories.map((cat) => (
                                    <option key={cat.value} value={cat.value}>
                                        {cat.label}
                                    </option>
                                ))}
                            </select>
                        </FormField>

                        <FormField
                            label="Gedung"
                            error={addForm.errors.gedung_id}
                        >
                            <select
                                className={selectClass}
                                value={addForm.data.gedung_id}
                                onChange={(e) => {
                                    const b = buildings.find(
                                        (item) => item.id === e.target.value,
                                    );
                                    addForm.setData((prev) => ({
                                        ...prev,
                                        gedung_id: e.target.value,
                                        tipe_kamar:
                                            b?.room_types[0]?.code ??
                                            prev.tipe_kamar,
                                    }));
                                }}
                            >
                                {buildings.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.nama_gedung.includes(
                                            `(${b.kode_gedung})`,
                                        )
                                            ? b.nama_gedung
                                            : `(${b.kode_gedung}) ${b.nama_gedung}`}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField
                            label="Tipe Kamar"
                            error={addForm.errors.tipe_kamar}
                        >
                            <select
                                className={selectClass}
                                value={addForm.data.tipe_kamar}
                                onChange={(e) =>
                                    addForm.setData(
                                        'tipe_kamar',
                                        e.target.value,
                                    )
                                }
                            >
                                {addSelectableTypes.map((t) => (
                                    <option key={t.code} value={t.code}>
                                        {t.name}
                                    </option>
                                ))}
                            </select>
                        </FormField>

                        <FormField
                            label="Satuan Tarif"
                            error={addForm.errors.unit}
                        >
                            <select
                                className={selectClass}
                                value={unitPreset}
                                onChange={(e) =>
                                    handleUnitPresetChange(e.target.value)
                                }
                            >
                                {UNIT_PRESETS.map((preset) => (
                                    <option
                                        key={preset.code}
                                        value={preset.code}
                                    >
                                        {preset.label} ({preset.durationDays}{' '}
                                        hari)
                                    </option>
                                ))}
                                <option value="custom">
                                    Satuan Kustom Lainnya…
                                </option>
                            </select>
                        </FormField>
                    </div>

                    {unitPreset === 'custom' && (
                        <div className="bg-base-200/50 border-base-300 grid gap-3 rounded-xl border p-3 sm:grid-cols-3">
                            <FormField
                                label="Nama Satuan"
                                error={addForm.errors.unit_label}
                            >
                                <input
                                    className={inputClass}
                                    placeholder="mis. Paket 10 Hari"
                                    value={addForm.data.unit_label}
                                    onChange={(e) => {
                                        const label = e.target.value;
                                        addForm.setData((prev) => ({
                                            ...prev,
                                            unit_label: label,
                                            unit: slugifyUnitCode(label),
                                        }));
                                    }}
                                    required
                                />
                            </FormField>
                            <FormField
                                label="Kode Satuan"
                                error={addForm.errors.unit}
                            >
                                <input
                                    className={inputClass}
                                    placeholder="paket_10_hari"
                                    value={addForm.data.unit}
                                    onChange={(e) =>
                                        addForm.setData(
                                            'unit',
                                            slugifyUnitCode(e.target.value),
                                        )
                                    }
                                    required
                                />
                            </FormField>
                            <FormField
                                label="Durasi (Hari)"
                                error={addForm.errors.duration_days}
                            >
                                <input
                                    type="number"
                                    min={1}
                                    max={3650}
                                    className={inputClass}
                                    placeholder="10"
                                    value={addForm.data.duration_days}
                                    onChange={(e) =>
                                        addForm.setData(
                                            'duration_days',
                                            e.target.value,
                                        )
                                    }
                                />
                            </FormField>
                        </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField
                            label="Tarif Per Orang / Umum (Rp)"
                            error={addForm.errors.amount}
                        >
                            <input
                                type="number"
                                min={0}
                                step={1000}
                                className={inputClass}
                                placeholder="Contoh: 500000"
                                value={addForm.data.amount}
                                onChange={(e) =>
                                    addForm.setData('amount', e.target.value)
                                }
                                required
                            />
                        </FormField>
                        <FormField
                            label="Tarif Per Kamar / Eksklusif (Rp, opsional)"
                            error={addForm.errors.room_amount}
                        >
                            <input
                                type="number"
                                min={0}
                                step={1000}
                                className={inputClass}
                                placeholder="Opsional"
                                value={addForm.data.room_amount}
                                onChange={(e) =>
                                    addForm.setData(
                                        'room_amount',
                                        e.target.value,
                                    )
                                }
                            />
                        </FormField>
                    </div>

                    {addForm.data.unit === 'day' && (
                        <FormField
                            label="Tarif Khusus Mahasiswa Harian (Rp, opsional)"
                            error={addForm.errors.student_amount}
                        >
                            <input
                                type="number"
                                min={0}
                                step={1000}
                                className={inputClass}
                                placeholder="Contoh: 75000"
                                value={addForm.data.student_amount}
                                onChange={(e) =>
                                    addForm.setData(
                                        'student_amount',
                                        e.target.value,
                                    )
                                }
                            />
                        </FormField>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setAddModalOpen(false)}
                            disabled={addForm.processing}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={addForm.processing}>
                            {addForm.processing
                                ? 'Menyimpan...'
                                : 'Simpan Tarif'}
                        </Button>
                    </div>
                </form>
                )}
            </Modal>

            <ConfirmDialog
                open={deleteTarget !== null}
                onClose={() => setDeleteTarget(null)}
                title="Hapus Pengaturan Harga"
                message={
                    deleteTarget
                        ? `Hapus tarif ${rateUnitDisplay(deleteTarget)} untuk ${deleteTarget.nama_gedung} (${deleteTarget.tipe_kamar}) kategori ${categoryLabelMap[deleteTarget.category] ?? deleteTarget.category}?`
                        : ''
                }
                confirmLabel="Ya, Hapus"
                onConfirm={handleDelete}
            />
        </div>
    );
}
