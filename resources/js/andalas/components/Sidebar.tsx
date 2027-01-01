import {
    ArrowRightLeft,
    BedDouble,
    Building2,
    Calendar,
    CreditCard,
    Database,
    Eye,
    FileText,
    History,
    Home,
    Inbox,
    KeyRound,
    Landmark,
    List,
    Map,
    Megaphone,
    Package,
    Pencil,
    PieChart,
    QrCode,
    Quote,
    Star,
    Terminal,
    Ticket,
    TrendingUp,
    UserPlus,
    Users,
    Wallet,
    Wrench,
    X,
    type LucideIcon,
} from 'lucide-react';
import { AndalasLogo } from './AndalasLogo';

export type UserRole =
    | 'mahasiswa'
    | 'fasilitator'
    | 'staff_admin'
    | 'admin_layanan'
    | 'admin_aset'
    | 'teknisi'
    | 'pimpinan'
    | 'orang_tua'
    | 'go'
    | 'superadmin';

/*
 * Navigation follows MyUNAND-Akademik: a plain white rail where the active link
 * is a filled primary pill and groups are tiny uppercase headings. Icons use
 * the same lucide set as the rest of the app so there is one icon language.
 */

export interface NavItem {
    label: string;
    page: string;
    icon: LucideIcon;
}

export interface NavGroup {
    group?: string;
    items: NavItem[];
}

const MAHASISWA_NAV: NavGroup[] = [
    { items: [{ label: 'Beranda', page: 'dashboard', icon: Home }] },
    {
        items: [
            {
                label: 'Pendaftaran Asrama',
                page: 'registration',
                icon: BedDouble,
            },
        ],
    },
    {
        group: 'Hunian',
        items: [{ label: 'Kamar Saya', page: 'detail-kamar', icon: BedDouble }],
    },
    {
        group: 'Keuangan',
        items: [
            {
                label: 'Tagihan & Pembayaran',
                page: 'tagihan',
                icon: CreditCard,
            },
            { label: 'Check-out', page: 'checkout', icon: ArrowRightLeft },
        ],
    },
    {
        group: 'Pengajuan',
        items: [
            { label: 'Perizinan', page: 'perizinan', icon: ArrowRightLeft },
        ],
    },
    {
        group: 'Kegiatan',
        items: [
            { label: 'Scan QR / Absensi', page: 'absensi', icon: QrCode },
        ],
    },
    {
        items: [
            {
                label: 'Laporkan Kerusakan',
                page: 'pelaporan',
                icon: Wrench,
            },
        ],
    },
];

const LANDING_PAGE_ITEMS: NavItem[] = [
    {
        label: 'Beranda & Hero',
        page: 'landing-page/beranda',
        icon: Home,
    },
    { label: 'Sejarah', page: 'landing-page/sejarah', icon: FileText },
    { label: 'Visi & Misi', page: 'landing-page/visi-misi', icon: Eye },
    {
        label: 'Struktur Organisasi',
        page: 'landing-page/struktur-organisasi',
        icon: Users,
    },
    { label: 'Berita', page: 'landing-page/berita', icon: Megaphone },
    {
        label: 'Pengumuman',
        page: 'landing-page/pengumuman',
        icon: Megaphone,
    },
    {
        label: 'Regulasi',
        page: 'landing-page/regulasi',
        icon: FileText,
    },
    { label: 'SOP', page: 'landing-page/sop', icon: FileText },
    { label: 'Panduan', page: 'landing-page/panduan', icon: FileText },
    { label: 'Program', page: 'landing-page/program', icon: List },
    { label: 'Testimoni', page: 'landing-page/testimoni', icon: Quote },
    {
        label: 'Galeri & Kehidupan Asrama',
        page: 'landing-page/galeri',
        icon: FileText,
    },
    {
        label: 'Kontak & Identitas Situs',
        page: 'landing-page/kontak',
        icon: Pencil,
    },
    {
        label: 'Pustaka Media',
        page: 'landing-page/media',
        icon: FileText,
    },
];

