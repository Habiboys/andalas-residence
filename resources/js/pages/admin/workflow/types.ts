import type { PublicBookingCatalog } from '@/andalas/components/PublicStayBookingSection';

export type Building = {
    id: string;
    nama_gedung: string;
    kode_gedung: string;
    gender_peruntukan?: string | null;
    settings_url?: string | null;
};

export type Room = {
    id: string;
    nomor_kamar: string;
    tipe_kamar?: string | null;
    kapasitas: number;
    available_places?: number;
    room_gender?: string | null;
    estimated_total?: number | null;
    estimated_unit_rate?: number | null;
    lantai: {
        id?: string;
        nomor_lantai?: number;
        nama_lantai?: string;
        gedung: Building;
    };
};

export type Program = {
    id: string;
    name: string;
    jenjang: string;
    departemen_id?: string;
};

export type FacultyItem = { id: string; name: string };
export type DepartemenItem = { id: string; name: string; faculty_id: string };

export type Invoice = {
    id: string;
    nomor: string;
    total: string;
    total_dibayar: string;
    sponsor_total: string;
    sponsor_paid: string;
    mahasiswa?: { user: { nama: string } };
    pembayaran?: Array<{
        id: string;
        kode_transaksi: string;
        nominal: string | number;
        status: string;
        tanggal_bayar?: string | null;
        created_at?: string | null;
    }>;
    registration?: {
        id: string;
        tagihan_id?: string | null;
        residence_application_id?: string | null;
    } | null;
};

export type Document = {
    id: string;
    kind: string;
    version: number;
    path?: string;
    status: string;
    notes?: string;
    reviewed_at?: string;
    reviewer?: { nama: string };
};

export type Decision = {
    id: string;
    kind: string;
    status: string;
    reason: string;
    terms?: {
        notes?: string;
        requires_configuration?: boolean;
        amendment_id?: string;
        agreement_kind?: string;
        initial_amount?: number;
        schedule?: Array<{ jatuh_tempo: string; jumlah: number }>;
    };
};

export type Rate = {
    gedung_id: string;
    type: string;
    unit: string;
    unit_label?: string | null;
    duration_days?: number | null;
    amount: string;
    room_amount: string;
};

export type Settings = {
    open: boolean;
    always_open?: boolean;
    documents: string[];
    agreement_clauses?: string[];
    building_ids: string[];
    rates: Rate[];
    month_days: number;
    day_basis: string;
    monthly_allowed: boolean;
    registration_deadline?: string | null;
    whatsapp_group_url?: string | null;
};

export type KipkRecipientItem = {
    id: string;
    nim: string;
    nama: string;
    angkatan?: number | string | null;
};

export type Policy = {
    id: string;
    category: string;
    version: number;
    settings: Settings;
    published_at?: string;
};

export type Registration = {
    id: string;
    workflow_version: number | null;
    status: string;
    is_kipk: boolean;
    funding: string;
    stay_kind: string;
    rate_unit: string;
    student_profile: { user: { nama: string; nim_nip: string } };
    reserved_room?: Room;
    starts_at?: string | null;
    ends_at?: string | null;
    ended_at?: string | null;
    agreement_accepted_at?: string | null;
    agreement_clauses?: string[] | null;
    completed_at?: string;
    checked_in_at?: string;
    keys_returned_at?: string;
    end_notified_at?: string;
    kipk_disbursed_at?: string;
    historical_confirmed_at?: string;
    allocation_status: string;
    policy?: Policy;
    documents: Document[];
    decisions: Decision[];
    blockers: string[];
    check_in_blockers?: string[];
    can_operate: boolean;
    can_review_documents?: boolean;
    can_submit: boolean;
    can_cancel?: boolean;
    payment_unlocked?: boolean;
    checkout_request?: { inspection?: { status: string } };
    tagihan?: Invoice;
    billing_basis: string;
    room_contract_id?: string;
    room_contract?: { id: string; members: string[]; total: string };
    contract_candidates?: Array<{ id: string; name: string }>;
    checkin_classification?: string;
    amendments?: Array<{
        id: string;
        kind: string;
        reason: string;
        created_at: string;
    }>;
    cash_refunds?: Array<{
        id: string;
        amount: string;
        status: string;
        recipient_name?: string | null;
        returned_at?: string | null;
        notes?: string | null;
        officer?: { nama: string } | null;
    }>;
};

export type Application = {
    id: string;
    number: string;
    kind: string;
    institution: string | null;
    letter_path?: string;
    recipient_email: string;
    approved_at?: string;
    ends_at: string;
    registrations: Array<{ id: string; tagihan?: Invoice }>;
};

export type Reference = {
    id: string;
    reference: string;
    source: string;
    evidence_path?: string | null;
    paid_at?: string | null;
    created_at?: string | null;
};

export type TemplateItem = {
    id: string;
    category: string;
    kind: string;
    original_name: string;
    updated_at?: string;
};

