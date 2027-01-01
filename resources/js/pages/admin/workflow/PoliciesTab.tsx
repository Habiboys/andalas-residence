import * as workflow from '@/actions/App/Http/Controllers/ResidenceWorkflowController';
import { ConfirmDialog, Modal } from '@/andalas/components/ui';
import { formatDate, formatRupiah } from '@/andalas/lib/format';
import { Link, router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowDown,
    ArrowLeft,
    ArrowRight,
    ArrowUp,
    Building2,
    Calendar,
    Check,
    CheckCircle2,
    ExternalLink,
    FileText,
    MessageCircle,
    Plus,
    RotateCcw,
    ShieldCheck,
    Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import KipkRecipientsSection from './KipkRecipientsSection';
import { WorkflowPanel, fieldInputClass } from './shared';
import {
    ALWAYS_OPEN_CATEGORIES,
    CATEGORY_LABELS,
    DOCUMENT_EXEMPT_CATEGORIES,
    STANDARD_DOC_KINDS,
    formatDocumentLabel,
    type Building,
    type KipkRecipientItem,
    type Policy,
    type Rate,
    type Settings,
    type TemplateItem,
} from './types';

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const RATE_UNIT_LABELS: Record<string, string> = {
    year: 'Per Tahun',
    semester: 'Per 6 Bulan',
    month: 'Per Bulan',
    day: 'Per Hari',
};

function isAlwaysOpen(category: string): boolean {
    return (ALWAYS_OPEN_CATEGORIES as readonly string[]).includes(category);
}

function isDocumentExempt(category: string): boolean {
    return (DOCUMENT_EXEMPT_CATEGORIES as readonly string[]).includes(category);
}

function toWibDate(raw?: string | null): Date | null {
    const trimmed = raw?.trim();
    if (!trimmed) {
        return null;
    }
    const hasTz = /([zZ]|[+-]\d{2}(:\d{2})?)$/.test(trimmed);
    const normalized = hasTz
        ? trimmed
        : `${trimmed.replace(' ', 'T').slice(0, 16)}:00+07:00`;
    const parsed = new Date(normalized);

    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toWibInputValue(raw?: string | null): string {
    const date = toWibDate(raw);
    if (!date) {
        return '';
    }

    return new Date(date.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 16);
}

function isDeadlineExpired(
    category: string,
    raw?: string | null,
    alwaysOpenOverride = false,
): boolean {
    if (isAlwaysOpen(category) || alwaysOpenOverride) {
        return false;
    }
    const date = toWibDate(raw);

    return date !== null && date.getTime() <= Date.now();
}

function isPeriodExpired(endDateRaw?: string | null): boolean {
    if (!endDateRaw) {
        return false;
    }
    const iso = `${String(endDateRaw).slice(0, 10)}T23:59:59+07:00`;
    const parsed = new Date(iso);

    return !Number.isNaN(parsed.getTime()) && parsed.getTime() < Date.now();
}

export default function PoliciesTab({
    buildings,
    policyCatalog,
    defaultAgreementClauses = {},
    policies,
    masterHousingUrl,
    pricingUrl = null,
    periodsUrl = null,
    activePeriod = null,
    upcomingPeriod = null,
    nextAcademicYearPreview = null,
    activeBinaanCount = 0,
    templates = [],
    kipkRecipients = [],
    initialStep = 1,
}: {
    buildings: Building[];
    policyCatalog: Record<
        string,
        Array<{ id: string; name: string; rates: Rate[]; issue: string | null }>
    >;
    defaultAgreementClauses?: Record<string, string[]>;
    policies: Policy[];
    masterHousingUrl: string | null;
    pricingUrl?: string | null;
    periodsUrl?: string | null;
    activePeriod?: {
        id: string;
        nama_periode: string;
        angkatan_maba?: number | string | null;
        tanggal_mulai?: string | null;
        tanggal_selesai?: string | null;
        registration_opened_at?: string | null;
    } | null;
    upcomingPeriod?: {
        id: string;
        nama_periode: string;
        angkatan_maba?: number | string | null;
        tanggal_mulai?: string | null;
        tanggal_selesai?: string | null;
        registration_opened_at?: string | null;
        binaan_notified_at?: string | null;
    } | null;
    nextAcademicYearPreview?: {
        nama_periode: string;
        angkatan_maba: number;
        tanggal_mulai: string;
        tanggal_selesai: string;
    } | null;
    activeBinaanCount?: number;
    templates?: TemplateItem[];
    kipkRecipients?: KipkRecipientItem[];
    initialStep?: number;
}) {
    function initialSettingsFor(category: string): Settings {
        const existing = policies.find(
            (policy) => policy.category === category,
        )?.settings;
        const readyIds = (policyCatalog[category] ?? [])
            .filter((b) => !b.issue)
            .map((b) => b.id);
        const existingReadyIds = (existing?.building_ids ?? []).filter((id) =>
            readyIds.includes(id),
        );
        const existingDocs = (existing?.documents ?? []).filter(
            (doc) => doc && doc !== 'perjanjian',
        );
        const existingClauses = Array.isArray(existing?.agreement_clauses)
            ? existing.agreement_clauses
            : (defaultAgreementClauses[category] ?? []);
        const effectiveAlwaysOpen =
            isAlwaysOpen(category) || Boolean(existing?.always_open ?? false);

        return {
            open: effectiveAlwaysOpen
                ? true
                : Boolean(existing?.open ?? false),
            always_open: effectiveAlwaysOpen,
            documents: isDocumentExempt(category) ? [] : existingDocs,
            agreement_clauses: [...existingClauses],
            building_ids:
                existingReadyIds.length > 0 ? existingReadyIds : readyIds,
            rates: existing?.rates ?? [],
            month_days: existing?.month_days ?? 30,
            day_basis: existing?.day_basis ?? 'nights',
            monthly_allowed:
                existing?.monthly_allowed ?? category !== 'summer_course',
            registration_deadline: effectiveAlwaysOpen
                ? ''
                : (existing?.registration_deadline ?? ''),
            whatsapp_group_url: existing?.whatsapp_group_url ?? '',
        };
    }

    const firstCategory = 'local_non_kipk';
    const [wizardStep, setWizardStep] = useState<number>(initialStep);
    const form = useForm({
        category: firstCategory,
        settings: initialSettingsFor(firstCategory),
    });
    const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
    const [activateUpcomingModalOpen, setActivateUpcomingModalOpen] =
        useState(false);
    const [activatingUpcoming, setActivatingUpcoming] = useState(false);
    const [activateUpcomingError, setActivateUpcomingError] = useState<
        string | null
    >(null);
    const [addBuildingModalOpen, setAddBuildingModalOpen] = useState(false);
    const [attachingBuildingId, setAttachingBuildingId] = useState<
        string | null
    >(null);
    const [attachBuildingError, setAttachBuildingError] = useState<
        string | null
    >(null);
    const [customDocKinds, setCustomDocKinds] = useState<string[]>(() =>
        Array.from(
            new Set(
                policies.flatMap((policy) =>
                    (policy.settings.documents ?? []).filter(
                        (kind) =>
                            Boolean(kind) &&
                            kind !== 'perjanjian' &&
                            !STANDARD_DOC_KINDS.some((std) => std.key === kind),
                    ),
                ),
            ),
        ),
    );
    const [newDocInput, setNewDocInput] = useState('');
    const [newDocError, setNewDocError] = useState<string | null>(null);
    const [deletingTemplate, setDeletingTemplate] =
        useState<TemplateItem | null>(null);
    const [templateBusy, setTemplateBusy] = useState<string | null>(null);
    const [templateError, setTemplateError] = useState<string | null>(null);
    const [periodWarningDismissed, setPeriodWarningDismissed] = useState(false);

    const category = form.data.category;
    const canonicalAlwaysOpen = isAlwaysOpen(category);
    const alwaysOpen =
        canonicalAlwaysOpen || Boolean(form.data.settings.always_open);
    const docExempt = isDocumentExempt(category);
    const active = policies.find((policy) => policy.category === category);
    const activePolicyVersionKey = `${active?.id ?? 'none'}:${active?.version ?? 0}`;
    useEffect(() => {
        form.setData('settings', initialSettingsFor(category));
        // Sync local form settings immediately when server publishes a new policy version.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activePolicyVersionKey]);
    const effectiveRegistrationPeriod = upcomingPeriod ?? activePeriod;
    const activePeriodExpired = isPeriodExpired(
        effectiveRegistrationPeriod?.tanggal_selesai,
    );
    const periodNeedsAttention =
        !effectiveRegistrationPeriod || activePeriodExpired;
    const showPeriodWarningModal =
        !alwaysOpen &&
        (activePeriodExpired ||
            (!effectiveRegistrationPeriod && Boolean(periodsUrl))) &&
        !periodWarningDismissed;
    const hasOpenFlag = Boolean(active?.published_at && active.settings.open);
    const activeAlwaysOpen =
        canonicalAlwaysOpen || Boolean(active?.settings.always_open);
    const activeExpired =
        hasOpenFlag &&
        isDeadlineExpired(
            category,
            active?.settings.registration_deadline,
            activeAlwaysOpen,
        );
    const isOpen = (hasOpenFlag || alwaysOpen) && !activeExpired;

    const catalog = policyCatalog[category] ?? [];
    const ready = catalog.filter((building) => !building.issue);
    const blocked = catalog.filter((building) => building.issue);
    const availableBuildingsToAdd = buildings.filter(
        (building) => !catalog.some((entry) => entry.id === building.id),
    );
    const policyCategories = Object.entries(CATEGORY_LABELS).filter(
        ([catKey]) => catKey !== 'postgraduate',
    );

    const selectedBuildingIds =
        form.data.settings.building_ids.length > 0
            ? form.data.settings.building_ids.filter((id) =>
                  ready.some((b) => b.id === id),
              )
            : ready.map((b) => b.id);

    const selectedDocs = docExempt
        ? []
        : form.data.settings.documents.filter(
              (doc) => Boolean(doc) && doc !== 'perjanjian',
          );
    const agreementClauses = form.data.settings.agreement_clauses ?? [];
    const nonEmptyClauseCount = agreementClauses.filter(
        (item) => item.trim() !== '',
    ).length;
    const extraCustomDocs = selectedDocs.filter(
        (kind) => !STANDARD_DOC_KINDS.some((std) => std.key === kind),
    );
    const visibleCustomDocs = Array.from(
        new Set([...customDocKinds, ...extraCustomDocs]),
    );
    const templateKinds = docExempt ? [] : Array.from(new Set(selectedDocs));

    const trimmedWhatsappUrl = (
        form.data.settings.whatsapp_group_url ?? ''
    ).trim();
    const hasValidWhatsappUrl = /^https?:\/\/.+/i.test(trimmedWhatsappUrl);

    const wizardSteps = [
        {
            number: 1,
            title: 'Kategori & Jadwal',
            subtitle: 'Pilih jalur & periode',
            icon: Calendar,
        },
        {
            number: 2,
            title: 'Gedung & Tarif',
            subtitle: `${selectedBuildingIds.length} gedung dipilih`,
            icon: Building2,
        },
        {
            number: 3,
            title: 'Perjanjian & Dokumen',
            subtitle: `${nonEmptyClauseCount} butir · ${selectedDocs.length} berkas`,
            icon: FileText,
        },
        {
            number: 4,
            title: 'Grup Pendaftaran',
            subtitle: trimmedWhatsappUrl ? 'Tautan WA diatur' : 'Opsional · belum diisi',
            icon: MessageCircle,
        },
        {
            number: 5,
            title: 'Konfirmasi & Buka',
            subtitle: 'Review & publikasikan',
            icon: ShieldCheck,
        },
    ];

    function selectCategory(nextCategory: string) {
        const nextSettings = initialSettingsFor(nextCategory);
        form.setData({
            category: nextCategory,
            settings: nextSettings,
        });
        form.clearErrors();
        setTemplateError(null);
        if (!nextSettings.always_open && periodNeedsAttention) {
            setPeriodWarningDismissed(false);
        }
    }

    function updateClauses(nextClauses: string[]) {
        form.setData('settings', {
            ...form.data.settings,
            agreement_clauses: nextClauses,
        });
    }

    function addClause() {
        updateClauses([...agreementClauses, '']);
    }

    function updateClauseAt(index: number, value: string) {
        updateClauses(
            agreementClauses.map((item, i) => (i === index ? value : item)),
        );
    }

    function removeClauseAt(index: number) {
        updateClauses(agreementClauses.filter((_, i) => i !== index));
    }

    function moveClause(index: number, delta: -1 | 1) {
        const target = index + delta;
        if (target < 0 || target >= agreementClauses.length) {
            return;
        }
        const next = [...agreementClauses];
        [next[index], next[target]] = [next[target], next[index]];
        updateClauses(next);
    }

    function resetClausesToDefault() {
        updateClauses([...(defaultAgreementClauses[category] ?? [])]);
    }

    function toggleBuilding(buildingId: string, checked: boolean) {
        const current = new Set(selectedBuildingIds);
        if (checked) {
            current.add(buildingId);
        } else {
            current.delete(buildingId);
        }
        form.setData('settings', {
            ...form.data.settings,
            building_ids: Array.from(current),
        });
    }

    function toggleDocument(kind: string, checked: boolean) {
        if (docExempt) {
            return;
        }
        const current = new Set(selectedDocs);
        if (checked) {
            current.add(kind);
        } else {
            current.delete(kind);
        }
        form.setData('settings', {
            ...form.data.settings,
            documents: Array.from(current),
        });
    }

    function addCustomDocumentKind() {
        const slug = newDocInput
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 80);
        if (!slug) {
            setNewDocError('Masukkan nama jenis berkas terlebih dahulu.');
            return;
        }
        if (slug === 'perjanjian') {
            setNewDocError(
                'Perjanjian penghuni sudah dikelola pada bagian Perjanjian Digital di atas.',
            );
            return;
        }
        setNewDocError(null);
        const isStandard = STANDARD_DOC_KINDS.some((std) => std.key === slug);
        if (!isStandard && !customDocKinds.includes(slug)) {
            setCustomDocKinds((prev) => [...prev, slug]);
        }
        toggleDocument(slug, true);
        setNewDocInput('');
    }

    function removeCustomDocumentKind(kind: string) {
        setCustomDocKinds((prev) => prev.filter((item) => item !== kind));
        toggleDocument(kind, false);
    }

    function attachBuildingToCategory(gedungId: string) {
        setAttachingBuildingId(gedungId);
        setAttachBuildingError(null);
        router.post(
            workflow.attachPolicyBuilding.url(),
            {
                category,
                gedung_id: gedungId,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setAddBuildingModalOpen(false);
                    form.setData('settings', {
                        ...form.data.settings,
                        building_ids: Array.from(
                            new Set([...selectedBuildingIds, gedungId]),
                        ),
                    });
                },
                onError: (errors) =>
                    setAttachBuildingError(
                        String(
                            Object.values(errors)[0] ??
                                'Gagal menambahkan gedung ke kategori ini.',
                        ),
                    ),
                onFinish: () => setAttachingBuildingId(null),
            },
        );
    }

    function changeStatus(open: boolean) {
        const effectiveAlwaysOpen =
            isAlwaysOpen(category) || Boolean(form.data.settings.always_open);
        const effectiveOpen = effectiveAlwaysOpen ? true : open;
        if (effectiveOpen && !effectiveAlwaysOpen && activePeriodExpired) {
            setPeriodWarningDismissed(false);
            return;
        }
        form.transform(({ category: cat, settings }) => {
            const catAlwaysOpen =
                isAlwaysOpen(cat) || Boolean(settings.always_open);
            return {
                category: cat,
                settings: {
                    open: catAlwaysOpen ? true : effectiveOpen,
                    always_open: catAlwaysOpen,
                    documents: isDocumentExempt(cat)
                        ? []
                        : settings.documents.filter(
                              (doc) => Boolean(doc) && doc !== 'perjanjian',
                          ),
                    agreement_clauses: (settings.agreement_clauses ?? [])
                        .map((clause) => clause.trim())
                        .filter(Boolean),
                    building_ids:
                        selectedBuildingIds.length > 0
                            ? selectedBuildingIds
                            : ready.map((b) => b.id),
                    month_days: settings.month_days,
                    day_basis: settings.day_basis,
                    monthly_allowed: settings.monthly_allowed,
                    registration_deadline: catAlwaysOpen
                        ? null
                        : settings.registration_deadline?.trim() || null,
                    whatsapp_group_url:
                        settings.whatsapp_group_url?.trim() || null,
                },
            };
        });
        form.post(workflow.policy.url(), {
            preserveScroll: true,
            onSuccess: () => setConfirmCloseOpen(false),
        });
    }

    function confirmActivateUpcomingPeriod() {
        setActivatingUpcoming(true);
        setActivateUpcomingError(null);
        router.post(
            workflow.activateUpcomingPeriod.url(),
            {},
            {
                preserveScroll: true,
                onSuccess: () => setActivateUpcomingModalOpen(false),
                onError: (errors) =>
                    setActivateUpcomingError(
                        String(
                            Object.values(errors)[0] ??
                                'Gagal mengaktifkan pendaftaran Tahun Ajaran Baru.',
                        ),
                    ),
                onFinish: () => setActivatingUpcoming(false),
            },
        );
    }

    function confirmDeleteTemplate() {
        if (!deletingTemplate) {
            return;
        }
        setTemplateBusy(deletingTemplate.id);
        setTemplateError(null);
        router.delete(`/residence-process/templates/${deletingTemplate.id}`, {
            preserveScroll: true,
            onSuccess: () => setDeletingTemplate(null),
            onError: (errors) =>
                setTemplateError(
                    String(
                        Object.values(errors)[0] ?? 'Gagal menghapus template.',
                    ),
                ),
            onFinish: () => setTemplateBusy(null),
        });
    }

    return (
        <div className="space-y-5">
            {/* Sequential Wizard Progress Bar */}
            <div className="border-base-300 bg-base-100 rounded-2xl border p-4 shadow-xs">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <p className="text-primary text-xs font-bold tracking-wider uppercase">
                            Alur Pengaturan Pendaftaran (5 Tahap Berurutan)
                        </p>
                        <p className="text-base-content/70 text-xs">
                            Kategori aktif:{' '}
                            <strong>
                                {CATEGORY_LABELS[category] ?? category}
                            </strong>{' '}
                            · Periode:{' '}
                            <strong>
                                {upcomingPeriod
                                    ? `${upcomingPeriod.nama_periode} (Pendaftaran TA Baru)`
                                    : (activePeriod?.nama_periode ??
                                      'Otomatis dibuat saat buka')}
                            </strong>
                        </p>
                    </div>
                    <span
                        className={`badge badge-sm ${
                            alwaysOpen
                                ? 'badge-info'
                                : isOpen
                                  ? 'badge-success'
                                  : activeExpired
                                    ? 'badge-warning'
                                    : 'badge-ghost'
                        }`}
                    >
                        {alwaysOpen
                            ? 'Selalu Dibuka (Setiap Hari)'
                            : isOpen
                              ? 'Dibuka'
                              : activeExpired
                                ? 'Ditutup (Kedaluwarsa)'
                                : 'Ditutup'}
                    </span>
                </div>

                <ol
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5"
                    aria-label="Tahapan pengaturan pendaftaran"
                >
                    {wizardSteps.map((s) => {
                        const isCurrent = wizardStep === s.number;
                        const isDone = wizardStep > s.number;
                        return (
                            <li key={s.number}>
                                <button
                                    type="button"
                                    onClick={() => setWizardStep(s.number)}
                                    aria-current={
                                        isCurrent ? 'step' : undefined
                                    }
                                    className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                                        isCurrent
                                            ? 'border-primary bg-primary/10 text-primary'
                                            : isDone
                                              ? 'border-emerald-300 bg-emerald-50/70 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
                                              : 'border-base-300 bg-base-100 text-base-content/70 hover:border-primary/40'
                                    }`}
                                >
                                    <span
                                        className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                            isCurrent
                                                ? 'bg-primary text-primary-content'
                                                : isDone
                                                  ? 'bg-emerald-600 text-white'
                                                  : 'bg-base-200 text-base-content/70'
                                        }`}
                                    >
                                        {isDone ? (
                                            <Check className="size-3.5" />
                                        ) : (
                                            s.number
                                        )}
                                    </span>
                                    <span className="min-w-0">
                                        <span className="block truncate text-sm font-semibold">
                                            {s.title}
                                        </span>
                                        <span className="block truncate text-xs opacity-75">
                                            {s.subtitle}
                                        </span>
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ol>
            </div>

            {Object.values(form.errors).map((error, index) => (
                <p
                    key={index}
                    role="alert"
                    className="alert alert-error py-2 text-sm"
                >
                    {error}
                </p>
            ))}

            {/* STEP 1: Kategori & Jadwal */}
            {wizardStep === 1 && (
                <WorkflowPanel
                    title="Tahap 1 — Pilih Kategori & Jadwal Pendaftaran"
                    subtitle="Pilih kategori hunian yang ingin dikonfigurasi. ASN, Internasional, Summer Course, dan Penyewa Umum selalu terbuka tanpa terikat periode tahun ajaran."
                >
                    <div
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-sm ${
                            activePeriodExpired && !alwaysOpen
                                ? 'border-warning bg-warning/10'
                                : upcomingPeriod
                                  ? 'border-primary/35 bg-primary/5'
                                  : 'bg-base-200/50 border-base-300'
                        }`}
                    >
                        <div className="space-y-1">
                            <p className="flex flex-wrap items-center gap-2 font-semibold">
                                <span>
                                    Periode Tahun Ajaran Aktif:{' '}
                                    {activePeriod
                                        ? `${activePeriod.nama_periode}${activePeriod.angkatan_maba ? ` (Angkatan Maba ${activePeriod.angkatan_maba})` : ''}`
                                        : 'Otomatis berjalan setiap 1 Juli – 30 Juni'}
                                </span>
                                {activePeriodExpired && !upcomingPeriod && (
                                    <span className="badge badge-warning badge-xs">
                                        Periode Berakhir
                                    </span>
                                )}
                                {upcomingPeriod && (
                                    <span className="badge badge-primary badge-xs">
                                        Pendaftaran TA{' '}
                                        {upcomingPeriod.nama_periode} Aktif
                                    </span>
                                )}
                            </p>
                            {activePeriod?.tanggal_mulai &&
                                activePeriod?.tanggal_selesai && (
                                    <p className="text-base-content/70 text-xs">
                                        Rentang periode:{' '}
                                        {formatDate(activePeriod.tanggal_mulai)}{' '}
                                        s.d.{' '}
                                        {formatDate(
                                            activePeriod.tanggal_selesai,
                                        )}{' '}
                                        · Pergantian tahun ajaran baru otomatis
                                        setiap <strong>1 Juli – 30 Juni</strong>
                                        .
                                    </p>
                                )}
                            {upcomingPeriod && (
                                <p className="text-primary text-xs font-medium">
                                    Pendaftaran Tahun Ajaran Baru{' '}
                                    <strong>
                                        {upcomingPeriod.nama_periode}
                                    </strong>{' '}
                                    (Angkatan Maba{' '}
                                    {upcomingPeriod.angkatan_maba} ·{' '}
                                    {formatDate(upcomingPeriod.tanggal_mulai)}{' '}
                                    s.d.{' '}
                                    {formatDate(upcomingPeriod.tanggal_selesai)}
                                    ) sedang dibuka. Pemberitahuan ke Mahasiswa
                                    Binaan sudah dikirim dan pemetaan kamar TA
                                    Baru aktif.
                                </p>
                            )}
                            {activePeriodExpired &&
                                !upcomingPeriod &&
                                !alwaysOpen && (
                                    <p className="text-warning-content text-xs font-medium">
                                        Periode aktif sudah melewati batas
                                        akhir. Aktifkan Pendaftaran Tahun Ajaran
                                        Baru sebelum membuka pendaftaran
                                        kategori ini.
                                    </p>
                                )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {!upcomingPeriod ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setActivateUpcomingError(null);
                                        setActivateUpcomingModalOpen(true);
                                    }}
                                    className="btn btn-primary btn-sm gap-1.5"
                                >
                                    <Calendar className="size-4" />
                                    Aktifkan Pendaftaran Tahun Ajaran Baru
                                </button>
                            ) : (
                                <span className="badge badge-success badge-md gap-1.5 px-3 py-3 font-semibold">
                                    <CheckCircle2 className="size-3.5" />
                                    TA Baru {upcomingPeriod.nama_periode} Aktif
                                </span>
                            )}
                            {periodsUrl && (
                                <Link
                                    href={periodsUrl}
                                    className="btn btn-xs btn-outline"
                                >
                                    Kelola Periode
                                </Link>
                            )}
                        </div>
                    </div>

                    <div className="space-y-2">
                        <p className="text-base-content/65 text-xs">
                            Pilih kartu kategori untuk mengatur jadwal dan batas
                            waktunya di bawah, atau{' '}
                            <strong>klik 2× pada kartu kategori</strong> untuk
                            langsung lanjut ke Tahap 2 (Gedung &amp; Tarif).
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {policyCategories.map(([catKey, catLabel]) => {
                                const catPolicy = policies.find(
                                    (p) => p.category === catKey,
                                );
                                const catAlwaysOpen =
                                    isAlwaysOpen(catKey) ||
                                    Boolean(catPolicy?.settings.always_open);
                                const catHasOpenFlag = Boolean(
                                    catPolicy?.published_at &&
                                    catPolicy.settings.open,
                                );
                                const catExpired =
                                    catHasOpenFlag &&
                                    isDeadlineExpired(
                                        catKey,
                                        catPolicy?.settings
                                            .registration_deadline,
                                        catAlwaysOpen,
                                    );
                                const catOpen =
                                    (catHasOpenFlag || catAlwaysOpen) &&
                                    !catExpired;
                                const catReadyCount = (
                                    policyCatalog[catKey] ?? []
                                ).filter((b) => !b.issue).length;
                                const selected = category === catKey;
                                const catDeadlineInput = toWibInputValue(
                                    catPolicy?.settings.registration_deadline,
                                );

                                return (
                                    <button
                                        key={catKey}
                                        type="button"
                                        title="Klik untuk pilih · Klik 2× untuk langsung lanjut ke Tahap 2"
                                        onClick={() => selectCategory(catKey)}
                                        onDoubleClick={() => {
                                            selectCategory(catKey);
                                            setWizardStep(2);
                                        }}
                                        className={`rounded-xl border p-4 text-left transition ${
                                            selected
                                                ? 'border-primary bg-primary/5 ring-primary/20 ring-2'
                                                : 'border-base-300 bg-base-100 hover:border-primary/50'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span
                                                className={`badge badge-xs ${
                                                    catAlwaysOpen
                                                        ? 'badge-info'
                                                        : catOpen
                                                          ? 'badge-success'
                                                          : catExpired
                                                            ? 'badge-warning'
                                                            : 'badge-ghost'
                                                }`}
                                            >
                                                {catAlwaysOpen
                                                    ? 'Selalu Dibuka'
                                                    : catOpen
                                                      ? 'Dibuka'
                                                      : catExpired
                                                        ? 'Kedaluwarsa'
                                                        : 'Ditutup'}
                                            </span>
                                            {catPolicy?.version ? (
                                                <span className="text-base-content/50 text-xs">
                                                    v{catPolicy.version}
                                                </span>
                                            ) : null}
                                        </div>
                                        <p className="mt-2 font-semibold">
                                            {catLabel}
                                        </p>
                                        <p className="text-base-content/60 mt-1 text-xs">
                                            {catReadyCount} gedung siap dibuka
                                        </p>
                                        <p className="text-base-content/65 border-base-200 mt-2 border-t pt-2 text-[11px]">
                                            {catAlwaysOpen
                                                ? 'Jadwal: Terbuka sepanjang tahun'
                                                : catDeadlineInput
                                                  ? `Batas: ${catDeadlineInput.replace('T', ' ')} WIB`
                                                  : 'Batas waktu: Belum dibatasi'}
                                        </p>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="border-primary/25 bg-base-200/30 space-y-4 rounded-xl border p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-sm font-semibold">
                                    Pengaturan Jadwal &amp; Batas Waktu —{' '}
                                    <span className="text-primary">
                                        {CATEGORY_LABELS[category] ?? category}
                                    </span>
                                </h3>
                                <p className="text-base-content/65 text-xs">
                                    Konfigurasi di bawah hanya berlaku untuk
                                    kategori yang sedang dipilih.
                                </p>
                            </div>
                            <button
                                type="button"
                                className="btn btn-xs btn-primary btn-outline gap-1"
                                onClick={() => setWizardStep(2)}
                            >
                                <span>Lanjut ke Gedung &amp; Tarif</span>
                                <ArrowRight className="size-3.5" />
                            </button>
                        </div>

                        {!canonicalAlwaysOpen && (
                            <label className="bg-base-100 border-base-300 flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm">
                                <input
                                    type="checkbox"
                                    className="toggle toggle-primary toggle-sm mt-0.5 shrink-0"
                                    checked={Boolean(
                                        form.data.settings.always_open,
                                    )}
                                    onChange={(event) => {
                                        const checked = event.target.checked;
                                        form.setData('settings', {
                                            ...form.data.settings,
                                            always_open: checked,
                                            open: checked
                                                ? true
                                                : form.data.settings.open,
                                            registration_deadline: checked
                                                ? ''
                                                : form.data.settings
                                                      .registration_deadline,
                                        });
                                    }}
                                />
                                <span className="space-y-0.5">
                                    <span className="block font-semibold">
                                        Selalu Dibuka (Tanpa Batas Periode Tahun
                                        Ajaran)
                                    </span>
                                    <span className="text-base-content/70 block text-xs">
                                        Aktifkan bila kategori ini ingin selalu
                                        terbuka sepanjang tahun tanpa terikat
                                        jadwal batas pendaftaran atau periode
                                        tahun ajaran.
                                    </span>
                                </span>
                            </label>
                        )}

                        {alwaysOpen ? (
                            <div className="alert alert-info text-sm">
                                <CheckCircle2 className="size-4 shrink-0" />
                                <span>
                                    Kategori{' '}
                                    <strong>
                                        {CATEGORY_LABELS[category] ?? category}
                                    </strong>{' '}
                                    selalu dibuka setiap hari tanpa batas waktu
                                    pendaftaran dan tidak terikat periode tahun
                                    ajaran.
                                </span>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {activeExpired && (
                                    <p
                                        role="alert"
                                        className="alert alert-warning py-2 text-sm"
                                    >
                                        Batas waktu pendaftaran jalur ini sudah
                                        berakhir sehingga mahasiswa tidak dapat
                                        mendaftar. Perbarui tanggal batas waktu
                                        di bawah lalu lanjutkan hingga Tahap 4.
                                    </p>
                                )}
                                <label className="block max-w-md space-y-1 text-sm font-medium">
                                    <span>
                                        Batas Waktu Pendaftaran &amp;
                                        Penyelesaian Pembayaran (WIB)
                                    </span>
                                    <input
                                        type="datetime-local"
                                        className={fieldInputClass}
                                        value={toWibInputValue(
                                            form.data.settings
                                                .registration_deadline,
                                        )}
                                        onChange={(event) =>
                                            form.setData('settings', {
                                                ...form.data.settings,
                                                registration_deadline:
                                                    event.target.value,
                                            })
                                        }
                                    />
                                    <span className="text-base-content/65 block text-xs font-normal">
                                        Kosongkan jika kategori ini dibuka tanpa
                                        batas waktu otomatis.
                                    </span>
                                </label>
                            </div>
                        )}
                    </div>

                    {category === 'local_kipk' && (
                        <KipkRecipientsSection recipients={kipkRecipients} />
                    )}

                    <div className="border-base-300 flex flex-wrap items-center justify-end gap-2 border-t pt-4">
                        <button
                            type="button"
                            className="btn btn-primary gap-1.5"
                            onClick={() => setWizardStep(2)}
                        >
                            <span>Lanjut: Cek Gedung &amp; Tarif</span>
                            <ArrowRight className="size-4" />
                        </button>
                    </div>
                </WorkflowPanel>
            )}

            {/* STEP 2: Kesiapan Gedung & Tarif */}
            {wizardStep === 2 && (
                <WorkflowPanel
                    title={`Tahap 2 — Kesiapan Gedung & Tarif (${CATEGORY_LABELS[category] ?? category})`}
                    subtitle="Centang gedung yang akan dibuka pada kategori ini. Tarif otomatis ditarik dari menu Harga Gedung & Master Gedung."
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">
                            Gedung siap dibuka: <strong>{ready.length}</strong>{' '}
                            · Dipilih:{' '}
                            <strong>{selectedBuildingIds.length}</strong>
                        </p>
                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                className="btn btn-xs btn-primary gap-1"
                                disabled={availableBuildingsToAdd.length === 0}
                                title={
                                    availableBuildingsToAdd.length === 0
                                        ? 'Seluruh gedung sudah terdaftar pada kategori ini'
                                        : 'Tambahkan gedung lain untuk dibuka pada kategori ini'
                                }
                                onClick={() => {
                                    setAttachBuildingError(null);
                                    setAddBuildingModalOpen(true);
                                }}
                            >
                                <Plus className="size-3.5" />
                                <span>Tambah Gedung</span>
                            </button>
                            {pricingUrl && (
                                <Link
                                    href={pricingUrl}
                                    className="btn btn-xs btn-primary btn-outline"
                                >
                                    Atur Harga Gedung
                                </Link>
                            )}
                            {masterHousingUrl && (
                                <a
                                    className="btn btn-xs btn-outline"
                                    href={masterHousingUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    Buka Gedung &amp; Kamar
                                </a>
                            )}
                            <button
                                type="button"
                                className="btn btn-xs btn-ghost"
                                onClick={() =>
                                    router.reload({
                                        only: ['policyCatalog', 'buildings'],
                                    })
                                }
                            >
                                Muat Ulang Tarif
                            </button>
                        </div>
                    </div>

                    {ready.length > 0 ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                            {ready.map((building) => {
                                const checked = selectedBuildingIds.includes(
                                    building.id,
                                );
                                return (
                                    <label
                                        key={building.id}
                                        className={`cursor-pointer space-y-2 rounded-xl border p-3.5 transition ${
                                            checked
                                                ? 'border-primary bg-primary/5'
                                                : 'border-base-300 bg-base-200/40'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="flex items-center gap-2 font-semibold">
                                                <input
                                                    type="checkbox"
                                                    className="checkbox checkbox-sm checkbox-primary"
                                                    checked={checked}
                                                    onChange={(e) =>
                                                        toggleBuilding(
                                                            building.id,
                                                            e.target.checked,
                                                        )
                                                    }
                                                />
                                                {building.name}
                                            </span>
                                            <span className="badge badge-success badge-xs">
                                                Siap
                                            </span>
                                        </div>
                                        {building.rates.length > 0 && (
                                            <ul className="text-base-content/75 space-y-1 pl-6 text-xs">
                                                {building.rates.map(
                                                    (r, idx) => (
                                                        <li key={idx}>
                                                            Tipe{' '}
                                                            <strong className="capitalize">
                                                                {r.type.replaceAll(
                                                                    '_',
                                                                    ' ',
                                                                )}
                                                            </strong>{' '}
                                                            (
                                                            {r.unit_label ||
                                                                RATE_UNIT_LABELS[
                                                                    r.unit
                                                                ] ||
                                                                r.unit}
                                                            ):{' '}
                                                            {formatRupiah(
                                                                Number(
                                                                    r.amount,
                                                                ),
                                                            )}
                                                            {Number(
                                                                r.room_amount,
                                                            ) > 0
                                                                ? ` · 1 Kamar: ${formatRupiah(Number(r.room_amount))}`
                                                                : ''}
                                                        </li>
                                                    ),
                                                )}
                                            </ul>
                                        )}
                                    </label>
                                );
                            })}
                        </div>
                    ) : (
                        <p className="alert alert-warning text-sm">
                            Belum ada gedung siap untuk kategori ini. Lengkapi
                            tipe kamar &amp; tarif di menu Harga Gedung terlebih
                            dahulu.
                        </p>
                    )}

                    {blocked.length > 0 && (
                        <div
                            className="border-warning/40 bg-warning/10 space-y-2 rounded-xl border p-4"
                            role="status"
                        >
                            <p className="text-sm font-medium">
                                Gedung yang belum siap tidak ikut dibuka (
                                {blocked.length}):
                            </p>
                            <div className="space-y-2">
                                {blocked.map((building) => {
                                    const url = buildings.find(
                                        (item) => item.id === building.id,
                                    )?.settings_url;
                                    return (
                                        <div
                                            key={building.id}
                                            className="bg-base-100/80 border-base-300 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                                        >
                                            <p>
                                                <strong>{building.name}</strong>{' '}
                                                · {building.issue}
                                            </p>
                                            {url && (
                                                <a
                                                    className="btn btn-xs btn-outline"
                                                    href={url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                >
                                                    Atur gedung
                                                </a>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    <div className="border-base-300 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                        <button
                            type="button"
                            className="btn btn-outline gap-1.5"
                            onClick={() => setWizardStep(1)}
                        >
                            <ArrowLeft className="size-4" />
                            <span>Sebelumnya</span>
                        </button>
                        <button
                            type="button"
                            className="btn btn-primary gap-1.5"
                            disabled={selectedBuildingIds.length === 0}
                            onClick={() => setWizardStep(3)}
                        >
                            <span>Lanjut: Perjanjian &amp; Dokumen</span>
                            <ArrowRight className="size-4" />
                        </button>
                    </div>
                </WorkflowPanel>
            )}

            {/* STEP 3: Perjanjian, Dokumen & Skema */}
            {wizardStep === 3 && (
                <WorkflowPanel
                    title={`Tahap 3 — Perjanjian Penghuni, Dokumen & Skema (${CATEGORY_LABELS[category] ?? category})`}
                    subtitle="Kelola butir pernyataan persetujuan digital khusus jalur ini secara terpisah dari dokumen unggah wajib."
                >
                    <div className="space-y-6">
                        {/* Bagian 1: Pengelolaan Perjanjian Penghuni (Terpisah dari Unggah Dokumen) */}
                        <section className="border-primary/25 bg-primary/5 space-y-3 rounded-xl border p-4">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-0.5">
                                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                                        <ShieldCheck className="text-primary size-4 shrink-0" />
                                        Pengelolaan Perjanjian Penghuni —{' '}
                                        {CATEGORY_LABELS[category] ?? category}
                                    </h3>
                                    <p className="text-base-content/70 text-xs">
                                        Isi butir perjanjian khusus untuk jalur
                                        ini. Pendaftar wajib menyetujui seluruh
                                        butir melalui popup toggle{' '}
                                        <strong>Tidak / Setuju</strong> saat
                                        mengajukan pendaftaran (tidak perlu
                                        unggah berkas PDF surat perjanjian).
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        className="btn btn-xs btn-ghost gap-1"
                                        onClick={resetClausesToDefault}
                                    >
                                        <RotateCcw className="size-3.5" />
                                        Reset Default Jalur
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-xs btn-primary gap-1"
                                        onClick={addClause}
                                    >
                                        <Plus className="size-3.5" />
                                        Tambah Butir
                                    </button>
                                </div>
                            </div>

                            {agreementClauses.length === 0 ? (
                                <p className="text-base-content/65 bg-base-100 border-base-300 rounded-lg border p-3 text-xs">
                                    Belum ada butir pernyataan perjanjian untuk
                                    jalur ini. Klik{' '}
                                    <strong>Tambah Butir</strong> atau{' '}
                                    <strong>Reset Default Jalur</strong> untuk
                                    mengisi ketentuan.
                                </p>
                            ) : (
                                <div className="space-y-2">
                                    {agreementClauses.map((clause, index) => (
                                        <div
                                            key={index}
                                            className="bg-base-100 border-base-300 flex items-start gap-2 rounded-lg border p-2.5"
                                        >
                                            <span className="bg-primary/10 text-primary mt-1.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
                                                {index + 1}
                                            </span>
                                            <textarea
                                                rows={2}
                                                aria-label={`Butir perjanjian ${index + 1}`}
                                                className="textarea textarea-bordered textarea-sm min-h-[2.75rem] flex-1 text-sm"
                                                placeholder="Tulis isi pernyataan persetujuan..."
                                                value={clause}
                                                onChange={(e) =>
                                                    updateClauseAt(
                                                        index,
                                                        e.target.value,
                                                    )
                                                }
                                            />
                                            <div className="flex shrink-0 flex-col gap-1">
                                                <button
                                                    type="button"
                                                    className="btn btn-xs btn-ghost px-1.5"
                                                    aria-label={`Naikkan butir ${index + 1}`}
                                                    disabled={index === 0}
                                                    onClick={() =>
                                                        moveClause(index, -1)
                                                    }
                                                >
                                                    <ArrowUp className="size-3.5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-xs btn-ghost px-1.5"
                                                    aria-label={`Turunkan butir ${index + 1}`}
                                                    disabled={
                                                        index ===
                                                        agreementClauses.length -
                                                            1
                                                    }
                                                    onClick={() =>
                                                        moveClause(index, 1)
                                                    }
                                                >
                                                    <ArrowDown className="size-3.5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-xs btn-ghost text-error px-1.5"
                                                    aria-label={`Hapus butir ${index + 1}`}
                                                    onClick={() =>
                                                        removeClauseAt(index)
                                                    }
                                                >
                                                    <Trash2 className="size-3.5" />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>

                        {/* Bagian 2: Dokumen Wajib Unggah (Selain Perjanjian) */}
                        {docExempt ? (
                            <div className="alert alert-success text-sm">
                                <CheckCircle2 className="size-4 shrink-0" />
                                <span>
                                    Peserta{' '}
                                    <strong>
                                        {CATEGORY_LABELS[category] ?? category}
                                    </strong>{' '}
                                    tidak wajib mengunggah berkas dokumen
                                    pendaftaran fisik (cukup butir pernyataan
                                    persetujuan di atas bila diaktifkan).
                                </span>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <fieldset className="space-y-2">
                                    <legend className="text-sm font-medium">
                                        Dokumen tambahan wajib diunggah
                                        pendaftar (opsional)
                                    </legend>
                                    <p className="text-base-content/65 text-xs">
                                        Surat Perjanjian Penghuni sudah
                                        dipisahkan ke bagian Perjanjian Digital
                                        di atas. Centang di bawah hanya jika
                                        jalur ini mewajibkan unggah berkas
                                        tambahan.
                                    </p>
                                    <div className="grid gap-2 sm:grid-cols-2">
                                        {STANDARD_DOC_KINDS.map(
                                            ({ key, label }) => (
                                                <label
                                                    key={key}
                                                    className="bg-base-200/40 border-base-300 flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm"
                                                >
                                                    <input
                                                        type="checkbox"
                                                        className="checkbox checkbox-sm"
                                                        checked={selectedDocs.includes(
                                                            key,
                                                        )}
                                                        onChange={(e) =>
                                                            toggleDocument(
                                                                key,
                                                                e.target
                                                                    .checked,
                                                            )
                                                        }
                                                    />
                                                    <span>{label}</span>
                                                </label>
                                            ),
                                        )}
                                        {visibleCustomDocs.map((kind) => (
                                            <div
                                                key={kind}
                                                className="bg-base-200/40 border-base-300 flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm"
                                            >
                                                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                                                    <input
                                                        type="checkbox"
                                                        className="checkbox checkbox-sm shrink-0"
                                                        checked={selectedDocs.includes(
                                                            kind,
                                                        )}
                                                        onChange={(e) =>
                                                            toggleDocument(
                                                                kind,
                                                                e.target
                                                                    .checked,
                                                            )
                                                        }
                                                    />
                                                    <span className="truncate">
                                                        {formatDocumentLabel(
                                                            kind,
                                                        )}
                                                    </span>
                                                </label>
                                                <button
                                                    type="button"
                                                    className="btn btn-xs btn-ghost text-error shrink-0 px-1.5"
                                                    aria-label={`Hapus jenis berkas ${formatDocumentLabel(kind)}`}
                                                    onClick={() =>
                                                        removeCustomDocumentKind(
                                                            kind,
                                                        )
                                                    }
                                                >
                                                    <Trash2 className="size-3.5" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
                                        <input
                                            type="text"
                                            aria-label="Tambah jenis berkas baru"
                                            className="input input-bordered input-sm flex-1"
                                            placeholder="Tambah jenis berkas baru (contoh: Surat Keterangan Sehat, Paspor, LoA)"
                                            value={newDocInput}
                                            onChange={(e) => {
                                                setNewDocInput(e.target.value);
                                                if (newDocError) {
                                                    setNewDocError(null);
                                                }
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    addCustomDocumentKind();
                                                }
                                            }}
                                        />
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline btn-primary shrink-0 gap-1"
                                            onClick={addCustomDocumentKind}
                                        >
                                            <Plus className="size-3.5" />
                                            <span>Tambah Jenis Berkas</span>
                                        </button>
                                    </div>
                                    {newDocError && (
                                        <p
                                            role="alert"
                                            className="text-error text-xs font-medium"
                                        >
                                            {newDocError}
                                        </p>
                                    )}
                                </fieldset>

                                {templateKinds.length > 0 && (
                                    <div className="border-base-200 space-y-2 border-t pt-3">
                                        <p className="text-sm font-medium">
                                            Template Dokumen Resmi (Word / PDF)
                                        </p>
                                        <p className="text-base-content/70 text-xs">
                                            Unggah format resmi untuk dokumen
                                            tambahan yang diwajibkan pada jalur
                                            ini.
                                        </p>
                                        {templateError && (
                                            <p
                                                role="alert"
                                                className="alert alert-error py-2 text-xs"
                                            >
                                                {templateError}
                                            </p>
                                        )}
                                        <div className="space-y-2">
                                            {templateKinds.map((kind) => {
                                                const tpl = templates.find(
                                                    (t) =>
                                                        t.category ===
                                                            category &&
                                                        t.kind === kind,
                                                );
                                                return (
                                                    <div
                                                        key={kind}
                                                        className="bg-base-200/40 flex min-w-0 flex-wrap items-center justify-between gap-2 overflow-hidden rounded-lg p-2.5 text-xs"
                                                    >
                                                        <div className="min-w-0">
                                                            <strong className="text-sm">
                                                                {formatDocumentLabel(
                                                                    kind,
                                                                )}
                                                            </strong>
                                                            <span className="text-base-content/70 block break-all">
                                                                {tpl
                                                                    ? `Tersedia: ${tpl.original_name}`
                                                                    : 'Belum ada template'}
                                                            </span>
                                                        </div>
                                                        <div className="flex max-w-full flex-wrap items-center gap-2">
                                                            {tpl && (
                                                                <>
                                                                    <a
                                                                        className="btn btn-xs btn-outline"
                                                                        href={`/residence-process/templates/${category}/${kind}`}
                                                                    >
                                                                        Unduh
                                                                    </a>
                                                                    <button
                                                                        type="button"
                                                                        className="btn btn-xs btn-ghost text-error"
                                                                        onClick={() =>
                                                                            setDeletingTemplate(
                                                                                tpl,
                                                                            )
                                                                        }
                                                                    >
                                                                        Hapus
                                                                    </button>
                                                                </>
                                                            )}
                                                            <input
                                                                type="file"
                                                                accept=".doc,.docx,.pdf,.odt,.rtf"
                                                                aria-label={`Unggah template ${kind}`}
                                                                disabled={
                                                                    templateBusy ===
                                                                    kind
                                                                }
                                                                className="file-input file-input-xs max-w-52"
                                                                onChange={(
                                                                    e,
                                                                ) => {
                                                                    const file =
                                                                        e.target
                                                                            .files?.[0];
                                                                    if (!file)
                                                                        return;
                                                                    setTemplateError(
                                                                        null,
                                                                    );
                                                                    setTemplateBusy(
                                                                        kind,
                                                                    );
                                                                    router.post(
                                                                        '/residence-process/templates',
                                                                        {
                                                                            category,
                                                                            kind,
                                                                            file,
                                                                        },
                                                                        {
                                                                            forceFormData: true,
                                                                            preserveScroll: true,
                                                                            onError:
                                                                                (
                                                                                    errs,
                                                                                ) =>
                                                                                    setTemplateError(
                                                                                        String(
                                                                                            Object.values(
                                                                                                errs,
                                                                                            )[0] ??
                                                                                                'Gagal mengunggah template.',
                                                                                        ),
                                                                                    ),
                                                                            onFinish:
                                                                                () =>
                                                                                    setTemplateBusy(
                                                                                        null,
                                                                                    ),
                                                                        },
                                                                    );
                                                                    e.target.value =
                                                                        '';
                                                                }}
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="border-base-300 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                        <button
                            type="button"
                            className="btn btn-outline gap-1.5"
                            onClick={() => setWizardStep(2)}
                        >
                            <ArrowLeft className="size-4" />
                            <span>Sebelumnya</span>
                        </button>
                        <button
                            type="button"
                            className="btn btn-primary gap-1.5"
                            onClick={() => setWizardStep(4)}
                        >
                            <span>Lanjut: Grup Pendaftaran</span>
                            <ArrowRight className="size-4" />
                        </button>
                    </div>
                </WorkflowPanel>
            )}

            {/* STEP 4: Grup Pendaftaran (WhatsApp) */}
            {wizardStep === 4 && (
                <WorkflowPanel
                    title={`Tahap 4 — Grup Pendaftaran (${CATEGORY_LABELS[category] ?? category})`}
                    subtitle="Masukkan tautan grup WhatsApp pendaftaran khusus untuk kategori ini. Tautan akan ditampilkan kepada pendaftar pada tahap check-in (Tahap 5)."
                >
                    <div className="border-base-300 bg-base-200/30 space-y-4 rounded-xl border p-4">
                        <div className="flex items-start gap-3">
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-300">
                                <MessageCircle className="size-5" />
                            </span>
                            <div className="min-w-0 flex-1 space-y-1">
                                <label
                                    htmlFor="policy-whatsapp-group-url"
                                    className="block text-sm font-semibold"
                                >
                                    Link Grup WhatsApp Pendaftaran (opsional)
                                </label>
                                <p className="text-base-content/70 text-xs">
                                    Setiap kategori pendaftaran dapat memiliki
                                    grup WhatsApp masing-masing agar koordinasi
                                    jadwal check-in, pengambilan kunci, dan
                                    pengumuman resmi lebih terarah. Kosongkan
                                    jika kategori ini belum memiliki grup.
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <input
                                id="policy-whatsapp-group-url"
                                type="url"
                                className={`${fieldInputClass} flex-1`}
                                placeholder="https://chat.whatsapp.com/..."
                                maxLength={500}
                                value={
                                    form.data.settings.whatsapp_group_url ?? ''
                                }
                                onChange={(e) =>
                                    form.setData('settings', {
                                        ...form.data.settings,
                                        whatsapp_group_url: e.target.value,
                                    })
                                }
                            />
                            {hasValidWhatsappUrl && (
                                <a
                                    href={trimmedWhatsappUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="btn btn-outline btn-sm shrink-0 gap-1.5"
                                >
                                    <ExternalLink className="size-3.5" />
                                    <span>Coba Buka Tautan</span>
                                </a>
                            )}
                        </div>

                        {trimmedWhatsappUrl !== '' && !hasValidWhatsappUrl && (
                            <p
                                role="alert"
                                className="text-warning text-xs font-medium"
                            >
                                Pastikan tautan diawali dengan{' '}
                                <code>https://</code> atau <code>http://</code>{' '}
                                (contoh:{' '}
                                <code>https://chat.whatsapp.com/...</code>).
                            </p>
                        )}
                        {(
                            form.errors as Record<string, string | undefined>
                        )['settings.whatsapp_group_url'] && (
                            <p
                                role="alert"
                                className="text-error text-xs font-medium"
                            >
                                {
                                    (
                                        form.errors as Record<
                                            string,
                                            string | undefined
                                        >
                                    )['settings.whatsapp_group_url']
                                }
                            </p>
                        )}

                        {hasValidWhatsappUrl && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
                                <span className="flex min-w-0 items-center gap-2">
                                    <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                                    <span className="truncate">
                                        Pratinjau: tombol{' '}
                                        <strong>Gabung Grup WA</strong> akan
                                        muncul di Tahap 5 (Check-in) pendaftar.
                                    </span>
                                </span>
                                <span className="truncate font-mono opacity-80">
                                    {trimmedWhatsappUrl}
                                </span>
                            </div>
                        )}
                    </div>

                    <div className="border-base-300 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                        <button
                            type="button"
                            className="btn btn-outline gap-1.5"
                            onClick={() => setWizardStep(3)}
                        >
                            <ArrowLeft className="size-4" />
                            <span>Sebelumnya</span>
                        </button>
                        <button
                            type="button"
                            className="btn btn-primary gap-1.5"
                            onClick={() => setWizardStep(5)}
                        >
                            <span>Lanjut: Ringkasan &amp; Publikasi</span>
                            <ArrowRight className="size-4" />
                        </button>
                    </div>
                </WorkflowPanel>
            )}

            {/* STEP 5: Ringkasan & Konfirmasi Publikasi */}
            {wizardStep === 5 && (
                <WorkflowPanel
                    title="Tahap 5 — Ringkasan & Konfirmasi Pembukaan"
                    subtitle="Periksa kembali konfigurasi di bawah sebelum mempublikasikan pembukaan pendaftaran."
                >
                    <dl className="divide-base-200 border-base-300 divide-y rounded-xl border text-sm">
                        <div className="grid gap-1 px-4 py-3 sm:grid-cols-3">
                            <dt className="text-base-content/70">Kategori</dt>
                            <dd className="font-semibold sm:col-span-2">
                                {CATEGORY_LABELS[category] ?? category}
                            </dd>
                        </div>
                        <div className="grid gap-1 px-4 py-3 sm:grid-cols-3">
                            <dt className="text-base-content/70">
                                Jadwal &amp; Batas Waktu
                            </dt>
                            <dd className="font-medium sm:col-span-2">
                                {alwaysOpen
                                    ? 'Selalu Dibuka Setiap Hari (Tanpa Batas Waktu)'
                                    : form.data.settings.registration_deadline
                                      ? `${toWibInputValue(form.data.settings.registration_deadline).replace('T', ' ')} WIB`
                                      : 'Tanpa batas waktu otomatis'}
                            </dd>
                        </div>
                        <div className="grid gap-1 px-4 py-3 sm:grid-cols-3">
                            <dt className="text-base-content/70">
                                Gedung Dibuka ({selectedBuildingIds.length})
                            </dt>
                            <dd className="sm:col-span-2">
                                {ready
                                    .filter((b) =>
                                        selectedBuildingIds.includes(b.id),
                                    )
                                    .map((b) => b.name)
                                    .join(', ') || '-'}
                            </dd>
                        </div>
                        <div className="grid gap-1 px-4 py-3 sm:grid-cols-3">
                            <dt className="text-base-content/70">
                                Perjanjian Penghuni (Popup Digital)
                            </dt>
                            <dd className="sm:col-span-2">
                                {nonEmptyClauseCount > 0
                                    ? `${nonEmptyClauseCount} butir pernyataan persetujuan aktif`
                                    : 'Tidak ada butir pernyataan'}
                            </dd>
                        </div>
                        <div className="grid gap-1 px-4 py-3 sm:grid-cols-3">
                            <dt className="text-base-content/70">
                                Dokumen Wajib Unggah
                            </dt>
                            <dd className="sm:col-span-2">
                                {docExempt || selectedDocs.length === 0
                                    ? 'Tidak ada berkas fisik wajib diunggah'
                                    : selectedDocs
                                          .map((k) => formatDocumentLabel(k))
                                          .join(', ')}
                            </dd>
                        </div>
                        <div className="grid gap-1 px-4 py-3 sm:grid-cols-3">
                            <dt className="text-base-content/70">
                                Grup WhatsApp Pendaftaran
                            </dt>
                            <dd className="min-w-0 sm:col-span-2">
                                {hasValidWhatsappUrl ? (
                                    <a
                                        href={trimmedWhatsappUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="link link-primary inline-flex max-w-full items-center gap-1 break-all"
                                    >
                                        <span>{trimmedWhatsappUrl}</span>
                                        <ExternalLink className="size-3.5 shrink-0" />
                                    </a>
                                ) : (
                                    <span className="text-base-content/60">
                                        Tidak diatur (opsional)
                                    </span>
                                )}
                            </dd>
                        </div>
                    </dl>

                    <div className="border-base-300 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                        <button
                            type="button"
                            className="btn btn-outline gap-1.5"
                            onClick={() => setWizardStep(4)}
                        >
                            <ArrowLeft className="size-4" />
                            <span>Sebelumnya</span>
                        </button>
                        <div className="flex flex-wrap gap-2">
                            {hasOpenFlag && !alwaysOpen && (
                                <button
                                    type="button"
                                    className="btn btn-outline btn-error"
                                    disabled={form.processing}
                                    onClick={() => setConfirmCloseOpen(true)}
                                >
                                    Tutup Pendaftaran
                                </button>
                            )}
                            <button
                                type="button"
                                className="btn btn-primary"
                                disabled={
                                    form.processing ||
                                    selectedBuildingIds.length === 0
                                }
                                onClick={() => changeStatus(true)}
                            >
                                {isOpen
                                    ? 'Simpan & Perbarui Konfigurasi'
                                    : 'Buka Pendaftaran Sekarang'}
                            </button>
                        </div>
                    </div>
                </WorkflowPanel>
            )}

            <Modal
                open={addBuildingModalOpen}
                onClose={() => {
                    if (!attachingBuildingId) {
                        setAddBuildingModalOpen(false);
                    }
                }}
                title={`Tambah Gedung — ${CATEGORY_LABELS[category] ?? category}`}
            >
                <div className="space-y-4 text-sm">
                    <p className="text-base-content/70 text-xs">
                        Pilih gedung yang ingin ditambahkan agar dapat dibuka
                        pada kategori{' '}
                        <strong>{CATEGORY_LABELS[category] ?? category}</strong>
                        . Tarif dan tipe kamar gedung akan otomatis ditarik dari
                        Data Master.
                    </p>
                    {attachBuildingError && (
                        <p
                            role="alert"
                            className="alert alert-error py-2 text-xs"
                        >
                            {attachBuildingError}
                        </p>
                    )}
                    {availableBuildingsToAdd.length === 0 ? (
                        <p className="bg-base-200/50 border-base-300 text-base-content/70 rounded-xl border p-3.5 text-xs">
                            Seluruh gedung di Data Master sudah terdaftar pada
                            kategori ini.
                        </p>
                    ) : (
                        <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                            {availableBuildingsToAdd.map((item) => {
                                const genderLabel =
                                    item.gender_peruntukan === 'perempuan'
                                        ? 'Khusus Perempuan'
                                        : item.gender_peruntukan === 'laki_laki'
                                          ? 'Khusus Laki-laki'
                                          : 'Campur';
                                const busy = attachingBuildingId === item.id;
                                return (
                                    <div
                                        key={item.id}
                                        className="border-base-300 bg-base-100 flex items-center justify-between gap-3 rounded-xl border p-3"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold">
                                                {item.nama_gedung}
                                            </p>
                                            <p className="text-base-content/65 text-xs">
                                                Kode {item.kode_gedung} ·{' '}
                                                {genderLabel}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            className="btn btn-xs btn-primary shrink-0 gap-1"
                                            disabled={
                                                attachingBuildingId !== null
                                            }
                                            onClick={() =>
                                                attachBuildingToCategory(
                                                    item.id,
                                                )
                                            }
                                        >
                                            <Plus className="size-3.5" />
                                            <span>
                                                {busy
                                                    ? 'Menambahkan...'
                                                    : 'Tambahkan'}
                                            </span>
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    <div className="flex justify-end pt-1">
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={attachingBuildingId !== null}
                            onClick={() => setAddBuildingModalOpen(false)}
                        >
                            Tutup
                        </button>
                    </div>
                </div>
            </Modal>

            {confirmCloseOpen && !alwaysOpen && (
                <ConfirmDialog
                    open
                    onClose={() => setConfirmCloseOpen(false)}
                    onConfirm={() => changeStatus(false)}
                    loading={form.processing}
                    title="Tutup Pendaftaran Kategori Ini?"
                    message={`Calon penghuni pada kategori ${CATEGORY_LABELS[category] ?? category} tidak akan dapat mengajukan pendaftaran baru setelah ditutup.`}
                    confirmLabel="Ya, Tutup Pendaftaran"
                />
            )}

            {deletingTemplate && (
                <ConfirmDialog
                    open
                    onClose={() => setDeletingTemplate(null)}
                    onConfirm={confirmDeleteTemplate}
                    loading={templateBusy === deletingTemplate.id}
                    title="Hapus Template Dokumen?"
                    message={`Template "${deletingTemplate.original_name}" akan dihapus dari sistem. Tindakan ini tidak dapat dibatalkan.`}
                    confirmLabel="Hapus Template"
                />
            )}

            {!upcomingPeriod && (
                <Modal
                    open={activateUpcomingModalOpen}
                    onClose={() => {
                        if (!activatingUpcoming) {
                            setActivateUpcomingModalOpen(false);
                        }
                    }}
                    title="Aktifkan Pendaftaran Tahun Ajaran Baru"
                >
                    <div className="space-y-4 text-sm">
                        <div className="border-primary/25 bg-primary/5 space-y-1.5 rounded-xl border p-3.5">
                            <p className="font-semibold">
                                Tahun Ajaran Baru:{' '}
                                <span className="text-primary">
                                    {nextAcademicYearPreview?.nama_periode ??
                                        'Otomatis berikutnya'}
                                </span>
                            </p>
                            {nextAcademicYearPreview && (
                                <p className="text-base-content/75 text-xs">
                                    Rentang periode otomatis:{' '}
                                    <strong>
                                        {formatDate(
                                            nextAcademicYearPreview.tanggal_mulai,
                                        )}{' '}
                                        s.d.{' '}
                                        {formatDate(
                                            nextAcademicYearPreview.tanggal_selesai,
                                        )}
                                    </strong>{' '}
                                    (1 Juli – 30 Juni) · Angkatan Mahasiswa
                                    Baru:{' '}
                                    <strong>
                                        {nextAcademicYearPreview.angkatan_maba}
                                    </strong>
                                </p>
                            )}
                        </div>

                        <ul className="text-base-content/80 list-disc space-y-1.5 pl-5 text-xs leading-relaxed">
                            <li>
                                Pendaftar mahasiswa baru angkatan{' '}
                                <strong>
                                    {nextAcademicYearPreview?.angkatan_maba ??
                                        'baru'}
                                </strong>{' '}
                                otomatis dicatat sebagai{' '}
                                <strong>Mahasiswa Binaan</strong>, sedangkan
                                Mahasiswa Binaan tahun berjalan yang mendaftar
                                lanjut menjadi <strong>Mahasiswa Hunian</strong>{' '}
                                (pilihan tarif per 6 bulan terbuka).
                            </li>
                            <li>
                                Penghuni <strong>Mahasiswa Hunian</strong> saat
                                ini tetap menghuni otomatis hingga check-out
                                tanpa perlu mendaftar ulang.
                            </li>
                            <li>
                                Seluruh slot Mahasiswa Binaan tahun berjalan
                                dianggap kosong pada pemetaan &amp; pilihan
                                kamar Tahun Ajaran Baru. Menu{' '}
                                <strong>Pemetaan / Monitoring Kamar</strong>{' '}
                                akan memisahkan tampilan Tahun Ajaran Sekarang
                                dan Tahun Ajaran Baru hingga otomatis beralih
                                pada 1 Juli.
                            </li>
                            <li>
                                Email pemberitahuan &amp; pop-up login otomatis
                                dikirim ke{' '}
                                <strong>
                                    {activeBinaanCount} Mahasiswa Binaan aktif
                                </strong>
                                .
                            </li>
                        </ul>

                        {activateUpcomingError && (
                            <p
                                role="alert"
                                className="alert alert-error py-2 text-xs"
                            >
                                {activateUpcomingError}
                            </p>
                        )}

                        <div className="flex flex-wrap justify-end gap-2 pt-1">
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                disabled={activatingUpcoming}
                                onClick={() =>
                                    setActivateUpcomingModalOpen(false)
                                }
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={activatingUpcoming}
                                onClick={confirmActivateUpcomingPeriod}
                            >
                                {activatingUpcoming
                                    ? 'Mengaktifkan...'
                                    : `Ya, Aktifkan TA ${nextAcademicYearPreview?.nama_periode ?? 'Baru'}`}
                            </button>
                        </div>
                    </div>
                </Modal>
            )}

            <Modal
                open={showPeriodWarningModal}
                onClose={() => setPeriodWarningDismissed(true)}
                title="Perhatian: Periode Tahun Ajaran"
            >
                <div className="space-y-4 text-sm">
                    <div className="alert alert-warning items-start">
                        <AlertTriangle
                            className="mt-0.5 size-5 shrink-0"
                            aria-hidden="true"
                        />
                        <div className="space-y-1">
                            <p className="font-semibold">
                                {activePeriodExpired
                                    ? `Periode aktif "${activePeriod?.nama_periode}" sudah melewati tanggal berakhir (${formatDate(activePeriod?.tanggal_selesai)}).`
                                    : 'Belum ada periode tahun ajaran yang aktif di Data Master.'}
                            </p>
                            <p className="text-xs opacity-90">
                                Untuk membuka pendaftaran kategori berbasis
                                periode (seperti Lokal non-KIP-K atau Lokal
                                KIP-K), pastikan periode tahun ajaran baru sudah
                                dibuat dan diaktifkan terlebih dahulu di menu
                                Data Master → Periode.
                            </p>
                        </div>
                    </div>
                    <p className="text-base-content/70 text-xs">
                        Catatan: Untuk kategori yang tidak terikat tahun ajaran
                        (seperti <strong>ASN / Dosen</strong>,{' '}
                        <strong>Internasional</strong>,{' '}
                        <strong>Summer Course</strong>, atau{' '}
                        <strong>Penyewa Umum</strong>), pendaftaran otomatis
                        selalu terbuka sepanjang tahun.
                    </p>
                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setPeriodWarningDismissed(true)}
                        >
                            Mengerti, Tutup
                        </button>
                        {periodsUrl && (
                            <Link
                                href={periodsUrl}
                                className="btn btn-primary btn-sm"
                            >
                                Buat / Kelola Periode Baru
                            </Link>
                        )}
                    </div>
                </div>
            </Modal>
        </div>
    );
}