const ADMIN_LAYANAN_NAV: NavGroup[] = [
    { items: [{ label: 'Dashboard Layanan', page: 'dashboard', icon: Home }] },
    {
        group: 'Gedung & Kamar',
        items: [
            {
                label: 'Kelola Gedung',
                page: 'kelola-bangunan',
                icon: Building2,
            },
            {
                label: 'Kelola Kamar',
                page: 'kelola-kamar',
                icon: BedDouble,
            },
            {
                label: 'Harga Gedung',
                page: 'pengaturan-harga',
                icon: CreditCard,
            },
        ],
    },
    {
        group: 'Operasional',
        items: [
            {
                label: 'Verifikasi Pembayaran',
                page: 'verifikasi-pembayaran',
                icon: Landmark,
            },
            { label: 'Pemetaan Kamar', page: 'pemetaan-kamar', icon: Map },
        ],
    },
    {
        group: 'Penghuni',
        items: [
            { label: 'Data Penghuni', page: 'data-mahasiswa', icon: Users },
            {
                label: 'Riwayat Penghuni',
                page: 'riwayat-penghuni',
                icon: History,
            },
        ],
    },
    {
        group: 'Aset & Fasilitas',
        items: [
            { label: 'Stok Keseluruhan', page: 'stok-aset', icon: Package },
            { label: 'Kelola Aset', page: 'kelola-aset', icon: Package },
        ],
    },
    {
        group: 'Keuangan',
        items: [
            {
                label: 'Rekap Tagihan (Clearing UKT)',
                page: 'rekap-tagihan',
                icon: FileText,
            },
            { label: 'Keuangan', page: 'keuangan', icon: Wallet },
        ],
    },
    {
        group: 'Landing Page',
        items: LANDING_PAGE_ITEMS,
    },
];

const ADMIN_ASET_NAV: NavGroup[] = [
    { items: [{ label: 'Dashboard Aset', page: 'dashboard', icon: Home }] },
    {
        group: 'Gedung & Kamar',
        items: [
            {
                label: 'Kelola Gedung',
                page: 'kelola-bangunan',
                icon: Building2,
            },
            {
                label: 'Kelola Kamar',
                page: 'kelola-kamar',
                icon: BedDouble,
            },
            {
                label: 'Harga Gedung',
                page: 'pengaturan-harga',
                icon: CreditCard,
            },
        ],
    },
    {
        group: 'Aset',
        items: [
            { label: 'Pemetaan Kamar', page: 'pemetaan-kamar', icon: Map },
            { label: 'Stok Keseluruhan', page: 'stok-aset', icon: Package },
            { label: 'Kelola Aset', page: 'kelola-aset', icon: Package },
        ],
    },
];

const ORANG_TUA_NAV: NavGroup[] = [
    { items: [{ label: 'Dashboard Anak', page: 'dashboard', icon: Home }] },
];

const GO_NAV: NavGroup[] = [
    { items: [{ label: 'Dashboard GO', page: 'dashboard', icon: Home }] },
    {
        group: 'Inspeksi',
        items: [
            { label: 'Pemetaan Kamar', page: 'pemetaan-kamar', icon: Map },
            { label: 'Monitoring Kamar', page: 'monitoring-kamar', icon: Eye },
            {
                label: 'Inspeksi Check-out',
                page: 'checkout-inspection',
                icon: Inbox,
            },
        ],
    },
];

const FASILITATOR_NAV: NavGroup[] = [
    { items: [{ label: 'Beranda', page: 'dashboard', icon: Home }] },
    {
        group: 'Penghuni',
        items: [
            { label: 'Data Penghuni', page: 'data-mahasiswa', icon: Users },
            {
                label: 'Penempatan Penghuni',
                page: 'penempatan-penghuni',
                icon: UserPlus,
            },
        ],
    },
    {
        items: [
            {
                label: 'Sewa Umum & Summer Course',
                page: 'temporary-stays',
                icon: BedDouble,
            },
        ],
    },
    {
        group: 'Absensi',
        items: [
            {
                label: 'Kegiatan & Absensi',
                page: 'jadwal-kegiatan',
                icon: Calendar,
            },
        ],
    },
    {
        items: [
            { label: 'Kelola Kamar', page: 'kelola-kamar', icon: BedDouble },
            { label: 'Monitoring Kamar', page: 'pemetaan-kamar', icon: Map },
            { label: 'Monitoring Perizinan', page: 'perizinan', icon: Inbox },
            { label: 'Aset per Kamar', page: 'kelola-aset', icon: Package },
            {
                label: 'Finalisasi Check-out',
                page: 'checkout-approval',
                icon: Inbox,
            },
        ],
    },
];

