import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vite-plus/test';
import PoliciesTab from './PoliciesTab';

vi.mock('@inertiajs/react', () => ({
    router: {
        reload: vi.fn(),
        post: vi.fn(),
        delete: vi.fn(),
    },
    useForm: (initial: Record<string, unknown>) => ({
        data: initial,
        errors: {},
        processing: false,
        setData: vi.fn(),
        transform: vi.fn(),
        post: vi.fn(),
        clearErrors: vi.fn(),
    }),
}));

vi.mock('@/actions/App/Http/Controllers/ResidenceWorkflowController', () => ({
    policy: { url: () => '/residence-process/policies' },
    attachPolicyBuilding: { url: () => '/residence-process/policies/buildings' },
    activateUpcomingPeriod: {
        url: () => '/residence-process/periods/activate-upcoming',
    },
}));

it('shows Kedaluwarsa instead of Dibuka when an open policy deadline is in the past and shows Dibuka for future WIB deadline', () => {
    const html = renderToStaticMarkup(
        <PoliciesTab
            buildings={[]}
            policyCatalog={{
                local_non_kipk: [],
                local_kipk: [],
                international: [],
                summer_course: [],
                non_student: [],
            }}
            policies={[
                {
                    id: 'pol-1',
                    category: 'local_non_kipk',
                    version: 3,
                    published_at: '2026-11-10T01:00:00Z',
                    settings: {
                        open: true,
                        documents: ['perjanjian'],
                        building_ids: [],
                        rates: [],
                        month_days: 30,
                        day_basis: 'nights',
                        monthly_allowed: false,
                        registration_deadline: '2025-01-01T08:00:00+07:00',
                    },
                },
                {
                    id: 'pol-2',
                    category: 'local_kipk',
                    version: 1,
                    published_at: '2026-11-17T00:29:00Z',
                    settings: {
                        open: true,
                        documents: ['perjanjian'],
                        building_ids: [],
                        rates: [],
                        month_days: 30,
                        day_basis: 'nights',
                        monthly_allowed: false,
                        registration_deadline: '2099-11-30T07:29:00+07:00',
                    },
                },
            ]}
            masterHousingUrl={null}
        />,
    );

    expect(html).toContain('Kedaluwarsa');
    expect(html).toContain('Ditutup (Kedaluwarsa)');
    expect(html).toContain('Batas waktu pendaftaran jalur ini sudah berakhir');
    expect(html).toContain('Dibuka');
    expect(html).toContain('2025-01-01T08:00');
    expect(html).toContain('Perjanjian &amp; Dokumen');
    expect(html).toContain('Selalu Dibuka (Tanpa Batas Periode Tahun Ajaran)');
});

it('shows expired active period warning modal and formatted dates without raw ISO string', () => {
    const html = renderToStaticMarkup(
        <PoliciesTab
            buildings={[]}
            policyCatalog={{
                local_non_kipk: [],
                local_kipk: [],
                international: [],
                summer_course: [],
                non_student: [],
                asn: [],
            }}
            policies={[]}
            activePeriod={{
                id: 'p-old',
                nama_periode: '2024/2025',
                tanggal_mulai: '2024-08-01T00:00:00.000000Z',
                tanggal_selesai: '2025-07-31T00:00:00.000000Z',
            }}
            masterHousingUrl={null}
        />,
    );

    expect(html).toContain('Periode Berakhir');
    expect(html).toContain('Perhatian: Periode Tahun Ajaran');
    expect(html).not.toContain('2024-08-01T00:00:00.000000Z');
    expect(html).not.toContain('2025-07-31T00:00:00.000000Z');
});

it('offers Tambah Gedung action in Step 2 when other buildings can be attached to the category', () => {
    const html = renderToStaticMarkup(
        <PoliciesTab
            initialStep={2}
            buildings={[
                { id: 'b-a', kode_gedung: 'A', nama_gedung: '(A) RPX' },
                { id: 'b-c', kode_gedung: 'C', nama_gedung: '(C) Merah Putih' },
            ]}
            policyCatalog={{
                local_non_kipk: [
                    { id: 'b-a', name: '(A) RPX', rates: [], issue: null },
                ],
                local_kipk: [],
                international: [],
                summer_course: [],
                non_student: [],
                asn: [],
            }}
            policies={[]}
            masterHousingUrl={null}
        />,
    );

    expect(html).toContain('Tambah Gedung');
    expect(html).toContain('(A) RPX');
});

