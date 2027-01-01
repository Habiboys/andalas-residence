import { workflow as residenceWorkflow } from '@/routes/residence';
import { manage as landingManage } from '@/routes/andalas/landing';
import { useEffect, useState } from 'react';
import { Head, Link, usePage, router } from '@inertiajs/react';
import { edit as profileEdit } from '@/routes/profile';
import {
    ArrowLeft,
    ChevronDown,
    ClipboardCheck,
    Home,
    LogOut,
    Map,
    Menu,
    Search,
    Star,
    User as UserIcon,
    Wrench,
} from 'lucide-react';
import * as adminRoutes from '@/routes/admin';
import * as adminLayananRoutes from '@/routes/admin_layanan';
import * as adminAsetRoutes from '@/routes/admin_aset';
import * as goRoutes from '@/routes/go';
import * as orangTuaRoutes from '@/routes/orang_tua';
import * as fasilitatorRoutes from '@/routes/fasilitator';
import * as mahasiswaRoutes from '@/routes/mahasiswa';
import * as pimpinanRoutes from '@/routes/pimpinan';
import * as teknisiRoutes from '@/routes/teknisi';
import {
    AuthProvider,
    ThemeProvider,
    useAuth,
    type UserRole,
} from './context/AppContext';
import { ROLE_LABELS } from './shellMeta';
import { pageTitle } from './config/pages';
import Sidebar, {
    NAV_MAP,
    navItemLabel,
    type UserRole as SidebarUserRole,
} from './components/Sidebar';
import { AccessibilityMenu } from './components/AccessibilityMenu';
import { NavSearchModal } from './components/NavSearchModal';
import { Modal } from './components/ui';

const ROUTE_KEY_ALIASES: Record<string, string> = {
    'data-mahasiswa': 'mahasiswa',
    'tiket-masuk': 'tiket',
};

const ROLE_KEYS: Record<string, UserRole> = {
    mahasiswa: 'mahasiswa',
    fasilitator: 'fasilitator',
    staff_admin: 'staff_admin',
    admin_layanan: 'admin_layanan',
    admin_aset: 'admin_aset',
    orang_tua: 'orang_tua',
    go: 'go',
    superadmin: 'superadmin',
    teknisi: 'teknisi',
    pimpinan: 'pimpinan',
};