const ADMIN_NAV: NavGroup[] = [
    { items: [{ label: 'Dashboard', page: 'dashboard', icon: Home }] },
    {
        group: 'Data Master',
        items: [
            {
                label: 'Jenis Kegiatan',
                page: 'master-data/jenis-kegiatan',
                icon: List,
            },
            {
                label: 'Fakultas',
                page: 'master-data/fakultas',
                icon: Building2,
            },
            {
                label: 'Departemen',
                page: 'master-data/departemen',
                icon: Building2,
            },
            { label: 'Prodi', page: 'master-data/prodi', icon: Database },
            {
                label: 'Tipe Kamar',
                page: 'master-data/tipe-kamar',
                icon: Building2,
            },
            { label: 'Periode', page: 'master-data/periode', icon: Calendar },
            {
                label: 'Rekening Pembayaran',
                page: 'master-data/rekening-pembayaran',
                icon: Landmark,
            },
            { label: 'Provinsi', page: 'master-data/provinsi', icon: Map },
            { label: 'Kota / Kabupaten', page: 'master-data/kota', icon: Map },
            {
                label: 'Kategori Transaksi',
                page: 'master-data/kategori',
                icon: Wallet,
            },
            { label: 'Akun Internal', page: 'akun-internal', icon: KeyRound },
        ],
    },
    {
        group: 'Gedung & Kamar',
        items: [
            {
                label: 'Kelola Gedung',
                page: 'kelola-bangunan',
                icon: Building2,
            },
            {
                label: 'Kelola Kamar',
                page: 'kelola-kamar',
                icon: BedDouble,
            },
            {
                label: 'Harga Gedung',
                page: 'pengaturan-harga',
                icon: CreditCard,
            },
        ],
    },
    {
        group: 'Operasional',
        items: [
            {
                label: 'Verifikasi Pembayaran',
                page: 'verifikasi-pembayaran',
                icon: Landmark,
            },
            { label: 'Pemetaan Kamar', page: 'pemetaan-kamar', icon: Map },
        ],
    },
    {
        group: 'Penghuni',
        items: [
            { label: 'Data Penghuni', page: 'data-mahasiswa', icon: Users },
            {
                label: 'Riwayat Penghuni',
                page: 'riwayat-penghuni',
                icon: History,
            },
        ],
    },
    {
        group: 'Aset & Fasilitas',
        items: [
            { label: 'Stok Keseluruhan', page: 'stok-aset', icon: Package },
            { label: 'Kelola Aset', page: 'kelola-aset', icon: Package },
        ],
    },
    {
        group: 'Pengajuan',
        items: [
            { label: 'Monitoring Perizinan', page: 'perizinan', icon: Inbox },
        ],
    },
    {
        group: 'Keuangan',
        items: [
            {
                label: 'Rekap Tagihan (Clearing UKT)',
                page: 'rekap-tagihan',
                icon: FileText,
            },
            {
                label: 'Pembayaran & Buku Besar',
                page: 'keuangan',
                icon: Wallet,
            },
        ],
    },
    {
        group: 'Landing Page',
        items: LANDING_PAGE_ITEMS,
    },
    {
        group: 'Lainnya',
        items: [
            {
                label: 'Jadwal Kegiatan',
                page: 'jadwal-kegiatan',
                icon: Calendar,
            },
            {
                label: 'Penilaian Teknisi',
                page: 'penilaian-teknisi',
                icon: Star,
            },
            { label: 'Audit Log', page: 'audit-log', icon: FileText },
            { label: 'Dev Tools & Seeder', page: 'dev-tools', icon: Terminal },
        ],
    },
];

