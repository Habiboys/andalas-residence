import { useState } from 'react';
import {
    AlertTriangle,
    ArrowLeft,
    BedDouble,
    Calendar,
    Check,
    Download,
    FileText,
    Home,
    Send,
    ShieldCheck,
    Upload,
    User,
    Users,
} from 'lucide-react';
import * as workflow from '@/actions/App/Http/Controllers/ResidenceWorkflowController';
import RoomCatalog, { type CatalogRoom } from '../../components/RoomCatalog';
import { type RoomInvitation } from '../../components/RoomInvitations';
import type {
    PaymentBankAccountItem,
    VirtualAccountItem,
} from '../../components/PaymentAccountsBox';
import {
    ALLOWED_UPLOAD_EXTENSIONS,
    CATEGORY_LABELS,
    friendlyDocumentLabel,
    MAX_UPLOAD_BYTES,
    StudentRegistrationCard,
    type Registration as WorkflowRegistration,
    type TemplateItem,
} from './RegistrationStatus';
import { Link, router, useForm } from '@inertiajs/react';
import { update as updateRoomInvitation } from '@/routes/andalas/room-invitations';
import {
    Button,
    Card,
    Modal,
    PageHeader,
    inputClass,
    selectClass,
} from '../../components/ui';
import { store } from '@/routes/andalas/registrations';
import { formatRupiah } from '../../lib/format';
type Room = CatalogRoom;
type Props = {
    housingProfileReady?: boolean;
    housingProfileUrl?: string;
    housingStatusUrl?: string;
    pending_room_placement?: {
        gedung_nama: string;
        gedung_kode?: string;
        kamar_nomor: string;
        catatan?: string | null;
    } | null;
    active_room_placement?: {
        gedung_nama: string;
        gedung_kode?: string;
        kamar_nomor: string;
    } | null;
    policy_open?: boolean;
    policy_category?: string;
    policy_closed_reason?: string | null;
    required_documents?: string[];
    agreement_clauses?: string[];
    policy_monthly_allowed?: boolean;
    policy_month_days?: number;
    policy_day_basis?: string;
    initialUser?: {
        angkatan?: number | string | null;
        is_kipk?: boolean;
        kipk_personal_payment?: boolean;
        can_use_sponsor?: boolean;
        status_huni?: string;
        student_stage?: string;
        inactive_reason?: string;
        client_profile_category?: string;
    };
    periode?: Array<{
        id: string;
        nama_periode: string;
        status: string;
        angkatan_maba?: number | string | null;
        tanggal_mulai?: string | null;
        tanggal_selesai?: string | null;
        registration_opened_at?: string | null;
        reservation_hours?: number;
    }>;
    is_upcoming_academic_year?: boolean;
    rooms?: Room[];
    rates?: Array<{
        gedung_id: string;
        tipe_kamar: string;
        unit: string;
        amount: string;
        student_amount?: string | null;
        room_amount?: string | null;
    }>;
    templates?: TemplateItem[];
    payment_accounts?: PaymentBankAccountItem[];
    virtual_accounts?: VirtualAccountItem[];
    room_invitations?: RoomInvitation[];
    continuation?: {
        eligible: boolean;
        from_period?: string | null;
        to_period?: string | null;
        current_room: {
            id: string;
            nomor_kamar: string;
            tipe_kamar: string;
            kapasitas: number;
            gedung_id: string;
            gedung_nama: string;
            lantai_nama: string;
            can_keep: boolean;
        };
    } | null;
    registration?: Array<
        Partial<WorkflowRegistration> & {
            id: string;
            status: string;
            can_invite?: boolean;
            tagihan_id?: string | null;
        }
    >;
};

function calculateStudentDailyTotal(days: number, dailyRate: number): number {
    const totalDays = Math.max(1, days);
    const effectiveDailyRate = dailyRate > 0 ? dailyRate : 75000;
    const fullMonths = Math.floor(totalDays / 30);
    const remDays = totalDays % 30;
    let total = fullMonths * 250000;
    if (remDays >= 1 && remDays <= 3) {
        total += remDays * effectiveDailyRate;
    } else if (remDays >= 4) {
        total += 250000;
    }
    return total;
}

