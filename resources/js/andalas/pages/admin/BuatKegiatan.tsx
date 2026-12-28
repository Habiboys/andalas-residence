import { useEffect, useState, type FormEvent } from 'react';
import { Link, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    CalendarClock,
    Crosshair,
    Loader2,
    MapPin,
    QrCode,
    Save,
} from 'lucide-react';
import AttendanceMap from '../../components/AttendanceMap';
import { Button, Card, FormField, inputClass } from '../../components/ui';
import { formatBuildingLabel } from '../../lib/format';
import { locateForAttendance } from '../../lib/geolocation';
import { store } from '@/routes/andalas/kegiatan';
import { jadwalKegiatan as fasilitatorJadwal } from '@/routes/fasilitator';
import { jadwalKegiatan as adminJadwal } from '@/routes/admin';
import { jadwalKegiatan as adminLayananJadwal } from '@/routes/admin_layanan';

type Building = {
    id: string;
    kode_gedung?: string;
    nama_gedung: string;
};

type ActivityType = {
    id: string;
    nama: string;
    is_other: boolean;
};

type Props = {
    gedung?: Building[];
    jenis_kegiatan?: ActivityType[];
    assigned_building?: Building | null;
    role?: string;
    default_coordinates?: { latitude: number; longitude: number };
};

const DURATION_PRESETS = [15, 30, 45, 60, 90];