export type PaymentProof = {
    id: string;
    kode_transaksi: string;
    tagihan_id?: string;
    nominal: string;
    jenis_pembayaran?: string;
    rekening_tujuan?: string | null;
    nama_bank?: string | null;
    nomor_rekening_pengirim?: string | null;
    atas_nama_pengirim?: string | null;
    status?: string;
    tanggal_bayar?: string | null;
    created_at?: string | null;
    mahasiswa: { user: { nama: string; nim_nip?: string } };
    tagihan?: {
        id: string;
        nomor: string;
        total: string | number;
        total_dibayar: string | number;
        status: string;
    } | null;
};

export type InvoiceGroupItem = {
    id: string;
    nomor: string;
    sent_at?: string;
    delivery_status?: string;
    residence_application_id?: string;
};

export type PublicStay = {
    id: string;
    stay_kind: string;
    starts_at: string;
    ends_at: string;
    ended_at?: string | null;
    checked_in_at?: string | null;
    keys_returned_at?: string | null;
    status: string;
    student_profile?: { user?: { nama: string; nim_nip: string } };
    application?: { number?: string | null; institution?: string | null } | null;
    reserved_room?: Room | null;
    placement?: { status: string; kamar?: Room } | null;
    tagihan?: Invoice | null;
};

export type WorkflowProps = {
    role?: string;
    studentView?: boolean;
    detailMode?: boolean;
    section?: string;
    filters?: {
        search?: string;
        status?: string;
        category?: string;
    };
    pendingRoomContracts?: Registration[];
    registrations: {
        last_page: number;
        data: Registration[];
        links: Array<{ url: string | null; label: string; active: boolean }>;
    };
    summary: Record<string, number>;
    manager: boolean;
    finance: boolean;
    leader: boolean;
    gender?: string;
    no_hp?: string;
    client_profile_category?: string;
    programs: Program[];
    buildings: Building[];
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
    policyCatalog: Record<
        string,
        Array<{ id: string; name: string; rates: Rate[]; issue: string | null }>
    >;
    defaultAgreementClauses?: Record<string, string[]>;
    rooms: Room[];
    policies: Policy[];
    templates?: TemplateItem[];
    kipkRecipients?: KipkRecipientItem[];
    applications: Application[];
    reconciliations: Reference[];
    invoices: Invoice[];
    paymentProofs: PaymentProof[];
    invoiceGroups: InvoiceGroupItem[];
    publicStays?: PublicStay[];
    publicBookingCatalog?: PublicBookingCatalog;
};

export const ALWAYS_OPEN_CATEGORIES = [
    'international',
    'summer_course',
    'non_student',
    'asn',
] as const;

export const DOCUMENT_EXEMPT_CATEGORIES = [
    'summer_course',
    'non_student',
] as const;

export const CATEGORY_LABELS: Record<string, string> = {
    local_non_kipk: 'Lokal non-KIP-K',
    local_kipk: 'Lokal KIP-K',
    international: 'Internasional / S2 / S3',
    postgraduate: 'S2 / S3 mandiri',
    summer_course: 'Summer Course',
    non_student: 'Penyewa Umum',
    asn: 'ASN / Dosen (Rusun ASN)',
};

export const WORKFLOW_STATUS_LABELS: Record<string, string> = {
    submitted: 'Diajukan',
    accepted: 'Diterima',
    rejected: 'Ditolak',
    waiting: 'Menunggu kamar',
    held: 'Direservasi',
    allocated: 'Kamar dialokasikan',
    admin_occupied: 'Terisi Administratif',
    occupied: 'Menghuni',
    released: 'Selesai fisik',
    pending: 'Menunggu keputusan',
    approved: 'Disetujui',
    valid: 'Sudah diperiksa · Valid',
    uploaded: 'Belum diperiksa',
    revision: 'Sudah diperiksa · Perlu revisi',
    unmatched: 'Belum dicocokkan',
    matched: 'Sudah dibukukan',
};

export const DECISION_LABELS: Record<string, string> = {
    full: 'Bayar penuh',
    installment: 'Cicilan',
    defer: 'Penundaan pembayaran',
    monthly: 'Skema pembayaran bulanan',
    scholarship_receivable: 'Piutang beasiswa (Internasional / S2 / S3)',
    period_scheme: 'Skema periode (Bulan / 6 Bulan / Tahun)',
    transfer_permission: 'Izin berdasarkan bukti transfer',
};

export const STANDARD_DOC_KINDS: Array<{ key: string; label: string }> = [
    { key: 'ktp', label: 'KTP / Identitas Resmi' },
    { key: 'pernyataan_ortu', label: 'Surat Pernyataan Orang Tua / Wali' },
    { key: 'kipk_rekomendasi', label: 'Kartu Peserta KIP-K' },
    { key: 'pas_foto', label: 'Pas Foto Formal' },
];

export function formatDocumentLabel(kind: string): string {
    if (kind === 'perjanjian') {
        return 'Surat Perjanjian Hunian (Arsip)';
    }
    const matched = STANDARD_DOC_KINDS.find((item) => item.key === kind);
    if (matched) {
        return matched.label;
    }
    if (kind.startsWith('pembiayaan_')) {
        return 'Perjanjian Pembiayaan / Cicilan';
    }
    return kind.replaceAll('_', ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function newReference(): string {
    return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (digit) =>
        (
            Number(digit) ^
            (crypto.getRandomValues(new Uint8Array(1))[0] &
                (15 >> (Number(digit) / 4)))
        ).toString(16),
    );
}
