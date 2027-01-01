import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, router, useForm } from '@inertiajs/react';
import {
    Calendar,
    Clock,
    Eye,
    MapPin,
    Pencil,
    Plus,
    QrCode,
    Search,
    Timer,
} from 'lucide-react';
import {
    ConfirmDialog,
    PageHeader,
    Button,
    Modal,
    FormField,
    inputClass,
    Tabs,
    Card,
} from '../../components/ui';
import AttendanceMap from '../../components/AttendanceMap';
import AttendanceRecapPanel, {
    type BuildingRecapPayload,
} from '../../components/AttendanceRecapPanel';
import { formatBuildingLabel } from '../../lib/format';
import { locateForAttendance } from '../../lib/geolocation';
import { buat as fasilitatorBuat } from '@/routes/fasilitator/jadwal-kegiatan';
import { buat as adminBuat } from '@/routes/admin/jadwal-kegiatan';
import { buat as adminLayananBuat } from '@/routes/admin_layanan/jadwal-kegiatan';
import {
    show,
    correct,
    close,
    location as updateLocation,
} from '@/routes/andalas/absensi/sesi';

type Building = { id: string; kode_gedung?: string; nama_gedung: string };
type Activity = {
    id: string;
    judul: string;
    lokasi?: string | null;
    tanggal_mulai: string;
    tanggal_selesai: string;
    gedung?: Building;
    attendance_session: {
        id: string;
        closed_at?: string;
        expires_at: string;
    } | null;
};

type AttendanceStatusKey =
    | 'hadir'
    | 'alfa'
    | 'izin'
    | 'pulkam'
    | 'sakit'
    | 'belum_absen';

type Participant = {
    id: string;
    nim: string;
    name: string;
    floor: string;
    room: string;
    is_present: boolean;
    attendance_status?: AttendanceStatusKey;
    status_source?: string;
    leave_jenis?: string | null;
    scanned: boolean;
    attended_at?: string;
    corrected_at?: string;
    correction_reason?: string;
};

type Preview = {
    id: string;
    activity: string;
    lokasi?: string | null;
    building: string;
    facilitator: string;
    is_owner: boolean;
    manual_location?: boolean;
    active: boolean;
    opens_at: string;
    expires_at: string;
    server_now?: string;
    latitude: number;
    longitude: number;
    radius_meters: number;
    qr_code: string | null;
    participants: Participant[];
};

type Props = {
    kegiatan?: Activity[];
    gedung?: Building[];
    jenis_kegiatan?: { id: string; nama: string; is_other: boolean }[];
    assigned_building?: Building | null;
    role?: string;
    activity_session_id?: string | null;
    can_manage?: boolean;
    initial_tab?: string | null;
    initial_recap?: BuildingRecapPayload | null;
};

const formatDateTime = (value?: string) =>
    value
        ? new Date(value).toLocaleString('id-ID', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
          })
        : '—';

const formatTimeShort = (value?: string) =>
    value
        ? new Date(value).toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
          })
        : '—';

function formatCountdown(totalSeconds: number): string {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const seconds = safe % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    if (hours > 0) {
        return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    }
    return `${pad(minutes)}:${pad(seconds)}`;
}

function resolveDisplayStatus(row: Participant): AttendanceStatusKey {
    const raw = row.attendance_status;
    if (raw === 'izin' && row.leave_jenis === 'pulkam') {
        return 'pulkam';
    }
    if (raw) {
        return raw;
    }
    return row.is_present ? 'hadir' : 'alfa';
}

const STATUS_META: Record<
    AttendanceStatusKey,
    { label: string; badgeClass: string; rowClass: string }
> = {
    hadir: {
        label: 'Hadir',
        badgeClass:
            'border-emerald-200 bg-emerald-100 text-emerald-800 font-semibold',
        rowClass: 'bg-emerald-50/30',
    },
    alfa: {
        label: 'Alfa',
        badgeClass: 'border-rose-200 bg-rose-100 text-rose-800 font-semibold',
        rowClass: 'bg-rose-50/35',
    },
    izin: {
        label: 'Izin',
        badgeClass:
            'border-indigo-200 bg-indigo-100 text-indigo-800 font-semibold',
        rowClass: 'bg-indigo-50/30',
    },
    pulkam: {
        label: 'Pulang Kampung',
        badgeClass: 'border-sky-200 bg-sky-100 text-sky-800 font-semibold',
        rowClass: 'bg-sky-50/30',
    },
    sakit: {
        label: 'Sakit',
        badgeClass:
            'border-amber-200 bg-amber-100 text-amber-800 font-semibold',
        rowClass: 'bg-amber-50/30',
    },
    belum_absen: {
        label: 'Belum absen',
        badgeClass:
            'border-slate-200 bg-slate-100 text-slate-600 font-medium',
        rowClass: '',
    },
};

