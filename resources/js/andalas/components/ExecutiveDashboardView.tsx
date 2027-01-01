import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    BedDouble,
    Building2,
    CalendarCheck2,
    CalendarClock,
    CheckCircle2,
    Clock,
    DoorOpen,
    Globe2,
    GraduationCap,
    Home,
    Layers,
    LogOut,
    Search,
    ShieldCheck,
    Sparkles,
    UserCheck,
    UserPlus,
    Users,
    Wallet,
    Wrench,
} from 'lucide-react';
import {
    ChartCard,
    DonutChart,
    HorizontalBarChart,
    StackedBarChart,
    TrendAreaChart,
    TrendBarChart,
} from './charts';
import { Card } from './ui';
import {
    RoomGridMap,
    RoomQuickActionModal,
    type RoomGridItem,
} from './organisms/RoomGridMap';
import { formatRupiah } from '../lib/format';

export type ExecutiveDashboardData = {
    generated_at: string;
    timezone: string;
    month_label: string;
    pending_approvals: number;
    pending_payments_count: number;
    residents: {
        total_aktif: number;
        mahasiswa_binaan: number;
        mahasiswa_hunian: number;
        penghuni_asn: number;
        mahasiswa_internasional: number;
    };
    rooms: {
        total_kamar: number;
        kamar_rusak: number;
        kamar_maintenance: number;
        kamar_dengan_laporan_rusak: number;
        kamar_kotor: number;
        kamar_siap_huni: number;
        kamar_sudah_diisi: number;
        kamar_penuh: number;
        kamar_terisi_sebagian: number;
        persentase_terisi: number;
    };
    damage_reports: {
        aktif: number;
        menunggu: number;
        dikerjakan: number;
        selesai_bulan_ini: number;
        total: number;
    };
    finance: {
        pemasukan_bulan_ini: number;
        pemasukan_total: number;
        pengeluaran_bulan_ini: number;
        menunggu_verifikasi_nominal: number;
        menunggu_verifikasi_jumlah: number;
    };
    monthly_activity: {
        pendaftar_bulan_ini: number;
        checkout_bulan_ini: number;
        checkout_selesai_bulan_ini: number;
    };
    leaves: {
        sedang_izin: number;
        menunggu_persetujuan: number;
        total_bulan_ini: number;
    };
    charts: {
        by_faculty: Array<{ label: string; count: number }>;
        by_cohort: Array<{ angkatan: string; count: number }>;
        by_gender: {
            laki_laki: number;
            perempuan: number;
            lainnya: number;
            total: number;
        };
        weekly_revenue: Array<{ minggu: string; range: string; total: number }>;
        subuh_daily_ah: Array<{
            date: string;
            label: string;
            hadir: number;
            izin: number;
            alfa: number;
            total: number;
            persen_hadir: number;
        }>;
    };
};

export type DashboardBuilding = {
    id: string;
    kode_gedung: string;
    nama_gedung: string;
    lantai?: Array<{
        id: string;
        nomor_lantai: number;
        nama_lantai: string;
        kamar?: RoomGridItem[];
    }>;
};

export type DashboardLinks = {
    damageReports: string;
    residents: string;
    residentHistory: string;
    roomMap: string;
    finance: string;
    workflow: string;
    leaves: string;
};

type Tone = 'emerald' | 'sky' | 'amber' | 'rose' | 'indigo' | 'teal' | 'slate';

const TONE_STYLES: Record<
    Tone,
    { iconBg: string; valueText: string; hoverBorder: string }
> = {
    emerald: {
        iconBg: 'bg-emerald-100/80 text-emerald-700',
        valueText: 'text-emerald-700',
        hoverBorder: 'hover:border-emerald-300',
    },
    sky: {
        iconBg: 'bg-sky-100/80 text-sky-700',
        valueText: 'text-sky-700',
        hoverBorder: 'hover:border-sky-300',
    },
    amber: {
        iconBg: 'bg-amber-100/80 text-amber-700',
        valueText: 'text-amber-700',
        hoverBorder: 'hover:border-amber-300',
    },
    rose: {
        iconBg: 'bg-rose-100/80 text-rose-700',
        valueText: 'text-rose-700',
        hoverBorder: 'hover:border-rose-300',
    },
    indigo: {
        iconBg: 'bg-indigo-100/80 text-indigo-700',
        valueText: 'text-indigo-700',
        hoverBorder: 'hover:border-indigo-300',
    },
    teal: {
        iconBg: 'bg-teal-100/80 text-teal-700',
        valueText: 'text-teal-700',
        hoverBorder: 'hover:border-teal-300',
    },
    slate: {
        iconBg: 'bg-base-200 text-base-content/75',
        valueText: 'text-base-content',
        hoverBorder: 'hover:border-primary/40',
    },
};