const TEKNISI_NAV: NavGroup[] = [
    { items: [{ label: 'Beranda', page: 'dashboard', icon: Home }] },
    {
        group: 'Perbaikan',
        items: [
            { label: 'Permohonan Perbaikan', page: 'pelaporan', icon: Wrench },
            { label: 'Update Perbaikan', page: 'update-tiket', icon: Pencil },
        ],
    },
    {
        items: [
            {
                label: 'Riwayat & Penilaian',
                page: 'riwayat-penilaian',
                icon: Star,
            },
        ],
    },
];

const PIMPINAN_NAV: NavGroup[] = [
    {
        items: [
            { label: 'Dashboard Eksekutif', page: 'dashboard', icon: Home },
        ],
    },
    {
        group: 'Operasional & Penghuni',
        items: [
            { label: 'Pemetaan Kamar', page: 'pemetaan-kamar', icon: Map },
            { label: 'Data Penghuni', page: 'data-mahasiswa', icon: Users },
            {
                label: 'Riwayat Penghuni',
                page: 'riwayat-penghuni',
                icon: History,
            },
            {
                label: 'Monitoring Perizinan',
                page: 'perizinan',
                icon: Inbox,
            },
        ],
    },
    {
        group: 'Laporan',
        items: [
            {
                label: 'Rekap Tagihan (Clearing UKT)',
                page: 'rekap-tagihan',
                icon: FileText,
            },
            {
                label: 'Laporan Keuangan',
                page: 'laporan-keuangan',
                icon: TrendingUp,
            },
            { label: 'Laporan Aset', page: 'laporan-aset', icon: PieChart },
        ],
    },
];

const workflowNav: NavGroup = {
    group: 'Pengelolaan Pendaftaran',
    items: [
        {
            label: 'Daftar Pengajuan',
            page: 'residence-workflow',
            icon: KeyRound,
        },
    ],
};

const registrationAdminNav: NavGroup = {
    ...workflowNav,
    items: [
        ...workflowNav.items,
        {
            label: 'Kelola Pendaftaran',
            page: 'residence-workflow/opening',
            icon: KeyRound,
        },
        {
            label: 'Sewa Umum & Summer Course',
            page: 'residence-workflow/public',
            icon: Users,
        },
    ],
};

const reportingNav: NavGroup = {
    group: 'Pemeliharaan',
    items: [{ label: 'Pelaporan Kerusakan', page: 'pelaporan', icon: Ticket }],
};

function withOperations(
    [dashboard, ...groups]: NavGroup[],
    registration?: NavGroup,
): NavGroup[] {
    const sections =
        registration === registrationAdminNav
            ? groups
                  .map((group) => ({
                      ...group,
                      items: group.items.filter(
                          (item) => item.page !== 'residence-management',
                      ),
                  }))
                  .filter((group) => group.items.length > 0)
            : groups;
    return [
        dashboard,
        ...(registration ? [registration] : []),
        ...sections,
        reportingNav,
    ];
}

export const NAV_MAP: Record<UserRole, NavGroup[]> = {
    mahasiswa: MAHASISWA_NAV,
    fasilitator: withOperations(FASILITATOR_NAV, workflowNav),
    staff_admin: withOperations(ADMIN_NAV, registrationAdminNav),
    admin_layanan: withOperations(ADMIN_LAYANAN_NAV, registrationAdminNav),
    admin_aset: withOperations(ADMIN_ASET_NAV),
    superadmin: withOperations(ADMIN_NAV, registrationAdminNav),
    teknisi: TEKNISI_NAV,
    pimpinan: withOperations(PIMPINAN_NAV, workflowNav),
    orang_tua: ORANG_TUA_NAV,
    go: GO_NAV,
};

interface SidebarProps {
    role: UserRole;
    attendanceEligible?: boolean;
    activeResident?: boolean;
    isAsn?: boolean;
    isAsnBuilding?: boolean;
    supportsBinaan?: boolean;
    currentPage: string;
    setPage: (p: string) => void;
    onClose?: () => void;
    collapsed?: boolean;
}