export default function AdminJadwalKegiatan({
    kegiatan = [],
    gedung = [],
    assigned_building,
    role,
    activity_session_id,
    can_manage = false,
    initial_tab = null,
    initial_recap = null,
}: Props) {
    const [viewTab, setViewTab] = useState(initial_tab === 'rekap' ? 1 : 0);
    const [gpsError, setGpsError] = useState('');
    const [sessionId, setSessionId] = useState<string | null>(null);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [previewError, setPreviewError] = useState('');
    const [clockOffsetMs, setClockOffsetMs] = useState(0);
    const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
    const expiryRefreshedRef = useRef<string | null>(null);

    // Activity list filters
    const [activitySearch, setActivitySearch] = useState('');
    const [activityBuildingFilter, setActivityBuildingFilter] = useState('');
    const [activityStatusFilter, setActivityStatusFilter] = useState('');

    // Session participant filters
    const [statusTab, setStatusTab] = useState<
        'all' | 'hadir' | 'alfa' | 'izin' | 'pulkam' | 'sakit'
    >('all');
    const [participantSearch, setParticipantSearch] = useState('');
    const [floorFilter, setFloorFilter] = useState('');
    const [sourceFilter, setSourceFilter] = useState('');

    const [editing, setEditing] = useState<Participant | null>(null);
    const [confirmClose, setConfirmClose] = useState(false);

    const correction = useForm<{
        status: 'hadir' | 'alfa' | 'izin' | 'pulkam' | 'sakit';
    }>({
        status: 'hadir',
    });

    const isFacilitator = role === 'fasilitator';
    const createUrl =
        role === 'fasilitator'
            ? fasilitatorBuat.url()
            : role === 'admin_layanan'
              ? adminLayananBuat.url()
              : adminBuat.url();

    useEffect(() => {
        if (activity_session_id) setSessionId(activity_session_id);
    }, [activity_session_id]);

    const refresh = useCallback(async (id: string, signal?: AbortSignal) => {
        try {
            const response = await fetch(show.url(id), {
                headers: { Accept: 'application/json' },
                signal,
            });
            if (!response.ok) {
                throw new Error(
                    'Preview tidak dapat dimuat. Periksa koneksi dan hak akses Anda.',
                );
            }
            const data = (await response.json()) as Preview;
            if (!signal?.aborted) {
                if (data.server_now) {
                    const serverMs = new Date(data.server_now).getTime();
                    if (!Number.isNaN(serverMs)) {
                        setClockOffsetMs(serverMs - Date.now());
                    }
                }
                setPreview(data);
                setPreviewError('');
            }
        } catch (error) {
            if (!signal?.aborted) {
                setPreviewError(
                    error instanceof Error
                        ? error.message
                        : 'Gagal memuat preview.',
                );
            }
        }
    }, []);

    useEffect(() => {
        if (!sessionId) {
            setPreview(null);
            expiryRefreshedRef.current = null;
            return;
        }
        setPreview(null);
        setStatusTab('all');
        setParticipantSearch('');
        setFloorFilter('');
        setSourceFilter('');
        expiryRefreshedRef.current = null;

        const controller = new AbortController();
        void refresh(sessionId, controller.signal);
        const interval = window.setInterval(
            () => void refresh(sessionId, controller.signal),
            5000,
        );
        return () => {
            controller.abort();
            window.clearInterval(interval);
        };
    }, [sessionId, refresh]);

    // Live 1-second countdown timer (Gambar 7)
    useEffect(() => {
        if (!preview || !preview.active) {
            setRemainingSeconds(0);
            return;
        }
        const expiresMs = new Date(preview.expires_at).getTime();
        const computeRemaining = () =>
            Math.max(0, Math.ceil((expiresMs - (Date.now() + clockOffsetMs)) / 1000));

        setRemainingSeconds(computeRemaining());
        const timer = window.setInterval(() => {
            const next = computeRemaining();
            setRemainingSeconds(next);
            if (
                next <= 0 &&
                sessionId &&
                expiryRefreshedRef.current !== sessionId
            ) {
                expiryRefreshedRef.current = sessionId;
                void refresh(sessionId);
            }
        }, 1000);
        return () => window.clearInterval(timer);
    }, [preview, clockOffsetMs, sessionId, refresh]);

    // Heartbeat GPS only when session is live AND uses device GPS (not manual pin)
    const activeOwnerGps =
        Boolean(preview?.is_owner) &&
        Boolean(preview?.active) &&
        !preview?.manual_location;
    const sessionRadius = preview?.radius_meters ?? 100;

    useEffect(() => {
        if (!sessionId || !activeOwnerGps) return;
        let cancelled = false;
        const heartbeat = async () => {
            try {
                const position = await locateForAttendance(sessionRadius);
                if (cancelled) return;
                router.post(updateLocation.url(sessionId), position, {
                    preserveState: true,
                    preserveScroll: true,
                    onSuccess: () => setGpsError(''),
                    onError: () =>
                        setGpsError(
                            'Lokasi belum tersimpan; pastikan GPS aktif.',
                        ),
                });
            } catch (error) {
                if (!cancelled) setGpsError((error as Error).message);
            }
        };
        void heartbeat();
        const timer = window.setInterval(() => void heartbeat(), 20000);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [sessionId, activeOwnerGps, sessionRadius]);

    const enrichedActivities = useMemo(() => {
        return kegiatan.map((row) => {
            const isRunning =
                Boolean(row.attendance_session) &&
                !row.attendance_session?.closed_at &&
                new Date(row.tanggal_selesai).getTime() > Date.now();
            const status = !row.attendance_session
                ? 'Arsip tanpa QR'
                : isRunning
                  ? 'Berlangsung'
                  : 'Selesai';
            return {
                ...row,
                buildingLabel: row.gedung
                    ? formatBuildingLabel(row.gedung)
                    : 'Arsip lama',
                status,
                isRunning,
            };
        });
    }, [kegiatan]);

    const filteredActivities = useMemo(() => {
        const q = activitySearch.trim().toLowerCase();
        return enrichedActivities.filter((row) => {
            if (
                q &&
                !row.judul.toLowerCase().includes(q) &&
                !row.buildingLabel.toLowerCase().includes(q) &&
                !(row.lokasi ?? '').toLowerCase().includes(q)
            ) {
                return false;
            }
            if (
                activityBuildingFilter &&
                row.buildingLabel !== activityBuildingFilter
            ) {
                return false;
            }
            if (activityStatusFilter && row.status !== activityStatusFilter) {
                return false;
            }
            return true;
        });
    }, [
        enrichedActivities,
        activitySearch,
        activityBuildingFilter,
        activityStatusFilter,
    ]);

    const participants = useMemo(() => {
        return (preview?.participants ?? [])
            .map((row) => {
                const displayStatus = resolveDisplayStatus(row);
                const source = row.corrected_at
                    ? 'Koreksi manual'
                    : row.status_source === 'leave'
                      ? 'Perizinan'
                      : row.scanned
                        ? 'Scan QR'
                        : 'Belum scan';
                return {
                    ...row,
                    displayStatus,
                    source,
                };
            })
            .sort(
                (a, b) =>
                    a.floor.localeCompare(b.floor, 'id', { numeric: true }) ||
                    a.room.localeCompare(b.room, 'id', { numeric: true }) ||
                    a.name.localeCompare(b.name, 'id'),
            );
    }, [preview?.participants]);

    const statusCounts = useMemo(() => {
        const counts = {
            all: participants.length,
            hadir: 0,
            alfa: 0,
            izin: 0,
            pulkam: 0,
            sakit: 0,
        };
        for (const p of participants) {
            if (p.displayStatus === 'hadir') counts.hadir++;
            else if (p.displayStatus === 'izin') counts.izin++;
            else if (p.displayStatus === 'pulkam') counts.pulkam++;
            else if (p.displayStatus === 'sakit') counts.sakit++;
            else counts.alfa++;
        }
        return counts;
    }, [participants]);

    const floors = useMemo(
        () => [...new Set(participants.map((p) => p.floor).filter(Boolean))],
        [participants],
    );

    const visibleParticipants = useMemo(() => {
        const q = participantSearch.trim().toLowerCase();
        return participants.filter((row) => {
            const matchTab =
                statusTab === 'all' ||
                (statusTab === 'alfa'
                    ? row.displayStatus === 'alfa' ||
                      row.displayStatus === 'belum_absen'
                    : row.displayStatus === statusTab);
            const matchSearch =
                !q ||
                row.name.toLowerCase().includes(q) ||
                row.room.toLowerCase().includes(q);
            const matchFloor = !floorFilter || row.floor === floorFilter;
            const matchSource = !sourceFilter || row.source === sourceFilter;
            return matchTab && matchSearch && matchFloor && matchSource;
        });
    }, [participants, statusTab, participantSearch, floorFilter, sourceFilter]);

    const openCorrectionModal = (participant: (typeof participants)[number]) => {
        const initialStatus: 'hadir' | 'alfa' | 'izin' | 'pulkam' | 'sakit' =
            participant.displayStatus === 'belum_absen'
                ? 'hadir'
                : participant.displayStatus;
        setEditing(participant);
        correction.setData({ status: initialStatus });
        correction.clearErrors();
    };

    const countdownToneClass = !preview?.active || remainingSeconds <= 0
        ? 'border-rose-200 bg-rose-50 text-rose-700'
        : remainingSeconds <= 60
          ? 'border-rose-300 bg-rose-50 text-rose-700'
          : remainingSeconds <= 180
            ? 'border-amber-300 bg-amber-50 text-amber-800'
            : 'border-emerald-200 bg-emerald-50 text-emerald-700';

    return (
        <div className="space-y-4">
            <PageHeader
                title="Kegiatan & Absensi"
                subtitle={
                    assigned_building
                        ? 'Gedung penugasan: ' +
                          formatBuildingLabel(assigned_building)
                        : 'Satu kegiatan, satu QR. Waktu dimulai saat kegiatan dibuat.'
                }
                actions={
                    can_manage &&
                    (isFacilitator && !assigned_building ? (
                        <Button type="button" disabled>
                            Buat kegiatan &amp; QR
                        </Button>
                    ) : (
                        <Link
                            href={createUrl}
                            className="btn btn-primary gap-1.5"
                        >
                            <Plus className="size-4" />
                            Buat kegiatan &amp; QR
                        </Link>
                    ))
                }
            />

            {isFacilitator && !assigned_building && (
                <p className="border-warning bg-warning/10 rounded-xl border p-4 text-sm">
                    Belum ada penugasan gedung. Hubungi admin untuk menetapkan
                    gedung Anda melalui menu Akun Internal.
                </p>
            )}

            <Tabs
                tabs={[
                    'Sesi Kegiatan & QR (Muslim)',
                    'Rekap Bulanan Muslim',
                    'Absensi & Rekap Non-Muslim',
                ]}
                active={viewTab}
                onChange={setViewTab}
            />

            {viewTab === 0 && (
                <div className="space-y-3">
                    <Card className="p-3.5 sm:p-4">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                            <div className="relative">
                                <Search className="text-base-content/40 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                                <input
                                    type="search"
                                    placeholder="Cari kegiatan atau lokasi..."
                                    className={`${inputClass} pl-9`}
                                    value={activitySearch}
                                    onChange={(e) =>
                                        setActivitySearch(e.target.value)
                                    }
                                />
                            </div>
                            {!isFacilitator && (
                                <select
                                    className={inputClass}
                                    value={activityBuildingFilter}
                                    onChange={(e) =>
                                        setActivityBuildingFilter(
                                            e.target.value,
                                        )
                                    }
                                >
                                    <option value="">Semua Gedung</option>
                                    {gedung.map((item) => {
                                        const label = formatBuildingLabel(item);
                                        return (
                                            <option key={item.id} value={label}>
                                                {label}
                                            </option>
                                        );
                                    })}
                                </select>
                            )}
                            <select
                                className={inputClass}
                                value={activityStatusFilter}
                                onChange={(e) =>
                                    setActivityStatusFilter(e.target.value)
                                }
                            >
                                <option value="">Semua Status</option>
                                <option value="Berlangsung">Berlangsung</option>
                                <option value="Selesai">Selesai</option>
                            </select>
                        </div>
                    </Card>

                    {/* Mobile Activity Cards */}
                    <div className="space-y-2.5 md:hidden">
                        {filteredActivities.length === 0 ? (
                            <Card className="text-base-content/60 p-6 text-center text-sm">
                                Belum ada sesi kegiatan yang tercatat.
                            </Card>
                        ) : (
                            filteredActivities.map((row) => (
                                <Card
                                    key={row.id}
                                    className="space-y-3 p-4 shadow-xs"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <h3 className="font-semibold">
                                                {row.judul}
                                            </h3>
                                            <p className="text-base-content/60 mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                                                <span>{row.buildingLabel}</span>
                                                {row.lokasi && (
                                                    <>
                                                        <span>·</span>
                                                        <span className="inline-flex items-center gap-0.5">
                                                            <MapPin className="size-3" />
                                                            {row.lokasi}
                                                        </span>
                                                    </>
                                                )}
                                            </p>
                                        </div>
                                        <span
                                            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                                row.isRunning
                                                    ? 'border-emerald-200 bg-emerald-100 text-emerald-800'
                                                    : 'border-slate-200 bg-slate-100 text-slate-600'
                                            }`}
                                        >
                                            {row.status}
                                        </span>
                                    </div>
                                    <div className="text-base-content/70 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                                        <span className="inline-flex items-center gap-1">
                                            <Calendar className="size-3.5" />
                                            {formatDateTime(row.tanggal_mulai)}
                                        </span>
                                        <span className="inline-flex items-center gap-1">
                                            <Clock className="size-3.5" />
                                            s.d.{' '}
                                            {formatTimeShort(
                                                row.tanggal_selesai,
                                            )}
                                        </span>
                                    </div>
                                    {can_manage && row.attendance_session && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setSessionId(
                                                    row.attendance_session!.id,
                                                )
                                            }
                                            className={`btn btn-sm w-full gap-1.5 ${
                                                row.isRunning
                                                    ? 'btn-primary'
                                                    : 'btn-outline'
                                            }`}
                                        >
                                            {row.isRunning ? (
                                                <>
                                                    <QrCode className="size-4" />
                                                    Tampilkan QR &amp; Pantau
                                                </>
                                            ) : (
                                                <>
                                                    <Eye className="size-4" />
                                                    Lihat Daftar Kehadiran
                                                </>
                                            )}
                                        </button>
                                    )}
                                </Card>
                            ))
                        )}
                    </div>

                    {/* Desktop Activity Table */}
                    <Card className="hidden overflow-hidden md:block">
                        <div className="overflow-x-auto">
                            <table className="table w-full">
                                <thead>
                                    <tr className="bg-base-200/60 text-xs">
                                        <th className="w-12 text-center">No</th>
                                        <th>Kegiatan</th>
                                        <th>Gedung</th>
                                        <th>Mulai</th>
                                        <th>Batas Waktu</th>
                                        <th>Status</th>
                                        <th className="text-right">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredActivities.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={7}
                                                className="text-base-content/60 py-8 text-center text-sm"
                                            >
                                                Belum ada sesi kegiatan yang
                                                tercatat.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredActivities.map((row, idx) => (
                                            <tr
                                                key={row.id}
                                                className="hover:bg-base-200/40"
                                            >
                                                <td className="text-base-content/60 text-center text-xs">
                                                    {idx + 1}
                                                </td>
                                                <td>
                                                    <div className="font-semibold">
                                                        {row.judul}
                                                    </div>
                                                    {row.lokasi && (
                                                        <div className="text-base-content/60 text-xs">
                                                            {row.lokasi}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="text-sm">
                                                    {row.buildingLabel}
                                                </td>
                                                <td className="text-xs whitespace-nowrap">
                                                    {formatDateTime(
                                                        row.tanggal_mulai,
                                                    )}
                                                </td>
                                                <td className="text-xs whitespace-nowrap">
                                                    {formatDateTime(
                                                        row.tanggal_selesai,
                                                    )}
                                                </td>
                                                <td>
                                                    <span
                                                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                                            row.isRunning
                                                                ? 'border-emerald-200 bg-emerald-100 text-emerald-800'
                                                                : 'border-slate-200 bg-slate-100 text-slate-600'
                                                        }`}
                                                    >
                                                        {row.status}
                                                    </span>
                                                </td>
                                                <td className="text-right">
                                                    {can_manage &&
                                                    row.attendance_session ? (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setSessionId(
                                                                    row
                                                                        .attendance_session!
                                                                        .id,
                                                                )
                                                            }
                                                            className={`btn btn-xs gap-1.5 ${
                                                                row.isRunning
                                                                    ? 'btn-primary'
                                                                    : 'btn-outline'
                                                            }`}
                                                        >
                                                            {row.isRunning ? (
                                                                <>
                                                                    <QrCode className="size-3.5" />
                                                                    QR &amp;
                                                                    Detail
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Eye className="size-3.5" />
                                                                    Detail
                                                                </>
                                                            )}
                                                        </button>
                                                    ) : (
                                                        <span className="text-base-content/50 text-xs">
                                                            Arsip lama
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                </div>
            )}

            {viewTab === 1 && (
                <AttendanceRecapPanel
                    mode="muslim"
                    initialRecap={initial_recap}
                    gedung={gedung}
                    assignedBuilding={assigned_building}
                    role={role}
                    canManage={can_manage}
                />
            )}

            {viewTab === 2 && (
                <AttendanceRecapPanel
                    mode="non_muslim"
                    initialRecap={initial_recap}
                    gedung={gedung}
                    assignedBuilding={assigned_building}
                    role={role}
                    canManage={can_manage}
                />
            )}

            {/* Session Detail & Live QR Modal (Gambar 4, 7, 8) */}
            <Modal
                open={!!sessionId}
                onClose={() => {
                    setSessionId(null);
                    setGpsError('');
                }}
                title={preview?.activity ?? 'Detail Sesi Absensi'}
                width="max-w-5xl"
            >
                {previewError && (
                    <p role="alert" className="text-error text-sm">
                        {previewError}
                    </p>
                )}
                {!preview && !previewError && (
                    <p className="text-base-content/70 py-10 text-center text-sm">
                        Memuat QR dan daftar peserta…
                    </p>
                )}
                {preview && (
                    <div className="space-y-5">
                        {/* Header row: Building/Facilitator on left + Live Countdown Timer on right (Gambar 7) */}
                        <div className="border-base-200 flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                            <div className="space-y-0.5">
                                <p className="text-base font-bold">
                                    {preview.building}
                                </p>
                                <p className="text-base-content/70 text-xs">
                                    {preview.facilitator}
                                    {preview.lokasi
                                        ? ` · ${preview.lokasi}`
                                        : ''}
                                </p>
                                <p className="text-base-content/60 pt-1 text-xs">
                                    Mulai: {formatDateTime(preview.opens_at)} ·
                                    Selesai: {formatDateTime(preview.expires_at)}
                                </p>
                            </div>

                            {/* Live Countdown Box (Gambar 7 green box area) */}
                            <div
                                className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2 ${countdownToneClass}`}
                                aria-live="polite"
                            >
                                <Timer className="size-5 shrink-0" />
                                <div className="leading-tight">
                                    <p className="text-[10px] font-semibold tracking-wider uppercase opacity-80">
                                        {preview.active && remainingSeconds > 0
                                            ? 'Sisa Waktu QR'
                                            : 'Status Sesi'}
                                    </p>
                                    <p className="font-mono text-lg font-bold tabular-nums">
                                        {preview.active && remainingSeconds > 0
                                            ? formatCountdown(remainingSeconds)
                                            : 'Sesi Berakhir'}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* QR + Map Section */}
                        <div className="grid gap-4 lg:grid-cols-[17rem_1fr]">
                            <div className="border-base-200 bg-base-200/30 flex flex-col items-center justify-between gap-3 rounded-2xl border p-4">
                                {preview.qr_code ? (
                                    <div className="flex flex-col items-center gap-2">
                                        <img
                                            className="w-56 max-w-full rounded-xl border bg-white p-2 shadow-xs"
                                            src={preview.qr_code}
                                            alt="QR absensi kegiatan"
                                        />
                                        <p className="text-base-content/60 text-center text-[11px]">
                                            Tampilkan QR ini agar mahasiswa
                                            binaan melakukan scan.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="py-6 text-center">
                                        <p className="text-base-content/70 text-sm">
                                            {preview.active
                                                ? 'QR ditampilkan oleh fasilitator pembuat kegiatan.'
                                                : 'Sesi telah berakhir. Mahasiswa yang tidak melakukan absensi otomatis berstatus Alfa.'}
                                        </p>
                                    </div>
                                )}
                                {preview.active && (
                                    <Button
                                        type="button"
                                        className="w-full"
                                        variant="secondary"
                                        onClick={() => setConfirmClose(true)}
                                    >
                                        Akhiri Absensi Sekarang
                                    </Button>
                                )}
                            </div>

                            <div className="space-y-2">
                                <AttendanceMap
                                    latitude={preview.latitude}
                                    longitude={preview.longitude}
                                    radius={preview.radius_meters}
                                    heightClass="h-52 sm:h-60"
                                    helperText={`Radius validasi: ${preview.radius_meters} meter${preview.manual_location ? ' (titik lokasi dipilih manual pada peta)' : ''}. Scroll atau cubit untuk zoom.`}
                                />
                                {gpsError && (
                                    <p className="text-warning text-xs">
                                        {gpsError}
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* Status Filter Pills (Horizontal scroll friendly on mobile) */}
                        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                            {(
                                [
                                    ['all', 'Semua', statusCounts.all],
                                    ['hadir', 'Hadir', statusCounts.hadir],
                                    [
                                        'alfa',
                                        preview.active
                                            ? 'Belum / Alfa'
                                            : 'Alfa',
                                        statusCounts.alfa,
                                    ],
                                    ['izin', 'Izin', statusCounts.izin],
                                    ['pulkam', 'Pulkam', statusCounts.pulkam],
                                    ['sakit', 'Sakit', statusCounts.sakit],
                                ] as const
                            ).map(([key, label, count]) => {
                                const active = statusTab === key;
                                return (
                                    <button
                                        key={key}
                                        type="button"
                                        onClick={() => setStatusTab(key)}
                                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                                            active
                                                ? 'border-primary bg-primary text-primary-content'
                                                : 'border-base-300 bg-base-100 text-base-content/75 hover:border-primary/40'
                                        }`}
                                    >
                                        <span>{label}</span>
                                        <span
                                            className={`rounded-full px-1.5 py-0.2 text-[11px] ${
                                                active
                                                    ? 'bg-white/20 text-white'
                                                    : 'bg-base-200 text-base-content/70'
                                            }`}
                                        >
                                            {count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Compact Search & Filter Bar */}
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div className="relative">
                                <Search className="text-base-content/40 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                                <input
                                    type="search"
                                    placeholder="Cari nama atau kamar..."
                                    className={`${inputClass} pl-9`}
                                    value={participantSearch}
                                    onChange={(e) =>
                                        setParticipantSearch(e.target.value)
                                    }
                                />
                            </div>
                            <select
                                className={inputClass}
                                value={floorFilter}
                                onChange={(e) => setFloorFilter(e.target.value)}
                            >
                                <option value="">Semua Lantai</option>
                                {floors.map((floor) => (
                                    <option key={floor} value={floor}>
                                        {floor}
                                    </option>
                                ))}
                            </select>
                            <select
                                className={inputClass}
                                value={sourceFilter}
                                onChange={(e) =>
                                    setSourceFilter(e.target.value)
                                }
                            >
                                <option value="">Semua Pencatatan</option>
                                <option value="Scan QR">Scan QR</option>
                                <option value="Koreksi manual">
                                    Koreksi manual
                                </option>
                                <option value="Perizinan">Perizinan</option>
                                <option value="Belum scan">Belum scan</option>
                            </select>
                        </div>

                        {/* Mobile-Friendly Participant Card List (Gambar 4 & 8) */}
                        <div className="space-y-2 md:hidden">
                            {visibleParticipants.length === 0 ? (
                                <p className="border-base-200 text-base-content/60 rounded-xl border py-6 text-center text-sm">
                                    Tidak ada peserta pada pilihan ini.
                                </p>
                            ) : (
                                visibleParticipants.map((row) => {
                                    const meta = STATUS_META[row.displayStatus];
                                    return (
                                        <div
                                            key={row.id}
                                            className={`border-base-200 flex items-center justify-between gap-3 rounded-xl border p-3 ${meta.rowClass}`}
                                        >
                                            <div className="min-w-0 flex-1 space-y-1">
                                                <p className="truncate text-sm font-semibold">
                                                    {row.name}
                                                </p>
                                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                                    <span className="bg-base-200 text-base-content/80 rounded px-1.5 py-0.5 font-medium">
                                                        Kamar {row.room}
                                                    </span>
                                                    <span
                                                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] ${meta.badgeClass}`}
                                                    >
                                                        {meta.label}
                                                    </span>
                                                </div>
                                                <p className="text-base-content/60 text-[11px]">
                                                    {row.source}
                                                    {row.attended_at
                                                        ? ` · ${formatTimeShort(row.attended_at)}`
                                                        : ''}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    openCorrectionModal(row)
                                                }
                                                className="btn btn-outline btn-xs shrink-0 gap-1"
                                                aria-label={`Ubah kehadiran ${row.name}`}
                                            >
                                                <Pencil className="size-3" />
                                                Ubah
                                            </button>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Desktop Table WITHOUT NIM & LANTAI columns (Gambar 4 & 8) */}
                        <div className="border-base-200 hidden overflow-hidden rounded-xl border md:block">
                            <div className="overflow-x-auto">
                                <table className="table-sm table w-full">
                                    <thead>
                                        <tr className="bg-base-200/70 text-xs">
                                            <th className="w-10 text-center">
                                                No
                                            </th>
                                            <th>Nama</th>
                                            <th>Kamar</th>
                                            <th>Kehadiran</th>
                                            <th>Pencatatan</th>
                                            <th>Waktu</th>
                                            <th className="w-20 text-right">
                                                Aksi
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {visibleParticipants.length === 0 ? (
                                            <tr>
                                                <td
                                                    colSpan={7}
                                                    className="text-base-content/60 py-8 text-center text-sm"
                                                >
                                                    Tidak ada peserta pada
                                                    pilihan ini.
                                                </td>
                                            </tr>
                                        ) : (
                                            visibleParticipants.map(
                                                (row, idx) => {
                                                    const meta =
                                                        STATUS_META[
                                                            row.displayStatus
                                                        ];
                                                    return (
                                                        <tr
                                                            key={row.id}
                                                            className={
                                                                meta.rowClass
                                                            }
                                                        >
                                                            <td className="text-base-content/60 text-center text-xs">
                                                                {idx + 1}
                                                            </td>
                                                            <td className="font-medium">
                                                                {row.name}
                                                            </td>
                                                            <td className="text-xs font-medium">
                                                                {row.room}
                                                            </td>
                                                            <td>
                                                                <span
                                                                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs ${meta.badgeClass}`}
                                                                >
                                                                    {meta.label}
                                                                </span>
                                                            </td>
                                                            <td className="text-base-content/75 text-xs">
                                                                {row.source}
                                                            </td>
                                                            <td className="text-xs whitespace-nowrap">
                                                                {row.attended_at
                                                                    ? formatDateTime(
                                                                          row.attended_at,
                                                                      )
                                                                    : '—'}
                                                            </td>
                                                            <td className="text-right">
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        openCorrectionModal(
                                                                            row,
                                                                        )
                                                                    }
                                                                    className="btn btn-ghost btn-xs text-primary gap-1"
                                                                    title="Ubah status kehadiran"
                                                                >
                                                                    <Pencil className="size-3.5" />
                                                                    Ubah
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    );
                                                },
                                            )
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <p className="text-base-content/60 text-xs">
                            Daftar peserta otomatis diperbarui setiap 5 detik.
                            Mahasiswa yang tidak melakukan absensi hingga waktu
                            selesai otomatis berstatus <strong>Alfa</strong>{' '}
                            (kecuali memiliki izin aktif).
                        </p>
                    </div>
                )}
            </Modal>

            {/* Simplified Attendance Correction Modal (Gambar 5 — Hadir/Alfa/Izin/Pulkam/Sakit, NO Alasan Koreksi) */}
            <Modal
                open={!!editing}
                onClose={() => setEditing(null)}
                title="Ubah Status Kehadiran"
                width="max-w-md"
            >
                {editing && (
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (!sessionId) return;
                            correction.put(
                                correct.url({
                                    session: sessionId,
                                    student: editing.id,
                                }),
                                {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        setEditing(null);
                                        void refresh(sessionId);
                                    },
                                },
                            );
                        }}
                    >
                        <div className="border-base-200 bg-base-200/40 rounded-xl border p-3">
                            <p className="font-semibold">{editing.name}</p>
                            <p className="text-base-content/60 text-xs">
                                Kamar {editing.room}
                            </p>
                        </div>

                        <FormField label="Status Kehadiran">
                            <select
                                className={inputClass}
                                value={correction.data.status}
                                onChange={(e) =>
                                    correction.setData(
                                        'status',
                                        e.target.value as
                                            | 'hadir'
                                            | 'alfa'
                                            | 'izin'
                                            | 'pulkam'
                                            | 'sakit',
                                    )
                                }
                            >
                                <option value="hadir">Hadir</option>
                                <option value="alfa">Alfa (Tidak Hadir)</option>
                                <option value="izin">Izin</option>
                                <option value="pulkam">
                                    Pulang Kampung (Pulkam)
                                </option>
                                <option value="sakit">Sakit</option>
                            </select>
                        </FormField>

                        {Object.values(correction.errors).map(
                            (message, index) => (
                                <p className="text-error text-sm" key={index}>
                                    {message}
                                </p>
                            ),
                        )}

                        <div className="flex items-center justify-end gap-2 pt-1">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setEditing(null)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                disabled={correction.processing}
                            >
                                {correction.processing
                                    ? 'Menyimpan…'
                                    : 'Simpan Status'}
                            </Button>
                        </div>
                    </form>
                )}
            </Modal>

            {confirmClose && preview && (
                <ConfirmDialog
                    open={confirmClose}
                    title="Akhiri Sesi Absensi"
                    message={`Akhiri sesi absensi "${preview.activity}" sekarang? Mahasiswa yang belum scan akan otomatis tercatat Alfa (kecuali yang sedang izin).`}
                    confirmLabel="Ya, Akhiri Sesi"
                    onConfirm={() => {
                        router.post(
                            close.url(preview.id),
                            {},
                            {
                                preserveScroll: true,
                                onSuccess: () => {
                                    setConfirmClose(false);
                                    void refresh(preview.id);
                                },
                                onError: () => setConfirmClose(false),
                            },
                        );
                    }}
                    onClose={() => setConfirmClose(false)}
                />
            )}
        </div>
    );
}