it('allows adding custom document checkboxes in Step 3 and omits the monthly scheme checkbox', () => {
    const html = renderToStaticMarkup(
        <PoliciesTab
            initialStep={3}
            buildings={[]}
            policyCatalog={{
                local_non_kipk: [],
                local_kipk: [],
                international: [],
                summer_course: [],
                non_student: [],
                asn: [],
            }}
            policies={[
                {
                    id: 'pol-custom-doc',
                    category: 'local_non_kipk',
                    version: 1,
                    published_at: '2026-11-17T00:29:00Z',
                    settings: {
                        open: true,
                        documents: ['ktp', 'surat_keterangan_sehat'],
                        building_ids: [],
                        rates: [],
                        month_days: 30,
                        day_basis: 'nights',
                        monthly_allowed: true,
                        registration_deadline: null,
                    },
                },
            ]}
            masterHousingUrl={null}
        />,
    );

    expect(html).toContain('Tambah Jenis Berkas');
    expect(html).toContain('Surat Keterangan Sehat');
    expect(html).not.toContain(
        'Izinkan pengajuan skema pembayaran bulanan sesuai syarat',
    );
});

it('renders Step 4 Grup Pendaftaran with WhatsApp group URL input and Step 5 summary row', () => {
    const step4Html = renderToStaticMarkup(
        <PoliciesTab
            initialStep={4}
            buildings={[]}
            policyCatalog={{
                local_non_kipk: [],
                local_kipk: [],
                international: [],
                summer_course: [],
                non_student: [],
                asn: [],
            }}
            policies={[
                {
                    id: 'pol-wa',
                    category: 'local_non_kipk',
                    version: 1,
                    published_at: '2026-11-17T00:29:00Z',
                    settings: {
                        open: true,
                        documents: [],
                        building_ids: [],
                        rates: [],
                        month_days: 30,
                        day_basis: 'nights',
                        monthly_allowed: true,
                        registration_deadline: null,
                        whatsapp_group_url:
                            'https://chat.whatsapp.com/ABC123DEF',
                    },
                },
            ]}
            masterHousingUrl={null}
        />,
    );

    expect(step4Html).toContain('5 Tahap Berurutan');
    expect(step4Html).toContain('Tahap 4 — Grup Pendaftaran');
    expect(step4Html).toContain('Link Grup WhatsApp Pendaftaran (opsional)');
    expect(step4Html).toContain('https://chat.whatsapp.com/ABC123DEF');
    expect(step4Html).toContain('Coba Buka Tautan');

    const step5Html = renderToStaticMarkup(
        <PoliciesTab
            initialStep={5}
            buildings={[]}
            policyCatalog={{
                local_non_kipk: [],
                local_kipk: [],
                international: [],
                summer_course: [],
                non_student: [],
                asn: [],
            }}
            policies={[
                {
                    id: 'pol-wa',
                    category: 'local_non_kipk',
                    version: 1,
                    published_at: '2026-11-17T00:29:00Z',
                    settings: {
                        open: true,
                        documents: [],
                        building_ids: [],
                        rates: [],
                        month_days: 30,
                        day_basis: 'nights',
                        monthly_allowed: true,
                        registration_deadline: null,
                        whatsapp_group_url:
                            'https://chat.whatsapp.com/ABC123DEF',
                    },
                },
            ]}
            masterHousingUrl={null}
        />,
    );

    expect(step5Html).toContain('Tahap 5 — Ringkasan');
    expect(step5Html).toContain('Grup WhatsApp Pendaftaran');
    expect(step5Html).toContain('https://chat.whatsapp.com/ABC123DEF');
});

it('renders Aktifkan Pendaftaran Tahun Ajaran Baru button and switches to active badge once opened', () => {
    const baseProps = {
        buildings: [],
        policyCatalog: {
            local_non_kipk: [],
            local_kipk: [],
            international: [],
            summer_course: [],
            non_student: [],
            asn: [],
        },
        policies: [],
        masterHousingUrl: null,
        activePeriod: {
            id: 'p-2026',
            nama_periode: '2026/2027',
            angkatan_maba: 2026,
            tanggal_mulai: '2026-07-01',
            tanggal_selesai: '2027-06-30',
        },
        nextAcademicYearPreview: {
            nama_periode: '2027/2028',
            angkatan_maba: 2027,
            tanggal_mulai: '2027-07-01',
            tanggal_selesai: '2028-06-30',
        },
        activeBinaanCount: 42,
    };

    const beforeHtml = renderToStaticMarkup(
        <PoliciesTab {...baseProps} upcomingPeriod={null} />,
    );
    expect(beforeHtml).toContain('Aktifkan Pendaftaran Tahun Ajaran Baru');

    const afterHtml = renderToStaticMarkup(
        <PoliciesTab
            {...baseProps}
            upcomingPeriod={{
                id: 'p-2027',
                nama_periode: '2027/2028',
                angkatan_maba: 2027,
                tanggal_mulai: '2027-07-01',
                tanggal_selesai: '2028-06-30',
                registration_opened_at: '2027-04-15T08:00:00Z',
            }}
        />,
    );
    expect(afterHtml).toContain('TA Baru 2027/2028 Aktif');
    expect(afterHtml).not.toContain('Aktifkan Pendaftaran Tahun Ajaran Baru');
});