function MetricLinkCard({
    href,
    label,
    value,
    hint,
    icon,
    tone = 'emerald',
    compact = false,
}: {
    href?: string;
    label: string;
    value: string | number;
    hint?: string;
    icon: ReactNode;
    tone?: Tone;
    compact?: boolean;
}) {
    const style = TONE_STYLES[tone];
    const body = (
        <div
            className={`border-base-300 bg-base-100 group relative flex h-full flex-col justify-between rounded-2xl border transition-all duration-150 ${
                compact ? 'p-4' : 'p-5'
            } ${
                href
                    ? `cursor-pointer hover:-translate-y-0.5 hover:shadow-md ${style.hoverBorder}`
                    : ''
            }`}
        >
            <div className="flex items-start justify-between gap-3">
                <div
                    className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${style.iconBg}`}
                >
                    {icon}
                </div>
                {href && (
                    <ArrowUpRight
                        className="text-base-content/35 group-hover:text-primary size-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                    />
                )}
            </div>
            <div className="mt-3.5 space-y-1">
                <p className="text-base-content/65 text-xs font-medium">
                    {label}
                </p>
                <p
                    className={`font-display tracking-tight font-bold ${
                        compact ? 'text-2xl' : 'text-2xl sm:text-[1.75rem]'
                    } ${style.valueText}`}
                >
                    {typeof value === 'number'
                        ? value.toLocaleString('id-ID')
                        : value}
                </p>
                {hint && (
                    <p className="text-base-content/55 text-[11px] leading-snug">
                        {hint}
                    </p>
                )}
            </div>
        </div>
    );

    if (!href) {
        return body;
    }

    if (href.startsWith('#')) {
        return (
            <a href={href} className="block h-full focus:outline-none">
                {body}
            </a>
        );
    }

    return (
        <Link href={href} className="block h-full focus:outline-none">
            {body}
        </Link>
    );
}

function LiveClockBanner({
    title,
    subtitle,
    initialIso,
    monthLabel,
}: {
    title: string;
    subtitle: string;
    initialIso?: string;
    monthLabel?: string;
}) {
    const [now, setNow] = useState<Date>(() =>
        initialIso ? new Date(initialIso) : new Date(),
    );

    useEffect(() => {
        setNow(new Date());
        const interval = window.setInterval(() => setNow(new Date()), 1000);
        return () => window.clearInterval(interval);
    }, []);

    const dayDateText = useMemo(
        () =>
            now.toLocaleDateString('id-ID', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
            }),
        [now],
    );

    const timeText = useMemo(
        () =>
            now.toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
            }),
        [now],
    );

    return (
        <div className="border-base-300 bg-base-100 rounded-2xl border p-5 shadow-xs">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                            <CalendarClock className="size-3.5" />
                            <span>{dayDateText}</span>
                        </span>
                        <span className="border-base-300 bg-base-200/70 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-semibold">
                            <Clock className="text-primary size-3.5" />
                            <span>{timeText} WIB</span>
                        </span>
                    </div>
                    <h1 className="font-display pt-1 text-2xl font-bold tracking-tight sm:text-[1.7rem]">
                        {title}
                    </h1>
                    <p className="text-base-content/65 text-sm">
                        {subtitle}
                        {monthLabel ? ` · Periode ${monthLabel}` : ''}
                    </p>
                </div>
            </div>
        </div>
    );
}

type QuickFilter =
    | 'all'
    | 'kosong'
    | 'terisi_sebagian'
    | 'penuh'
    | 'kotor'
    | 'maintenance'
    | 'damage';

const ALL_FLOORS_KEY = '__all__';

export type PeriodMapMeta = {
    id: string;
    nama_periode: string;
    angkatan_maba?: number | string | null;
    tanggal_mulai?: string | null;
    tanggal_selesai?: string | null;
};

export type DashboardPeriodMaps = {
    current?: PeriodMapMeta | null;
    upcoming?: PeriodMapMeta | null;
};

function DashboardRoomMapSection({
    gedung,
    upcomingGedung = null,
    periodMaps = null,
    canUpdateRoomStatus,
    fullMapHref,
}: {
    gedung: DashboardBuilding[];
    upcomingGedung?: DashboardBuilding[] | null;
    periodMaps?: DashboardPeriodMaps | null;
    canUpdateRoomStatus: boolean;
    fullMapHref?: string;
}) {
    const hasUpcomingMap = Boolean(
        periodMaps?.upcoming && Array.isArray(upcomingGedung),
    );
    const [periodSide, setPeriodSide] = useState<'current' | 'upcoming'>(
        'current',
    );
    const effectiveSide = hasUpcomingMap ? periodSide : 'current';
    const activeGedungList = useMemo(
        () =>
            effectiveSide === 'upcoming' && upcomingGedung
                ? upcomingGedung
                : gedung,
        [effectiveSide, gedung, upcomingGedung],
    );

    const [selectedBuildingId, setSelectedBuildingId] = useState(
        activeGedungList[0]?.id ?? '',
    );
    const [selectedFloorId, setSelectedFloorId] = useState(ALL_FLOORS_KEY);
    const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);

    useEffect(() => {
        if (
            activeGedungList.length > 0 &&
            !activeGedungList.some((b) => b.id === selectedBuildingId)
        ) {
            setSelectedBuildingId(activeGedungList[0].id);
            setSelectedFloorId(ALL_FLOORS_KEY);
        }
    }, [activeGedungList, selectedBuildingId]);

    const activeBuilding = useMemo(
        () =>
            activeGedungList.find((b) => b.id === selectedBuildingId) ??
            activeGedungList[0],
        [activeGedungList, selectedBuildingId],
    );

    const floors = useMemo(
        () => activeBuilding?.lantai ?? [],
        [activeBuilding],
    );

    const isAllFloors = selectedFloorId === ALL_FLOORS_KEY;
    const isAsnBuilding =
        activeBuilding?.kode_gedung?.toUpperCase() === 'ASN';

    const roomsInSelection = useMemo(() => {
        const targetFloors = isAllFloors
            ? floors
            : floors.filter((f) => f.id === selectedFloorId);

        return targetFloors.flatMap((floor) =>
            (floor.kamar ?? []).map((room) => ({
                ...room,
                okupansi: room.penempatan_kamar?.length ?? 0,
                _floorId: floor.id,
                _floorName: floor.nama_lantai || `Lantai ${floor.nomor_lantai}`,
            })),
        );
    }, [floors, isAllFloors, selectedFloorId]);

    const activeRoom = useMemo(
        () => roomsInSelection.find((r) => r.id === selectedRoomId) ?? null,
        [roomsInSelection, selectedRoomId],
    );

    const stats = useMemo(() => {
        const kosong = roomsInSelection.filter(
            (r) => r.status === 'kosong',
        ).length;
        const sebagian = roomsInSelection.filter(
            (r) => r.status === 'terisi_sebagian',
        ).length;
        const penuh = roomsInSelection.filter(
            (r) => r.status === 'penuh',
        ).length;
        const kotor = roomsInSelection.filter(
            (r) => r.status === 'kotor',
        ).length;
        const maintenance = roomsInSelection.filter(
            (r) => r.status === 'maintenance',
        ).length;
        const damage = roomsInSelection.filter(
            (r) => (r.open_damage_count ?? 0) > 0,
        ).length;
        const totalBeds = roomsInSelection.reduce(
            (sum, r) => sum + (r.kapasitas || 0),
            0,
        );
        const occupiedBeds = roomsInSelection.reduce(
            (sum, r) => sum + (r.okupansi ?? 0),
            0,
        );
        const occupancyPct =
            totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

        return {
            kosong,
            sebagian,
            penuh,
            kotor,
            maintenance,
            damage,
            totalBeds,
            occupiedBeds,
            occupancyPct,
        };
    }, [roomsInSelection]);

    const filteredRooms = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return roomsInSelection.filter((room) => {
            if (
                q !== '' &&
                !room.nomor_kamar.toLowerCase().includes(q) &&
                !(room.tipe_kamar ?? '').toLowerCase().includes(q)
            ) {
                return false;
            }
            if (quickFilter === 'damage') {
                return (room.open_damage_count ?? 0) > 0;
            }
            if (
                quickFilter === 'kosong' ||
                quickFilter === 'terisi_sebagian' ||
                quickFilter === 'penuh' ||
                quickFilter === 'kotor' ||
                quickFilter === 'maintenance'
            ) {
                return room.status === quickFilter;
            }
            return true;
        });
    }, [roomsInSelection, quickFilter, searchQuery]);

    const groupedByFloor = useMemo(() => {
        if (!isAllFloors) {
            return [];
        }
        return floors
            .map((floor) => ({
                id: floor.id,
                label: floor.nama_lantai || `Lantai ${floor.nomor_lantai}`,
                rooms: filteredRooms.filter((r) => r._floorId === floor.id),
            }))
            .filter((group) => group.rooms.length > 0);
    }, [floors, filteredRooms, isAllFloors]);

    if (activeGedungList.length === 0) {
        return null;
    }

    return (
        <section id="pemetaan-kamar-section" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="font-display flex items-center gap-2 text-lg font-bold">
                        <Building2 className="text-primary size-5" />
                        Pemetaan Kamar
                    </h2>
                    <p className="text-base-content/60 text-xs">
                        Pilih gedung dan lantai untuk melihat status ketersediaan
                        kamar secara langsung. Klik kamar untuk melihat detail
                        penghuni.
                    </p>
                </div>
                {fullMapHref && !fullMapHref.startsWith('#') && (
                    <Link
                        href={fullMapHref}
                        className="btn btn-outline btn-sm gap-1.5"
                    >
                        Buka Halaman Pemetaan Penuh
                        <ArrowUpRight className="size-3.5" />
                    </Link>
                )}
            </div>

            {hasUpcomingMap && (
                <Card className="space-y-2.5 p-3.5">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wide">
                            Pemetaan Tahun Ajaran
                        </span>
                        <div
                            role="tablist"
                            aria-label="Pilih pemetaan kamar tahun ajaran pada dashboard"
                            className="bg-base-200 grid grid-cols-1 gap-1.5 rounded-xl p-1 sm:inline-grid sm:grid-cols-2"
                        >
                            <button
                                type="button"
                                role="tab"
                                aria-selected={effectiveSide === 'current'}
                                onClick={() => {
                                    setPeriodSide('current');
                                    setSelectedRoomId(null);
                                    setQuickFilter('all');
                                }}
                                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                                    effectiveSide === 'current'
                                        ? 'bg-base-100 text-primary shadow-xs'
                                        : 'text-base-content/70 hover:text-base-content'
                                }`}
                            >
                                Pemetaan Kamar Tahun Ajaran Sekarang
                                {periodMaps?.current?.nama_periode
                                    ? ` (${periodMaps.current.nama_periode})`
                                    : ''}
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={effectiveSide === 'upcoming'}
                                onClick={() => {
                                    setPeriodSide('upcoming');
                                    setSelectedRoomId(null);
                                    setQuickFilter('all');
                                }}
                                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                                    effectiveSide === 'upcoming'
                                        ? 'bg-primary text-primary-content shadow-xs'
                                        : 'text-base-content/70 hover:text-base-content'
                                }`}
                            >
                                Pemetaan Kamar Tahun Ajaran Baru
                                {periodMaps?.upcoming?.nama_periode
                                    ? ` (${periodMaps.upcoming.nama_periode})`
                                    : ''}
                            </button>
                        </div>
                    </div>
                    {effectiveSide === 'upcoming' && (
                        <p className="text-base-content/70 text-xs">
                            Menampilkan proyeksi kamar Tahun Ajaran Baru{' '}
                            <strong>{periodMaps?.upcoming?.nama_periode}</strong>{' '}
                            (slot Mahasiswa Binaan tahun berjalan dianggap
                            kosong; penghuni Mahasiswa Hunian tetap tercatat).
                        </p>
                    )}
                </Card>
            )}

            <Card className="space-y-4 p-4 sm:p-5">
                {/* Building selector + occupancy summary */}
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <label
                            htmlFor="dashboard-room-map-building"
                            className="text-base-content/70 text-xs font-semibold uppercase tracking-wide"
                        >
                            Pilih Gedung:
                        </label>
                        <select
                            id="dashboard-room-map-building"
                            className="select select-bordered select-sm min-w-[220px] font-medium"
                            value={selectedBuildingId}
                            onChange={(e) => {
                                setSelectedBuildingId(e.target.value);
                                setSelectedFloorId(ALL_FLOORS_KEY);
                                setQuickFilter('all');
                            }}
                        >
                            {activeGedungList.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.nama_gedung}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="text-right text-xs">
                            <p className="text-base-content/60">
                                Keterisian{' '}
                                {activeBuilding?.nama_gedung ?? 'Gedung'}
                            </p>
                            <p className="font-semibold">
                                {stats.occupiedBeds}/{stats.totalBeds}{' '}
                                {isAsnBuilding ? 'unit' : 'tempat'} (
                                {stats.occupancyPct}%)
                            </p>
                        </div>
                        <div className="bg-base-300 h-2 w-24 overflow-hidden rounded-full">
                            <div
                                className="bg-primary h-full rounded-full transition-all"
                                style={{ width: `${stats.occupancyPct}%` }}
                            />
                        </div>
                    </div>
                </div>

                {/* Building quick chips */}
                {activeGedungList.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                        {activeGedungList.map((b) => {
                            const active = b.id === activeBuilding?.id;
                            return (
                                <button
                                    key={b.id}
                                    type="button"
                                    onClick={() => {
                                        setSelectedBuildingId(b.id);
                                        setSelectedFloorId(ALL_FLOORS_KEY);
                                        setQuickFilter('all');
                                    }}
                                    className={`btn btn-xs rounded-full ${
                                        active
                                            ? 'btn-primary'
                                            : 'btn-ghost border-base-300 border'
                                    }`}
                                >
                                    {b.nama_gedung}
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* Floor selector + status filters + search */}
                <div className="border-base-200 flex flex-col gap-3 border-t pt-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-base-content/60 mr-1 text-xs font-medium">
                            Lantai:
                        </span>
                        <button
                            type="button"
                            onClick={() => setSelectedFloorId(ALL_FLOORS_KEY)}
                            className={`btn btn-xs rounded-full ${
                                isAllFloors
                                    ? 'btn-neutral'
                                    : 'btn-ghost border-base-300 border'
                            }`}
                        >
                            Semua Lantai
                        </button>
                        {floors.map((floor) => (
                            <button
                                key={floor.id}
                                type="button"
                                onClick={() => setSelectedFloorId(floor.id)}
                                className={`btn btn-xs rounded-full ${
                                    !isAllFloors && selectedFloorId === floor.id
                                        ? 'btn-neutral'
                                        : 'btn-ghost border-base-300 border'
                                }`}
                            >
                                {floor.nama_lantai ||
                                    `Lantai ${floor.nomor_lantai}`}
                            </button>
                        ))}
                    </div>

                    <div className="relative w-full lg:w-56">
                        <Search className="text-base-content/45 pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Cari nomor kamar…"
                            className="input input-bordered input-sm w-full pl-8"
                        />
                    </div>
                </div>

                {/* Quick status filter bar */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {(
                        [
                            {
                                key: 'all',
                                label: `Semua (${roomsInSelection.length})`,
                                activeClass: 'btn-primary',
                            },
                            {
                                key: 'kosong',
                                label: `Siap Huni / Kosong (${stats.kosong})`,
                                activeClass: 'btn-success',
                            },
                            {
                                key: 'terisi_sebagian',
                                label: `Terisi Sebagian (${stats.sebagian})`,
                                activeClass: 'btn-warning',
                            },
                            {
                                key: 'penuh',
                                label: `Penuh (${stats.penuh})`,
                                activeClass: 'btn-error',
                            },
                            {
                                key: 'kotor',
                                label: `Kotor (${stats.kotor})`,
                                activeClass: 'btn-warning',
                            },
                            {
                                key: 'maintenance',
                                label: `Maintenance (${stats.maintenance})`,
                                activeClass: 'btn-neutral',
                            },
                            {
                                key: 'damage',
                                label: `Laporan Rusak (${stats.damage})`,
                                activeClass: 'btn-error',
                            },
                        ] as const
                    ).map((item) => (
                        <button
                            key={item.key}
                            type="button"
                            onClick={() => setQuickFilter(item.key)}
                            className={`btn btn-xs rounded-full ${
                                quickFilter === item.key
                                    ? item.activeClass
                                    : 'btn-outline'
                            }`}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>

                {/* Room Grid */}
                {isAllFloors ? (
                    groupedByFloor.length === 0 ? (
                        <RoomGridMap
                            rooms={[]}
                            isAsnBuilding={isAsnBuilding}
                            onSelect={(room) => setSelectedRoomId(room.id)}
                        />
                    ) : (
                        <div className="space-y-5">
                            {groupedByFloor.map((group) => (
                                <div key={group.id} className="space-y-2">
                                    <div className="border-base-200 flex items-center justify-between border-b pb-1">
                                        <div className="flex items-center gap-1.5">
                                            <Layers className="text-primary size-4" />
                                            <h3 className="text-xs font-bold uppercase tracking-wide">
                                                {group.label}
                                            </h3>
                                        </div>
                                        <span className="text-base-content/60 text-xs">
                                            {group.rooms.length}{' '}
                                            {isAsnBuilding ? 'unit' : 'kamar'}
                                        </span>
                                    </div>
                                    <RoomGridMap
                                        rooms={group.rooms}
                                        isAsnBuilding={isAsnBuilding}
                                        onSelect={(room) =>
                                            setSelectedRoomId(room.id)
                                        }
                                    />
                                </div>
                            ))}
                        </div>
                    )
                ) : (
                    <RoomGridMap
                        rooms={filteredRooms}
                        isAsnBuilding={isAsnBuilding}
                        onSelect={(room) => setSelectedRoomId(room.id)}
                    />
                )}
            </Card>

            <RoomQuickActionModal
                room={activeRoom}
                canUpdateStatus={canUpdateRoomStatus}
                isAsnBuilding={isAsnBuilding}
                onClose={() => setSelectedRoomId(null)}
            />
        </section>
    );
}

export function ExecutiveDashboardView({
    title,
    subtitle,
    data,
    links,
    gedung = [],
    upcomingGedung = null,
    periodMaps = null,
    canUpdateRoomStatus = false,
    extraBottomContent,
}: {
    title: string;
    subtitle: string;
    data: ExecutiveDashboardData;
    links: DashboardLinks;
    gedung?: DashboardBuilding[];
    upcomingGedung?: DashboardBuilding[] | null;
    periodMaps?: DashboardPeriodMaps | null;
    canUpdateRoomStatus?: boolean;
    extraBottomContent?: ReactNode;
}) {
    const genderTotal = data.charts.by_gender.total;
    const malePct =
        genderTotal > 0
            ? Math.round((data.charts.by_gender.laki_laki / genderTotal) * 100)
            : 0;
    const femalePct =
        genderTotal > 0
            ? Math.round((data.charts.by_gender.perempuan / genderTotal) * 100)
            : 0;

    return (
        <div className="space-y-6">
            {/* Top Clock, Day & Page Header */}
            <LiveClockBanner
                title={title}
                subtitle={subtitle}
                initialIso={data.generated_at}
                monthLabel={data.month_label}
            />

            {/* 1. Ringkasan Utama Operasional (Bahasa Mudah Dipahami) */}
            <section className="space-y-3">
                <h2 className="text-base-content/70 text-xs font-bold uppercase tracking-wider">
                    Ringkasan Utama
                </h2>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                    <MetricLinkCard
                        href={links.residents}
                        label="Total Penghuni Aktif"
                        value={data.residents.total_aktif}
                        hint="Seluruh penghuni aktif saat ini"
                        icon={<Users className="size-5" />}
                        tone="emerald"
                    />
                    <MetricLinkCard
                        href={links.roomMap}
                        label="Persentase Kamar Terisi"
                        value={`${data.rooms.persentase_terisi}%`}
                        hint={`${data.rooms.kamar_sudah_diisi} dari ${data.rooms.total_kamar} kamar telah terisi`}
                        icon={<BedDouble className="size-5" />}
                        tone="sky"
                    />
                    <MetricLinkCard
                        href={links.damageReports}
                        label="Laporan Kerusakan Aktif"
                        value={data.damage_reports.aktif}
                        hint={`${data.damage_reports.menunggu} menunggu · ${data.damage_reports.dikerjakan} dikerjakan · ${data.damage_reports.total} total`}
                        icon={<Wrench className="size-5" />}
                        tone="rose"
                    />
                    <MetricLinkCard
                        href={links.workflow}
                        label="Pengajuan Menunggu Verifikasi"
                        value={data.pending_approvals}
                        hint={`${data.pending_payments_count} bukti pembayaran menunggu verifikasi`}
                        icon={<ShieldCheck className="size-5" />}
                        tone="amber"
                    />
                </div>
            </section>

            {/* 2. Komposisi Penghuni Aktif (klik -> Data Penghuni) */}
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base-content/70 text-xs font-bold uppercase tracking-wider">
                        Komposisi Penghuni Aktif
                    </h2>
                    <Link
                        href={links.residents}
                        className="text-primary inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                    >
                        Lihat Data Penghuni
                        <ArrowUpRight className="size-3.5" />
                    </Link>
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                    <MetricLinkCard
                        compact
                        href={links.residents}
                        label="Mahasiswa Binaan"
                        value={data.residents.mahasiswa_binaan}
                        hint="Mahasiswa baru lokal program pembinaan"
                        icon={<GraduationCap className="size-5" />}
                        tone="emerald"
                    />
                    <MetricLinkCard
                        compact
                        href={links.residents}
                        label="Mahasiswa Hunian"
                        value={data.residents.mahasiswa_hunian}
                        hint="Mahasiswa reguler / senior / luar kampus"
                        icon={<Home className="size-5" />}
                        tone="sky"
                    />
                    <MetricLinkCard
                        compact
                        href={links.residents}
                        label="Penghuni ASN"
                        value={data.residents.penghuni_asn}
                        hint="Dosen & tenaga kependidikan Rusun ASN"
                        icon={<UserCheck className="size-5" />}
                        tone="indigo"
                    />
                    <MetricLinkCard
                        compact
                        href={links.residents}
                        label="Mahasiswa Internasional"
                        value={data.residents.mahasiswa_internasional}
                        hint="Mahasiswa asing & program internasional"
                        icon={<Globe2 className="size-5" />}
                        tone="teal"
                    />
                </div>
            </section>

            {/* 3. Kondisi & Status Kamar (klik -> Pemetaan / Monitoring Kamar) */}
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base-content/70 text-xs font-bold uppercase tracking-wider">
                        Kondisi &amp; Status Kamar
                    </h2>
                    {links.roomMap.startsWith('#') ? (
                        <a
                            href={links.roomMap}
                            className="text-primary inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                        >
                            Lihat Pemetaan Kamar
                            <ArrowUpRight className="size-3.5" />
                        </a>
                    ) : (
                        <Link
                            href={links.roomMap}
                            className="text-primary inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                        >
                            Lihat Pemetaan Kamar
                            <ArrowUpRight className="size-3.5" />
                        </Link>
                    )}
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                    <MetricLinkCard
                        compact
                        href={links.roomMap}
                        label="Kamar Siap Huni"
                        value={data.rooms.kamar_siap_huni}
                        hint="Kosong, bersih, dan tidak sedang rusak"
                        icon={<DoorOpen className="size-5" />}
                        tone="emerald"
                    />
                    <MetricLinkCard
                        compact
                        href={links.roomMap}
                        label="Kamar Sudah Diisi"
                        value={data.rooms.kamar_sudah_diisi}
                        hint={`${data.rooms.kamar_penuh} penuh · ${data.rooms.kamar_terisi_sebagian} terisi sebagian`}
                        icon={<CheckCircle2 className="size-5" />}
                        tone="sky"
                    />
                    <MetricLinkCard
                        compact
                        href={links.roomMap}
                        label="Kamar Kotor"
                        value={data.rooms.kamar_kotor}
                        hint="Belum bersih berdasarkan inspeksi GO"
                        icon={<Sparkles className="size-5" />}
                        tone="amber"
                    />
                    <MetricLinkCard
                        compact
                        href={links.roomMap}
                        label="Kamar Rusak"
                        value={data.rooms.kamar_rusak}
                        hint={`${data.rooms.kamar_maintenance} maintenance · ${data.rooms.kamar_dengan_laporan_rusak} ada laporan rusak`}
                        icon={<AlertTriangle className="size-5" />}
                        tone="rose"
                    />
                </div>
            </section>

            {/* 4. Keuangan, Aktivitas Bulanan & Perizinan */}
            <section className="space-y-3">
                <h2 className="text-base-content/70 text-xs font-bold uppercase tracking-wider">
                    Keuangan, Pendaftaran &amp; Perizinan ({data.month_label})
                </h2>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                    <MetricLinkCard
                        compact
                        href={links.finance}
                        label="Pemasukan Bulan Ini"
                        value={formatRupiah(data.finance.pemasukan_bulan_ini)}
                        hint={`${data.finance.menunggu_verifikasi_jumlah} bukti bayar belum diverifikasi`}
                        icon={<Wallet className="size-5" />}
                        tone="emerald"
                    />
                    <MetricLinkCard
                        compact
                        href={links.workflow}
                        label="Pendaftar Bulan Ini"
                        value={data.monthly_activity.pendaftar_bulan_ini}
                        hint={`Pengajuan masuk pada ${data.month_label}`}
                        icon={<UserPlus className="size-5" />}
                        tone="sky"
                    />
                    <MetricLinkCard
                        compact
                        href={links.residentHistory}
                        label="Check-out Bulan Ini"
                        value={data.monthly_activity.checkout_bulan_ini}
                        hint={`${data.monthly_activity.checkout_selesai_bulan_ini} telah selesai check-out`}
                        icon={<LogOut className="size-5" />}
                        tone="slate"
                    />
                    <MetricLinkCard
                        compact
                        href={links.leaves}
                        label="Mahasiswa Sedang Izin"
                        value={data.leaves.sedang_izin}
                        hint={`${data.leaves.total_bulan_ini} izin tercatat pada ${data.month_label}`}
                        icon={<CalendarCheck2 className="size-5" />}
                        tone="indigo"
                    />
                </div>
            </section>

            {/* 5. Diagram Analitik */}
            <section className="space-y-4">
                <h2 className="text-base-content/70 text-xs font-bold uppercase tracking-wider">
                    Analitik &amp; Visualisasi Data
                </h2>

                {/* Row 1: Fakultas (Horizontal Bar) + Gender (Donut) */}
                <div className="grid gap-4 xl:grid-cols-12">
                    <ChartCard
                        className="xl:col-span-7"
                        title="Penghuni per Fakultas"
                        subtitle="Distribusi penghuni mahasiswa aktif menurut fakultas asal"
                    >
                        <HorizontalBarChart
                            data={data.charts.by_faculty}
                            xKey="label"
                            yKey="count"
                            seriesName="Jumlah Penghuni"
                            color="#27745a"
                            valueFormatter={(v) =>
                                `${v.toLocaleString('id-ID')} orang`
                            }
                        />
                    </ChartCard>

                    <ChartCard
                        className="xl:col-span-5"
                        title="Perbandingan Penghuni Laki-Laki & Perempuan"
                        subtitle="Proporsi jenis kelamin seluruh penghuni aktif"
                    >
                        <DonutChart
                            centerLabel="Total"
                            centerValue={genderTotal.toLocaleString('id-ID')}
                            valueFormatter={(v) =>
                                `${v.toLocaleString('id-ID')} orang`
                            }
                            data={[
                                {
                                    name: 'Laki-Laki',
                                    value: data.charts.by_gender.laki_laki,
                                    color: '#3b82f6',
                                },
                                {
                                    name: 'Perempuan',
                                    value: data.charts.by_gender.perempuan,
                                    color: '#ec4899',
                                },
                            ]}
                        />
                        {genderTotal > 0 && (
                            <div className="border-base-200 mt-3 grid grid-cols-2 gap-2 border-t pt-3 text-center text-xs">
                                <div className="rounded-lg bg-blue-50/70 px-3 py-2">
                                    <p className="text-blue-700/80 font-medium">
                                        Laki-Laki
                                    </p>
                                    <p className="font-bold text-blue-800">
                                        {data.charts.by_gender.laki_laki.toLocaleString(
                                            'id-ID',
                                        )}{' '}
                                        ({malePct}%)
                                    </p>
                                </div>
                                <div className="rounded-lg bg-pink-50/70 px-3 py-2">
                                    <p className="text-pink-700/80 font-medium">
                                        Perempuan
                                    </p>
                                    <p className="font-bold text-pink-800">
                                        {data.charts.by_gender.perempuan.toLocaleString(
                                            'id-ID',
                                        )}{' '}
                                        ({femalePct}%)
                                    </p>
                                </div>
                            </div>
                        )}
                    </ChartCard>
                </div>

                {/* Row 2: Angkatan (Column Bar) + Pendapatan per Minggu (Area) */}
                <div className="grid gap-4 xl:grid-cols-2">
                    <ChartCard
                        title="Penghuni per Angkatan"
                        subtitle="Jumlah mahasiswa aktif berdasarkan tahun masuk / angkatan"
                    >
                        <TrendBarChart
                            data={data.charts.by_cohort}
                            xKey="angkatan"
                            series={[
                                {
                                    key: 'count',
                                    name: 'Penghuni',
                                    color: '#578cc8',
                                },
                            ]}
                            valueFormatter={(v) =>
                                `${v.toLocaleString('id-ID')} orang`
                            }
                        />
                    </ChartCard>

                    <ChartCard
                        title="Perkembangan Pendapatan per Minggu"
                        subtitle="Total pemasukan terverifikasi dalam 8 minggu terakhir"
                    >
                        <TrendAreaChart
                            data={data.charts.weekly_revenue}
                            xKey="minggu"
                            series={[
                                {
                                    key: 'total',
                                    name: 'Pendapatan',
                                    color: '#27745a',
                                },
                            ]}
                            valueFormatter={formatRupiah}
                        />
                    </ChartCard>
                </div>

                {/* Row 3: Kehadiran Subuh Keseluruhan Asrama A-H Harian (Stacked Column) */}
                <ChartCard
                    title="Kehadiran Sholat Subuh Keseluruhan Asrama (A–H) per Hari"
                    subtitle="Rekap harian status kehadiran mahasiswa binaan pada seluruh gedung asrama A sampai H (maksimal 14 hari kegiatan terakhir)"
                >
                    <StackedBarChart
                        data={data.charts.subuh_daily_ah}
                        xKey="label"
                        series={[
                            { key: 'hadir', name: 'Hadir', color: '#27745a' },
                            {
                                key: 'izin',
                                name: 'Izin / Pulkam / Sakit',
                                color: '#578cc8',
                            },
                            { key: 'alfa', name: 'Alfa', color: '#bc6676' },
                        ]}
                        valueFormatter={(v) =>
                            `${v.toLocaleString('id-ID')} mahasiswa`
                        }
                    />
                </ChartCard>
            </section>

            {/* Optional role-specific operational section */}
            {extraBottomContent}

            {/* 6. Paling Bawah: Pemetaan Kamar dengan Filter Gedung */}
            <DashboardRoomMapSection
                gedung={gedung}
                upcomingGedung={upcomingGedung}
                periodMaps={periodMaps}
                canUpdateRoomStatus={canUpdateRoomStatus}
                fullMapHref={links.roomMap}
            />
        </div>
    );
}