export function canAccessNavItem(
    role: UserRole,
    page: string,
    {
        attendanceEligible = false,
        activeResident = false,
        isAsnBuilding = false,
        supportsBinaan = true,
    }: {
        attendanceEligible?: boolean;
        activeResident?: boolean;
        isAsnBuilding?: boolean;
        supportsBinaan?: boolean;
    } = {},
): boolean {
    if (['audit-log', 'dev-tools'].includes(page) && role !== 'superadmin') {
        return false;
    }
    if (
        page === 'akun-internal' &&
        !['superadmin', 'staff_admin'].includes(role)
    ) {
        return false;
    }
    if (
        page === 'perizinan' &&
        ['staff_admin', 'admin_layanan'].includes(role)
    ) {
        return false;
    }
    if (role === 'fasilitator') {
        if (['jadwal-kegiatan', 'perizinan'].includes(page) && !supportsBinaan) {
            return false;
        }
        if (page === 'temporary-stays' && isAsnBuilding) {
            return false;
        }
    }
    if (role === 'mahasiswa') {
        if (['absensi', 'perizinan'].includes(page) && !attendanceEligible) {
            return false;
        }
        if (['pelaporan', 'checkout'].includes(page) && !activeResident) {
            return false;
        }
    }
    return true;
}

export function navItemLabel(
    role: UserRole,
    item: NavItem,
    {
        isAsn = false,
        isAsnBuilding = false,
    }: { isAsn?: boolean; isAsnBuilding?: boolean } = {},
): string {
    if (role === 'mahasiswa' && isAsn) {
        if (item.page === 'registration') {
            return 'Pendaftaran Rusun ASN';
        }
        if (item.page === 'detail-kamar') {
            return 'Unit Saya';
        }
    }
    if (role === 'fasilitator' && isAsnBuilding) {
        if (item.page === 'kelola-kamar') {
            return 'Kelola Unit';
        }
        if (item.page === 'pemetaan-kamar') {
            return 'Monitoring Unit';
        }
        if (item.page === 'kelola-aset') {
            return 'Aset per Unit';
        }
    }
    return item.label;
}