function localDateIso(offsetDays = 0): string {
    const now = new Date();
    now.setDate(now.getDate() + offsetDays);
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export default function BuatKegiatan({
    gedung = [],
    jenis_kegiatan = [],
    assigned_building = null,
    role,
    default_coordinates = { latitude: -0.9145, longitude: 100.46 },
}: Props) {
    const isFacilitator = role === 'fasilitator';
    const todayIso = localDateIso(0);
    const yesterdayIso = localDateIso(-1);
    const backUrl =
        role === 'fasilitator'
            ? fasilitatorJadwal.url()
            : role === 'admin_layanan'
              ? adminLayananJadwal.url()
              : adminJadwal.url();

    const availableTypes = isFacilitator
        ? jenis_kegiatan.filter((item) => !item.is_other)
        : jenis_kegiatan;
    const defaultTypeId =
        availableTypes.find((item) => !item.is_other)?.id ??
        availableTypes[0]?.id ??
        '';
    const defaultBuildingId =
        assigned_building?.id ?? (gedung.length === 1 ? gedung[0].id : '');

    const [locating, setLocating] = useState(false);
    const [gpsMessage, setGpsMessage] = useState('');
    const [gpsError, setGpsError] = useState('');
    const [gpsAccuracy, setGpsAccuracy] = useState<number | undefined>(
        undefined,
    );

    const form = useForm({
        jenis_kegiatan_id: defaultTypeId,
        judul: '',
        lokasi: '',
        deskripsi: '',
        gedung_id: defaultBuildingId,
        is_past_activity: false,
        past_date: '',
        duration_minutes: 30,
        radius_meters: 50,
        maximum_accuracy_meters: 100,
        latitude: default_coordinates.latitude,
        longitude: default_coordinates.longitude,
        accuracy_meters: 0,
        is_manual_location: true,
    });

    const isPastActivity = form.data.is_past_activity;

    const selectedType = availableTypes.find(
        (item) => item.id === form.data.jenis_kegiatan_id,
    );

    useEffect(() => {
        if (assigned_building?.id && !form.data.gedung_id) {
            form.setData('gedung_id', assigned_building.id);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [assigned_building?.id]);

    async function handleUseDeviceLocation() {
        setLocating(true);
        setGpsError('');
        setGpsMessage('');
        try {
            const pos = await locateForAttendance(
                Math.max(form.data.radius_meters, 50),
            );
            const lat = Number(pos.latitude.toFixed(7));
            const lng = Number(pos.longitude.toFixed(7));
            const roundedAcc = Math.round(pos.accuracy_meters);
            setGpsAccuracy(pos.accuracy_meters);
            const tooCoarse = pos.accuracy_meters > form.data.radius_meters;

            form.setData((prev) => ({
                ...prev,
                latitude: lat,
                longitude: lng,
                accuracy_meters: tooCoarse ? 0 : pos.accuracy_meters,
                is_manual_location: tooCoarse,
            }));

            if (tooCoarse) {
                setGpsMessage(
                    `Lokasi perangkat ditemukan (akurasi ±${roundedAcc} m). Jika titik kurang pas, klik/tap atau geser pin di peta secara manual.`,
                );
            } else {
                setGpsMessage(
                    `Lokasi perangkat berhasil diambil (akurasi ±${roundedAcc} m).`,
                );
            }
        } catch (error) {
            setGpsError(
                error instanceof Error
                    ? `${error.message} Anda tetap dapat memilih lokasi secara manual dengan klik/tap peta di bawah.`
                    : 'GPS belum dapat diakses. Pilih lokasi secara manual pada peta di bawah.',
            );
        } finally {
            setLocating(false);
        }
    }

    function handleSelectOnMap(lat: number, lng: number) {
        setGpsAccuracy(undefined);
        setGpsError('');
        setGpsMessage('Titik lokasi dipilih secara manual dari peta.');
        form.setData((prev) => ({
            ...prev,
            latitude: lat,
            longitude: lng,
            accuracy_meters: 0,
            is_manual_location: true,
        }));
    }

    function handleSubmit(event: FormEvent) {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            maximum_accuracy_meters: Math.max(
                Number(data.radius_meters) || 50,
                100,
            ),
            accuracy_meters:
                data.is_past_activity || data.is_manual_location
                    ? 0
                    : data.accuracy_meters,
        }));
        form.post(store.url());
    }

    const canSubmit = !(isFacilitator && !assigned_building);

    return (
        <div className="mx-auto max-w-3xl space-y-5 pb-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                    href={backUrl}
                    className="text-base-content/70 hover:text-primary inline-flex items-center gap-1.5 text-sm font-medium transition"
                >
                    <ArrowLeft className="size-4" />
                    Kelola Kegiatan
                    <span className="text-base-content/40">/</span>
                    <span className="text-base-content font-semibold">
                        Buat Kegiatan
                    </span>
                </Link>
                {assigned_building && (
                    <span className="border-primary/25 bg-primary/10 text-primary inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold">
                        <MapPin className="size-3.5" />
                        {formatBuildingLabel(assigned_building)}
                    </span>
                )}
            </div>

            {/* Info Banner: adapts between live QR mode and historical recap mode */}
            {isPastActivity ? (
                <div className="flex items-start gap-3.5 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-amber-950">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white shadow-xs">
                        <CalendarClock className="size-5" />
                    </div>
                    <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-amber-950">
                            Inisiasi Kegiatan Lampau (Rekap Manual)
                        </p>
                        <p className="text-xs leading-relaxed text-amber-900/85">
                            Sesi kegiatan lampau akan langsung tercatat selesai
                            tanpa QR aktif sehingga kolom tanggal tersebut
                            terbuka untuk diisi melalui{' '}
                            <strong>Rekap Bulanan → Kelola Rekap</strong>.
                        </p>
                    </div>
                </div>
            ) : (
                <div className="flex items-start gap-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-emerald-950">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                        <QrCode className="size-5" />
                    </div>
                    <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-emerald-950">
                            Absensi via QR Code
                        </p>
                        <p className="text-xs leading-relaxed text-emerald-900/80">
                            QR code akan otomatis dibuat saat kegiatan disimpan.
                            Tampilkan di layar agar mahasiswa bisa scan.
                        </p>
                    </div>
                </div>
            )}

            {isFacilitator && !assigned_building && (
                <div className="border-warning bg-warning/10 rounded-xl border p-4 text-sm">
                    Belum ada penugasan gedung. Hubungi admin untuk menetapkan
                    gedung Anda melalui menu Akun Internal.
                </div>
            )}

            <Card className="p-5 sm:p-6">
                <div className="border-base-200 mb-5 border-b pb-4">
                    <h1 className="text-lg font-bold tracking-tight">
                        Info Kegiatan
                    </h1>
                    <p className="text-base-content/60 mt-0.5 text-xs">
                        {isPastActivity
                            ? 'Pilih jenis kegiatan dan tanggal kegiatan yang sudah berlalu untuk dibuka pada Kelola Rekap.'
                            : 'Isi jenis kegiatan, durasi QR, dan titik lokasi geofencing untuk memulai.'}
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                    {!isFacilitator && (
                        <FormField label="Gedung Asrama *">
                            <select
                                required
                                className={inputClass}
                                value={form.data.gedung_id}
                                onChange={(e) =>
                                    form.setData('gedung_id', e.target.value)
                                }
                            >
                                <option value="">Pilih gedung asrama</option>
                                {gedung.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {formatBuildingLabel(item)}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                    )}

                    <div className="space-y-2">
                        <FormField label="Jenis Kegiatan *">
                            <select
                                required
                                className={inputClass}
                                value={form.data.jenis_kegiatan_id}
                                onChange={(e) => {
                                    form.setData(
                                        'jenis_kegiatan_id',
                                        e.target.value,
                                    );
                                    form.setData('judul', '');
                                }}
                            >
                                {availableTypes.length !== 1 && (
                                    <option value="">
                                        Pilih jenis kegiatan
                                    </option>
                                )}
                                {availableTypes.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {item.nama}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        {selectedType && !selectedType.is_other && (
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700">
                                    <span className="size-1.5 rounded-full bg-rose-500" />
                                    Kegiatan Wajib
                                </span>
                                <span className="text-base-content/60">
                                    berlaku untuk mahasiswa binaan di gedung
                                    terkait
                                </span>
                            </div>
                        )}
                    </div>

                    {!isFacilitator && selectedType?.is_other && (
                        <FormField label="Nama Kegiatan *">
                            <input
                                required
                                maxLength={200}
                                placeholder="Contoh: Kajian Malam Bina Iman"
                                className={inputClass}
                                value={form.data.judul}
                                onChange={(e) =>
                                    form.setData('judul', e.target.value)
                                }
                            />
                        </FormField>
                    )}

                    <FormField label="Lokasi (opsional)">
                        <input
                            type="text"
                            maxLength={255}
                            placeholder="Opsional untuk kegiatan wajib (misal: Masjid Nurul Ilmi / Musholla)"
                            className={inputClass}
                            value={form.data.lokasi}
                            onChange={(e) =>
                                form.setData('lokasi', e.target.value)
                            }
                        />
                    </FormField>

                    {/* Optional Past Activity Initiation Checkbox (Gambar 4) */}
                    <div
                        className={`space-y-3 rounded-xl border p-4 transition ${
                            isPastActivity
                                ? 'border-amber-300 bg-amber-50/50'
                                : 'border-base-300 bg-base-200/30'
                        }`}
                    >
                        <label className="flex cursor-pointer items-start gap-3">
                            <input
                                type="checkbox"
                                className="checkbox checkbox-primary checkbox-sm mt-0.5"
                                checked={isPastActivity}
                                onChange={(e) => {
                                    const checked = e.target.checked;
                                    form.setData((prev) => ({
                                        ...prev,
                                        is_past_activity: checked,
                                        past_date:
                                            checked && !prev.past_date
                                                ? yesterdayIso
                                                : checked
                                                  ? prev.past_date
                                                  : '',
                                    }));
                                }}
                            />
                            <div className="space-y-0.5">
                                <span className="text-sm font-semibold">
                                    Inisiasi Kegiatan yang Lampau
                                </span>
                                <p className="text-base-content/65 text-xs leading-relaxed">
                                    Opsional — centang jika kegiatan sudah
                                    berlalu (misal saat web atau server sempat
                                    tidak bisa diakses) agar Anda dapat mengisi
                                    absensinya di <strong>Kelola Rekap</strong>.
                                </p>
                            </div>
                        </label>

                        {isPastActivity && (
                            <div className="border-amber-200/80 border-t pt-3">
                                <FormField
                                    label="Tanggal Kegiatan Lampau *"
                                    hint="Pilih tanggal pelaksanaan kegiatan yang lalu (maksimal hari ini). Setelah disimpan, kolom tanggal ini otomatis aktif di Kelola Rekap."
                                >
                                    <input
                                        type="date"
                                        required
                                        max={todayIso}
                                        className={`${inputClass} max-w-xs`}
                                        value={form.data.past_date}
                                        onChange={(e) =>
                                            form.setData(
                                                'past_date',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </FormField>
                            </div>
                        )}
                    </div>

                    {!isPastActivity && (
                        <>
                            {/* Durasi QR Absensi with quick chips */}
                            <div className="space-y-2.5">
                                <div>
                                    <label className="label-text text-sm font-semibold">
                                        Durasi QR Absensi{' '}
                                        <span className="text-error">*</span>
                                    </label>
                                    <span className="text-base-content/60 ml-2 text-xs">
                                        berapa lama QR bisa di-scan mahasiswa
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {DURATION_PRESETS.map((minutes) => {
                                        const active =
                                            Number(
                                                form.data.duration_minutes,
                                            ) === minutes;
                                        return (
                                            <button
                                                key={minutes}
                                                type="button"
                                                onClick={() =>
                                                    form.setData(
                                                        'duration_minutes',
                                                        minutes,
                                                    )
                                                }
                                                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                                                    active
                                                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                                                        : 'border-base-300 bg-base-100 text-base-content/80 hover:border-emerald-400 hover:text-emerald-700'
                                                }`}
                                            >
                                                {minutes} mnt
                                            </button>
                                        );
                                    })}
                                </div>
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <input
                                        type="number"
                                        required
                                        min={1}
                                        max={1440}
                                        aria-label="Durasi QR (menit)"
                                        className={`${inputClass} w-28`}
                                        value={form.data.duration_minutes}
                                        onChange={(e) =>
                                            form.setData(
                                                'duration_minutes',
                                                Math.max(
                                                    1,
                                                    Number(e.target.value),
                                                ),
                                            )
                                        }
                                    />
                                    <span className="text-base-content/70 text-sm">
                                        menit
                                    </span>
                                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                                        QR aktif selama{' '}
                                        {form.data.duration_minutes} mnt
                                    </span>
                                </div>
                            </div>

                            {/* Lokasi Presensi (Geofencing) */}
                            <div className="border-base-200 space-y-3 border-t pt-5">
                                <div>
                                    <h2 className="text-sm font-semibold">
                                        Lokasi Presensi (Geofencing){' '}
                                        <span className="text-error">*</span>
                                    </h2>
                                    <p className="text-base-content/60 mt-0.5 text-xs">
                                        Pilih titik lokasi kegiatan. Mahasiswa
                                        hanya bisa absen jika berada dalam
                                        radius dari titik ini.
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    disabled={locating}
                                    onClick={() =>
                                        void handleUseDeviceLocation()
                                    }
                                    className="btn btn-outline border-base-300 hover:border-primary hover:bg-primary/5 hover:text-primary w-full gap-2 font-medium"
                                >
                                    {locating ? (
                                        <Loader2 className="size-4 animate-spin" />
                                    ) : (
                                        <Crosshair className="size-4" />
                                    )}
                                    {locating
                                        ? 'Mengambil Lokasi Perangkat…'
                                        : 'Gunakan Lokasi Perangkat Saat Ini'}
                                </button>

                                <AttendanceMap
                                    latitude={Number(form.data.latitude)}
                                    longitude={Number(form.data.longitude)}
                                    radius={Math.max(
                                        10,
                                        Number(form.data.radius_meters) || 50,
                                    )}
                                    accuracy={gpsAccuracy}
                                    interactive
                                    heightClass="h-72 sm:h-80"
                                    onSelectLocation={handleSelectOnMap}
                                    helperText="Atau klik/tap pada peta di atas untuk memilih lokasi secara manual. Scroll atau cubit untuk zoom in/out."
                                />

                                {gpsMessage && (
                                    <p
                                        role="status"
                                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
                                    >
                                        {gpsMessage}
                                    </p>
                                )}
                                {gpsError && (
                                    <p
                                        role="alert"
                                        className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
                                    >
                                        {gpsError}
                                    </p>
                                )}

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <FormField label="Latitude">
                                        <input
                                            type="number"
                                            step="any"
                                            required
                                            className={inputClass}
                                            value={form.data.latitude}
                                            onChange={(e) => {
                                                const val = parseFloat(
                                                    e.target.value,
                                                );
                                                if (Number.isFinite(val)) {
                                                    setGpsAccuracy(undefined);
                                                    form.setData((prev) => ({
                                                        ...prev,
                                                        latitude: val,
                                                        accuracy_meters: 0,
                                                        is_manual_location: true,
                                                    }));
                                                }
                                            }}
                                        />
                                    </FormField>
                                    <FormField label="Longitude">
                                        <input
                                            type="number"
                                            step="any"
                                            required
                                            className={inputClass}
                                            value={form.data.longitude}
                                            onChange={(e) => {
                                                const val = parseFloat(
                                                    e.target.value,
                                                );
                                                if (Number.isFinite(val)) {
                                                    setGpsAccuracy(undefined);
                                                    form.setData((prev) => ({
                                                        ...prev,
                                                        longitude: val,
                                                        accuracy_meters: 0,
                                                        is_manual_location: true,
                                                    }));
                                                }
                                            }}
                                        />
                                    </FormField>
                                </div>

                                <div className="max-w-xs">
                                    <FormField label="Radius Validasi (meter)">
                                        <input
                                            type="number"
                                            required
                                            min={10}
                                            max={1000}
                                            className={inputClass}
                                            value={form.data.radius_meters}
                                            onChange={(e) =>
                                                form.setData(
                                                    'radius_meters',
                                                    Number(e.target.value),
                                                )
                                            }
                                        />
                                    </FormField>
                                </div>
                            </div>
                        </>
                    )}

                    {Object.values(form.errors).length > 0 && (
                        <div className="border-error/30 bg-error/5 space-y-1 rounded-xl border p-3">
                            {Object.values(form.errors).map((msg, idx) => (
                                <p
                                    key={idx}
                                    role="alert"
                                    className="text-error text-xs font-medium"
                                >
                                    {msg}
                                </p>
                            ))}
                        </div>
                    )}

                    <div className="border-base-200 flex flex-col-reverse gap-2.5 border-t pt-4 sm:flex-row sm:items-center">
                        <Link
                            href={backUrl}
                            className="btn btn-ghost border-base-300 border sm:w-auto"
                        >
                            Batal
                        </Link>
                        <Button
                            type="submit"
                            disabled={!canSubmit || form.processing}
                            className="flex-1 gap-2"
                        >
                            {form.processing ? (
                                <Loader2 className="size-4 animate-spin" />
                            ) : (
                                <Save className="size-4" />
                            )}
                            {form.processing
                                ? isPastActivity
                                    ? 'Menyimpan Kegiatan Lampau…'
                                    : 'Menyimpan & Membuat QR…'
                                : isPastActivity
                                  ? 'Simpan Kegiatan Lampau'
                                  : 'Simpan & Buat QR'}
                        </Button>
                    </div>
                </form>
            </Card>
        </div>
    );
}