function ShellInner({
    role,
    currentPage,
    children,
}: {
    role: string;
    currentPage: string;
    children: React.ReactNode;
}) {
    const { currentUser, logout } = useAuth();
    const [desktopCollapsed, setDesktopCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [userMenuOpen, setUserMenuOpen] = useState(false);
    const [searchOpen, setSearchOpen] = useState(false);
    const binaanNotice = currentUser?.binaan_renewal_notice ?? null;
    const binaanNoticeStorageKey = binaanNotice
        ? `andalas_binaan_notice_dismissed_${binaanNotice.period_id}`
        : null;
    const [binaanNoticeDismissed, setBinaanNoticeDismissed] = useState<boolean>(
        () => {
            if (!binaanNoticeStorageKey || typeof window === 'undefined') {
                return false;
            }
            try {
                return (
                    window.sessionStorage.getItem(binaanNoticeStorageKey) ===
                    '1'
                );
            } catch {
                return false;
            }
        },
    );

    useEffect(() => {
        if (!binaanNoticeStorageKey || typeof window === 'undefined') {
            setBinaanNoticeDismissed(false);
            return;
        }
        try {
            setBinaanNoticeDismissed(
                window.sessionStorage.getItem(binaanNoticeStorageKey) === '1',
            );
        } catch {
            setBinaanNoticeDismissed(false);
        }
    }, [binaanNoticeStorageKey]);

    const dismissBinaanNotice = () => {
        setBinaanNoticeDismissed(true);
        if (binaanNoticeStorageKey && typeof window !== 'undefined') {
            try {
                window.sessionStorage.setItem(binaanNoticeStorageKey, '1');
            } catch {
                // Ignore storage access restrictions.
            }
        }
    };

    // `/` focuses the navbar search, except when typing in a field.
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== '/') {
                return;
            }

            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
                return;
            }

            e.preventDefault();
            setSearchOpen(true);
        };

        window.addEventListener('keydown', onKeyDown);

        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    // Escape closes the account menu so it is dismissable from the keyboard.
    useEffect(() => {
        if (!userMenuOpen) {
            return;
        }

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setUserMenuOpen(false);
            }
        };

        window.addEventListener('keydown', onKeyDown);

        return () => window.removeEventListener('keydown', onKeyDown);
    }, [userMenuOpen]);

    // Reload from the server if browser restores an authenticated page from bfcache after logout.
    useEffect(() => {
        const onPageShow = (event: PageTransitionEvent) => {
            if (event.persisted) {
                window.location.reload();
            }
        };

        window.addEventListener('pageshow', onPageShow);

        return () => window.removeEventListener('pageshow', onPageShow);
    }, []);

    if (!currentUser) {
        return null;
    }

    const roleKey = (
        ROLE_KEYS[role] === 'staff_admin' &&
        currentUser.raw_role === 'superadmin'
            ? 'superadmin'
            : (ROLE_KEYS[role] ??
              ROLE_KEYS[currentUser.raw_role ?? ''] ??
              'staff_admin')
    ) as UserRole;
    const isTeknisiMobile = roleKey === 'teknisi';
    const isGoMobile = roleKey === 'go';
    const isMobileAppShell = isTeknisiMobile || isGoMobile;
    const isAsnResident =
        roleKey === 'mahasiswa' &&
        currentUser.client_profile_category === 'asn';
    const isAsnFacilitator =
        roleKey === 'fasilitator' &&
        Boolean(currentUser.assigned_building_is_asn);
    const facilitatorSupportsBinaan =
        roleKey !== 'fasilitator'
            ? true
            : (currentUser.assigned_building_supports_binaan ?? true);
    const sidebarRole = roleKey as SidebarUserRole;
    const title = pageTitle(role, currentPage, {
        isAsn: isAsnResident,
        isAsnBuilding: isAsnFacilitator,
    });

    const breadcrumb = (() => {
        const groups = NAV_MAP[sidebarRole] ?? [];

        for (const group of groups) {
            const item = group.items.find((i) => i.page === currentPage);
            if (item) {
                return {
                    group:
                        currentPage === 'dashboard'
                            ? null
                            : (group.group ?? null),
                    current:
                        currentPage === 'dashboard'
                            ? null
                            : navItemLabel(sidebarRole, item, {
                                  isAsn: isAsnResident,
                                  isAsnBuilding: isAsnFacilitator,
                              }),
                };
            }
        }

        return {
            group: null,
            current: currentPage === 'dashboard' ? null : title,
        };
    })();

    const roleRoutes =
        role === 'staff_admin' || role === 'superadmin'
            ? adminRoutes
            : role === 'admin_layanan'
              ? adminLayananRoutes
              : role === 'admin_aset'
                ? adminAsetRoutes
                : role === 'go'
                  ? goRoutes
                  : role === 'orang_tua'
                    ? orangTuaRoutes
                    : role === 'mahasiswa'
                      ? mahasiswaRoutes
                      : role === 'fasilitator'
                        ? fasilitatorRoutes
                        : role === 'teknisi'
                          ? teknisiRoutes
                          : pimpinanRoutes;

    const nav = (slug: string) => {
        if (slug === 'kelola-kamar') {
            router.visit(
                role === 'fasilitator'
                    ? fasilitatorRoutes.kelolaKamar.url()
                    : role === 'admin_aset'
                      ? adminAsetRoutes.kelolaKamar.url()
                      : role === 'admin_layanan'
                        ? adminLayananRoutes.kelolaKamar.url()
                        : adminRoutes.kelolaKamar.url(),
            );
            return;
        }
        if (slug === 'pengaturan-harga') {
            router.visit('/admin/pengaturan-harga');
            return;
        }
        if (slug === 'dev-tools') {
            router.visit('/admin/dev-tools');
            return;
        }
        if (slug === 'rekap-tagihan') {
            router.visit('/keuangan/rekap-tagihan');
            return;
        }
        if (slug === 'pelaporan') {
            router.visit('/pelaporan');
            return;
        }
        if (slug === 'residence-workflow') {
            router.visit(residenceWorkflow.url());
            return;
        }
        if (slug.startsWith('residence-workflow/')) {
            const section = slug.slice('residence-workflow/'.length);
            router.visit(residenceWorkflow.url({ query: { section } }));
            return;
        }
        if (slug.startsWith('landing-page/')) {
            router.visit(landingManage.url(slug.slice('landing-page/'.length)));
            return;
        }
        if (slug.startsWith('master-data/')) {
            router.visit(
                adminRoutes.masterDataSection.url({
                    section: slug.slice('master-data/'.length),
                }),
            );
            return;
        }
        const routeKey = ROUTE_KEY_ALIASES[slug] ?? slug;
        const routeName = routeKey.replace(/-([a-z])/g, (_, letter: string) =>
            letter.toUpperCase(),
        );
        const destination = roleRoutes[routeName as keyof typeof roleRoutes];

        if (typeof destination === 'function') {
            router.visit(destination.url());
        }
    };

    return (
        <div className="bg-base-200 flex min-h-svh">
            <Head title={title} />
            {!isMobileAppShell && (
                <>
                    {/* Desktop sidebar */}
                    <div
                        className={`sticky top-0 hidden h-svh shrink-0 overflow-hidden transition-[width] duration-300 lg:flex ${
                            desktopCollapsed ? 'w-20' : 'w-64'
                        }`}
                    >
                        <Sidebar
                            role={sidebarRole}
                            attendanceEligible={currentUser.attendance_eligible}
                            activeResident={currentUser.status_huni === 'aktif'}
                            isAsn={isAsnResident}
                            isAsnBuilding={isAsnFacilitator}
                            supportsBinaan={facilitatorSupportsBinaan}
                            currentPage={currentPage}
                            setPage={nav}
                            collapsed={desktopCollapsed}
                        />
                    </div>

                    {/* Mobile sidebar */}
                    <div
                        className={`fixed inset-0 z-50 lg:hidden ${
                            mobileOpen
                                ? 'pointer-events-auto'
                                : 'pointer-events-none'
                        }`}
                    >
                        <button
                            type="button"
                            tabIndex={mobileOpen ? 0 : -1}
                            aria-label="Tutup menu navigasi"
                            onClick={() => setMobileOpen(false)}
                            className={`bg-neutral/50 absolute inset-0 cursor-default transition-opacity duration-300 ${
                                mobileOpen ? 'opacity-100' : 'opacity-0'
                            }`}
                        />
                        <div
                            className={`absolute inset-y-0 left-0 w-64 transition-transform duration-300 ease-out ${
                                mobileOpen
                                    ? 'translate-x-0'
                                    : '-translate-x-full'
                            }`}
                        >
                            <Sidebar
                                role={sidebarRole}
                                attendanceEligible={
                                    currentUser.attendance_eligible
                                }
                                activeResident={
                                    currentUser.status_huni === 'aktif'
                                }
                                isAsn={isAsnResident}
                                isAsnBuilding={isAsnFacilitator}
                                supportsBinaan={facilitatorSupportsBinaan}
                                currentPage={currentPage}
                                setPage={(p) => {
                                    nav(p);
                                    setMobileOpen(false);
                                }}
                                onClose={() => setMobileOpen(false)}
                            />
                        </div>
                    </div>
                </>
            )}

            <div className="flex min-w-0 flex-1 flex-col">
                <header className="border-base-300 bg-base-100/90 sticky top-0 z-30 flex h-16 w-full items-center justify-between gap-2 border-b px-3 backdrop-blur-md md:px-6">
                    {/* Left: menu buttons or mobile-first role header */}
                    <div className="flex min-w-0 shrink-0 items-center gap-2">
                        {!isMobileAppShell ? (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setMobileOpen(true)}
                                    className="btn btn-ghost btn-square btn-sm text-base-content lg:hidden"
                                    aria-label="Buka menu navigasi"
                                >
                                    <Menu
                                        className="size-5"
                                        aria-hidden="true"
                                    />
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setDesktopCollapsed((c) => !c)
                                    }
                                    className="btn btn-ghost btn-square btn-sm text-base-content hover:bg-base-200 hidden lg:inline-flex"
                                    aria-label={
                                        desktopCollapsed
                                            ? 'Tampilkan sidebar'
                                            : 'Sembunyikan sidebar'
                                    }
                                    aria-pressed={desktopCollapsed}
                                >
                                    <Menu
                                        className="size-5"
                                        aria-hidden="true"
                                    />
                                </button>
                            </>
                        ) : (
                            <div className="flex items-center gap-2">
                                <span className="bg-primary text-primary-content flex size-8 items-center justify-center rounded-lg">
                                    {isGoMobile ? (
                                        <ClipboardCheck
                                            className="size-4"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Wrench
                                            className="size-4"
                                            aria-hidden="true"
                                        />
                                    )}
                                </span>
                                <div className="leading-tight">
                                    <p className="text-sm font-bold">
                                        {isGoMobile
                                            ? 'GO Asrama'
                                            : 'Teknisi Asrama'}
                                    </p>
                                    <p className="text-base-content/60 text-[11px]">
                                        Andalas Residence Mobile
                                    </p>
                                </div>
                            </div>
                        )}

                        {/* Desktop search trigger */}
                        <div className="hidden sm:block">
                            <button
                                type="button"
                                onClick={() => setSearchOpen(true)}
                                className="border-base-300 bg-base-100 text-base-content/50 hover:bg-base-200 hover:text-base-content/70 flex w-56 items-center gap-2.5 rounded-lg border px-3.5 py-2 text-sm transition-colors"
                            >
                                <Search
                                    className="size-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <span className="flex-1 text-left">Cari…</span>
                                <kbd
                                    className="border-base-300 bg-base-100 text-base-content/40 hidden rounded border px-1.5 text-[10px] md:inline-block"
                                    aria-hidden="true"
                                >
                                    /
                                </kbd>
                            </button>
                        </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                        {/* Mobile search trigger */}
                        <button
                            type="button"
                            onClick={() => setSearchOpen(true)}
                            className="btn btn-ghost btn-square btn-sm text-base-content sm:hidden"
                            aria-label="Cari"
                        >
                            <Search className="size-4" aria-hidden="true" />
                        </button>

                        <AccessibilityMenu />

                        <div
                            className={`dropdown dropdown-end ${
                                userMenuOpen ? 'dropdown-open' : ''
                            }`}
                        >
                            <button
                                type="button"
                                onClick={() => setUserMenuOpen((o) => !o)}
                                className="btn btn-ghost btn-sm gap-2 pr-2 pl-1"
                                aria-haspopup="menu"
                                aria-expanded={userMenuOpen}
                            >
                                <span className="avatar avatar-placeholder">
                                    <span className="bg-primary text-primary-content w-8 rounded-full text-xs font-semibold">
                                        {currentUser.nama.charAt(0)}
                                    </span>
                                </span>
                                <span className="hidden text-xs leading-tight font-medium md:inline">
                                    {currentUser.nama}
                                </span>
                                <ChevronDown
                                    className="hidden size-3.5 opacity-60 md:inline-block"
                                    aria-hidden="true"
                                />
                            </button>

                            <ul
                                className="menu dropdown-content rounded-box border-base-300 bg-base-100 z-50 mt-2 w-60 border p-2 shadow-xl"
                                role="menu"
                            >
                                <li className="menu-title flex-col items-start">
                                    <span className="text-base-content truncate text-xs">
                                        {currentUser.nama}
                                    </span>
                                    {(currentUser.nim || currentUser.email) && (
                                        <span className="text-muted truncate text-xs">
                                            {currentUser.nim ||
                                                currentUser.email}
                                        </span>
                                    )}
                                </li>
                                <li>
                                    <Link
                                        href={profileEdit()}
                                        role="menuitem"
                                        onClick={() => setUserMenuOpen(false)}
                                    >
                                        Profil Saya
                                    </Link>
                                </li>
                                <li className="pointer-events-none px-3 pb-2">
                                    <span className="badge badge-sm badge-ghost">
                                        {isAsnResident
                                            ? 'ASN / Dosen'
                                            : isAsnFacilitator
                                              ? 'Fasilitator Rusun ASN'
                                              : (ROLE_LABELS[roleKey] ??
                                                roleKey)}
                                    </span>
                                </li>
                                <li>
                                    <button
                                        type="button"
                                        onClick={logout}
                                        className="text-error hover:bg-error/10 font-medium"
                                        role="menuitem"
                                    >
                                        <LogOut
                                            className="size-4"
                                            aria-hidden="true"
                                        />
                                        Keluar
                                    </button>
                                </li>
                            </ul>
                        </div>
                    </div>

                    <NavSearchModal
                        open={searchOpen}
                        onClose={() => setSearchOpen(false)}
                        role={sidebarRole}
                        attendanceEligible={currentUser.attendance_eligible}
                        activeResident={currentUser.status_huni === 'aktif'}
                        isAsn={isAsnResident}
                        isAsnBuilding={isAsnFacilitator}
                        supportsBinaan={facilitatorSupportsBinaan}
                        onNavigate={(page) => nav(page)}
                    />
                </header>

                <main
                    className={`w-full min-w-0 flex-1 p-2.5 sm:p-4 md:p-6 ${
                        isMobileAppShell ? 'mx-auto max-w-xl pb-24' : ''
                    }`}
                >
                    <div className="mb-3 flex items-center justify-between gap-3">
                        <nav
                            className="breadcrumbs text-base-content/60 py-0 text-xs"
                            aria-label="Navigasi halaman"
                        >
                            <ul>
                                <li>
                                    <button
                                        type="button"
                                        onClick={() => nav('dashboard')}
                                        className="hover:text-primary font-medium"
                                    >
                                        Beranda
                                    </button>
                                </li>
                                {breadcrumb.group && (
                                    <li>{breadcrumb.group}</li>
                                )}
                                {breadcrumb.current && (
                                    <li className="text-base-content font-semibold">
                                        {breadcrumb.current}
                                    </li>
                                )}
                            </ul>
                        </nav>
                        {currentPage !== 'dashboard' && (
                            <button
                                type="button"
                                onClick={() => {
                                    if (window.history.length > 1) {
                                        window.history.back();

                                        return;
                                    }

                                    nav('dashboard');
                                }}
                                className="btn btn-ghost btn-xs text-base-content/60 hover:text-base-content shrink-0 gap-1"
                            >
                                <ArrowLeft
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                Kembali
                            </button>
                        )}
                    </div>
                    {currentUser.nim_pending && (
                        <div
                            role="alert"
                            className="alert alert-warning mb-4 flex flex-wrap items-center justify-between gap-3 text-sm shadow-xs"
                        >
                            <div>
                                <p className="font-semibold">
                                    {isAsnResident
                                        ? 'Pengingat: NIP resmi Anda belum dilengkapi.'
                                        : 'Pengingat: NIM resmi Anda belum dilengkapi.'}
                                </p>
                                <p className="text-xs opacity-90">
                                    {isAsnResident
                                        ? 'Anda tetap dapat melanjutkan pendaftaran unit Rusun ASN. Jangan lupa lengkapi NIP resmi Anda melalui menu Profil Saya atau Data Hunian.'
                                        : 'Anda tetap dapat melanjutkan pendaftaran kamar asrama. Jangan lupa lengkapi NIM resmi Anda melalui menu Profil Saya atau Data Hunian setelah NIM terbit.'}
                                </p>
                            </div>
                            <Link
                                href="/settings/profile"
                                className="btn btn-sm btn-neutral shrink-0"
                            >
                                {isAsnResident ? 'Lengkapi NIP' : 'Lengkapi NIM'}
                            </Link>
                        </div>
                    )}
                    {currentPage === 'dashboard' ? (
                        children
                    ) : (
                        <div className="bg-base-100 border-base-300 min-w-0 rounded-xl border p-3 shadow-sm sm:p-4 md:p-6">
                            {children}
                        </div>
                    )}
                </main>
            </div>

            {isMobileAppShell && (
                <nav
                    aria-label={isGoMobile ? 'Menu GO' : 'Menu teknisi'}
                    className="border-base-300 bg-base-100/95 fixed inset-x-0 bottom-0 z-40 border-t shadow-lg backdrop-blur-md"
                >
                    <div className="mx-auto grid max-w-xl grid-cols-4 gap-1 px-2 py-1.5">
                        {(isGoMobile
                            ? [
                                  {
                                      label: 'Beranda',
                                      page: 'dashboard',
                                      matchPages: ['dashboard'],
                                      icon: Home,
                                      onClick: () => nav('dashboard'),
                                  },
                                  {
                                      label: 'Inspeksi',
                                      page: 'checkout-inspection',
                                      matchPages: ['checkout-inspection'],
                                      icon: ClipboardCheck,
                                      onClick: () => nav('checkout-inspection'),
                                  },
                                  {
                                      label: 'Kamar',
                                      page: 'pemetaan-kamar',
                                      matchPages: [
                                          'pemetaan-kamar',
                                          'monitoring-kamar',
                                      ],
                                      icon: Map,
                                      onClick: () => nav('pemetaan-kamar'),
                                  },
                                  {
                                      label: 'Profil',
                                      page: 'settings-profile',
                                      matchPages: ['settings-profile'],
                                      icon: UserIcon,
                                      onClick: () =>
                                          router.visit(profileEdit.url()),
                                  },
                              ]
                            : [
                                  {
                                      label: 'Beranda',
                                      page: 'dashboard',
                                      matchPages: ['dashboard'],
                                      icon: Home,
                                      onClick: () => nav('dashboard'),
                                  },
                                  {
                                      label: 'Perbaikan',
                                      page: 'pelaporan',
                                      matchPages: ['pelaporan', 'update-tiket'],
                                      icon: Wrench,
                                      onClick: () => nav('pelaporan'),
                                  },
                                  {
                                      label: 'Penilaian',
                                      page: 'riwayat-penilaian',
                                      matchPages: ['riwayat-penilaian'],
                                      icon: Star,
                                      onClick: () => nav('riwayat-penilaian'),
                                  },
                                  {
                                      label: 'Profil',
                                      page: 'settings-profile',
                                      matchPages: ['settings-profile'],
                                      icon: UserIcon,
                                      onClick: () =>
                                          router.visit(profileEdit.url()),
                                  },
                              ]
                        ).map((item) => {
                            const Icon = item.icon;
                            const isActive =
                                item.matchPages.includes(currentPage);
                            return (
                                <button
                                    key={item.page}
                                    type="button"
                                    onClick={item.onClick}
                                    aria-current={isActive ? 'page' : undefined}
                                    className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[11px] font-medium transition-colors ${
                                        isActive
                                            ? 'bg-primary/10 text-primary font-semibold'
                                            : 'text-base-content/70 hover:bg-base-200'
                                    }`}
                                >
                                    <Icon
                                        className="size-5"
                                        aria-hidden="true"
                                    />
                                    <span>{item.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </nav>
            )}

            {userMenuOpen && (
                <button
                    type="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    onClick={() => setUserMenuOpen(false)}
                    className="fixed inset-0 z-10 cursor-default"
                />
            )}

            {binaanNotice !== null && (
                <Modal
                    open={
                        !binaanNoticeDismissed &&
                        currentPage !== 'registration'
                    }
                    onClose={dismissBinaanNotice}
                    title="PEMBERITAHUAN UNTUK MAHASISWA BINAAN ANDALAS RESIDENCE"
                >
                    <div className="space-y-4 text-sm">
                        <div className="border-primary/25 bg-primary/5 rounded-xl border p-4 leading-relaxed">
                            <p className="font-medium">
                                {binaanNotice.message}
                            </p>
                        </div>
                        <p className="text-base-content/70 text-xs">
                            Sebagai mahasiswa binaan yang melanjutkan hunian ke
                            Tahun Ajaran{' '}
                            <strong>{binaanNotice.period_name}</strong>, status
                            Anda pada tahun ajaran baru adalah{' '}
                            <strong>Mahasiswa Hunian</strong> dengan pilihan
                            satuan tarif <strong>Per Tahun</strong> maupun{' '}
                            <strong>Per 6 Bulan</strong>.
                        </p>
                        <div className="flex flex-wrap justify-end gap-2 pt-1">
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={dismissBinaanNotice}
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                    dismissBinaanNotice();
                                    router.visit(binaanNotice.register_url);
                                }}
                            >
                                Daftar Sekarang
                            </button>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}

export default function ShellLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const { props } = usePage() as unknown as {
        props: {
            initialUser?: unknown;
            role?: string;
            page?: string;
        } & Record<string, unknown>;
    };
    const role = props.role ?? 'staff_admin';
    const currentPage = props.page ?? 'dashboard';
    const initialUser = (props.initialUser ?? null) as
        | import('./context/AppContext').User
        | null;

    return (
        <ThemeProvider>
            <AuthProvider initialUser={initialUser}>
                <ShellInner role={role} currentPage={currentPage}>
                    {children}
                </ShellInner>
            </AuthProvider>
        </ThemeProvider>
    );
}