export default function Sidebar({
    role,
    currentPage,
    setPage,
    onClose,
    collapsed = false,
    attendanceEligible = false,
    activeResident = false,
    isAsn = false,
    isAsnBuilding = false,
    supportsBinaan = true,
}: SidebarProps) {
    const groups = (NAV_MAP[role] ?? [])
        .map((group) => ({
            ...group,
            items: group.items
                .filter((item) =>
                    canAccessNavItem(role, item.page, {
                        attendanceEligible,
                        activeResident,
                        isAsnBuilding,
                        supportsBinaan,
                    }),
                )
                .map((item) => ({
                    ...item,
                    label: navItemLabel(role, item, { isAsn, isAsnBuilding }),
                })),
        }))
        .filter((group) => group.items.length > 0);

    return (
        <aside
            className={`border-base-300 bg-base-100 flex h-full flex-col border-r ${collapsed ? 'w-20' : 'w-64'}`}
        >
            <div
                className={`border-base-300 flex h-16 shrink-0 items-center border-b px-3 ${
                    collapsed ? 'justify-center px-2' : 'gap-2'
                }`}
            >
                <AndalasLogo
                    size="sm"
                    variant={collapsed ? 'icon' : 'full'}
                    className="min-w-0"
                />
                {!collapsed && onClose && (
                    <button
                        type="button"
                        onClick={onClose}
                        className="btn btn-ghost btn-xs"
                        aria-label="Tutup menu"
                    >
                        <X className="size-4" aria-hidden="true" />
                    </button>
                )}
            </div>

            <nav
                className="no-scrollbar flex-1 space-y-4 overflow-y-auto px-3 py-4"
                aria-label="Navigasi utama"
            >
                {groups.map((g, gi) =>
                    [
                        'Data Master',
                        'Gedung & Kamar',
                        'Landing Page',
                        'Pengelolaan Pendaftaran',
                    ].includes(g.group ?? '') ? (
                        <ul key={g.group} className="menu w-full p-0">
                            <li>
                                <details
                                    open={g.items.some(
                                        (item) =>
                                            item.page === currentPage ||
                                            (item.page ===
                                                'residence-workflow' &&
                                                currentPage ===
                                                    'residence-workflow/contracts'),
                                    )}
                                >
                                    <summary
                                        title={collapsed ? g.group : undefined}
                                        className="text-base-content/80 gap-3 py-2.5 text-xs font-semibold"
                                    >
                                        {g.group ===
                                        'Pengelolaan Pendaftaran' ? (
                                            <KeyRound
                                                className="size-[18px] shrink-0"
                                                aria-hidden="true"
                                            />
                                        ) : g.group === 'Gedung & Kamar' ? (
                                            <Building2
                                                className="size-[18px] shrink-0"
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <Database
                                                className="size-[18px] shrink-0"
                                                aria-hidden="true"
                                            />
                                        )}
                                        {!collapsed && <span>{g.group}</span>}
                                    </summary>
                                    <ul aria-label={`Submenu ${g.group}`}>
                                        {g.items.map((item) => {
                                            const Icon = item.icon;
                                            const active =
                                                currentPage === item.page ||
                                                (item.page ===
                                                    'residence-workflow' &&
                                                    currentPage ===
                                                        'residence-workflow/contracts');
                                            return (
                                                <li key={item.page}>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setPage(item.page)
                                                        }
                                                        title={
                                                            collapsed
                                                                ? item.label
                                                                : undefined
                                                        }
                                                        aria-current={
                                                            active
                                                                ? 'page'
                                                                : undefined
                                                        }
                                                        className={`px-3 py-2 text-sm font-medium ${
                                                            active
                                                                ? 'menu-active bg-primary text-primary-content'
                                                                : 'text-base-content/70 hover:bg-base-200 hover:text-base-content'
                                                        }`}
                                                    >
                                                        {collapsed && (
                                                            <Icon
                                                                className="size-4 shrink-0"
                                                                aria-hidden="true"
                                                            />
                                                        )}
                                                        {!collapsed && (
                                                            <span className="whitespace-normal">
                                                                {item.label}
                                                            </span>
                                                        )}
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </details>
                            </li>
                        </ul>
                    ) : (
                        <div key={g.group ?? `group-${gi}`}>
                            {g.group && !collapsed && (
                                <p className="text-base-content/40 px-3 text-[10px] font-bold tracking-wider uppercase">
                                    {g.group}
                                </p>
                            )}
                            <ul
                                className={
                                    g.group && !collapsed
                                        ? 'mt-1.5 space-y-0.5'
                                        : 'space-y-0.5'
                                }
                            >
                                {g.items.map((item) => {
                                    const active =
                                        currentPage === item.page ||
                                        (item.page === 'registration' &&
                                            currentPage === 'data-hunian') ||
                                        (item.page === 'residence-workflow' &&
                                            currentPage ===
                                                'residence-workflow/contracts');
                                    const Icon = item.icon;

                                    return (
                                        <li key={item.page}>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setPage(item.page)
                                                }
                                                title={
                                                    collapsed
                                                        ? item.label
                                                        : undefined
                                                }
                                                aria-current={
                                                    active ? 'page' : undefined
                                                }
                                                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-xs font-semibold transition-colors ${
                                                    collapsed
                                                        ? 'justify-center px-2'
                                                        : ''
                                                } ${
                                                    active
                                                        ? 'bg-primary text-primary-content shadow-xs'
                                                        : 'text-base-content/80 hover:bg-base-200 hover:text-base-content'
                                                }`}
                                            >
                                                <Icon
                                                    className="size-[18px] shrink-0"
                                                    aria-hidden="true"
                                                />
                                                {!collapsed && (
                                                    <span className="truncate">
                                                        {item.label}
                                                    </span>
                                                )}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    ),
                )}
            </nav>
        </aside>
    );
}
