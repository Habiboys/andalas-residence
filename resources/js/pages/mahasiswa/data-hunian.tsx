import { Head, Link, useForm } from '@inertiajs/react';
import { useState } from 'react';
import { PhoneInput } from '@/andalas/components/PhoneInput';

type Option = { id: string; name: string };
type Program = Option & {
    jenjang: string;
    departemen?: Option & { faculty?: Option };
};
type City = Option & { province?: Option };

const STANDARD_RELIGIONS = [
    'islam',
    'kristen',
    'katolik',
    'hindu',
    'buddha',
    'konghucu',
] as const;

const RELIGION_LABELS: Record<string, string> = {
    islam: 'Islam',
    kristen: 'Kristen Protestan',
    katolik: 'Katolik',
    hindu: 'Hindu',
    buddha: 'Buddha',
    konghucu: 'Konghucu',
};

export default function DataHunian({
    profile,
    identity,
    programs,
    provinces,
    cities,
    saveUrl,
    registrationUrl,
    locked = false,
    active_maba_year = null,
    pending_room_placement = null,
}: {
    profile?: {
        prodi_id?: string;
        city_id?: string;
        origin_country?: string | null;
        origin_city?: string | null;
        angkatan?: number;
        is_external_campus?: boolean;
        is_international?: boolean;
        external_campus_name?: string | null;
        external_program_name?: string | null;
        unit_kerja?: string | null;
        nik?: string;
        email_pribadi?: string;
        alamat?: string;
        no_hp_orang_tua?: string | null;
        agama?: string;
    };
    identity: {
        nama?: string;
        nim_nip: string;
        nim_pending?: boolean;
        email: string;
        is_sso?: boolean;
        gender?: string;
        no_hp?: string;
        status: string;
        category?: string;
    };
    programs: Program[];
    provinces?: Option[];
    cities: City[];
    saveUrl: string;
    registrationUrl: string;
    locked?: boolean;
    active_maba_year?: number | null;
    pending_room_placement?: {
        gedung_nama: string;
        kamar_nomor: string;
        catatan?: string | null;
    } | null;
}) {
    const [step, setStep] = useState(0);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const isSso =
        identity.is_sso ?? identity.email.toLowerCase().endsWith('unand.ac.id');
    const isAsn = identity.category === 'asn';
    const currentYear = new Date().getFullYear();

    const rawAgama = (profile?.agama ?? 'islam').trim();
    const rawAgamaLower = rawAgama.toLowerCase();
    const isStandardAgama = (STANDARD_RELIGIONS as readonly string[]).includes(
        rawAgamaLower,
    );

    const form = useForm({
        nama: profile?.nik && identity.nama ? identity.nama.toUpperCase() : '',
        nim_nip: identity.nim_pending ? '' : identity.nim_nip,
        email_pribadi: profile?.email_pribadi ?? (isSso ? '' : identity.email),
        no_hp: identity.no_hp ?? '',
        no_hp_orang_tua: profile?.no_hp_orang_tua ?? '',
        gender: identity.gender ?? '',
        agama: isStandardAgama ? rawAgamaLower : 'lainnya',
        agama_lainnya: isStandardAgama ? '' : rawAgama,
        is_external_campus: Boolean(profile?.is_external_campus),
        is_international: Boolean(profile?.is_international),
        external_campus_name: profile?.external_campus_name ?? '',
        external_program_name: profile?.external_program_name ?? '',
        angkatan: profile?.angkatan ? String(profile.angkatan) : '',
        unit_kerja: profile?.unit_kerja ?? '',
        prodi_id: profile?.prodi_id ?? '',
        city_id: profile?.city_id ?? '',
        origin_country: profile?.origin_country ?? '',
        origin_city: profile?.origin_city ?? '',
        nik: profile?.nik ?? '',
        alamat: profile?.alamat ?? '',
    });
    const program = programs.find((item) => item.id === form.data.prodi_id);
    const isInterOrPostgrad =
        !isAsn &&
        (identity.category === 'international_student' ||
            identity.category === 'international_free_facility' ||
            ['S2', 'S3'].includes(program?.jenjang ?? '') ||
            form.data.is_international);
    const [facultyId, setFacultyId] = useState(
        program?.departemen?.faculty?.id ?? '',
    );
    const [departmentId, setDepartmentId] = useState(
        program?.departemen?.id ?? '',
    );
    const faculties = Array.from(
        new Map(
            programs
                .filter((item) => item.departemen?.faculty)
                .map((item) => [
                    item.departemen!.faculty!.id,
                    item.departemen!.faculty!,
                ]),
        ).values(),
    ).sort((a, b) => a.name.localeCompare(b.name));
    const departments = Array.from(
        new Map(
            programs
                .filter(
                    (item) =>
                        item.departemen &&
                        (!facultyId ||
                            item.departemen.faculty?.id === facultyId),
                )
                .map((item) => [item.departemen!.id, item.departemen!]),
        ).values(),
    ).sort((a, b) => a.name.localeCompare(b.name));
    const filteredPrograms = programs.filter(
        (item) =>
            (!facultyId || item.departemen?.faculty?.id === facultyId) &&
            (!departmentId || item.departemen?.id === departmentId),
    );

    const city = cities.find((item) => item.id === form.data.city_id);
    const [provinceId, setProvinceId] = useState(city?.province?.id ?? '');
    const derivedProvinces = Array.from(
        new Map(
            cities
                .filter((item) => item.province)
                .map((item) => [item.province!.id, item.province!]),
        ).values(),
    ).sort((a, b) => a.name.localeCompare(b.name));
    const provinceList =
        provinces && provinces.length > 0 ? provinces : derivedProvinces;
    const provinceCities = cities
        .filter((item) => item.province?.id === provinceId)
        .sort((a, b) => a.name.localeCompare(b.name));
    const selectedProvince =
        provinceList.find((item) => item.id === provinceId) ?? city?.province;

    const nikValid = isInterOrPostgrad
        ? form.data.nik.trim().length >= 5
        : /^\d{16}$/.test(form.data.nik);
    const agamaValid =
        form.data.agama !== 'lainnya' ||
        form.data.agama_lainnya.trim().length > 0;
    const nimValid =
        !identity.nim_pending ||
        form.data.nim_nip.trim() === '' ||
        /^[A-Za-z0-9-]{4,50}$/.test(form.data.nim_nip.trim());

    const identityReady = !!(
        form.data.nama.trim() &&
        nimValid &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.data.email_pribadi.trim()) &&
        form.data.no_hp.trim() &&
        (isAsn || form.data.no_hp_orang_tua.trim()) &&
        form.data.gender &&
        agamaValid &&
        nikValid
    );
    const academicReady = isAsn
        ? true
        : form.data.is_external_campus
          ? !!(
                form.data.external_campus_name.trim() &&
                form.data.external_program_name.trim() &&
                form.data.angkatan &&
                Number(form.data.angkatan) >= 2000 &&
                Number(form.data.angkatan) <= currentYear
            )
          : !!program;
    const originReady = form.data.is_international
        ? !!(form.data.origin_country.trim() && form.data.origin_city.trim())
        : !!(provinceId && city);
    const addressReady = !!(
        academicReady &&
        originReady &&
        form.data.alamat.trim()
    );
    const displayAgama =
        form.data.agama === 'lainnya'
            ? form.data.agama_lainnya.trim() || 'Lainnya'
            : (RELIGION_LABELS[form.data.agama] ?? form.data.agama);
    const displayOrigin = form.data.is_international
        ? `${form.data.origin_city}, ${form.data.origin_country}`
        : `${city?.name}, ${selectedProvince?.name}`;
    const effectiveAngkatan = Number(
        form.data.angkatan || profile?.angkatan || 0,
    );
    const effectiveMabaYear = active_maba_year ?? currentYear;
    const isAutoYearTariffMaba =
        !isAsn &&
        !form.data.is_external_campus &&
        !isInterOrPostgrad &&
        effectiveAngkatan > 0 &&
        effectiveAngkatan === effectiveMabaYear;
    const autoTariffSummary = isAsn
        ? 'Tarif Rusun ASN (1 unit keluarga — Per tahun / Per 6 bulan / Per bulan)'
        : isAutoYearTariffMaba
          ? 'Otomatis Per Tahun (1 tahun akademik — Mahasiswa Baru / Binaan)'
          : 'Mahasiswa Tingkat 2 / Akhir — Dapat memilih Per tahun, Per 6 bulan, Per bulan, atau Per hari saat pendaftaran';
    const control = 'input input-bordered w-full';
    const categories: Record<string, string> = {
        local_kipk: 'Mahasiswa KIP-K',
        local_non_kipk: 'Mahasiswa lokal non-KIP-K',
        international_student: 'Mahasiswa internasional',
        asn: 'ASN / Dosen (Rusun ASN)',
    };

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <Head title="Data pendaftaran hunian" />
            <header className="space-y-1">
                <h1 className="text-2xl font-bold">Data pendaftaran hunian</h1>
                <p className="text-base-content/70 text-sm">
                    {isAsn
                        ? 'Lengkapi data identitas resmi, unit kerja, dan alamat asal sebelum memilih unit Rusun ASN.'
                        : 'Lengkapi data identitas resmi, akademik, dan alamat asal sebelum memilih kamar asrama.'}
                </p>
            </header>

            <ol
                className="grid grid-cols-3 gap-3 text-sm"
                aria-label="Tahapan data hunian"
            >
                {[
                    'Identitas',
                    isAsn ? 'Unit kerja dan alamat' : 'Akademik dan alamat',
                    'Review data',
                ].map(
                    (label, index) => (
                        <li
                            key={label}
                            aria-current={step === index ? 'step' : undefined}
                            className={`rounded-xl border p-3 transition ${
                                step === index
                                    ? 'border-primary bg-primary/5 text-primary font-semibold'
                                    : step > index
                                      ? 'border-success/40 bg-success/5 text-success font-medium'
                                      : 'border-base-300 text-base-content/60'
                            }`}
                        >
                            <span className="block text-xs opacity-70">
                                Langkah {index + 1}
                            </span>
                            {label}
                        </li>
                    ),
                )}
            </ol>

            {pending_room_placement && !locked && (
                <div
                    role="status"
                    className="alert alert-success border-success/40 text-sm shadow-xs"
                >
                    <span>
                        <strong>Penempatan otomatis aktif:</strong> Fasilitator
                        telah mendaftarkan Anda sebagai penghuni di{' '}
                        <strong>
                            {pending_room_placement.gedung_nama} ·{' '}
                            {isAsn ? 'Unit' : 'Kamar'}{' '}
                            {pending_room_placement.kamar_nomor}
                        </strong>
                        . Lengkapi dan simpan data diri di bawah agar{' '}
                        {isAsn ? 'unit' : 'kamar'} Anda langsung aktif otomatis.
                    </span>
                </div>
            )}

            {locked && (
                <div
                    role="status"
                    className="alert alert-warning border-warning/40 text-sm shadow-xs"
                >
                    <span>
                        {isAsn
                            ? 'Data hunian dikunci sementara karena Anda memiliki pendaftaran Rusun ASN yang sedang diproses atau sedang menghuni unit aktif. Perubahan hanya dapat diajukan melalui pengelola Rusun ASN.'
                            : 'Data hunian dikunci sementara karena Anda memiliki pendaftaran asrama yang sedang diproses atau sedang menghuni kamar aktif. Perubahan hanya dapat diajukan melalui pengelola asrama.'}
                    </span>
                </div>
            )}

            <form
                className="card bg-base-100 border-base-300 space-y-5 rounded-xl border p-5 shadow-xs md:p-6"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (
                        !locked &&
                        step === 2 &&
                        identityReady &&
                        addressReady
                    ) {
                        setConfirmOpen(true);
                    }
                }}
            >
                {step === 0 && (
                    <div className="space-y-4">
                        <div className="bg-info/10 border-info/30 rounded-lg border p-3 text-sm">
                            <p className="font-medium">
                                Isi ulang nama lengkap sesuai dokumen resmi.
                            </p>
                            <p className="text-base-content/70 mt-0.5 text-xs">
                                {isAsn
                                    ? 'Nama bawaan SSO dapat belum sesuai ejaan KTP/SK. Ketik ulang nama lengkap Anda untuk keperluan kontrak dan dokumen resmi Rusun ASN.'
                                    : 'Nama bawaan SSO dapat belum sesuai ejaan KTP/KTM. Ketik ulang nama lengkap Anda untuk keperluan kontrak dan dokumen resmi asrama.'}
                            </p>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            {identity.nim_pending && (
                                <div className="border-warning/40 bg-warning/10 space-y-2 rounded-xl border p-3.5 sm:col-span-2">
                                    <p className="text-sm font-semibold">
                                        {isAsn
                                            ? 'Pengingat: NIP Resmi Belum Dilengkapi'
                                            : 'Pengingat: NIM Resmi Belum Dilengkapi'}
                                    </p>
                                    <p className="text-base-content/75 text-xs leading-relaxed">
                                        {isAsn
                                            ? 'Anda tetap dapat melanjutkan pengisian data hunian dan memilih unit Rusun ASN tanpa mengisi NIP terlebih dahulu. Jika NIP resmi sudah tersedia, isi di bawah ini atau lengkapi nanti melalui menu Profil Saya.'
                                            : 'Anda tetap dapat melanjutkan pengisian data hunian dan memilih kamar tanpa mengisi NIM terlebih dahulu. Jika NIM resmi sudah terbit, isi di bawah ini atau lengkapi nanti melalui menu Profil Saya.'}
                                    </p>
                                    <label className="block space-y-1.5 text-sm font-medium">
                                        <span>
                                            {isAsn
                                                ? 'NIP / Nomor Identitas Pegawai (Opsional sementara)'
                                                : 'NIM Resmi (Opsional — dapat dilengkapi nanti)'}
                                        </span>
                                        <input
                                            className={control}
                                            inputMode="text"
                                            maxLength={50}
                                            placeholder={
                                                isAsn
                                                    ? 'Masukkan NIP resmi Anda jika sudah tersedia'
                                                    : 'Kosongkan dulu jika NIM belum terbit'
                                            }
                                            value={form.data.nim_nip}
                                            onChange={(e) =>
                                                form.setData(
                                                    'nim_nip',
                                                    e.target.value,
                                                )
                                            }
                                        />
                                    </label>
                                </div>
                            )}
                            <label className="block space-y-1.5 text-sm font-medium sm:col-span-2">
                                <span>Nama lengkap</span>
                                <input
                                    className={`${control} uppercase`}
                                    autoComplete="name"
                                    placeholder={
                                        isAsn
                                            ? 'Ketik nama lengkap sesuai KTP / identitas pegawai'
                                            : 'Ketik nama lengkap sesuai KTP / KTM'
                                    }
                                    value={form.data.nama}
                                    onChange={(e) =>
                                        form.setData(
                                            'nama',
                                            e.target.value.toUpperCase(),
                                        )
                                    }
                                    maxLength={255}
                                />
                            </label>

                            <label className="block space-y-1.5 text-sm font-medium">
                                <span>
                                    {isInterOrPostgrad
                                        ? 'NIK / Nomor Passport'
                                        : 'NIK (16 digit)'}
                                </span>
                                <input
                                    className={control}
                                    inputMode={
                                        isInterOrPostgrad ? 'text' : 'numeric'
                                    }
                                    maxLength={isInterOrPostgrad ? 50 : 16}
                                    placeholder={
                                        isInterOrPostgrad
                                            ? 'Masukkan NIK atau Nomor Passport'
                                            : '16 digit Nomor Induk Kependudukan'
                                    }
                                    value={form.data.nik}
                                    onChange={(e) =>
                                        form.setData('nik', e.target.value)
                                    }
                                />
                            </label>

                            <div className="space-y-1.5 text-sm font-medium">
                                <label
                                    htmlFor="housing-no-hp"
                                    className="block"
                                >
                                    Nomor telepon / WA aktif
                                </label>
                                <PhoneInput
                                    id="housing-no-hp"
                                    name="no_hp"
                                    aria-label="Nomor telepon / WA aktif"
                                    placeholder="81234567890"
                                    value={form.data.no_hp}
                                    onChange={(val) =>
                                        form.setData('no_hp', val)
                                    }
                                />
                            </div>

                            {!isAsn && (
                                <div className="space-y-1.5 text-sm font-medium sm:col-span-2">
                                    <label
                                        htmlFor="housing-no-hp-orang-tua"
                                        className="block"
                                    >
                                        Nomor HP / WA Orang Tua atau Wali
                                    </label>
                                    <PhoneInput
                                        id="housing-no-hp-orang-tua"
                                        name="no_hp_orang_tua"
                                        required
                                        aria-label="Nomor HP / WA Orang Tua atau Wali"
                                        placeholder="81234567890"
                                        value={form.data.no_hp_orang_tua}
                                        onChange={(val) =>
                                            form.setData(
                                                'no_hp_orang_tua',
                                                val,
                                            )
                                        }
                                    />
                                    <span className="text-base-content/60 block text-xs font-normal">
                                        Digunakan sebagai kontak darurat dan
                                        koordinasi pengelola/fasilitator asrama
                                        dengan orang tua atau wali mahasiswa.
                                    </span>
                                </div>
                            )}

                            <label className="block space-y-1.5 text-sm font-medium">
                                <span>Email pribadi</span>
                                <input
                                    className={control}
                                    type="email"
                                    autoComplete="email"
                                    maxLength={255}
                                    placeholder="Contoh: nama@gmail.com"
                                    value={form.data.email_pribadi}
                                    onChange={(e) =>
                                        form.setData(
                                            'email_pribadi',
                                            e.target.value,
                                        )
                                    }
                                />
                                {isSso && (
                                    <span className="text-base-content/60 block text-xs font-normal">
                                        Akun SSO menggunakan email institusi.
                                        Masukkan email pribadi aktif Anda.
                                    </span>
                                )}
                            </label>

                            <label className="block space-y-1.5 text-sm font-medium">
                                <span>Jenis kelamin</span>
                                <select
                                    className="select select-bordered w-full"
                                    value={form.data.gender}
                                    onChange={(e) =>
                                        form.setData('gender', e.target.value)
                                    }
                                >
                                    <option value="">
                                        Pilih jenis kelamin
                                    </option>
                                    <option value="laki_laki">Laki-laki</option>
                                    <option value="perempuan">Perempuan</option>
                                </select>
                            </label>

                            <label className="block space-y-1.5 text-sm font-medium sm:col-span-2">
                                <span>Agama</span>
                                <select
                                    className="select select-bordered w-full"
                                    value={form.data.agama}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        form.setData((prev) => ({
                                            ...prev,
                                            agama: val,
                                            agama_lainnya:
                                                val === 'lainnya'
                                                    ? prev.agama_lainnya
                                                    : '',
                                        }));
                                    }}
                                >
                                    <option value="islam">Islam</option>
                                    <option value="kristen">
                                        Kristen Protestan
                                    </option>
                                    <option value="katolik">Katolik</option>
                                    <option value="hindu">Hindu</option>
                                    <option value="buddha">Buddha</option>
                                    <option value="konghucu">Konghucu</option>
                                    <option value="lainnya">
                                        Lainnya (Isi sendiri)
                                    </option>
                                </select>
                                {form.data.agama === 'lainnya' && (
                                    <input
                                        required
                                        type="text"
                                        maxLength={100}
                                        className={`${control} mt-2`}
                                        placeholder="Tuliskan agama / kepercayaan Anda (contoh: Sikh, Shinto, Yahudi)"
                                        value={form.data.agama_lainnya}
                                        onChange={(e) =>
                                            form.setData(
                                                'agama_lainnya',
                                                e.target.value,
                                            )
                                        }
                                    />
                                )}
                                {!isAsn && (
                                    <span className="text-base-content/60 block text-xs font-normal">
                                        Digunakan untuk menentukan jadwal
                                        absensi mahasiswa binaan (Muslim: QR
                                        harian, Non-Muslim: ibadah mingguan 1x
                                        per minggu).
                                    </span>
                                )}
                            </label>
                        </div>

                        <div className="bg-base-200/60 border-base-300 min-w-0 space-y-1.5 rounded-lg border p-4 text-sm">
                            <p className="text-base-content/60 text-xs font-semibold tracking-wider uppercase">
                                Informasi Akun Sistem (Otomatis)
                            </p>
                            <dl className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[auto_1fr]">
                                <dt className="text-base-content/60 text-xs">
                                    {isAsn
                                        ? 'NIP / Nomor identitas'
                                        : 'NIM / Nomor identitas'}
                                </dt>
                                <dd className="font-medium break-all">
                                    {identity.nim_pending
                                        ? form.data.nim_nip ||
                                          'Belum diisi (dapat dilengkapi nanti)'
                                        : identity.nim_nip}
                                </dd>
                                {!isAsn && (
                                    <>
                                        <dt className="text-base-content/60 text-xs">
                                            Angkatan dari NIM
                                        </dt>
                                        <dd className="font-medium">
                                            {profile?.angkatan ||
                                                'Ditentukan otomatis dari NIM'}
                                        </dd>
                                    </>
                                )}
                                <dt className="text-base-content/60 text-xs">
                                    {isSso
                                        ? 'Email institusi (SSO)'
                                        : 'Email akun'}
                                </dt>
                                <dd className="font-medium break-all">
                                    {identity.email}
                                </dd>
                                <dt className="text-base-content/60 text-xs">
                                    Status
                                </dt>
                                <dd>
                                    {isAsn ? 'ASN / Dosen' : 'Mahasiswa'} ·{' '}
                                    {identity.status === 'aktif'
                                        ? 'Aktif'
                                        : identity.status}
                                </dd>
                                {!pending_room_placement && (
                                    <>
                                        <dt className="text-base-content/60 text-xs">
                                            Ketentuan tarif otomatis
                                        </dt>
                                        <dd className="font-medium">
                                            {autoTariffSummary}
                                        </dd>
                                    </>
                                )}
                            </dl>
                            <p className="text-base-content/70 text-xs break-words">
                                {categories[identity.category ?? ''] ??
                                    'Kategori ditentukan setelah verifikasi data'}
                            </p>
                        </div>
                    </div>
                )}

                {step === 1 && (
                    <div className="space-y-4">
                        {isAsn ? (
                            <div className="space-y-4">
                                <div className="bg-primary/5 border-primary/30 rounded-lg border p-3 text-sm">
                                    <p className="font-medium">
                                        Jalur Hunian ASN / Dosen (Rusun ASN)
                                    </p>
                                    <p className="text-base-content/70 mt-0.5 text-xs">
                                        Data Fakultas/Departemen/Prodi mahasiswa
                                        tidak diperlukan untuk kategori ASN.
                                    </p>
                                </div>
                                <label className="block space-y-1.5 text-sm font-medium">
                                    <span>
                                        Unit Kerja / Fakultas / Instansi
                                        (Opsional)
                                    </span>
                                    <input
                                        className={control}
                                        maxLength={150}
                                        placeholder="Contoh: Fakultas Teknik UNAND"
                                        value={form.data.unit_kerja}
                                        onChange={(e) =>
                                            form.setData(
                                                'unit_kerja',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </label>
                            </div>
                        ) : (
                            <>
                                {!isSso && (
                                    <div className="bg-base-200/40 border-base-300 space-y-2 rounded-xl border p-3.5">
                                        <p className="text-base-content/70 text-xs font-semibold tracking-wide uppercase">
                                            Asal Kampus
                                        </p>
                                        <div className="flex flex-wrap gap-4 text-sm">
                                            <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                                                <input
                                                    type="radio"
                                                    name="data_hunian_campus_origin"
                                                    className="radio radio-sm radio-primary"
                                                    checked={
                                                        !form.data
                                                            .is_external_campus
                                                    }
                                                    onChange={() =>
                                                        form.setData(
                                                            (prev) => ({
                                                                ...prev,
                                                                is_external_campus: false,
                                                                external_campus_name:
                                                                    '',
                                                                external_program_name:
                                                                    '',
                                                            }),
                                                        )
                                                    }
                                                />
                                                <span>Mahasiswa UNAND</span>
                                            </label>
                                            <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                                                <input
                                                    type="radio"
                                                    name="data_hunian_campus_origin"
                                                    className="radio radio-sm radio-primary"
                                                    checked={
                                                        form.data
                                                            .is_external_campus
                                                    }
                                                    onChange={() => {
                                                        setFacultyId('');
                                                        setDepartmentId('');
                                                        form.setData(
                                                            (prev) => ({
                                                                ...prev,
                                                                is_external_campus: true,
                                                                prodi_id: '',
                                                            }),
                                                        );
                                                    }}
                                                />
                                                <span>
                                                    Mahasiswa Luar Kampus UNAND
                                                    (contoh: PNP)
                                                </span>
                                            </label>
                                        </div>
                                    </div>
                                )}

                                {form.data.is_external_campus ? (
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <label className="block space-y-1.5 text-sm font-medium sm:col-span-2">
                                            <span>
                                                Nama Kampus / Perguruan Tinggi
                                                Asal
                                            </span>
                                            <input
                                                required
                                                className={control}
                                                maxLength={150}
                                                placeholder="Contoh: Politeknik Negeri Padang (PNP)"
                                                value={
                                                    form.data
                                                        .external_campus_name
                                                }
                                                onChange={(e) =>
                                                    form.setData(
                                                        'external_campus_name',
                                                        e.target.value,
                                                    )
                                                }
                                            />
                                        </label>
                                        <label className="block space-y-1.5 text-sm font-medium">
                                            <span>Program Studi / Jurusan</span>
                                            <input
                                                required
                                                className={control}
                                                maxLength={150}
                                                placeholder="Contoh: Teknologi Informasi"
                                                value={
                                                    form.data
                                                        .external_program_name
                                                }
                                                onChange={(e) =>
                                                    form.setData(
                                                        'external_program_name',
                                                        e.target.value,
                                                    )
                                                }
                                            />
                                        </label>
                                        <label className="block space-y-1.5 text-sm font-medium">
                                            <span>Tahun Angkatan</span>
                                            <input
                                                required
                                                type="number"
                                                min={2000}
                                                max={currentYear}
                                                className={control}
                                                value={form.data.angkatan}
                                                onChange={(e) =>
                                                    form.setData(
                                                        'angkatan',
                                                        e.target.value,
                                                    )
                                                }
                                            />
                                        </label>
                                    </div>
                                ) : (
                                    <>
                                        <div className="grid gap-4 sm:grid-cols-2">
                                            <label className="block space-y-1.5 text-sm font-medium">
                                                <span>Fakultas</span>
                                                <select
                                                    className="select select-bordered w-full"
                                                    value={facultyId}
                                                    onChange={(e) => {
                                                        setFacultyId(
                                                            e.target.value,
                                                        );
                                                        setDepartmentId('');
                                                        form.setData(
                                                            'prodi_id',
                                                            '',
                                                        );
                                                    }}
                                                >
                                                    <option value="">
                                                        Pilih fakultas
                                                    </option>
                                                    {faculties.map((item) => (
                                                        <option
                                                            key={item.id}
                                                            value={item.id}
                                                        >
                                                            {item.name}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>

                                            <label className="block space-y-1.5 text-sm font-medium">
                                                <span>Departemen</span>
                                                <select
                                                    className="select select-bordered w-full"
                                                    value={departmentId}
                                                    disabled={!facultyId}
                                                    onChange={(e) => {
                                                        setDepartmentId(
                                                            e.target.value,
                                                        );
                                                        form.setData(
                                                            'prodi_id',
                                                            '',
                                                        );
                                                    }}
                                                >
                                                    <option value="">
                                                        {facultyId
                                                            ? 'Pilih departemen'
                                                            : 'Pilih fakultas terlebih dahulu'}
                                                    </option>
                                                    {departments.map((item) => (
                                                        <option
                                                            key={item.id}
                                                            value={item.id}
                                                        >
                                                            {item.name}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                        </div>

                                        <label className="block space-y-1.5 text-sm font-medium">
                                            <span>Program studi / jenjang</span>
                                            <select
                                                className="select select-bordered w-full"
                                                value={form.data.prodi_id}
                                                disabled={!departmentId}
                                                onChange={(e) =>
                                                    form.setData(
                                                        'prodi_id',
                                                        e.target.value,
                                                    )
                                                }
                                            >
                                                <option value="">
                                                    {departmentId
                                                        ? 'Pilih program studi'
                                                        : 'Pilih departemen terlebih dahulu'}
                                                </option>
                                                {filteredPrograms.map(
                                                    (item) => (
                                                        <option
                                                            key={item.id}
                                                            value={item.id}
                                                        >
                                                            {item.name} (
                                                            {item.jenjang})
                                                        </option>
                                                    ),
                                                )}
                                            </select>
                                        </label>

                                        {identity.nim_pending ? (
                                            <label className="block space-y-1.5 text-sm font-medium">
                                                <span>
                                                    Tahun Angkatan (menentukan
                                                    tarif otomatis)
                                                </span>
                                                <input
                                                    type="number"
                                                    min={2000}
                                                    max={currentYear}
                                                    className={control}
                                                    placeholder={`Contoh: ${effectiveMabaYear}`}
                                                    value={form.data.angkatan}
                                                    onChange={(e) =>
                                                        form.setData(
                                                            'angkatan',
                                                            e.target.value,
                                                        )
                                                    }
                                                />
                                                <span className="text-base-content/65 block text-xs font-normal">
                                                    {autoTariffSummary}
                                                </span>
                                            </label>
                                        ) : (
                                            <div className="bg-base-200/60 border-base-300 space-y-1 rounded-lg border p-3 text-sm">
                                                <p className="font-medium">
                                                    Angkatan{' '}
                                                    {profile?.angkatan ||
                                                        'ditentukan dari NIM'}
                                                </p>
                                                {!pending_room_placement && (
                                                    <p className="text-base-content/70 text-xs">
                                                        {autoTariffSummary}
                                                    </p>
                                                )}
                                            </div>
                                        )}
                                    </>
                                )}

                                {isInterOrPostgrad && (
                                    <label className="bg-base-200/50 border-base-300 flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm">
                                        <input
                                            type="checkbox"
                                            name="is_international"
                                            className="checkbox checkbox-primary checkbox-sm mt-0.5"
                                            checked={form.data.is_international}
                                            onChange={(e) => {
                                                const checked =
                                                    e.target.checked;
                                                if (checked) {
                                                    setProvinceId('');
                                                }
                                                form.setData((prev) => ({
                                                    ...prev,
                                                    is_international: checked,
                                                    city_id: checked
                                                        ? ''
                                                        : prev.city_id,
                                                    origin_country: checked
                                                        ? prev.origin_country
                                                        : '',
                                                    origin_city: checked
                                                        ? prev.origin_city
                                                        : '',
                                                }));
                                            }}
                                        />
                                        <span className="space-y-0.5">
                                            <span className="block font-medium">
                                                Mahasiswa Internasional
                                            </span>
                                            <span className="text-base-content/65 block text-xs">
                                                Centang jika berasal dari luar
                                                Indonesia untuk mengisi negara
                                                dan kota asal secara manual.
                                            </span>
                                        </span>
                                    </label>
                                )}
                            </>
                        )}

                        {form.data.is_international ? (
                            <div className="grid gap-4 sm:grid-cols-2">
                                <label className="block space-y-1.5 text-sm font-medium">
                                    <span>Negara asal</span>
                                    <input
                                        required
                                        name="origin_country"
                                        className={control}
                                        maxLength={100}
                                        placeholder="Contoh: Malaysia"
                                        value={form.data.origin_country}
                                        onChange={(e) =>
                                            form.setData(
                                                'origin_country',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </label>
                                <label className="block space-y-1.5 text-sm font-medium">
                                    <span>Kota asal</span>
                                    <input
                                        required
                                        name="origin_city"
                                        className={control}
                                        maxLength={120}
                                        placeholder="Contoh: Kuala Lumpur"
                                        value={form.data.origin_city}
                                        onChange={(e) =>
                                            form.setData(
                                                'origin_city',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </label>
                            </div>
                        ) : cities.length === 0 ? (
                            <p
                                role="alert"
                                className="alert alert-warning py-2 text-sm"
                            >
                                Data provinsi dan kota/kabupaten belum tersedia
                                di sistem. Hubungi Admin Asrama agar
                                menyinkronkan data wilayah terlebih dahulu.
                            </p>
                        ) : (
                            <div className="grid gap-4 sm:grid-cols-2">
                                <label className="block space-y-1.5 text-sm font-medium">
                                    <span>Provinsi asal</span>
                                    <select
                                        className="select select-bordered w-full"
                                        value={provinceId}
                                        onChange={(e) => {
                                            setProvinceId(e.target.value);
                                            form.setData('city_id', '');
                                        }}
                                    >
                                        <option value="">Pilih provinsi</option>
                                        {provinceList.map((item) => (
                                            <option
                                                key={item.id}
                                                value={item.id}
                                            >
                                                {item.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>

                                <label className="block space-y-1.5 text-sm font-medium">
                                    <span>Kota atau kabupaten asal</span>
                                    <select
                                        className="select select-bordered w-full"
                                        value={form.data.city_id}
                                        disabled={!provinceId}
                                        onChange={(e) =>
                                            form.setData(
                                                'city_id',
                                                e.target.value,
                                            )
                                        }
                                    >
                                        <option value="">
                                            {provinceId
                                                ? 'Pilih kota atau kabupaten'
                                                : 'Pilih provinsi terlebih dahulu'}
                                        </option>
                                        {provinceCities.map((item) => (
                                            <option
                                                key={item.id}
                                                value={item.id}
                                            >
                                                {item.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                        )}

                        <label className="block space-y-1.5 text-sm font-medium">
                            <span>Alamat lengkap</span>
                            <textarea
                                className="textarea textarea-bordered w-full"
                                rows={3}
                                maxLength={500}
                                placeholder={
                                    form.data.is_international
                                        ? 'Alamat domisili di negara asal (jalan, distrik, kode pos)'
                                        : 'Nama jalan, nomor rumah, RT/RW, kelurahan/nagari, kecamatan'
                                }
                                value={form.data.alamat}
                                onChange={(e) =>
                                    form.setData('alamat', e.target.value)
                                }
                            />
                        </label>
                    </div>
                )}

                {step === 2 && (
                    <div className="bg-base-200/50 border-base-300 space-y-3 rounded-xl border p-4 text-sm">
                        <p className="text-base-content/60 text-xs font-semibold tracking-wider uppercase">
                            Ringkasan Data Pendaftaran Hunian
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                                <span className="text-base-content/60 block text-xs">
                                    Nama lengkap resmi
                                </span>
                                <p className="text-base font-semibold">
                                    {form.data.nama}
                                </p>
                            </div>
                            <div>
                                <span className="text-base-content/60 block text-xs">
                                    {isAsn
                                        ? 'NIP / Nomor identitas'
                                        : 'NIM & Angkatan'}
                                </span>
                                <p>
                                    {identity.nim_pending
                                        ? form.data.nim_nip.trim() ||
                                          'Belum diisi (dapat dilengkapi nanti)'
                                        : identity.nim_nip}
                                    {!isAsn &&
                                        ` · Angkatan ${profile?.angkatan || form.data.angkatan || '-'}`}
                                </p>
                            </div>
                            <div>
                                <span className="text-base-content/60 block text-xs">
                                    {isSso
                                        ? 'Email institusi (SSO)'
                                        : 'Email akun'}
                                </span>
                                <p className="break-all">{identity.email}</p>
                            </div>
                            <div>
                                <span className="text-base-content/60 block text-xs">
                                    Email pribadi
                                </span>
                                <p className="break-all">
                                    {form.data.email_pribadi}
                                </p>
                            </div>
                            <div>
                                <span className="text-base-content/60 block text-xs">
                                    {isInterOrPostgrad
                                        ? 'NIK / Nomor Passport & Telepon'
                                        : 'NIK & Telepon'}
                                </span>
                                <p>
                                    {isInterOrPostgrad ? '' : 'NIK '}
                                    {form.data.nik} · {form.data.no_hp}
                                </p>
                            </div>
                            {!isAsn && (
                                <div>
                                    <span className="text-base-content/60 block text-xs">
                                        No. HP / WA Orang Tua / Wali
                                    </span>
                                    <p>{form.data.no_hp_orang_tua || '-'}</p>
                                </div>
                            )}
                            <div>
                                <span className="text-base-content/60 block text-xs">
                                    Jenis kelamin &amp; Agama
                                </span>
                                <p>
                                    {form.data.gender === 'laki_laki'
                                        ? 'Laki-laki'
                                        : 'Perempuan'}{' '}
                                    · {displayAgama}
                                </p>
                            </div>
                            <div className="sm:col-span-2">
                                <span className="text-base-content/60 block text-xs">
                                    {isAsn
                                        ? 'Unit Kerja / Jalur Hunian'
                                        : form.data.is_external_campus
                                          ? 'Asal Kampus & Program Studi'
                                          : 'Fakultas, Departemen & Program Studi'}
                                </span>
                                <p>
                                    {isAsn
                                        ? `${form.data.unit_kerja || 'ASN / Dosen UNAND'} · Rusun ASN`
                                        : form.data.is_external_campus
                                          ? `${form.data.external_campus_name} · ${form.data.external_program_name} (Angkatan ${form.data.angkatan})`
                                          : `${program?.departemen?.faculty?.name} · ${program?.departemen?.name} · ${program?.name} (${program?.jenjang})`}
                                    {form.data.is_international
                                        ? ' · Mahasiswa Internasional'
                                        : ''}
                                </p>
                            </div>
                            <div className="sm:col-span-2">
                                <span className="text-base-content/60 block text-xs">
                                    {form.data.is_international
                                        ? 'Alamat & Negara asal'
                                        : 'Alamat asal'}
                                </span>
                                <p>
                                    {form.data.alamat}, {displayOrigin}
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {Object.entries(form.errors).map(([key, message]) => (
                    <p
                        role="alert"
                        className="alert alert-error py-2 text-sm"
                        key={key}
                    >
                        {message}
                    </p>
                ))}

                <div className="border-base-300 flex justify-between gap-3 border-t pt-4">
                    {step > 0 ? (
                        <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => setStep(step - 1)}
                        >
                            Kembali
                        </button>
                    ) : (
                        <Link href={registrationUrl} className="btn btn-ghost">
                            Kembali ke pendaftaran
                        </Link>
                    )}
                    {step < 2 ? (
                        <button
                            key="step-next"
                            type="button"
                            className="btn btn-primary"
                            disabled={
                                step === 0 ? !identityReady : !addressReady
                            }
                            onClick={(e) => {
                                e.preventDefault();
                                setStep(step + 1);
                            }}
                        >
                            Lanjut
                        </button>
                    ) : (
                        <button
                            key="step-submit"
                            type="submit"
                            className="btn btn-primary"
                            disabled={locked || form.processing}
                        >
                            {locked ? 'Data Dikunci' : 'Simpan dan lanjutkan'}
                        </button>
                    )}
                </div>
            </form>

            {confirmOpen && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="confirm-data-hunian-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                >
                    <div className="bg-base-100 border-base-300 w-full max-w-md space-y-4 rounded-2xl border p-5 shadow-xl">
                        <div className="space-y-1">
                            <h2
                                id="confirm-data-hunian-title"
                                className="text-lg font-bold"
                            >
                                Konfirmasi Simpan Data Hunian
                            </h2>
                            <p className="text-base-content/70 text-sm">
                                Pastikan seluruh data sudah benar karena akan
                                digunakan untuk kontrak dan dokumen resmi{' '}
                                {isAsn ? 'Rusun ASN' : 'asrama'}.
                            </p>
                        </div>
                        <dl className="bg-base-200/60 border-base-300 space-y-2 rounded-xl border p-3 text-sm">
                            <div>
                                <dt className="text-base-content/60 text-xs">
                                    Nama lengkap resmi
                                </dt>
                                <dd className="font-semibold">
                                    {form.data.nama}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-base-content/60 text-xs">
                                    Kategori penghuni
                                </dt>
                                <dd className="font-medium">
                                    {isAsn
                                        ? 'ASN / Dosen (Rusun ASN)'
                                        : form.data.is_international
                                          ? 'Mahasiswa internasional'
                                          : (categories[
                                                identity.category ?? ''
                                            ] ?? 'Mahasiswa')}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-base-content/60 text-xs">
                                    Email pribadi
                                </dt>
                                <dd className="break-all">
                                    {form.data.email_pribadi}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-base-content/60 text-xs">
                                    {isInterOrPostgrad
                                        ? 'NIK / Nomor Passport & Telepon'
                                        : 'NIK & Telepon'}
                                </dt>
                                <dd>
                                    {form.data.nik} · {form.data.no_hp}
                                </dd>
                            </div>
                            {!isAsn && (
                                <div>
                                    <dt className="text-base-content/60 text-xs">
                                        No. HP / WA Orang Tua / Wali
                                    </dt>
                                    <dd>{form.data.no_hp_orang_tua || '-'}</dd>
                                </div>
                            )}
                            <div>
                                <dt className="text-base-content/60 text-xs">
                                    {isAsn
                                        ? 'Unit kerja & Wilayah asal'
                                        : form.data.is_external_campus
                                          ? 'Asal kampus & Wilayah asal'
                                          : 'Program studi & Wilayah asal'}
                                </dt>
                                <dd>
                                    {isAsn
                                        ? `${form.data.unit_kerja || 'ASN / Dosen UNAND'} · ${displayOrigin}`
                                        : form.data.is_external_campus
                                          ? `${form.data.external_campus_name} · ${displayOrigin}`
                                          : `${program?.name} · ${displayOrigin}`}
                                </dd>
                            </div>
                        </dl>
                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                type="button"
                                className="btn btn-outline"
                                disabled={form.processing}
                                onClick={() => setConfirmOpen(false)}
                            >
                                Periksa kembali
                            </button>
                            <button
                                type="button"
                                className="btn btn-primary"
                                disabled={form.processing}
                                onClick={() =>
                                    form.post(saveUrl, {
                                        onError: () => setConfirmOpen(false),
                                        onFinish: () => setConfirmOpen(false),
                                    })
                                }
                            >
                                {form.processing
                                    ? 'Menyimpan...'
                                    : 'Ya, simpan data'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