function LinearStepper({
    activeStep,
    kipk,
    isAsn = false,
}: {
    activeStep: number;
    kipk: boolean;
    isAsn?: boolean;
}) {
    const labels = [
        'Rencana hunian',
        kipk ? 'Alokasi kamar' : isAsn ? 'Pilih unit' : 'Pilih kamar',
        'Upload berkas',
        kipk ? 'Pembiayaan KIP-K' : 'Pembayaran',
        'Check-in (Verifikasi)',
    ];

    return (
        <ol
            className="border-base-300 bg-base-100 grid grid-cols-1 gap-1.5 rounded-2xl border p-2.5 text-sm sm:grid-cols-2 sm:gap-2 sm:p-3 lg:grid-cols-5"
            aria-label="Tahapan pendaftaran"
        >
            {labels.map((label, index) => (
                <li
                    key={label}
                    aria-current={activeStep === index ? 'step' : undefined}
                    className={`flex items-center gap-2.5 rounded-xl px-3 py-2 transition-colors ${
                        activeStep === index
                            ? 'bg-primary/10 text-primary font-semibold'
                            : activeStep > index
                              ? 'bg-emerald-50 font-medium text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300'
                              : 'text-base-content/60'
                    }`}
                >
                    <span
                        className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            activeStep === index
                                ? 'bg-primary text-primary-content'
                                : activeStep > index
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-base-200 text-base-content/70'
                        }`}
                    >
                        {index + 1}
                    </span>
                    <span className="min-w-0 leading-tight">{label}</span>
                </li>
            ))}
        </ol>
    );
}
export default function Registration({
    housingProfileReady = true,
    housingProfileUrl,
    pending_room_placement = null,
    active_room_placement = null,
    policy_open = false,
    policy_category = 'local_non_kipk',
    policy_closed_reason = null,
    required_documents = [],
    agreement_clauses = [],
    policy_monthly_allowed = true,
    policy_day_basis = 'nights',
    initialUser,
    periode = [],
    is_upcoming_academic_year = false,
    rooms = [],
    rates = [],
    templates = [],
    payment_accounts = [],
    virtual_accounts = [],
    registration = [],
    room_invitations = [],
    continuation = null,
}: Props) {
    const periods = periode.filter(
        (p) => p.status === 'aktif' || Boolean(p.registration_opened_at),
    );
    const kipk = initialUser?.is_kipk === true;
    const isAsnInit =
        initialUser?.client_profile_category === 'asn' ||
        policy_category === 'asn';
    const canContinue = Boolean(continuation?.eligible);
    const [step, setStep] = useState(kipk ? 2 : 0);
    const [stepPreview, setStepPreview] = useState<number | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [clauseConsent, setClauseConsent] = useState<boolean[]>([]);
    const [alertModalErrors, setAlertModalErrors] = useState<string[]>([]);
    const [friendNim, setFriendNim] = useState('');
    const [friendError, setFriendError] = useState('');
    const effectiveRequiredDocs = required_documents.filter(
        (kind) => kind !== 'perjanjian',
    );
    const [selectedDocFiles, setSelectedDocFiles] = useState<
        Record<string, File>
    >({});
    const [docFileErrors, setDocFileErrors] = useState<Record<string, string>>(
        {},
    );
    const pending = registration.some(
        (r) =>
            !r.completed_at &&
            !['draft', 'rejected', 'cancelled'].includes(r.status),
    );
    const form = useForm({
        periode_id: periods[0]?.id ?? '',
        is_kipk: kipk,
        preferences: [
            {
                kamar_id:
                    canContinue && continuation?.current_room.can_keep
                        ? continuation.current_room.id
                        : '',
                notes: '',
            },
        ],
        rate_unit: isAsnInit ? 'month' : 'period',
        billing_basis: 'person',
        starts_at: '',
        ends_at: '',
        funding: 'personal',
        sponsor_name: '',
        notes: '',
        invitee_nims: [] as string[],
        decision_kind: 'full',
        decision_reason: '',
    });
    const selectedPeriod =
        periods.find((p) => p.id === form.data.periode_id) ?? periods[0];
    const isAsn =
        initialUser?.client_profile_category === 'asn' ||
        policy_category === 'asn';
    const isExternalCampus = Boolean(
        (initialUser as { is_external_campus?: boolean } | undefined)
            ?.is_external_campus,
    );
    const isInternationalOrPostgrad =
        !isAsn &&
        (policy_category === 'international' ||
            initialUser?.client_profile_category === 'international_student' ||
            initialUser?.client_profile_category ===
                'international_free_facility');
    const hasCohortComparison =
        initialUser?.angkatan != null &&
        selectedPeriod?.angkatan_maba != null;
    const isMaba =
        !isAsn &&
        !isExternalCampus &&
        !isInternationalOrPostgrad &&
        (hasCohortComparison
            ? Number(initialUser.angkatan) ===
              Number(selectedPeriod.angkatan_maba)
            : !canContinue &&
              initialUser?.student_stage === 'Mahasiswa binaan');
    const isSeniorMonthlyEligible =
        !isAsn &&
        initialUser?.angkatan != null &&
        selectedPeriod?.angkatan_maba != null &&
        Number(selectedPeriod.angkatan_maba) - Number(initialUser.angkatan) >=
            4;
    const canSelectSemester = isAsn || isInternationalOrPostgrad || !isMaba;
    const canSelectMonthly =
        isAsn ||
        isInternationalOrPostgrad ||
        isSeniorMonthlyEligible ||
        (policy_monthly_allowed && !isMaba);
    const canSelectDaily = true;
    const allowedUnits = [
        'year',
        ...(canSelectSemester ? ['semester'] : []),
        ...(canSelectMonthly ? ['month'] : []),
        ...(canSelectDaily ? ['day'] : []),
    ];
    const room = rooms.find((r) => r.id === form.data.preferences[0].kamar_id);
    const rateUnit =
        form.data.rate_unit === 'period' ? 'year' : form.data.rate_unit;
    const directRate =
        rates.find(
            (r) =>
                r.gedung_id === room?.lantai?.gedung_id &&
                r.tipe_kamar === room?.tipe_kamar &&
                r.unit === rateUnit,
        ) ??
        (rateUnit === 'day'
            ? rates.find(
                  (r) =>
                      r.gedung_id === room?.lantai?.gedung_id &&
                      r.tipe_kamar === 'umum' &&
                      r.unit === 'day',
              )
            : undefined);
    const fallbackSemesterRate =
        !directRate && rateUnit === 'semester'
            ? (() => {
                  const yearly = rates.find(
                      (r) =>
                          r.gedung_id === room?.lantai?.gedung_id &&
                          r.tipe_kamar === room?.tipe_kamar &&
                          r.unit === 'year',
                  );
                  if (!yearly) return undefined;
                  return {
                      ...yearly,
                      unit: 'semester',
                      amount: Math.round(Number(yearly.amount) / 2),
                      room_amount:
                          yearly.room_amount != null &&
                          Number(yearly.room_amount) > 0
                              ? Math.round(Number(yearly.room_amount) / 2)
                              : null,
                  };
              })()
            : undefined;
    const rate = directRate ?? fallbackSemesterRate;
    const price = Number(
        (form.data.billing_basis === 'room'
            ? rate?.room_amount
            : form.data.billing_basis === 'group'
              ? Number(rate?.room_amount ?? 0) > 0
                  ? rate?.room_amount
                  : Number(
                        rate?.amount ??
                            (form.data.rate_unit === 'period'
                                ? room?.tarif_per_periode
                                : 0) ??
                            0,
                    ) * Math.max(1, Number(room?.kapasitas ?? 1))
              : rateUnit === 'day' &&
                  initialUser?.client_profile_category !== 'non_student' &&
                  rate?.student_amount != null
                ? rate.student_amount
                : rate?.amount) ??
            (form.data.billing_basis === 'person' &&
            form.data.rate_unit === 'period'
                ? room?.tarif_per_periode
                : 0) ??
            0,
    );
    const pendingIncomingInvitations = room_invitations.filter(
        (item) => item.incoming && item.status === 'pending',
    );
    const days =
        form.data.starts_at && form.data.ends_at
            ? Math.max(
                  1,
                  Math.ceil(
                      (Date.parse(form.data.ends_at) -
                          Date.parse(form.data.starts_at)) /
                          86400000,
                  ),
              )
            : 1;
    const maxInvites = Math.max(
        0,
        (room?.available_places ?? room?.kapasitas ?? 1) - 1,
    );
    const addFriendNim = (raw: string): boolean => {
        const nim = raw.trim();
        if (!nim) {
            return true;
        }
        if (form.data.invitee_nims.includes(nim)) {
            setFriendError(`NIM ${nim} sudah ada dalam daftar teman.`);
            return false;
        }
        if (form.data.invitee_nims.length >= maxInvites) {
            setFriendError(
                `Maksimal ${maxInvites} teman untuk sisa tempat di kamar ini.`,
            );
            return false;
        }
        form.setData('invitee_nims', [...form.data.invitee_nims, nim]);
        setFriendNim('');
        setFriendError('');
        form.clearErrors();
        setAlertModalErrors([]);
        return true;
    };

    const clearAllValidationErrors = () => {
        form.clearErrors();
        setFriendError('');
        setAlertModalErrors([]);
    };

    const goToStep = (nextStep: number) => {
        clearAllValidationErrors();
        setStep(nextStep);
    };

    const handleSelectRateUnit = (nextUnit: string) => {
        clearAllValidationErrors();
        setFriendNim('');
        form.setData({
            ...form.data,
            rate_unit: nextUnit,
            billing_basis: 'person',
            starts_at: '',
            ends_at: '',
            invitee_nims: [],
            preferences: [
                {
                    kamar_id: '',
                    notes: '',
                },
            ],
        });
    };

    const handleSelectBillingBasis = (nextBasis: string) => {
        clearAllValidationErrors();
        setFriendNim('');
        form.setData({
            ...form.data,
            billing_basis: nextBasis,
            invitee_nims: [],
            preferences: [
                {
                    kamar_id: '',
                    notes: '',
                },
            ],
        });
    };

    const openAgreementPopup = () => {
        setClauseConsent(agreement_clauses.map(() => false));
        setConfirmOpen(true);
    };
    return (
        <div className="space-y-5">
            <PageHeader
                title={isAsn ? 'Pendaftaran Rusun ASN' : 'Pendaftaran Asrama'}
                subtitle={
                    isAsn
                        ? 'Pilih unit Rusun ASN, unggah berkas, selesaikan pembayaran, dan lakukan verifikasi saat check-in dalam satu alur.'
                        : 'Pilih kamar, unggah berkas, selesaikan pembayaran, dan lakukan verifikasi berkas saat check-in dalam satu alur.'
                }
            />
            {!pending_room_placement && !policy_open && (
                <div className="alert alert-warning block space-y-1 text-sm">
                    <p className="font-semibold">
                        Pendaftaran belum dibuka untuk kategori{' '}
                        {CATEGORY_LABELS[policy_category] ?? policy_category}.
                    </p>
                    <p>
                        {policy_closed_reason ??
                            'Pengelola perlu melengkapi kebijakan terlebih dahulu.'}
                    </p>
                    {policy_category === 'international' && (
                        <p className="text-xs opacity-90">
                            Catatan: Program studi jenjang S2/S3 dan mahasiswa
                            internasional mengikuti jalur Internasional / S2 /
                            S3. Hubungi pengelola jika pembukaan pendaftaran
                            jalur ini belum diaktifkan.
                        </p>
                    )}
                </div>
            )}
            {!pending_room_placement && policy_open && periods.length === 0 && (
                <p className="alert alert-warning">
                    Pendaftaran belum dibuka karena periode hunian aktif belum
                    tersedia. Hubungi pengelola.
                </p>
            )}
            <Card className="space-y-4 border-0 bg-transparent p-0 shadow-none sm:border sm:border-base-300 sm:bg-base-100 sm:p-5 sm:shadow-xs">
                {!pending &&
                    !pending_room_placement &&
                    !(initialUser?.status_huni === 'aktif' && !canContinue) && (
                        <p>
                            {canContinue && selectedPeriod
                                ? `Pendaftaran Lanjut Hunian Tahun Ajaran ${selectedPeriod.nama_periode}${is_upcoming_academic_year ? ' (Tahun Ajaran Baru)' : ''}. Anda tercatat sebagai calon Mahasiswa Hunian sehingga pilihan tarif Per Tahun dan Per 6 Bulan tersedia.`
                                : kipk
                                  ? 'Terdaftar sebagai pendaftar KIP-K. Sistem menempatkan kamar sesuai prioritas dan kapasitas.'
                                  : isAsn
                                    ? 'Penghuni ASN / Dosen. Pilih unit Rusun ASN yang tersedia sesuai kategori Anda.'
                                    : `${initialUser?.student_stage ? `${initialUser.student_stage}. ` : ''}Pilih kamar yang tersedia sesuai kategori Anda.`}
                        </p>
                    )}
                {initialUser?.inactive_reason === 'letter_issued' && (
                    <p>
                        Arsip surat tetap tersedia. Anda dapat mendaftar hunian
                        kembali dari akun ini.
                    </p>
                )}
                {(() => {
                    const currentReg = registration.find(
                        (r) =>
                            !r.completed_at &&
                            !['draft', 'rejected', 'cancelled'].includes(
                                r.status,
                            ),
                    );
                    const activeCheckedInReg =
                        !currentReg &&
                        !canContinue &&
                        initialUser?.status_huni === 'aktif'
                            ? registration.find(
                                  (r) =>
                                      Boolean(r.completed_at) &&
                                      !r.keys_returned_at &&
                                      !['rejected', 'cancelled'].includes(
                                          r.status,
                                      ),
                              )
                            : undefined;
                    const activeDisplayReg = currentReg ?? activeCheckedInReg;

                    if (activeDisplayReg) {
                        const waitingKipkAllocation =
                            !activeDisplayReg.completed_at &&
                            Boolean(activeDisplayReg.is_kipk) &&
                            activeDisplayReg.funding === 'personal' &&
                            !activeDisplayReg.tagihan_id;

                        const rawRequiredDocs =
                            activeDisplayReg.policy?.settings?.documents ?? [];
                        const requiredDocs = rawRequiredDocs.filter(
                            (kind) =>
                                !(
                                    kind === 'perjanjian' &&
                                    Boolean(
                                        activeDisplayReg.agreement_accepted_at,
                                    )
                                ),
                        );
                        const latestDocs = new Map<
                            string,
                            { version: number; status: string }
                        >();
                        for (const doc of activeDisplayReg.documents ?? []) {
                            const existing = latestDocs.get(doc.kind);
                            if (!existing || doc.version > existing.version) {
                                latestDocs.set(doc.kind, doc);
                            }
                        }
                        const requiresDocs =
                            activeDisplayReg.rate_unit !== 'day';
                        const allDocsUploaded =
                            !requiresDocs ||
                            requiredDocs.every((kind) => {
                                const doc = latestDocs.get(kind);
                                return doc && doc.status !== 'revision';
                            });
                        const hasRevisionDoc =
                            requiresDocs &&
                            requiredDocs.some(
                                (kind) =>
                                    latestDocs.get(kind)?.status === 'revision',
                            );
                        const hasPendingGroupInvites = Boolean(
                            activeDisplayReg.has_pending_group_invitations,
                        );
                        const paymentSubmittedOrSettled =
                            Boolean(activeDisplayReg.completed_at) ||
                            Boolean(activeDisplayReg.ready_at) ||
                            Boolean(
                                (
                                    activeDisplayReg.tagihan?.pembayaran ?? []
                                ).some(
                                    (p) =>
                                        p.status === 'menunggu_verifikasi' ||
                                        p.status === 'lunas',
                                ),
                            );
                        const computedActiveStep = activeDisplayReg.completed_at
                            ? 5
                            : waitingKipkAllocation
                              ? 1
                              : !allDocsUploaded ||
                                  hasRevisionDoc ||
                                  hasPendingGroupInvites
                                ? 2
                                : activeDisplayReg.is_kipk ||
                                    paymentSubmittedOrSettled
                                  ? 4
                                  : 3;

                        const showTopPendingSummary =
                            !activeDisplayReg.completed_at &&
                            !paymentSubmittedOrSettled &&
                            !activeDisplayReg.ready_at &&
                            !(activeDisplayReg.is_kipk && allDocsUploaded);

                        return (
                            <div className="space-y-5">
                                <LinearStepper
                                    activeStep={
                                        stepPreview ?? computedActiveStep
                                    }
                                    kipk={kipk}
                                    isAsn={isAsn}
                                />
                                {showTopPendingSummary && (
                                    <div className="border-base-300 bg-base-200/40 rounded-xl border p-3 text-sm sm:p-4">
                                        <p className="font-semibold">
                                            Pendaftaran sedang diproses
                                        </p>
                                        <p className="text-base-content/75 mt-1">
                                            {waitingKipkAllocation
                                                ? 'Menunggu alokasi kamar sesuai prioritas dan kapasitas.'
                                                : hasRevisionDoc
                                                  ? 'Petugas meminta revisi berkas. Unggah ulang dokumen yang diminta pada panel di bawah.'
                                                  : hasPendingGroupInvites
                                                    ? 'Tahap 3 (Per Grup): Menunggu seluruh teman kamar yang diundang menerima undangan sebelum tahap pembayaran dibuka.'
                                                    : stepPreview === 2 ||
                                                        !allDocsUploaded
                                                      ? 'Tahap 3: Unggah seluruh berkas wajib pada panel di bawah (otomatis disetujui setelah diunggah).'
                                                      : activeDisplayReg.payment_unlocked
                                                        ? activeDisplayReg.rate_unit ===
                                                          'day'
                                                            ? 'Tahap 4 (Sewa Harian): Kamar berhasil dipesan. Selesaikan pembayaran dan unggah bukti transfer sebelum H-1 masa sewa.'
                                                            : 'Tahap 4: Berkas otomatis disetujui. Silakan selesaikan pembayaran dan unggah bukti transfer.'
                                                        : 'Tahap pembiayaan sedang diproses sesuai ketentuan kategori Anda.'}
                                        </p>
                                    </div>
                                )}
                                <StudentRegistrationCard
                                    key={activeDisplayReg.id}
                                    registration={
                                        activeDisplayReg as WorkflowRegistration
                                    }
                                    templates={templates}
                                    paymentAccounts={payment_accounts}
                                    virtualAccounts={virtual_accounts}
                                    agreementClauses={agreement_clauses}
                                    embedded
                                    onStepPreviewChange={setStepPreview}
                                />
                            </div>
                        );
                    }

                    if (pending_room_placement) {
                        const roomUnitWord = isAsn ? 'Unit' : 'Kamar';
                        return (
                            <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 sm:p-5">
                                <div className="flex items-start gap-3">
                                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-700">
                                        <BedDouble className="size-5" />
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-base font-bold text-emerald-950">
                                            Anda sudah terdaftar &amp;
                                            ditempatkan di{' '}
                                            {pending_room_placement.gedung_nama}{' '}
                                            · {roomUnitWord}{' '}
                                            {pending_room_placement.kamar_nomor}
                                        </p>
                                        <p className="text-sm text-emerald-900/85">
                                            {isAsn
                                                ? 'Fasilitator Rusun ASN telah mencatat penempatan unit Anda. Anda tidak perlu memilih unit lagi — silakan lengkapi data diri Anda sekarang agar penempatan unit langsung aktif otomatis.'
                                                : 'Fasilitator asrama telah mencatat penempatan kamar Anda. Anda tidak perlu memilih kamar lagi — silakan lengkapi data diri Anda sekarang agar penempatan kamar langsung aktif otomatis.'}
                                        </p>
                                    </div>
                                </div>
                                <div>
                                    <Link
                                        href={
                                            housingProfileUrl ??
                                            '/mahasiswa/data-hunian'
                                        }
                                        className="btn btn-primary"
                                    >
                                        Lengkapi Data Diri Sekarang
                                    </Link>
                                </div>
                            </div>
                        );
                    }

                    if (initialUser?.status_huni === 'aktif' && !canContinue) {
                        const roomUnitWord = isAsn ? 'Unit' : 'Kamar';
                        if (!housingProfileReady && housingProfileUrl) {
                            return (
                                <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 sm:p-5">
                                    <div className="space-y-1">
                                        <p className="text-base font-bold text-emerald-950">
                                            Anda sudah ditempatkan di{' '}
                                            {active_room_placement
                                                ? `${active_room_placement.gedung_nama} · ${roomUnitWord} ${active_room_placement.kamar_nomor}`
                                                : isAsn
                                                  ? 'Rusun ASN'
                                                  : 'asrama'}
                                        </p>
                                        <p className="text-sm text-emerald-900/85">
                                            {isAsn
                                                ? 'Penempatan unit Anda sudah tercatat aktif. Silakan lengkapi data diri Anda terlebih dahulu agar data penghuni lengkap.'
                                                : 'Penempatan kamar Anda sudah tercatat aktif. Silakan lengkapi data diri Anda terlebih dahulu agar data penghuni lengkap.'}
                                        </p>
                                    </div>
                                    <div>
                                        <Link
                                            href={housingProfileUrl}
                                            className="btn btn-primary"
                                        >
                                            Lengkapi Data Diri Sekarang
                                        </Link>
                                    </div>
                                </div>
                            );
                        }

                        return (
                            <div className="space-y-2 rounded-xl border border-base-300 bg-base-200/40 p-4 text-sm">
                                <p className="font-semibold">
                                    Anda sudah terdaftar dan masih menghuni{' '}
                                    {active_room_placement
                                        ? `${active_room_placement.gedung_nama} · ${roomUnitWord} ${active_room_placement.kamar_nomor}`
                                        : isAsn
                                          ? 'Rusun ASN'
                                          : 'asrama'}
                                    .
                                </p>
                                <p className="text-base-content/75">
                                    Selesaikan check-out sebelum mendaftar lagi.
                                </p>
                            </div>
                        );
                    }

                    if (!housingProfileReady && housingProfileUrl) {
                        return (
                            <div className="space-y-3">
                                <p>
                                    {isAsn
                                        ? 'Lengkapi identitas, unit kerja, dan alamat sebelum memilih unit Rusun ASN.'
                                        : 'Lengkapi identitas, data akademik, dan alamat sebelum memilih hunian.'}
                                </p>
                                <Link
                                    href={housingProfileUrl}
                                    className="btn btn-primary"
                                >
                                    Lengkapi Data Hunian
                                </Link>
                            </div>
                        );
                    }

                    return null;
                })()}
                {!pending &&
                    !pending_room_placement &&
                    (initialUser?.status_huni !== 'aktif' || canContinue) &&
                    housingProfileReady && (
                        <form
                            className="space-y-4"
                            onSubmit={(e) => {
                                e.preventDefault();
                                if (step !== 2) return;
                                if (
                                    form.data.billing_basis === 'group' &&
                                    friendNim.trim() !== ''
                                ) {
                                    if (!addFriendNim(friendNim)) {
                                        return;
                                    }
                                }
                                openAgreementPopup();
                            }}
                        >
                            {Object.values(form.errors).length > 0 && (
                                <div
                                    role="alert"
                                    className="alert alert-error flex items-start gap-3 shadow-sm"
                                >
                                    <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                                    <div className="min-w-0 flex-1 space-y-1 text-sm">
                                        <p className="font-semibold">
                                            Periksa kembali data pendaftaran
                                            Anda:
                                        </p>
                                        <ul className="list-disc space-y-0.5 pl-4">
                                            {Object.values(form.errors).map(
                                                (err, i) => (
                                                    <li key={i}>{err}</li>
                                                ),
                                            )}
                                        </ul>
                                    </div>
                                    <button
                                        type="button"
                                        className="btn btn-xs btn-ghost"
                                        onClick={clearAllValidationErrors}
                                    >
                                        Tutup
                                    </button>
                                </div>
                            )}
                            {canContinue && continuation && (
                                <div className="border-primary/35 bg-primary/5 space-y-2 rounded-xl border p-4 text-sm">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-primary font-semibold">
                                            {isAsn
                                                ? `Lanjut Hunian Periode Baru (${continuation.to_period ?? 'Periode Baru'}) — Penghuni Rusun ASN`
                                                : `Lanjut Hunian Tahun Ajaran Baru (${continuation.to_period ?? 'Periode Baru'}) — Mahasiswa Hunian`}
                                        </p>
                                        <span className="badge badge-primary badge-sm">
                                            {is_upcoming_academic_year
                                                ? 'Pendaftaran Tahun Ajaran Baru'
                                                : 'Lanjut Hunian'}
                                        </span>
                                    </div>
                                    <p className="text-base-content/80 text-xs">
                                        Anda saat ini menempati{' '}
                                        <strong>
                                            {
                                                continuation.current_room
                                                    .gedung_nama
                                            }{' '}
                                            ·{' '}
                                            {
                                                continuation.current_room
                                                    .lantai_nama
                                            }{' '}
                                            · {isAsn ? 'Unit' : 'Kamar'}{' '}
                                            {
                                                continuation.current_room
                                                    .nomor_kamar
                                            }
                                        </strong>
                                        .{' '}
                                        {isAsn ? (
                                            <>
                                                Anda dapat melanjutkan masa huni
                                                di unit saat ini atau memilih
                                                unit Rusun ASN lain sesuai
                                                kebutuhan periode baru.
                                            </>
                                        ) : (
                                            <>
                                                Untuk tahun ajaran baru, status
                                                Anda berlanjut menjadi{' '}
                                                <strong>
                                                    Mahasiswa Hunian
                                                </strong>{' '}
                                                (pilihan tarif per tahun dan per
                                                6 bulan tersedia). Setelah Anda
                                                menyelesaikan check-out dari
                                                kamar lama, sistem otomatis
                                                mengaktifkan hunian Anda pada
                                                kamar yang dipilih untuk tahun
                                                ajaran baru.
                                            </>
                                        )}
                                    </p>
                                </div>
                            )}
                            <LinearStepper
                                activeStep={step}
                                kipk={kipk}
                                isAsn={isAsn}
                            />
                            {step === 0 &&
                                pendingIncomingInvitations.length > 0 && (
                                    <div className="border-primary/40 bg-primary/5 space-y-3 rounded-xl border p-4 text-sm">
                                        <p className="text-primary font-semibold">
                                            Undangan Teman Kamar Masuk (
                                            {pendingIncomingInvitations.length})
                                        </p>
                                        <div className="space-y-2.5">
                                            {pendingIncomingInvitations.map(
                                                (inv) => (
                                                    <div
                                                        key={inv.id}
                                                        className="border-base-300 bg-base-100 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                                                    >
                                                        <div className="space-y-0.5">
                                                            <p className="font-semibold">
                                                                Anda diundang
                                                                pada kamar{' '}
                                                                {
                                                                    inv.building_name
                                                                }{' '}
                                                                ·{' '}
                                                                {inv.floor_name}{' '}
                                                                · Kamar{' '}
                                                                {
                                                                    inv.room_number
                                                                }
                                                            </p>
                                                            <p className="text-base-content/70 text-xs">
                                                                Diundang oleh{' '}
                                                                <strong>
                                                                    {
                                                                        inv.sender_name
                                                                    }
                                                                </strong>
                                                                {inv.estimated_total !=
                                                                null
                                                                    ? ` · Estimasi tagihan Anda: ${formatRupiah(inv.estimated_total)}`
                                                                    : ''}
                                                            </p>
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                onClick={() =>
                                                                    router.put(
                                                                        updateRoomInvitation.url(
                                                                            inv.id,
                                                                        ),
                                                                        {
                                                                            accept: true,
                                                                        },
                                                                        {
                                                                            preserveScroll: true,
                                                                        },
                                                                    )
                                                                }
                                                            >
                                                                Terima Undangan
                                                                &amp; Lanjut ke
                                                                Tahap 3
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="secondary"
                                                                onClick={() =>
                                                                    router.put(
                                                                        updateRoomInvitation.url(
                                                                            inv.id,
                                                                        ),
                                                                        {
                                                                            accept: false,
                                                                        },
                                                                        {
                                                                            preserveScroll: true,
                                                                        },
                                                                    )
                                                                }
                                                            >
                                                                Tolak
                                                            </Button>
                                                        </div>
                                                    </div>
                                                ),
                                            )}
                                        </div>
                                    </div>
                                )}
                            {step === 0 && periods[0] && (
                                <div className="bg-primary/5 border-primary/20 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-sm">
                                    <span className="font-medium">
                                        Periode hunian ·{' '}
                                        <strong>
                                            {periods[0].nama_periode}
                                        </strong>
                                    </span>
                                    <span className="badge badge-primary badge-outline text-xs">
                                        Aktif
                                    </span>
                                </div>
                            )}
                            {!kipk && (
                                <>
                                    {step === 0 && (
                                        <div className="border-base-300 bg-base-100 space-y-5 rounded-xl border p-3 shadow-sm sm:p-5">
                                            <fieldset className="space-y-2.5">
                                                <legend className="text-sm font-semibold">
                                                    Satuan tarif
                                                </legend>
                                                <div
                                                    role="radiogroup"
                                                    aria-label="Satuan tarif"
                                                    className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
                                                >
                                                    {[
                                                        {
                                                            value: 'period',
                                                            title: 'Per tahun',
                                                            subtitle:
                                                                'Masa hunian 1 tahun akademik',
                                                            visible: true,
                                                        },
                                                        {
                                                            value: 'semester',
                                                            title: 'Per 6 bulan',
                                                            subtitle:
                                                                'Masa hunian 1 semester',
                                                            visible:
                                                                canSelectSemester,
                                                        },
                                                        {
                                                            value: 'month',
                                                            title: 'Per bulan',
                                                            subtitle:
                                                                'Masa hunian bulanan',
                                                            visible:
                                                                canSelectMonthly,
                                                        },
                                                        {
                                                            value: 'day',
                                                            title: 'Per hari',
                                                            subtitle:
                                                                'Pilih tanggal masuk & keluar',
                                                            visible:
                                                                canSelectDaily,
                                                        },
                                                    ]
                                                        .filter(
                                                            (opt) =>
                                                                opt.visible,
                                                        )
                                                        .map((opt) => {
                                                            const active =
                                                                form.data
                                                                    .rate_unit ===
                                                                opt.value;
                                                            return (
                                                                <button
                                                                    key={
                                                                        opt.value
                                                                    }
                                                                    type="button"
                                                                    role="radio"
                                                                    aria-checked={
                                                                        active
                                                                    }
                                                                    onClick={() =>
                                                                        handleSelectRateUnit(
                                                                            opt.value,
                                                                        )
                                                                    }
                                                                    className={`flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition ${
                                                                        active
                                                                            ? 'border-primary bg-primary/10 ring-primary/20 ring-2'
                                                                            : 'border-base-300 bg-base-100 hover:border-primary/50 hover:bg-base-200/40'
                                                                    }`}
                                                                >
                                                                    <div className="flex w-full items-center justify-between gap-2">
                                                                        <span className="flex items-center gap-1.5 text-sm font-semibold">
                                                                            <Calendar className="text-primary size-4 shrink-0" />
                                                                            {
                                                                                opt.title
                                                                            }
                                                                        </span>
                                                                        {active && (
                                                                            <span className="bg-primary text-primary-content flex size-5 items-center justify-center rounded-full">
                                                                                <Check className="size-3" />
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <span className="text-base-content/65 text-xs">
                                                                        {
                                                                            opt.subtitle
                                                                        }
                                                                    </span>
                                                                </button>
                                                            );
                                                        })}
                                                </div>
                                                {isMaba && (
                                                    <p className="text-base-content/65 text-xs">
                                                        Mahasiswa baru (binaan)
                                                        dapat memilih satuan
                                                        tarif Per tahun (1 tahun
                                                        akademik) atau Per hari.
                                                    </p>
                                                )}
                                            </fieldset>

                                            {['year', 'semester'].includes(
                                                rateUnit,
                                            ) &&
                                                !isAsn && (
                                                <fieldset className="border-base-200 space-y-2.5 border-t pt-4">
                                                    <legend className="text-sm font-semibold">
                                                        Dasar tarif
                                                    </legend>
                                                    <div
                                                        role="radiogroup"
                                                        aria-label="Dasar tarif"
                                                        className="grid gap-3 sm:grid-cols-3"
                                                    >
                                                        {[
                                                            {
                                                                value: 'person',
                                                                title: 'Per Penghuni',
                                                                subtitle:
                                                                    'Harga dibagi jumlah kapasitas kamar',
                                                                icon: User,
                                                            },
                                                            {
                                                                value: 'room',
                                                                title: 'Per Kamar',
                                                                subtitle:
                                                                    'Harga satu kamar',
                                                                icon: Home,
                                                            },
                                                            {
                                                                value: 'group',
                                                                title: 'Per Grup',
                                                                subtitle:
                                                                    'Bisa mengundang teman kamar yang diinginkan, harga satu kamar dibagi jumlah penghuni',
                                                                icon: Users,
                                                            },
                                                        ].map((opt) => {
                                                            const active =
                                                                form.data
                                                                    .billing_basis ===
                                                                opt.value;
                                                            const Icon =
                                                                opt.icon;
                                                            return (
                                                                <button
                                                                    key={
                                                                        opt.value
                                                                    }
                                                                    type="button"
                                                                    role="radio"
                                                                    aria-checked={
                                                                        active
                                                                    }
                                                                    onClick={() =>
                                                                        handleSelectBillingBasis(
                                                                            opt.value,
                                                                        )
                                                                    }
                                                                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition ${
                                                                        active
                                                                            ? 'border-primary bg-primary/10 ring-primary/20 ring-2'
                                                                            : 'border-base-300 bg-base-100 hover:border-primary/50 hover:bg-base-200/40'
                                                                    }`}
                                                                >
                                                                    <div className="flex w-full items-center justify-between gap-2">
                                                                        <span className="flex items-center gap-1.5 text-sm font-semibold">
                                                                            <Icon className="text-primary size-4 shrink-0" />
                                                                            {
                                                                                opt.title
                                                                            }
                                                                        </span>
                                                                        {active && (
                                                                            <span className="bg-primary text-primary-content flex size-5 items-center justify-center rounded-full">
                                                                                <Check className="size-3" />
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <span className="text-base-content/70 text-xs leading-relaxed">
                                                                        {
                                                                            opt.subtitle
                                                                        }
                                                                    </span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                    <p className="text-base-content/65 text-xs">
                                                        Sewa Per Kamar dan Per
                                                        Grup mengunci 1 kamar
                                                        kosong penuh.
                                                    </p>
                                                </fieldset>
                                            )}

                                            {form.data.rate_unit === 'day' && (
                                                <div className="border-base-200 grid gap-3 border-t pt-4 sm:grid-cols-2">
                                                    <label className="block space-y-1 text-sm font-medium">
                                                        <span>
                                                            Tanggal Masuk
                                                        </span>
                                                        <input
                                                            className={
                                                                inputClass
                                                            }
                                                            type="date"
                                                            required
                                                            value={
                                                                form.data
                                                                    .starts_at
                                                            }
                                                            onChange={(e) => {
                                                                clearAllValidationErrors();
                                                                form.setData(
                                                                    'starts_at',
                                                                    e.target
                                                                        .value,
                                                                );
                                                            }}
                                                        />
                                                    </label>
                                                    <label className="block space-y-1 text-sm font-medium">
                                                        <span>
                                                            Tanggal Keluar
                                                        </span>
                                                        <input
                                                            className={
                                                                inputClass
                                                            }
                                                            type="date"
                                                            required
                                                            value={
                                                                form.data
                                                                    .ends_at
                                                            }
                                                            onChange={(e) => {
                                                                clearAllValidationErrors();
                                                                form.setData(
                                                                    'ends_at',
                                                                    e.target
                                                                        .value,
                                                                );
                                                            }}
                                                        />
                                                    </label>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    {step === 1 && (
                                        <div className="space-y-4">
                                            {canContinue &&
                                                continuation?.current_room
                                                    .can_keep && (
                                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 text-sm dark:border-emerald-800 dark:bg-emerald-950/25">
                                                        <div>
                                                            <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                                                                {isAsn
                                                                    ? 'Tetap di Unit Saat Ini'
                                                                    : 'Tetap di Kamar Saat Ini'}
                                                            </p>
                                                            <p className="text-base-content/75 text-xs">
                                                                {
                                                                    continuation
                                                                        .current_room
                                                                        .gedung_nama
                                                                }{' '}
                                                                ·{' '}
                                                                {
                                                                    continuation
                                                                        .current_room
                                                                        .lantai_nama
                                                                }{' '}
                                                                ·{' '}
                                                                {isAsn
                                                                    ? 'Unit'
                                                                    : 'Kamar'}{' '}
                                                                {
                                                                    continuation
                                                                        .current_room
                                                                        .nomor_kamar
                                                                }{' '}
                                                                (otomatis lanjut
                                                                tanpa serah
                                                                kunci ulang) —
                                                                atau pilih{' '}
                                                                {isAsn
                                                                    ? 'unit lain di bawah jika ingin pindah unit.'
                                                                    : 'kamar lain di bawah jika ingin pindah gedung / tipe kamar.'}
                                                            </p>
                                                        </div>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            onClick={() => {
                                                                form.setData({
                                                                    ...form.data,
                                                                    preferences:
                                                                        [
                                                                            {
                                                                                kamar_id:
                                                                                    continuation
                                                                                        .current_room
                                                                                        .id,
                                                                                notes: isAsn
                                                                                    ? 'Lanjut di unit saat ini'
                                                                                    : 'Lanjut di kamar saat ini',
                                                                            },
                                                                        ],
                                                                });
                                                                goToStep(2);
                                                            }}
                                                        >
                                                            {isAsn
                                                                ? 'Lanjut di Unit Ini →'
                                                                : 'Lanjut di Kamar Ini →'}
                                                        </Button>
                                                    </div>
                                                )}
                                            <RoomCatalog
                                                rooms={rooms}
                                                rates={rates}
                                                selected={
                                                    form.data.preferences[0]
                                                        .kamar_id
                                                }
                                                onSelect={(id) => {
                                                    const nextRoom = rooms.find(
                                                        (item) =>
                                                            item.id === id,
                                                    );
                                                    const nextMax = Math.max(
                                                        0,
                                                        (nextRoom?.available_places ??
                                                            nextRoom?.kapasitas ??
                                                            1) - 1,
                                                    );
                                                    clearAllValidationErrors();
                                                    form.setData({
                                                        ...form.data,
                                                        preferences: [
                                                            {
                                                                kamar_id: id,
                                                                notes: '',
                                                            },
                                                        ],
                                                        invitee_nims:
                                                            form.data
                                                                .billing_basis ===
                                                            'group'
                                                                ? form.data.invitee_nims.slice(
                                                                      0,
                                                                      nextMax,
                                                                  )
                                                                : [],
                                                    });
                                                }}
                                                onReview={() => goToStep(2)}
                                                unit={rateUnit}
                                                basis={form.data.billing_basis}
                                                allowedUnits={allowedUnits}
                                                isStudent={
                                                    !isAsn &&
                                                    initialUser?.client_profile_category !==
                                                        'non_student'
                                                }
                                            />
                                        </div>
                                    )}
                                    {step === 2 && (
                                        <div className="grid gap-4 lg:grid-cols-3">
                                            <div className="border-base-300 bg-base-100 space-y-4 rounded-2xl border p-3.5 shadow-sm sm:p-5 lg:col-span-2">
                                                <div className="flex flex-wrap items-start justify-between gap-3">
                                                    <div>
                                                        <span className="badge badge-primary badge-outline mb-2 text-xs font-semibold capitalize">
                                                            {room?.tipe_kamar ??
                                                                (isAsn
                                                                    ? 'Unit'
                                                                    : 'Kamar')}
                                                        </span>
                                                        <h2 className="text-xl font-bold">
                                                            {
                                                                room?.lantai
                                                                    ?.gedung
                                                                    ?.nama_gedung
                                                            }{' '}
                                                            ·{' '}
                                                            {isAsn
                                                                ? 'Unit'
                                                                : 'Kamar'}{' '}
                                                            {room?.nomor_kamar}
                                                        </h2>
                                                        <p className="text-base-content/70 text-sm">
                                                            {room?.lantai
                                                                ?.nama_lantai ??
                                                                `Lantai ${room?.lantai?.nomor_lantai ?? '—'}`}{' '}
                                                            · Kapasitas{' '}
                                                            {room?.kapasitas ??
                                                                '—'}{' '}
                                                            {isAsn ||
                                                            room?.capacity_unit ===
                                                                'keluarga'
                                                                ? 'keluarga'
                                                                : 'orang'}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="bg-base-200/50 grid gap-3 rounded-xl p-3.5 text-sm sm:grid-cols-2">
                                                    <div>
                                                        <span className="text-base-content/60 block text-xs">
                                                            {isAsn
                                                                ? 'Satuan tarif'
                                                                : 'Skema & dasar tarif'}
                                                        </span>
                                                        <strong>
                                                            {form.data
                                                                .rate_unit ===
                                                            'day'
                                                                ? 'Per hari'
                                                                : form.data
                                                                        .rate_unit ===
                                                                    'month'
                                                                  ? 'Per bulan'
                                                                  : form.data
                                                                          .rate_unit ===
                                                                      'semester'
                                                                    ? 'Per 6 bulan'
                                                                    : 'Per tahun'}{' '}
                                                            ·{' '}
                                                            {isAsn
                                                                ? '1 Keluarga'
                                                                : form.data
                                                                        .billing_basis ===
                                                                    'room'
                                                                  ? 'Per Kamar'
                                                                  : form.data
                                                                          .billing_basis ===
                                                                      'group'
                                                                    ? 'Per Grup'
                                                                    : 'Per Penghuni'}
                                                        </strong>
                                                    </div>
                                                    <div>
                                                        <span className="text-base-content/60 block text-xs">
                                                            Periode / tanggal
                                                        </span>
                                                        <strong>
                                                            {form.data
                                                                .starts_at &&
                                                            form.data.ends_at
                                                                ? `${form.data.starts_at} s/d ${form.data.ends_at}`
                                                                : (periods[0]
                                                                      ?.nama_periode ??
                                                                  'Periode aktif')}
                                                        </strong>
                                                    </div>
                                                </div>
                                                {room?.facilities && (
                                                    <p className="text-base-content/75 text-sm">
                                                        <strong className="font-medium">
                                                            Fasilitas:
                                                        </strong>{' '}
                                                        {room.facilities}
                                                    </p>
                                                )}
                                                <p className="text-base-content/70 text-xs">
                                                    {form.data.rate_unit ===
                                                    'day'
                                                        ? `Alokasi ${isAsn ? 'unit' : 'kamar'} sewa harian dipertahankan hingga batas waktu pembayaran (H-1 masa sewa). Pemeriksaan bukti bayar dilakukan petugas gedung saat check-in.`
                                                        : `Alokasi ${isAsn ? 'unit' : 'kamar'} dipertahankan selama proses administrasi berjalan. Status hunian aktif tercatat setelah pembayaran diunggah, dan verifikasi berkas asli dilakukan saat check-in.`}
                                                </p>
                                                {form.data.billing_basis ===
                                                    'group' && (
                                                    <div className="border-base-300 bg-base-200/30 space-y-3 rounded-xl border p-4">
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <div>
                                                                <h3 className="text-sm font-semibold">
                                                                    Undang Teman
                                                                    Sekamar
                                                                    (Wajib untuk
                                                                    Per Grup)
                                                                </h3>
                                                                <p className="text-base-content/70 text-xs">
                                                                    {maxInvites >
                                                                    0
                                                                        ? 'Masukkan NIM calon teman kamar yang ingin diajukan, Teman kamar harus sudah membuat akun Andalas Residence terlebih dahulu'
                                                                        : 'Kamar ini hanya menyisakan 1 tempat untuk Anda.'}
                                                                </p>
                                                                <p className="text-base-content/60 mt-1 text-xs">
                                                                    Syarat: satu
                                                                    jenis
                                                                    kelamin,
                                                                    bukan
                                                                    mahasiswa
                                                                    KIP-K,
                                                                    jenjang sama
                                                                    (S1/S2/S3),
                                                                    dan belum
                                                                    memilih
                                                                    kamar. Semua
                                                                    teman yang
                                                                    diundang
                                                                    wajib
                                                                    menerima
                                                                    undangan
                                                                    sebelum
                                                                    lanjut ke
                                                                    tahap
                                                                    pembayaran.
                                                                </p>
                                                            </div>
                                                            {maxInvites > 0 && (
                                                                <span className="badge badge-outline text-xs">
                                                                    {
                                                                        form
                                                                            .data
                                                                            .invitee_nims
                                                                            .length
                                                                    }{' '}
                                                                    /{' '}
                                                                    {maxInvites}{' '}
                                                                    teman
                                                                </span>
                                                            )}
                                                        </div>
                                                        {maxInvites > 0 && (
                                                            <div className="flex flex-col gap-2 sm:flex-row">
                                                                <input
                                                                    type="text"
                                                                    className={
                                                                        inputClass
                                                                    }
                                                                    maxLength={
                                                                        50
                                                                    }
                                                                    value={
                                                                        friendNim
                                                                    }
                                                                    onChange={(
                                                                        e,
                                                                    ) => {
                                                                        setFriendNim(
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        );
                                                                        if (
                                                                            friendError
                                                                        ) {
                                                                            setFriendError(
                                                                                '',
                                                                            );
                                                                        }
                                                                    }}
                                                                    onKeyDown={(
                                                                        e,
                                                                    ) => {
                                                                        if (
                                                                            e.key ===
                                                                            'Enter'
                                                                        ) {
                                                                            e.preventDefault();
                                                                            addFriendNim(
                                                                                friendNim,
                                                                            );
                                                                        }
                                                                    }}
                                                                    placeholder="Masukkan NIM calon teman kamar"
                                                                />
                                                                <Button
                                                                    type="button"
                                                                    variant="secondary"
                                                                    onClick={() =>
                                                                        addFriendNim(
                                                                            friendNim,
                                                                        )
                                                                    }
                                                                >
                                                                    Tambah teman
                                                                </Button>
                                                            </div>
                                                        )}
                                                        {friendError && (
                                                            <p
                                                                role="alert"
                                                                className="text-error text-xs"
                                                            >
                                                                {friendError}
                                                            </p>
                                                        )}
                                                        {form.data.invitee_nims
                                                            .length > 0 && (
                                                            <div className="flex flex-wrap gap-2">
                                                                {form.data.invitee_nims.map(
                                                                    (nim) => (
                                                                        <span
                                                                            key={
                                                                                nim
                                                                            }
                                                                            className="border-base-300 bg-base-100 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium"
                                                                        >
                                                                            <span>
                                                                                {
                                                                                    nim
                                                                                }
                                                                            </span>
                                                                            <button
                                                                                type="button"
                                                                                aria-label={`Hapus teman ${nim}`}
                                                                                className="text-base-content/60 hover:text-error"
                                                                                onClick={() => {
                                                                                    clearAllValidationErrors();
                                                                                    form.setData(
                                                                                        'invitee_nims',
                                                                                        form.data.invitee_nims.filter(
                                                                                            (
                                                                                                item,
                                                                                            ) =>
                                                                                                item !==
                                                                                                nim,
                                                                                        ),
                                                                                    );
                                                                                }}
                                                                            >
                                                                                ×
                                                                            </button>
                                                                        </span>
                                                                    ),
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="border-base-300 bg-base-200/40 flex flex-col justify-between space-y-4 rounded-2xl border p-5 shadow-sm">
                                                <div className="space-y-3">
                                                    <h3 className="text-sm font-bold tracking-wide uppercase">
                                                        Rincian Biaya
                                                    </h3>
                                                    <div className="space-y-2 text-sm">
                                                        <div className="flex justify-between gap-2">
                                                            <span className="text-base-content/70">
                                                                Tarif satuan
                                                            </span>
                                                            <span className="font-medium">
                                                                {formatRupiah(
                                                                    price,
                                                                )}
                                                            </span>
                                                        </div>
                                                        <div className="flex justify-between gap-2">
                                                            <span className="text-base-content/70">
                                                                Durasi
                                                            </span>
                                                            <span className="font-medium">
                                                                {form.data
                                                                    .rate_unit ===
                                                                'day'
                                                                    ? `${days + (policy_day_basis === 'inclusive_days' ? 1 : 0)} hari`
                                                                    : form.data
                                                                            .rate_unit ===
                                                                        'month'
                                                                      ? '1 bulan'
                                                                      : form
                                                                              .data
                                                                              .rate_unit ===
                                                                          'semester'
                                                                        ? '6 bulan (1 semester)'
                                                                        : '1 tahun'}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    {(() => {
                                                        const roomPhoto =
                                                            room?.foto ??
                                                            (
                                                                room as Room & {
                                                                    photos?:
                                                                        | string[]
                                                                        | null;
                                                                }
                                                            )?.photos?.[0] ??
                                                            room?.lantai?.gedung
                                                                ?.foto ??
                                                            null;

                                                        return (
                                                            <div className="border-base-300 bg-base-100 relative aspect-[16/10] w-full overflow-hidden rounded-xl border">
                                                                {roomPhoto ? (
                                                                    <img
                                                                        src={`/storage/${roomPhoto}`}
                                                                        alt={`Foto Kamar ${room?.nomor_kamar ?? ''}`}
                                                                        className="h-full w-full object-cover"
                                                                        loading="lazy"
                                                                    />
                                                                ) : (
                                                                    <div className="text-base-content/35 flex h-full flex-col items-center justify-center gap-1 text-xs">
                                                                        <BedDouble
                                                                            className="size-8"
                                                                            aria-hidden="true"
                                                                        />
                                                                        <span>
                                                                            {isAsn
                                                                                ? 'Foto unit belum tersedia'
                                                                                : 'Foto kamar belum tersedia'}
                                                                        </span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                                <div className="border-base-300 border-t pt-3">
                                                    <span className="text-base-content/70 block text-xs">
                                                        Perkiraan biaya hunian
                                                    </span>
                                                    {(() => {
                                                        const effectiveDays =
                                                            days +
                                                            (policy_day_basis ===
                                                            'inclusive_days'
                                                                ? 1
                                                                : 0);
                                                        const groupSize =
                                                            Math.max(
                                                                1,
                                                                1 +
                                                                    form.data
                                                                        .invitee_nims
                                                                        .length,
                                                            );
                                                        const estimatedTotal =
                                                            form.data
                                                                .rate_unit ===
                                                            'day'
                                                                ? initialUser?.client_profile_category !==
                                                                  'non_student'
                                                                    ? calculateStudentDailyTotal(
                                                                          effectiveDays,
                                                                          price,
                                                                      )
                                                                    : price *
                                                                      effectiveDays
                                                                : form.data
                                                                        .rate_unit ===
                                                                    'month'
                                                                  ? price
                                                                  : form.data
                                                                          .billing_basis ===
                                                                      'group'
                                                                    ? Math.ceil(
                                                                          price /
                                                                              groupSize,
                                                                      )
                                                                    : price;
                                                        return (
                                                            <>
                                                                <p className="text-primary mt-0.5 text-2xl font-bold">
                                                                    {formatRupiah(
                                                                        estimatedTotal,
                                                                    )}
                                                                </p>
                                                                <span className="text-base-content/60 text-xs">
                                                                    {form.data
                                                                        .rate_unit ===
                                                                    'day'
                                                                        ? `untuk ${effectiveDays} hari (1–3 hari × ${formatRupiah(price > 0 ? price : 75000)}, 4–30 hari Rp250.000)`
                                                                        : form
                                                                                .data
                                                                                .rate_unit ===
                                                                            'month'
                                                                          ? 'per bulan'
                                                                          : form
                                                                                  .data
                                                                                  .billing_basis ===
                                                                              'group'
                                                                            ? `estimasi per penghuni (${formatRupiah(price)} ÷ ${groupSize} orang)`
                                                                            : form
                                                                                    .data
                                                                                    .rate_unit ===
                                                                                'semester'
                                                                              ? 'per 6 bulan'
                                                                              : 'per tahun'}
                                                                </span>
                                                            </>
                                                        );
                                                    })()}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                            {kipk && (
                                <div className="border-primary/25 bg-primary/5 space-y-1.5 rounded-xl border p-4 text-sm">
                                    <p className="font-semibold">
                                        Penempatan &amp; Masa Hunian KIP-K
                                        Diatur Otomatis
                                    </p>
                                    <p className="text-base-content/75">
                                        Mahasiswa penerima KIP-K tidak perlu
                                        memilih tarif, masa hunian, maupun kamar
                                        karena gedung asrama dan masa hunian
                                        tahunan telah ditetapkan oleh pengelola.
                                        {effectiveRequiredDocs.length > 0
                                            ? ' Silakan unggah berkas wajib di bawah lalu setujui pernyataan persetujuan saat mengajukan pendaftaran.'
                                            : ' Silakan tekan tombol Ajukan pendaftaran di bawah lalu setujui seluruh butir pernyataan persetujuan.'}
                                    </p>
                                </div>
                            )}
                            {step === 2 && (
                                <div className="space-y-4">
                                    {form.data.rate_unit === 'day' ? (
                                        <div className="border-base-300 bg-base-100 space-y-2 rounded-2xl border p-5 text-sm shadow-sm">
                                            <h3 className="text-base font-semibold">
                                                Ketentuan Sewa Per Hari
                                            </h3>
                                            <p className="text-base-content/75">
                                                Kategori sewa per hari tidak
                                                memerlukan unggah berkas
                                                pendaftaran karena bukan
                                                penghuni tetap. Setelah
                                                menyetujui pernyataan
                                                persetujuan dan mengajukan
                                                pendaftaran, Anda langsung
                                                melanjutkan ke tahap pembayaran
                                                dengan batas waktu penyelesaian
                                                pembayaran H-1 sebelum mulai
                                                masa sewa.
                                            </p>
                                        </div>
                                    ) : (
                                        <>
                                            {agreement_clauses.length > 0 && (
                                                <div className="border-primary/25 bg-primary/5 flex items-start gap-3 rounded-2xl border p-4 text-sm">
                                                    <ShieldCheck className="text-primary mt-0.5 size-5 shrink-0" />
                                                    <div className="space-y-1">
                                                        <p className="font-semibold">
                                                            Pernyataan
                                                            Persetujuan Penghuni
                                                            ({agreement_clauses.length}{' '}
                                                            Butir)
                                                        </p>
                                                        <p className="text-base-content/75 text-xs">
                                                            Surat perjanjian
                                                            penghuni{' '}
                                                            {isAsn
                                                                ? 'Rusun ASN'
                                                                : 'asrama'}{' '}
                                                            tidak perlu diunggah
                                                            sebagai berkas PDF.
                                                            Popup pernyataan
                                                            persetujuan akan
                                                            muncul saat Anda
                                                            menekan{' '}
                                                            <strong>
                                                                Ajukan
                                                                pendaftaran
                                                            </strong>
                                                            .
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                            {effectiveRequiredDocs.length >
                                                0 && (
                                                <div className="border-base-300 bg-base-100 space-y-3 rounded-2xl border p-5 shadow-sm">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex items-center gap-2">
                                                            <FileText className="text-primary size-5" />
                                                            <h3 className="text-base font-semibold">
                                                                Unggah Berkas
                                                                Wajib
                                                                Pendaftaran
                                                            </h3>
                                                        </div>
                                                        <span className="text-base-content/65 text-xs">
                                                            PDF, JPG, JPEG, atau
                                                            PNG (maks. 5 MB)
                                                        </span>
                                                    </div>
                                                    <div className="space-y-3">
                                                        {effectiveRequiredDocs.map(
                                                            (kind) => {
                                                                const tpl =
                                                                    templates.find(
                                                                        (t) =>
                                                                            t.category ===
                                                                                policy_category &&
                                                                            t.kind ===
                                                                                kind,
                                                                    );
                                                                const picked =
                                                                    selectedDocFiles[
                                                                        kind
                                                                    ];
                                                                return (
                                                                    <div
                                                                        key={
                                                                            kind
                                                                        }
                                                                        className="border-base-300 bg-base-200/30 space-y-2 rounded-xl border p-3.5"
                                                                    >
                                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                                            <span className="text-sm font-medium">
                                                                                {friendlyDocumentLabel(
                                                                                    kind,
                                                                                )}
                                                                            </span>
                                                                            {tpl && (
                                                                                <a
                                                                                    href={workflow.downloadTemplate.url(
                                                                                        [
                                                                                            policy_category,
                                                                                            kind,
                                                                                        ],
                                                                                    )}
                                                                                    className="btn btn-outline btn-xs gap-1"
                                                                                >
                                                                                    <Download className="size-3.5" />
                                                                                    Unduh
                                                                                    Template
                                                                                </a>
                                                                            )}
                                                                        </div>
                                                                        <input
                                                                            type="file"
                                                                            accept=".pdf,.jpg,.jpeg,.png"
                                                                            aria-label={`Unggah ${friendlyDocumentLabel(kind)}`}
                                                                            className="file-input file-input-bordered file-input-sm w-full"
                                                                            onChange={(
                                                                                e,
                                                                            ) => {
                                                                                const file =
                                                                                    e
                                                                                        .target
                                                                                        .files?.[0];
                                                                                if (
                                                                                    !file
                                                                                ) {
                                                                                    setSelectedDocFiles(
                                                                                        (
                                                                                            prev,
                                                                                        ) => {
                                                                                            const next =
                                                                                                {
                                                                                                    ...prev,
                                                                                                };
                                                                                            delete next[
                                                                                                kind
                                                                                            ];
                                                                                            return next;
                                                                                        },
                                                                                    );
                                                                                    setDocFileErrors(
                                                                                        (
                                                                                            prev,
                                                                                        ) => {
                                                                                            const next =
                                                                                                {
                                                                                                    ...prev,
                                                                                                };
                                                                                            delete next[
                                                                                                kind
                                                                                            ];
                                                                                            return next;
                                                                                        },
                                                                                    );
                                                                                    return;
                                                                                }
                                                                                const ext =
                                                                                    file.name
                                                                                        .split(
                                                                                            '.',
                                                                                        )
                                                                                        .pop()
                                                                                        ?.toLowerCase() ??
                                                                                    '';
                                                                                if (
                                                                                    !ALLOWED_UPLOAD_EXTENSIONS.has(
                                                                                        ext,
                                                                                    )
                                                                                ) {
                                                                                    setDocFileErrors(
                                                                                        (
                                                                                            prev,
                                                                                        ) => ({
                                                                                            ...prev,
                                                                                            [kind]: 'Format harus PDF, JPG, JPEG, atau PNG.',
                                                                                        }),
                                                                                    );
                                                                                    return;
                                                                                }
                                                                                if (
                                                                                    file.size >
                                                                                    MAX_UPLOAD_BYTES
                                                                                ) {
                                                                                    setDocFileErrors(
                                                                                        (
                                                                                            prev,
                                                                                        ) => ({
                                                                                            ...prev,
                                                                                            [kind]: 'Ukuran file maksimal 5 MB.',
                                                                                        }),
                                                                                    );
                                                                                    return;
                                                                                }
                                                                                setDocFileErrors(
                                                                                    (
                                                                                        prev,
                                                                                    ) => {
                                                                                        const next =
                                                                                            {
                                                                                                ...prev,
                                                                                            };
                                                                                        delete next[
                                                                                            kind
                                                                                        ];
                                                                                        return next;
                                                                                    },
                                                                                );
                                                                                setSelectedDocFiles(
                                                                                    (
                                                                                        prev,
                                                                                    ) => ({
                                                                                        ...prev,
                                                                                        [kind]: file,
                                                                                    }),
                                                                                );
                                                                            }}
                                                                        />
                                                                        {picked &&
                                                                            !docFileErrors[
                                                                                kind
                                                                            ] && (
                                                                                <p className="text-primary flex items-center gap-1.5 text-xs">
                                                                                    <Upload className="size-3.5" />
                                                                                    Siap
                                                                                    dikirim:{' '}
                                                                                    {
                                                                                        picked.name
                                                                                    }
                                                                                </p>
                                                                            )}
                                                                        {docFileErrors[
                                                                            kind
                                                                        ] && (
                                                                            <p className="text-error text-xs">
                                                                                {
                                                                                    docFileErrors[
                                                                                        kind
                                                                                    ]
                                                                                }
                                                                            </p>
                                                                        )}
                                                                    </div>
                                                                );
                                                            },
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}

                                    {!kipk &&
                                        form.data.funding === 'personal' &&
                                        form.data.rate_unit === 'month' &&
                                        canSelectMonthly && (
                                            <div className="border-base-300 bg-base-100 space-y-3 rounded-2xl border p-5 shadow-sm">
                                                <h3 className="text-base font-semibold">
                                                    Jenis Pembayaran
                                                </h3>
                                                <label className="block space-y-1 text-sm">
                                                    <span>
                                                        Pilihan periode
                                                        pembayaran
                                                    </span>
                                                    <select
                                                        className={selectClass}
                                                        value={
                                                            form.data
                                                                .decision_kind
                                                        }
                                                        onChange={(e) =>
                                                            form.setData(
                                                                'decision_kind',
                                                                e.target.value,
                                                            )
                                                        }
                                                    >
                                                        <option value="full">
                                                            Bayar penuh sesuai
                                                            tagihan
                                                        </option>
                                                        <option value="monthly">
                                                            Pembayaran bulanan
                                                        </option>
                                                    </select>
                                                </label>
                                                {form.data.decision_kind ===
                                                    'monthly' && (
                                                    <label className="block space-y-1 text-sm">
                                                        <span>
                                                            Catatan permohonan
                                                            bulanan
                                                        </span>
                                                        <textarea
                                                            className="textarea textarea-bordered w-full"
                                                            rows={2}
                                                            placeholder="Jelaskan keperluan pembayaran bulanan..."
                                                            value={
                                                                form.data
                                                                    .decision_reason
                                                            }
                                                            onChange={(e) =>
                                                                form.setData(
                                                                    'decision_reason',
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            required
                                                        />
                                                    </label>
                                                )}
                                            </div>
                                        )}
                                </div>
                            )}
                            <div className="border-base-300 flex flex-wrap justify-between gap-3 border-t pt-4">
                                {!kipk && step > 0 && (
                                    <button
                                        type="button"
                                        className="btn btn-outline"
                                        onClick={() => goToStep(step - 1)}
                                    >
                                        Kembali
                                    </button>
                                )}
                                {step < 2 ? (
                                    <button
                                        key="step-next"
                                        type="button"
                                        className="btn btn-primary ml-auto"
                                        disabled={
                                            !policy_open ||
                                            !form.data.periode_id ||
                                            (!kipk &&
                                                (step === 1
                                                    ? !room || price <= 0
                                                    : form.data.rate_unit ===
                                                          'day' &&
                                                      (!form.data.starts_at ||
                                                          !form.data.ends_at ||
                                                          form.data.ends_at <
                                                              form.data
                                                                  .starts_at)))
                                        }
                                        onClick={(e) => {
                                            e.preventDefault();
                                            goToStep(step + 1);
                                        }}
                                    >
                                        {step === 0
                                            ? kipk
                                                ? 'Lanjut ke alokasi kamar'
                                                : isAsn
                                                  ? 'Lanjut ke pilihan unit'
                                                  : 'Lanjut ke pilihan kamar'
                                            : effectiveRequiredDocs.length > 0
                                              ? 'Lanjut ke upload berkas'
                                              : 'Lanjut ke konfirmasi & persetujuan'}
                                    </button>
                                ) : (
                                    <button
                                        key="step-submit"
                                        type="submit"
                                        className="btn btn-primary"
                                        disabled={
                                            form.processing ||
                                            !policy_open ||
                                            !form.data.periode_id ||
                                            (!kipk && (!room || price <= 0)) ||
                                            (!kipk &&
                                                form.data.billing_basis ===
                                                    'group' &&
                                                form.data.invitee_nims
                                                    .length === 0 &&
                                                friendNim.trim() === '') ||
                                            (form.data.rate_unit !== 'day' &&
                                                effectiveRequiredDocs.some(
                                                    (kind) =>
                                                        !selectedDocFiles[kind],
                                                )) ||
                                            Object.values(docFileErrors).some(
                                                Boolean,
                                            ) ||
                                            (!kipk &&
                                                form.data.funding ===
                                                    'personal' &&
                                                form.data.decision_kind !==
                                                    'full' &&
                                                form.data.decision_reason.trim() ===
                                                    '')
                                        }
                                    >
                                        Ajukan pendaftaran
                                    </button>
                                )}
                            </div>
                        </form>
                    )}
            </Card>
            {confirmOpen && (
                <Modal
                    open
                    width="max-w-xl"
                    onClose={() => !form.processing && setConfirmOpen(false)}
                    title="Pernyataan Persetujuan"
                >
                    {(() => {
                        const acceptedCount =
                            clauseConsent.filter(Boolean).length;
                        const allClausesAccepted =
                            agreement_clauses.length === 0 ||
                            (clauseConsent.length ===
                                agreement_clauses.length &&
                                clauseConsent.every(Boolean));
                        const groupInvites =
                            form.data.billing_basis === 'group'
                                ? form.data.invitee_nims
                                : [];

                        return (
                            <div className="space-y-4">
                                <div className="space-y-1">
                                    <p className="text-base-content/75 flex items-center gap-1.5 text-sm">
                                        <ShieldCheck className="text-primary size-4 shrink-0" />
                                        <span>
                                            Dengan ini Anda menyatakan hal-hal
                                            sebagai berikut:
                                        </span>
                                    </p>
                                    <div className="bg-base-200/60 border-base-300 rounded-xl border px-3.5 py-2.5 text-xs">
                                        Periode{' '}
                                        <strong>
                                            {periods.find(
                                                (p) =>
                                                    p.id ===
                                                    form.data.periode_id,
                                            )?.nama_periode ?? '-'}
                                        </strong>
                                        {!kipk && room
                                            ? ` · ${isAsn ? 'Unit' : 'Kamar'} ${room.nomor_kamar}`
                                            : ''}
                                        {groupInvites.length > 0
                                            ? ` · Mengundang teman (${groupInvites.join(', ')})`
                                            : ''}
                                        {form.data.rate_unit === 'day' &&
                                        form.data.starts_at &&
                                        form.data.ends_at
                                            ? ` · Sewa harian (${form.data.starts_at} s/d ${form.data.ends_at})`
                                            : ''}
                                        {Object.keys(selectedDocFiles).length >
                                        0
                                            ? ` · ${Object.keys(selectedDocFiles).length} berkas unggahan`
                                            : ''}
                                    </div>
                                </div>

                                {agreement_clauses.length > 0 && (
                                    <div className="max-h-[45vh] space-y-2.5 overflow-y-auto pr-1">
                                        {agreement_clauses.map(
                                            (clause, idx) => {
                                                const checked = Boolean(
                                                    clauseConsent[idx],
                                                );
                                                return (
                                                    <div
                                                        key={idx}
                                                        className={`flex items-center justify-between gap-4 rounded-xl border px-3.5 py-3 transition ${
                                                            checked
                                                                ? 'border-primary/40 bg-primary/5'
                                                                : 'border-base-300 bg-base-100'
                                                        }`}
                                                    >
                                                        <div className="flex items-start gap-2.5 text-sm">
                                                            <span className="text-base-content/50 font-semibold">
                                                                {idx + 1}.
                                                            </span>
                                                            <span className="leading-snug">
                                                                {clause}
                                                            </span>
                                                        </div>
                                                        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs font-medium select-none">
                                                            <span
                                                                className={
                                                                    !checked
                                                                        ? 'text-base-content/75 font-semibold'
                                                                        : 'text-base-content/40'
                                                                }
                                                            >
                                                                Tidak
                                                            </span>
                                                            <input
                                                                type="checkbox"
                                                                role="switch"
                                                                aria-label={`Setujui butir ${idx + 1}`}
                                                                className="toggle toggle-primary toggle-sm"
                                                                checked={
                                                                    checked
                                                                }
                                                                onChange={(e) =>
                                                                    setClauseConsent(
                                                                        (
                                                                            prev,
                                                                        ) =>
                                                                            agreement_clauses.map(
                                                                                (
                                                                                    _,
                                                                                    i,
                                                                                ) =>
                                                                                    i ===
                                                                                    idx
                                                                                        ? e
                                                                                              .target
                                                                                              .checked
                                                                                        : Boolean(
                                                                                              prev[
                                                                                                  i
                                                                                              ],
                                                                                          ),
                                                                            ),
                                                                    )
                                                                }
                                                            />
                                                            <span
                                                                className={
                                                                    checked
                                                                        ? 'text-primary font-semibold'
                                                                        : 'text-base-content/40'
                                                                }
                                                            >
                                                                Setuju
                                                            </span>
                                                        </label>
                                                    </div>
                                                );
                                            },
                                        )}
                                    </div>
                                )}

                                <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-200">
                                    Dengan menekan{' '}
                                    <strong>Ajukan Pendaftaran</strong>, Saya
                                    menyatakan telah membaca, memahami, dan
                                    menyetujui seluruh butir di atas, serta
                                    bersedia mematuhinya.
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                    {agreement_clauses.length > 0 ? (
                                        <span className="text-base-content/65 text-xs">
                                            {acceptedCount} /{' '}
                                            {agreement_clauses.length} butir
                                            disetujui
                                        </span>
                                    ) : (
                                        <span />
                                    )}
                                    <div className="flex justify-end gap-2">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            disabled={form.processing}
                                            onClick={() =>
                                                setConfirmOpen(false)
                                            }
                                        >
                                            <ArrowLeft className="size-4" />
                                            Kembali
                                        </Button>
                                        <Button
                                            type="button"
                                            disabled={
                                                form.processing ||
                                                !allClausesAccepted
                                            }
                                            onClick={() => {
                                                form.transform((d) => ({
                                                    ...d,
                                                    starts_at:
                                                        d.rate_unit === 'day'
                                                            ? d.starts_at ||
                                                              null
                                                            : null,
                                                    ends_at:
                                                        d.rate_unit === 'day'
                                                            ? d.ends_at || null
                                                            : null,
                                                    invitee_nims:
                                                        d.billing_basis ===
                                                        'group'
                                                            ? d.invitee_nims
                                                            : [],
                                                    preferences: kipk
                                                        ? []
                                                        : d.preferences,
                                                    files: selectedDocFiles,
                                                    agreement_accepted: true,
                                                    decision_kind:
                                                        !kipk &&
                                                        d.funding === 'personal'
                                                            ? d.decision_kind
                                                            : undefined,
                                                    decision_reason:
                                                        !kipk &&
                                                        d.funding ===
                                                            'personal' &&
                                                        d.decision_kind !==
                                                            'full'
                                                            ? d.decision_reason.trim()
                                                            : undefined,
                                                }));
                                                form.post(store.url(), {
                                                    forceFormData: true,
                                                    onSuccess: () => {
                                                        setSelectedDocFiles({});
                                                        setFriendNim('');
                                                        setFriendError('');
                                                        setStepPreview(null);
                                                        setStep(kipk ? 2 : 0);
                                                        setAlertModalErrors([]);
                                                        form.reset();
                                                    },
                                                    onError: (errs) => {
                                                        const messages =
                                                            Object.values(errs)
                                                                .flat()
                                                                .map(String)
                                                                .filter(
                                                                    Boolean,
                                                                );
                                                        setAlertModalErrors(
                                                            messages.length > 0
                                                                ? messages
                                                                : [
                                                                      'Terjadi kesalahan validasi. Periksa kembali isian pendaftaran Anda.',
                                                                  ],
                                                        );
                                                        if (
                                                            typeof window !==
                                                            'undefined'
                                                        ) {
                                                            window.scrollTo({
                                                                top: 0,
                                                                behavior:
                                                                    'smooth',
                                                            });
                                                        }
                                                    },
                                                    onFinish: () =>
                                                        setConfirmOpen(false),
                                                });
                                            }}
                                        >
                                            <Send className="size-4" />
                                            {form.processing
                                                ? 'Mengirim...'
                                                : 'Ajukan Pendaftaran'}
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}
                </Modal>
            )}
            {alertModalErrors.length > 0 && (
                <Modal
                    open
                    width="max-w-md"
                    onClose={() => setAlertModalErrors([])}
                    title="Pengajuan Belum Dapat Diproses"
                >
                    <div className="space-y-4">
                        <div className="border-error/30 bg-error/10 text-error flex items-start gap-3 rounded-xl border p-3.5 text-sm">
                            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                            <ul className="list-disc space-y-1 pl-4">
                                {alertModalErrors.map((msg, i) => (
                                    <li key={i} className="font-medium">
                                        {msg}
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className="flex justify-end">
                            <Button
                                type="button"
                                onClick={() => setAlertModalErrors([])}
                            >
                                Mengerti &amp; Perbaiki
                            </Button>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
