<?php

namespace App\Http\Controllers;

use App\Actions\Checkout\EndTemporaryStays;
use App\Actions\Placement\ApplyPendingRoomPlacement;
use App\Actions\Registration\CreateTemporaryStay;
use App\Enums\ClientProfileCategory;
use App\Enums\FreeResidenceLetterStatus;
use App\Enums\ResidenceRegistrationStatus;
use App\Jobs\SendDamageReportNotification;
use App\Models\ActivityAttendance;
use App\Models\Aset;
use App\Models\AuditLog;
use App\Models\CheckoutRequest;
use App\Models\City;
use App\Models\DamageReportItem;
use App\Models\Departemen;
use App\Models\DocumentSigner;
use App\Models\Faculty;
use App\Models\FasilitasUmum;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\InvoiceGroup;
use App\Models\JenisKegiatan;
use App\Models\Kamar;
use App\Models\KategoriTransaksi;
use App\Models\Kegiatan;
use App\Models\KipkRecipient;
use App\Models\Kuesioner;
use App\Models\LaporanKerusakan;
use App\Models\LegacyResidenceRate;
use App\Models\LegacyResident;
use App\Models\MahasiswaProfil;
use App\Models\PaymentBankAccount;
use App\Models\Pembayaran;
use App\Models\PendingRoomPlacement;
use App\Models\PenempatanKamar;
use App\Models\PengajuanBebasAsrama;
use App\Models\PengajuanIzinPulang;
use App\Models\PenilaianTeknisi;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\Province;
use App\Models\ResidenceCashRefund;
use App\Models\ResidenceDocumentTemplate;
use App\Models\ResidencePaymentReference;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\RoomInvitation;
use App\Models\StokAset;
use App\Models\Tagihan;
use App\Models\TransaksiKeuangan;
use App\Models\User;
use App\Models\VirtualAccount;
use App\Services\AcademicPeriodService;
use App\Services\AttendanceEligibility;
use App\Services\AttendanceStatusResolver;
use App\Services\DamageReportAccess;
use App\Services\ExecutiveDashboardMetrics;
use App\Services\FacilitatorDashboardMetrics;
use App\Services\MasterDataService;
use App\Services\MonthlyAttendanceRecapService;
use App\Services\MonthlyLeaveAllowance;
use App\Services\ResidenceBuildingAccess;
use App\Services\ResidenceLifecycle;
use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflow;
use App\Services\ResidentHistoryQuery;
use App\Services\RoomEligibility;
use App\Services\RoomReservations;
use App\Services\UserProfileSummary;
use App\Support\GoInspectionChecklist;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Spatie\Permission\Models\Role;

class RolePageController extends Controller
{
    public function show(Request $request): Response
    {
        app(AcademicPeriodService::class)->promoteUpcomingIfStarted();

        $component = (string) $request->route()->defaults['component'];
        $role = (string) $request->route()->defaults['role'];
        if (in_array($role, ['admin', 'staff_admin'], true) && $request->user()?->hasRole('superadmin')) {
            $role = 'superadmin';
        } elseif ($role === 'admin') {
            $role = 'staff_admin';
        }
        $page = (string) $request->route()->defaults['page'];
        $landingSections = ['kelola-profil' => 'sejarah', 'kelola-informasi' => 'pengumuman', 'kelola-program' => 'program', 'kelola-testimoni' => 'testimoni'];
        if (isset($landingSections[$page])) {
            return app(LandingPageManagementController::class)->index($request, $landingSections[$page]);
        }

        if ($request->user()->hasRole('mahasiswa') && in_array($page, ['perizinan', 'absensi'], true)) {
            abort_unless($request->user()->mahasiswaProfil && app(AttendanceEligibility::class)->isEligible($request->user()->mahasiswaProfil, now()), 403);
        }

        $assignedBuilding = null;
        if ($request->user()->hasAnyRole(['fasilitator', 'go'])) {
            $assignedBuildings = Gedung::whereIn('id', ResidenceBuildingAccess::ids($request->user()))
                ->orderBy('kode_gedung')
                ->get(['id', 'kode_gedung', 'nama_gedung', 'allowed_categories']);
            $primaryBuilding = $assignedBuildings->first();
            if ($primaryBuilding !== null) {
                $assignedBuilding = [
                    'id' => $primaryBuilding->id,
                    'kode_gedung' => $primaryBuilding->kode_gedung,
                    'nama_gedung' => $primaryBuilding->nama_gedung,
                    'is_asn' => $assignedBuildings->every(fn (Gedung $b): bool => $b->isAsnBuilding()),
                    'supports_binaan' => $assignedBuildings->contains(fn (Gedung $b): bool => $b->supportsStudentCoaching()),
                    'requires_go' => $assignedBuildings->contains(fn (Gedung $b): bool => $b->requiresGoInspection()),
                ];
            }
        }

        return Inertia::render($component, [
            'initialUser' => $this->userPayload($request),
            'role' => $role,
            'assigned_building' => $assignedBuilding,
            'page' => $page,
            ...$this->pagePayload($request, $page),
        ]);
    }

    private function pagePayload(Request $request, string $page): array
    {
        return match ($page) {
            'temporary-stays' => app(TemporaryStayController::class)->payload($request),
            'residence-management' => [
                'gedung' => Gedung::orderBy('kode_gedung')->get(),
                'periods' => MasterDataService::periodeList(),
                'legacy_residents' => LegacyResident::orderBy('nim')->get(),
                'legacy_rates' => LegacyResidenceRate::orderBy('angkatan')->get(),
                'kipk_recipients' => KipkRecipient::orderByDesc('angkatan')->get(),
                'payment_accounts' => PaymentBankAccount::orderBy('bank_name')->orderBy('account_number')->get(),
            ],
            'invoices' => [
                'billing' => Tagihan::with(['mahasiswa.user', 'mahasiswa.prodi', 'jadwalCicilan', 'dokumen', 'registration:id,tagihan_id,workflow_version'])->latest()->get(),
                'groups' => InvoiceGroup::latest()->get(),
                'virtual_accounts' => VirtualAccount::where('aktif', true)->get(),
                'signers' => DocumentSigner::orderByDesc('aktif')->orderBy('nama')->get(['id', 'nama', 'jabatan', 'aktif']),
            ],
            'dashboard' => [
                'stats' => $this->dashboardStats($request),
                'damage_summary' => DamageReportAccess::query($request->user())->selectRaw('status, COUNT(*) AS aggregate')->groupBy('status')->pluck('aggregate', 'status'),
                'billing' => $request->user()->hasRole('mahasiswa')
                    ? Tagihan::where('mahasiswa_id', $request->user()->mahasiswaProfil?->id)->where('status', '!=', 'batal')->get()
                    : [],
                'absensi' => $request->user()->hasRole('fasilitator')
                    ? ActivityAttendance::where('is_present', true)->whereHas('session.kegiatan', fn ($query) => $query->whereIn('gedung_id', ResidenceBuildingAccess::ids($request->user())))->whereDate('attended_at', today())->get()
                    : [],
                'inspection_pending' => $request->user()->hasRole('go')
                    ? CheckoutRequest::whereNotIn('status', ['selesai', 'ditolak'])
                        ->whereHas('placement.kamar.lantai.gedung', fn ($buildings) => $buildings->requiresGoInspection())
                        ->when(
                            ResidenceBuildingAccess::ids($request->user()) !== [],
                            fn ($query) => $query->whereHas('placement.kamar.lantai', fn ($floors) => $floors->whereIn('gedung_id', ResidenceBuildingAccess::ids($request->user())))
                        )
                        ->whereHas('inspection', fn ($query) => $query->where('status', '!=', 'selesai'))
                        ->count()
                    : 0,
                ...($request->user()->hasRole('go') ? (function () use ($request): array {
                    $goIds = ResidenceBuildingAccess::ids($request->user());
                    $scopeGo = fn ($query) => $query
                        ->whereHas('placement.kamar.lantai.gedung', fn ($buildings) => $buildings->requiresGoInspection())
                        ->when(
                            $goIds !== [],
                            fn ($q) => $q->whereHas('placement.kamar.lantai', fn ($floors) => $floors->whereIn('gedung_id', $goIds))
                        );

                    return [
                        'go_summary' => [
                            'menunggu' => $scopeGo(CheckoutRequest::whereNotIn('status', ['selesai', 'ditolak']))->whereHas('inspection', fn ($query) => $query->where('status', 'menunggu'))->count(),
                            'berlangsung' => $scopeGo(CheckoutRequest::whereNotIn('status', ['selesai', 'ditolak']))->whereHas('inspection', fn ($query) => $query->where('status', 'berlangsung'))->count(),
                            'selesai' => $scopeGo(CheckoutRequest::query())->whereHas('inspection', fn ($query) => $query->where('status', 'selesai'))->count(),
                        ],
                    ];
                })() : []),
                ...($request->user()->hasRole('admin_aset') ? [
                    'aset_summary' => [
                        'total_unit_aset' => (int) Aset::sum('jumlah'),
                        'aset_perlu_perbaikan' => (int) Aset::whereIn('kondisi', ['rusak_ringan', 'rusak_berat', 'hilang'])->sum('jumlah'),
                        'total_stok_gudang' => (int) StokAset::sum('jumlah_total'),
                        'kamar_kosong' => Kamar::where('status', 'kosong')->count(),
                        'total_kamar' => Kamar::count(),
                    ],
                ] : []),
                'children' => $request->user()->hasRole('orang_tua')
                    ? $request->user()->parentStudentLinks()->with(['studentProfile.user', 'studentProfile.penempatanKamar.kamar.lantai.gedung'])->get()
                    : [],
                'pembayaran' => $this->payments($request),
                ...($request->user()->hasAnyRole(['superadmin', 'staff_admin', 'admin_layanan', 'pimpinan']) ? [
                    'executive_dashboard' => app(ExecutiveDashboardMetrics::class)->build($request->user()),
                    ...$this->periodMapPayload($request->user()),
                    'can_update_room_status' => $request->user()->can('gedung.manage') || $request->user()->can('room-availability.manage'),
                ] : []),
                ...($request->user()->hasRole('pimpinan') ? [
                    'keuangan' => TransaksiKeuangan::query()->latest()->get(),
                    'tiket' => $this->tickets($request),
                    'performance' => $this->teknisiPerformance(),
                    'gedung_report' => $this->buildingReport(),
                ] : []),
                ...($request->user()->hasRole('teknisi') ? [
                    'tiket' => $this->tickets($request),
                    'blocked_count' => DamageReportAccess::query($request->user())->where('status', 'sedang_dikerjakan')->where('is_blocked', true)->count(),
                    'new_items_count' => DamageReportItem::whereIn('laporan_kerusakan_id', DamageReportAccess::query($request->user())->select('id'))->where('is_new', true)->whereNull('completed_at')->count(),
                ] : []),
                ...($request->user()->hasRole('fasilitator') ? [
                    'fasilitator_summary' => $this->facilitatorDashboardSummary($request),
                ] : []),
                ...($request->user()->hasRole('mahasiswa') ? [
                    'resident_dashboard' => $this->residentDashboardSummary($request),
                ] : []),
            ],
            'registration' => $this->registrationPayload($request),
            'data-hunian' => (function () use ($request): array {
                $user = $request->user();
                $profile = $user->mahasiswaProfil;
                $hasCompleteIdentity = $profile?->hasCompleteHousingIdentity() ?? false;
                $locked = $profile
                    ? ($profile->residenceRegistrations()->whereNull('completed_at')->whereNotIn('status', ['draft', 'rejected', 'cancelled'])->exists()
                        || ($hasCompleteIdentity && $profile->penempatanKamar()->where('status', 'aktif')->exists()))
                    : false;
                $isSso = filled($user->sso_id) || str_ends_with(strtolower((string) $user->email), 'unand.ac.id');

                $pendingPlacement = app(ApplyPendingRoomPlacement::class)->findMatchingPending($user);
                $activePlacement = $profile?->penempatanKamar()
                    ->with('kamar.lantai.gedung')
                    ->where('status', 'aktif')
                    ->latest('tanggal_mulai')
                    ->first();
                $activeMabaYear = app(AcademicPeriodService::class)->registrationTargetPeriod()?->angkatan_maba;

                return [
                    'profile' => $profile?->only([
                        'prodi_id', 'city_id', 'origin_country', 'origin_city', 'angkatan', 'nik', 'alamat', 'no_hp_orang_tua', 'agama', 'email_pribadi',
                        'is_external_campus', 'is_international', 'external_campus_name', 'external_program_name', 'unit_kerja',
                    ]),
                    'identity' => [
                        'nama' => $user->nama,
                        'nim_nip' => $user->hasPendingNim() ? '' : $user->nim_nip,
                        'nim_pending' => $user->hasPendingNim(),
                        'email' => $user->email,
                        'gender' => $user->gender,
                        'no_hp' => $user->no_hp,
                        'status' => $user->status,
                        'is_sso' => $isSso,
                        'category' => $user->getRawOriginal('client_profile_category'),
                    ],
                    'programs' => Prodi::with('departemen.faculty')->orderBy('name')->get(),
                    'provinces' => Province::orderBy('name')->get(['id', 'name']),
                    'cities' => City::with('province')->orderBy('name')->get(),
                    'saveUrl' => route('residence.housing-profile'),
                    'registrationUrl' => route('mahasiswa.registration'),
                    'locked' => $locked,
                    'active_maba_year' => $activeMabaYear !== null ? (int) $activeMabaYear : null,
                    'pending_room_placement' => $pendingPlacement !== null ? [
                        'gedung_nama' => $pendingPlacement->gedung?->nama_gedung ?? 'Asrama',
                        'kamar_nomor' => $pendingPlacement->kamar?->nomor_kamar ?? '-',
                        'catatan' => $pendingPlacement->catatan,
                    ] : ($activePlacement?->kamar !== null && ! $hasCompleteIdentity ? [
                        'gedung_nama' => $activePlacement->kamar->lantai?->gedung?->nama_gedung ?? 'Asrama',
                        'kamar_nomor' => $activePlacement->kamar->nomor_kamar ?? '-',
                        'catatan' => $activePlacement->catatan,
                    ] : null),
                ];
            })(),
            'registration-review' => $this->registrationReviewPayload($request),
            'checkout-approval', 'checkout-inspection' => (function () use ($request, $page): array {
                $user = $request->user();
                $isFacilitator = $user->hasRole('fasilitator') && ! $user->hasRole('superadmin');
                $goIds = $user->hasRole('go') && ! $user->hasRole('superadmin') ? ResidenceBuildingAccess::ids($user) : [];
                $scopeBuildingIds = $isFacilitator
                    ? ResidenceBuildingAccess::ids($user)
                    : ($page === 'checkout-inspection' && $goIds !== [] ? $goIds : null);

                $checkouts = CheckoutRequest::with([
                    'inspection.findings.aset',
                    'inspection.inspector:id,nama',
                    'requestedBy:id,nama',
                    'placement.kamar.lantai.gedung',
                    'placement.kamar.aset',
                    'mahasiswa.user:id,nama,nim_nip',
                ])
                    ->when(
                        $page === 'checkout-inspection',
                        fn ($query) => $query
                            ->whereHas('inspection')
                            ->whereHas('placement.kamar.lantai.gedung', fn ($buildings) => $buildings->requiresGoInspection())
                    )
                    ->when(
                        $scopeBuildingIds !== null,
                        fn ($query) => $query->whereHas('placement.kamar.lantai', fn ($floors) => $floors->whereIn('gedung_id', $scopeBuildingIds))
                    )
                    ->latest()
                    ->get();

                $roomIds = $checkouts->map(fn (CheckoutRequest $c): ?string => $c->placement?->kamar_id)->filter()->unique()->values();
                $activePlacementsByRoom = $roomIds->isEmpty()
                    ? collect()
                    : PenempatanKamar::query()
                        ->whereIn('kamar_id', $roomIds)
                        ->where('status', 'aktif')
                        ->with('mahasiswa.user:id,nama,nim_nip')
                        ->get()
                        ->groupBy('kamar_id');
                $activeByRoom = $activePlacementsByRoom->map->count();
                $openCheckoutsByRoom = $roomIds->isEmpty()
                    ? collect()
                    : CheckoutRequest::query()
                        ->whereNotIn('status', ['selesai', 'ditolak'])
                        ->whereHas('placement', fn ($q) => $q->whereIn('kamar_id', $roomIds)->where('status', 'aktif'))
                        ->with('placement:id,kamar_id')
                        ->get()
                        ->groupBy(fn (CheckoutRequest $c): string => $c->placement !== null ? (string) $c->placement->kamar_id : '')
                        ->map->count();

                $studentIdsForDebt = $activePlacementsByRoom->flatten(1)
                    ->pluck('mahasiswa_id')
                    ->merge($checkouts->pluck('mahasiswa_id'))
                    ->filter()
                    ->unique()
                    ->values();
                $debtByStudent = $studentIdsForDebt->isEmpty()
                    ? collect()
                    : Tagihan::query()
                        ->whereIn('mahasiswa_id', $studentIdsForDebt)
                        ->where('status', '!=', 'batal')
                        ->selectRaw('mahasiswa_id, SUM(CASE WHEN total > total_dibayar THEN total - total_dibayar ELSE 0 END) as remaining')
                        ->groupBy('mahasiswa_id')
                        ->pluck('remaining', 'mahasiswa_id');

                $groupMemberNames = $checkouts
                    ->filter(fn (CheckoutRequest $c): bool => $c->scope === CheckoutRequest::SCOPE_ROOM && filled($c->room_checkout_group_id))
                    ->groupBy('room_checkout_group_id')
                    ->map(fn (Collection $group): array => $group->map(fn (CheckoutRequest $c): string => $c->mahasiswa?->user?->nama ?? 'Penghuni')->values()->all());

                $enriched = $checkouts->map(function (CheckoutRequest $c) use ($activeByRoom, $activePlacementsByRoom, $openCheckoutsByRoom, $debtByStudent, $groupMemberNames): array {
                    $roomId = $c->placement?->kamar_id;
                    $building = $c->placement?->kamar?->lantai?->gedung;
                    $activeCount = (int) ($roomId ? ($activeByRoom[$roomId] ?? 0) : 0);
                    $pendingCount = (int) ($roomId ? ($openCheckoutsByRoom[$roomId] ?? 0) : 0);
                    $activePlacements = $roomId ? $activePlacementsByRoom->get($roomId, collect()) : collect();
                    $roomOccupants = $activePlacements->map(function (PenempatanKamar $p) use ($debtByStudent, $c): array {
                        $remaining = (float) ($debtByStudent[$p->mahasiswa_id] ?? 0);

                        return [
                            'mahasiswa_id' => $p->mahasiswa_id,
                            'name' => $p->mahasiswa?->user?->nama ?? '-',
                            'nim_nip' => $p->mahasiswa?->user?->nim_nip ?? '-',
                            'remaining_debt' => $remaining,
                            'is_paid' => $remaining <= 0,
                            'is_target' => $c->scope === CheckoutRequest::SCOPE_ROOM || $p->mahasiswa_id === $c->mahasiswa_id,
                        ];
                    })->values()->all();

                    if ($c->mahasiswa_id && ! collect($roomOccupants)->contains('mahasiswa_id', $c->mahasiswa_id)) {
                        $remaining = (float) ($debtByStudent[$c->mahasiswa_id] ?? 0);
                        $roomOccupants[] = [
                            'mahasiswa_id' => $c->mahasiswa_id,
                            'name' => $c->mahasiswa?->user?->nama ?? '-',
                            'nim_nip' => $c->mahasiswa?->user?->nim_nip ?? '-',
                            'remaining_debt' => $remaining,
                            'is_paid' => $remaining <= 0,
                            'is_target' => true,
                        ];
                    }

                    $occupantNames = ($c->scope === CheckoutRequest::SCOPE_ROOM && filled($c->room_checkout_group_id))
                        ? ($groupMemberNames[$c->room_checkout_group_id] ?? [$c->mahasiswa?->user?->nama ?? 'Penghuni'])
                        : [$c->mahasiswa?->user?->nama ?? 'Penghuni'];

                    $allOut = $c->scope === CheckoutRequest::SCOPE_ROOM || $activeCount <= 1 || $pendingCount >= $activeCount;
                    $needsGo = $building instanceof Gedung
                        && $building->requiresGoInspection()
                        && ($c->inspection !== null || $allOut);

                    return [
                        ...$c->toArray(),
                        'scope' => $c->scope ?: CheckoutRequest::SCOPE_INDIVIDUAL,
                        'requires_go_inspection' => $needsGo,
                        'occupant_names' => $occupantNames,
                        'occupant_debt' => (float) ($debtByStudent[$c->mahasiswa_id] ?? 0),
                        'room_occupants' => $roomOccupants,
                        'room_active_occupants' => $activeCount,
                        'room_pending_checkouts' => $pendingCount,
                        'all_room_occupants_checked_out' => $allOut,
                    ];
                })->values();

                if ($page === 'checkout-inspection') {
                    $seenGroups = [];
                    $enriched = $enriched
                        ->sortByDesc(fn (array $row): int => (int) (($row['inspection']['status'] ?? '') === 'selesai') * 2 + (int) (! empty($row['inspection']['findings'] ?? [])))
                        ->filter(function (array $row) use (&$seenGroups): bool {
                            $groupId = $row['room_checkout_group_id'] ?? null;
                            if (($row['scope'] ?? 'individual') === CheckoutRequest::SCOPE_ROOM && is_string($groupId) && $groupId !== '') {
                                if (isset($seenGroups[$groupId])) {
                                    return false;
                                }
                                $seenGroups[$groupId] = true;
                            }

                            return true;
                        })
                        ->sortByDesc('created_at')
                        ->values();
                }

                $activePlacements = [];
                if ($page === 'checkout-approval') {
                    $activePlacements = PenempatanKamar::query()
                        ->where('status', 'aktif')
                        ->when(
                            $scopeBuildingIds !== null,
                            fn ($q) => $q->whereHas('kamar.lantai', fn ($floors) => $floors->whereIn('gedung_id', $scopeBuildingIds))
                        )
                        ->whereDoesntHave('checkoutRequests', fn ($q) => $q->whereNotIn('status', ['selesai', 'ditolak']))
                        ->with(['mahasiswa.user:id,nama,nim_nip', 'kamar.lantai.gedung:id,kode_gedung,nama_gedung'])
                        ->orderBy('tanggal_mulai', 'desc')
                        ->get()
                        ->map(function (PenempatanKamar $p): array {
                            $studentUser = $p->mahasiswa?->user;
                            $building = $p->kamar?->lantai?->gedung;

                            return [
                                'id' => $p->id,
                                'mahasiswa_nama' => $studentUser !== null ? $studentUser->nama : '-',
                                'nim_nip' => $studentUser !== null ? ($studentUser->nim_nip ?? '-') : '-',
                                'lokasi' => ($building !== null ? $building->nama_gedung : '-').' / Kamar '.($p->kamar !== null ? $p->kamar->nomor_kamar : '-'),
                                'tanggal_mulai' => (string) $p->tanggal_mulai,
                                'requires_go_inspection' => $building instanceof Gedung && $building->requiresGoInspection(),
                            ];
                        })
                        ->values()
                        ->all();
                }

                $scopedBuildings = $scopeBuildingIds !== null && $scopeBuildingIds !== []
                    ? Gedung::whereIn('id', $scopeBuildingIds)->get(['id', 'kode_gedung', 'allowed_categories'])
                    : collect();

                return [
                    'checkout' => $enriched,
                    'active_placements' => $activePlacements,
                    'checklists' => GoInspectionChecklist::all(),
                    'is_asn_building' => $scopedBuildings->isNotEmpty()
                        && $scopedBuildings->every(fn (Gedung $b): bool => $b->isAsnBuilding()),
                    'requires_go_building' => $scopedBuildings->isEmpty()
                        || $scopedBuildings->contains(fn (Gedung $b): bool => $b->requiresGoInspection()),
                    'go_building_exempt' => $page === 'checkout-inspection'
                        && $goIds !== []
                        && ! Gedung::whereIn('id', $goIds)->requiresGoInspection()->exists(),
                ];
            })(),
            'data-mahasiswa' => (function () use ($request): array {
                $user = $request->user();
                $isFacilitator = $user->hasRole('fasilitator') && ! $user->hasRole('superadmin');
                $scopedBuildingIds = $isFacilitator ? ResidenceBuildingAccess::ids($user) : null;
                $canAdjustScheme = $user->hasAnyRole(['fasilitator', 'staff_admin', 'admin_layanan', 'superadmin']);
                $ratesByBuildingType = ResidenceRate::query()
                    ->get(['gedung_id', 'tipe_kamar', 'unit', 'category', 'amount', 'room_amount', 'student_amount'])
                    ->groupBy(fn (ResidenceRate $rate): string => $rate->gedung_id.'|'.$rate->tipe_kamar);

                $mapped = $this->residents()->with([
                    'user.roles',
                    'prodi.departemen.faculty',
                    'city.province',
                    'periode',
                    'penempatanKamar' => fn ($query) => $query->with('kamar.lantai.gedung')->latest('tanggal_mulai'),
                    'residenceRegistrations' => fn ($query) => $query
                        ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
                        ->with(['reservedRoom.lantai.gedung', 'tagihan.pembayaran', 'roomContract', 'policy', 'cashRefunds'])
                        ->latest(),
                    'tagihan' => fn ($query) => $query
                        ->where('status', '!=', 'batal')
                        ->with('pembayaran')
                        ->latest(),
                ])->get()->map(function (MahasiswaProfil $student) use ($ratesByBuildingType): array {
                    $student->user->setRelation('mahasiswaProfil', $student);
                    $activePlacement = $student->penempatanKamar->firstWhere('status', 'aktif');
                    $openRegistration = $student->residenceRegistrations->first(
                        fn ($reg): bool => $reg->ended_at === null && $reg->keys_returned_at === null,
                    );
                    $room = $activePlacement !== null ? $activePlacement->kamar : $openRegistration?->reservedRoom;
                    $building = $room?->lantai?->gedung;
                    $invoice = $openRegistration?->tagihan ?? $student->tagihan->first();
                    $pendingTotal = $invoice !== null
                        ? (float) $invoice->pembayaran->where('status', 'menunggu_verifikasi')->sum('nominal')
                        : 0.0;
                    $dueRefundTotal = $openRegistration !== null
                        ? (float) $openRegistration->cashRefunds->where('status', 'due')->sum('amount')
                        : 0.0;

                    $estimates = [];
                    if ($room !== null && $building !== null) {
                        $cat = $openRegistration?->policy?->category
                            ?? ($student->user?->client_profile_category?->value ?: 'local_non_kipk');
                        $roomRates = $ratesByBuildingType->get($building->id.'|'.$room->tipe_kamar, collect());
                        $umumRates = $ratesByBuildingType->get($building->id.'|umum', collect());

                        foreach (['year', 'semester', 'month', 'day'] as $unit) {
                            $picked = $roomRates->first(fn (ResidenceRate $r): bool => $r->unit === $unit && $r->category === $cat)
                                ?? $roomRates->first(fn (ResidenceRate $r): bool => $r->unit === $unit && $r->category === ResidenceRate::DEFAULT_CATEGORY);
                            $derivedHalf = false;
                            if ($picked === null && $unit === 'semester') {
                                $picked = $roomRates->first(fn (ResidenceRate $r): bool => $r->unit === 'year' && $r->category === $cat)
                                    ?? $roomRates->first(fn (ResidenceRate $r): bool => $r->unit === 'year' && $r->category === ResidenceRate::DEFAULT_CATEGORY);
                                $derivedHalf = $picked !== null;
                            }
                            if ($picked === null && $unit === 'day') {
                                $picked = $umumRates->first(fn (ResidenceRate $r): bool => $r->unit === 'day' && $r->category === $cat)
                                    ?? $umumRates->first(fn (ResidenceRate $r): bool => $r->unit === 'day' && $r->category === ResidenceRate::DEFAULT_CATEGORY);
                            }

                            if ($picked !== null) {
                                $personAmt = ($unit === 'day' && $cat !== 'non_student' && (float) ($picked->student_amount ?? 0) > 0)
                                    ? (float) $picked->student_amount
                                    : (float) $picked->amount;
                                $roomAmt = (float) ($picked->room_amount ?? 0);
                                if ($derivedHalf) {
                                    $personAmt = round($personAmt / 2);
                                    $roomAmt = round($roomAmt / 2);
                                }
                                if ($roomAmt <= 0 && $personAmt > 0) {
                                    $roomAmt = $personAmt * max(1, (int) $room->kapasitas);
                                }
                                $estimates[$unit.'_person'] = $personAmt;
                                $estimates[$unit.'_room'] = $roomAmt;
                            } elseif ($unit === 'year' && (float) $room->tarif_per_periode > 0) {
                                $estimates['year_person'] = (float) $room->tarif_per_periode;
                                $estimates['year_room'] = (float) $room->tarif_per_periode * max(1, (int) $room->kapasitas);
                            }
                        }
                    }

                    return [
                        ...$student->attributesToArray(),
                        'user' => $student->user->attributesToArray(),
                        'prodi' => $student->prodi,
                        'periode' => $student->periode,
                        'active_gedung_id' => $building?->id,
                        'active_gedung_nama' => $building?->nama_gedung,
                        'active_kamar_nomor' => $room?->nomor_kamar,
                        'profile_summary' => app(UserProfileSummary::class)->forUser($student->user),
                        'scheme_context' => [
                            'has_active_stay' => $activePlacement !== null || $openRegistration !== null,
                            'registration_id' => $openRegistration?->id,
                            'registration_status' => $openRegistration?->status,
                            'rate_unit' => $openRegistration?->rate_unit ?? 'year',
                            'billing_basis' => $openRegistration?->billing_basis ?? 'person',
                            'starts_at' => $openRegistration?->starts_at?->toDateString() ?? $activePlacement?->tanggal_mulai?->toDateString(),
                            'ends_at' => $openRegistration?->ends_at?->toDateString() ?? $activePlacement?->tanggal_selesai?->toDateString(),
                            'stay_kind' => $openRegistration?->stay_kind ?? 'regular',
                            'is_kipk' => (bool) ($openRegistration?->is_kipk ?? false),
                            'is_asn' => $student->user?->client_profile_category === ClientProfileCategory::Asn,
                            'room_id' => $room?->id,
                            'room_nomor' => $room?->nomor_kamar,
                            'room_type' => $room?->tipe_kamar,
                            'gedung_nama' => $building?->nama_gedung,
                            'kapasitas' => $room !== null ? (int) $room->kapasitas : 1,
                            'group_member_count' => is_array($openRegistration?->roomContract?->members) ? count($openRegistration->roomContract->members) : 1,
                            'tagihan' => $invoice !== null ? [
                                'id' => $invoice->id,
                                'nomor' => $invoice->nomor,
                                'total' => (float) $invoice->total,
                                'total_dibayar' => (float) $invoice->total_dibayar,
                                'pending_total' => $pendingTotal,
                                'status' => $invoice->status instanceof \BackedEnum ? $invoice->status->value : (string) $invoice->status,
                            ] : null,
                            'due_refund_total' => $dueRefundTotal,
                            'estimates' => $estimates,
                        ],
                    ];
                });

                if ($scopedBuildingIds !== null) {
                    $mapped = $mapped
                        ->filter(fn (array $row): bool => $row['active_gedung_id'] !== null && in_array($row['active_gedung_id'], $scopedBuildingIds, true))
                        ->values();
                }

                $gedungList = Gedung::query()
                    ->when($scopedBuildingIds !== null, fn ($q) => $q->whereIn('id', $scopedBuildingIds))
                    ->orderBy('kode_gedung')
                    ->get(['id', 'kode_gedung', 'nama_gedung', 'allowed_categories']);

                return [
                    'mahasiswa' => $mapped->values(),
                    'gedung' => $gedungList->map(fn (Gedung $g): array => [
                        'id' => $g->id,
                        'kode_gedung' => $g->kode_gedung,
                        'nama_gedung' => $g->nama_gedung,
                    ])->values(),
                    'fakultas' => Faculty::orderBy('name')->get(['id', 'name']),
                    'departemen' => Departemen::orderBy('name')->get(['id', 'name', 'faculty_id']),
                    'prodi' => Prodi::orderBy('name')->get(['id', 'name', 'jenjang', 'departemen_id']),
                    'periode' => MasterDataService::periodeList(),
                    'can_manage' => ! $isFacilitator && ($user->can('mahasiswa.create') || $user->can('mahasiswa.update')),
                    'can_create' => ! $isFacilitator && $user->can('mahasiswa.create'),
                    'can_edit' => $user->can('mahasiswa.update'),
                    'can_delete' => ! $isFacilitator && $user->can('mahasiswa.delete'),
                    'can_adjust_scheme' => $canAdjustScheme,
                    'scoped_building_only' => $isFacilitator,
                    'is_asn_building' => $isFacilitator && $gedungList->isNotEmpty() && $gedungList->every(fn (Gedung $g): bool => $g->isAsnBuilding()),
                ];
            })(),
            'riwayat-penghuni' => app(ResidentHistoryQuery::class)->fetch([
                'year' => (string) $request->query('year', ''),
                'gedung_id' => (string) $request->query('gedung_id', ''),
                'status' => (string) $request->query('status', ''),
                'search' => (string) $request->query('search', ''),
            ]),
            'penempatan-penghuni' => $this->pendingRoomPlacementPayload($request),
            'verifikasi-pembayaran' => $this->paymentVerificationPayload($request),
            'tagihan' => [
                'virtual_accounts' => VirtualAccount::where('mahasiswa_id', $request->user()->mahasiswaProfil?->id)->where('aktif', true)->get(),
                'payment_accounts' => PaymentBankAccount::where('is_active', true)->orderBy('bank_name')->orderBy('account_number')->get(),
                'pembayaran' => $this->payments($request),
                'billing' => Tagihan::with([
                    'mahasiswa.user',
                    'mahasiswa.prodi',
                    'jadwalCicilan',
                    'pembayaran:id,tagihan_id,status,nominal,termin_ke',
                    'dokumen',
                    'registration.reservedRoom.lantai.gedung',
                    'registration.placement.kamar.lantai.gedung',
                    'registration.policy',
                    'registration.documents',
                    'registration.decisions',
                    'registration.studentProfile',
                ])
                    ->when($request->user()->hasRole('mahasiswa'), fn ($query) => $query->where('mahasiswa_id', $request->user()->mahasiswaProfil?->id))
                    ->latest()
                    ->get()
                    ->each(function (Tagihan $invoice): void {
                        $invoice->setAttribute('payment_unlocked', $invoice->registration ? app(ResidenceWorkflow::class)->paymentUnlocked($invoice->registration) : true);
                    }),
            ],
            'detail-kamar' => $this->detailKamarPayload($request),
            'checkout' => (function () use ($request): array {
                $user = $request->user();
                $student = $user->mahasiswaProfil;
                $activePlacement = $student?->penempatanKamar()
                    ->where('status', 'aktif')
                    ->with('kamar.lantai.gedung')
                    ->latest('tanggal_mulai')
                    ->first();
                $room = $activePlacement?->kamar;
                $building = $room?->lantai?->gedung;
                $requiresGo = $building instanceof Gedung && $building->requiresGoInspection();

                $activeRoomCheckout = $room === null
                    ? null
                    : CheckoutRequest::query()
                        ->with('requestedBy:id,nama')
                        ->where('scope', CheckoutRequest::SCOPE_ROOM)
                        ->whereNotIn('status', ['selesai', 'ditolak'])
                        ->whereHas('placement', fn ($q) => $q->where('kamar_id', $room->id)->where('status', 'aktif'))
                        ->latest()
                        ->first();

                $roommatesCount = $room === null
                    ? 0
                    : PenempatanKamar::query()
                        ->where('kamar_id', $room->id)
                        ->where('status', 'aktif')
                        ->count();

                $history = CheckoutRequest::with(['inspection.inspector:id,nama', 'requestedBy:id,nama', 'placement.kamar.lantai.gedung'])
                    ->where('mahasiswa_id', $student?->id)
                    ->latest()
                    ->get()
                    ->map(function (CheckoutRequest $item): array {
                        $itemBuilding = $item->placement?->kamar?->lantai?->gedung;
                        $needsGo = $itemBuilding instanceof Gedung
                            && $itemBuilding->requiresGoInspection()
                            && ($item->inspection !== null || $item->scope === CheckoutRequest::SCOPE_ROOM);

                        return [
                            ...$item->toArray(),
                            'scope' => $item->scope ?: CheckoutRequest::SCOPE_INDIVIDUAL,
                            'requires_go_inspection' => $needsGo,
                        ];
                    })
                    ->values();

                return [
                    'checkout' => $history,
                    'active_room_checkout' => $activeRoomCheckout === null ? null : [
                        'group_id' => $activeRoomCheckout->room_checkout_group_id,
                        'requested_by_id' => $activeRoomCheckout->requested_by,
                        'requested_by_name' => $activeRoomCheckout->requestedBy?->nama ?? 'Rekan sekamar',
                        'is_mine' => $activeRoomCheckout->requested_by === $user->id,
                        'diajukan_at' => $activeRoomCheckout->diajukan_at?->toIso8601String(),
                        'status' => $activeRoomCheckout->status->value,
                    ],
                    'roommates_count' => $roommatesCount,
                    'requires_go_inspection' => $requiresGo,
                    'is_asn' => $user->client_profile_category === ClientProfileCategory::Asn,
                ];
            })(),
            'bebas-asrama' => [
                'letterIdentity' => [
                    'nim' => $request->user()->nim_nip,
                    'program' => $request->user()->mahasiswaProfil?->prodi?->name,
                    'faculty' => $request->user()->mahasiswaProfil?->prodi?->departemen?->faculty?->name,
                ],
                'bebas_asrama' => PengajuanBebasAsrama::with(['mahasiswa.user', 'tagihan'])->where('mahasiswa_id', $request->user()->mahasiswaProfil?->id)->latest()->get(),
                'historical_evidence_allowed' => $request->user()->mahasiswaProfil !== null
                    && ! $request->user()->mahasiswaProfil->checkoutRequests()->where('status', 'selesai')->exists(),
            ],
            'lapor-kerusakan' => $this->damageReportPayload($request),
            'tiket-masuk', 'update-tiket' => ['tiket' => $this->tickets($request)],
            'jadwal-kegiatan' => $this->activitiesPayload($request),
            'buat-kegiatan' => $this->createActivityPayload($request),
            'absensi' => [
                'absensi' => $request->user()->hasRole('mahasiswa')
                    ? app(AttendanceStatusResolver::class)->historyFor($request->user()->mahasiswaProfil)
                    : ActivityAttendance::with(['mahasiswa.user', 'session.kegiatan'])
                        ->when($request->user()->hasRole('fasilitator'), fn ($query) => $query->whereHas('session', fn ($sessions) => $sessions->where('facilitator_id', $request->user()->id)))
                        ->latest('attended_at')->get(),
                'attendance_attempt' => $request->session()->get('attendance_attempt'),
                'monthly_recap' => $request->user()->hasRole('mahasiswa') && $request->user()->mahasiswaProfil
                    ? app(MonthlyAttendanceRecapService::class)->studentRecap(
                        $request->user()->mahasiswaProfil,
                        is_string($request->query('month')) ? $request->query('month') : null,
                    )
                    : null,
            ],
            'monitoring-kamar' => [
                ...$this->periodMapPayload($request->user()),
                'can_update_room_status' => $request->user()->can('gedung.manage') || $request->user()->can('room-availability.manage') || $request->user()->hasRole('fasilitator'),
            ],
            'penempatan-kamar' => [
                'penempatan' => PenempatanKamar::query()
                    ->select([
                        'id',
                        'mahasiswa_id',
                        'kamar_id',
                        'periode_id',
                        'status',
                        'tanggal_mulai',
                        'tanggal_selesai',
                        'import_payment_confirmation',
                        'created_at',
                    ])
                    ->with([
                        'mahasiswa:id,user_id,prodi_id,angkatan,status_huni,tanggal_masuk',
                        'mahasiswa.user:id,nama,nim_nip,email,no_hp',
                        'mahasiswa.prodi:id,name',
                        'mahasiswa.pembayaran' => fn ($query) => $query
                            ->select(['id', 'mahasiswa_id', 'status', 'nominal', 'tanggal_bayar'])
                            ->latest('tanggal_bayar'),
                        'kamar:id,lantai_id,nomor_kamar,kapasitas,status',
                        'kamar.lantai:id,gedung_id,nama_lantai',
                        'kamar.lantai.gedung:id,kode_gedung,nama_gedung',
                        'registration:id,penempatan_kamar_id,tagihan_id',
                        'registration.tagihan:id,nomor,total,total_dibayar,status',
                    ])
                    ->latest()
                    ->limit(300)
                    ->get(),
            ],
            'pemetaan-kamar' => [
                ...$this->periodMapPayload($request->user()),
                'can_update_room_status' => $request->user()->can('gedung.manage') || $request->user()->can('room-availability.manage') || $request->user()->hasRole('fasilitator'),
            ],
            'kelola-bangunan' => ['gedung' => $this->buildingManagementTree()],
            'kelola-kamar' => [
                'gedung' => $this->buildingManagementTree(
                    $request->user()->hasRole('fasilitator') && ! $request->user()->hasRole('superadmin')
                        ? $request->user()
                        : null,
                ),
                'scoped_building_only' => $request->user()->hasRole('fasilitator') && ! $request->user()->hasRole('superadmin'),
            ],
            'kelola-aset' => $this->assetPayload($request),
            'stok-aset' => $this->stockPayload($request),
            'jadwal' => ['kegiatan' => $this->activityQuery($request)->with('gedung')->latest('tanggal_mulai')->get()],
            'laporan-keuangan', 'keuangan' => [
                'transaksi' => TransaksiKeuangan::with(['kategori', 'pencatat'])->latest('tanggal_transaksi')->get(),
                'kategori' => KategoriTransaksi::all(),
                'stats' => $this->keuanganStats(),
            ],
            'laporan-aset' => [
                'aset' => Aset::with(['kamar.lantai.gedung', 'fasilitasUmum.gedung'])->get(),
                'tiket' => $this->tickets($request),
            ],
            'riwayat-penilaian', 'penilaian-teknisi' => [
                'performance' => $this->teknisiPerformance(),
                ...($page === 'riwayat-penilaian' ? [
                    'ratings' => PenilaianTeknisi::with('laporanKerusakan:id,nomor_tiket,deskripsi')
                        ->where('teknisi_id', $request->user()->id)
                        ->where('status', 'final')
                        ->latest('tanggal_penilaian')
                        ->get(),
                ] : []),
                ...($page === 'penilaian-teknisi' ? [
                    'tiket' => $this->tickets($request),
                    'kuesioner' => Kuesioner::with('pertanyaan.opsi')->get(),
                ] : []),
            ],
            'approval-bebas-asrama' => $this->freeResidenceApprovalPayload($request),
            'perizinan' => $this->leavePayload($request),
            'akun-internal' => [
                'users' => $this->internalUsers(),
                'roles' => $this->internalRoles(),
                'gedung' => Gedung::orderBy('nama_gedung')->get(['id', 'kode_gedung', 'nama_gedung']),
            ],
            'audit-log' => ['audit_logs' => AuditLog::with('user')->latest()->limit(500)->get()],
            default => [],
        };
    }

    /** @return array<string, mixed> */
    private function registrationReviewPayload(Request $request): array
    {
        $validator = Validator::make($request->query(), [
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', Rule::in(array_column(ResidenceRegistrationStatus::cases(), 'value'))],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', Rule::in([10, 25, 50, 100])],
            'sort_by' => ['nullable', Rule::in(['created_at', 'status'])],
            'sort_direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ]);
        $filters = [];
        foreach (['search', 'status', 'page', 'per_page', 'sort_by', 'sort_direction'] as $key) {
            if (! $validator->errors()->has($key) && $request->query->has($key)) {
                $filters[$key] = $request->query($key);
            }
        }
        //
        $sortBy = $filters['sort_by'] ?? 'created_at';
        $sortDirection = ($filters['sort_direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';
        $search = trim((string) ($filters['search'] ?? ''));
        $status = (string) ($filters['status'] ?? '');

        return [
            'registrations' => ResidenceRegistration::query()
                ->with(['studentProfile.user', 'studentProfile.prodi', 'roomPreferences.kamar.lantai.gedung', 'periode', 'tagihan'])
                ->when($search !== '', function (EloquentBuilder $query) use ($search): void {
                    $query->whereHas('studentProfile.user', function (EloquentBuilder $userQuery) use ($search): void {
                        $userQuery->where('nama', 'like', "%{$search}%")
                            ->orWhere('nim_nip', 'like', "%{$search}%");
                    });
                })
                ->when($status !== '', fn (EloquentBuilder $query) => $query->where('status', $status))
                ->orderBy($sortBy, $sortDirection)
                ->paginate((int) ($filters['per_page'] ?? 10))
                ->withQueryString(),
            'table_state' => [
                'search' => $search,
                'status' => $status,
                'sort_by' => $sortBy,
                'sort_direction' => $sortDirection,
                'error' => $validator->errors()->first() ?: null,
            ],
            'rooms' => RoomEligibility::available()->get(),
        ];
    }

    /** @return array<string, mixed> */
    private function paymentVerificationPayload(Request $request): array
    {
        $validator = Validator::make($request->query(), [
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', Rule::in(['menunggu_verifikasi', 'lunas', 'ditolak', 'kadaluarsa'])],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', Rule::in([10, 25, 50, 100])],
            'sort_by' => ['nullable', Rule::in(['created_at', 'nominal', 'status'])],
            'sort_direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ]);
        $filters = [];
        foreach (['search', 'status', 'page', 'per_page', 'sort_by', 'sort_direction'] as $key) {
            if (! $validator->errors()->has($key) && $request->query->has($key)) {
                $filters[$key] = $request->query($key);
            }
        }

        $sortBy = $filters['sort_by'] ?? 'created_at';
        $sortDirection = ($filters['sort_direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';
        $search = trim((string) ($filters['search'] ?? ''));
        $status = (string) ($filters['status'] ?? '');

        $totalNominalLunas = (float) Pembayaran::where('status', 'lunas')->sum('nominal');
        $totalRefundDue = (float) ResidenceCashRefund::where('status', 'due')->sum('amount');
        $totalRefundReturned = (float) ResidenceCashRefund::where('status', 'returned')->sum('amount');
        $refundDueCount = ResidenceCashRefund::where('status', 'due')->count();

        $cashRefunds = ResidenceCashRefund::query()
            ->with([
                'tagihan:id,nomor,total,total_dibayar,status,mahasiswa_id',
                'tagihan.mahasiswa:id,user_id',
                'tagihan.mahasiswa.user:id,nama,nim_nip',
                'pembayaran:id,kode_transaksi,nominal',
                'officer:id,nama',
            ])
            ->orderByRaw("CASE WHEN status = 'due' THEN 0 ELSE 1 END")
            ->latest()
            ->limit(200)
            ->get()
            ->map(function (ResidenceCashRefund $refund): array {
                $refundUser = $refund->tagihan?->mahasiswa?->user;

                return [
                    'id' => $refund->id,
                    'amount' => (float) $refund->amount,
                    'status' => $refund->status,
                    'recipient_name' => $refund->recipient_name,
                    'returned_at' => $refund->returned_at?->toIso8601String(),
                    'notes' => $refund->notes,
                    'created_at' => $refund->created_at?->toIso8601String(),
                    'tagihan_nomor' => $refund->tagihan?->nomor,
                    'kode_transaksi' => $refund->pembayaran?->kode_transaksi,
                    'pembayaran_nominal' => $refund->pembayaran ? (float) $refund->pembayaran->nominal : null,
                    'penghuni_nama' => $refundUser !== null ? $refundUser->nama : 'Penghuni',
                    'penghuni_nim' => $refundUser !== null ? $refundUser->nim_nip : '-',
                    'officer_nama' => $refund->officer?->nama,
                    'registration_id' => $refund->residence_registration_id,
                ];
            })
            ->values()
            ->all();

        return [
            'pembayaran' => Pembayaran::query()
                ->with([
                    'mahasiswa.user',
                    'mahasiswa.prodi',
                    'tagihan:id,nomor,total,total_dibayar,status',
                    'tagihan.registration:id,tagihan_id,workflow_version',
                    'verifikator',
                ])
                ->when($search !== '', function (EloquentBuilder $query) use ($search): void {
                    $query->where(function (EloquentBuilder $query) use ($search): void {
                        $query->where('kode_transaksi', 'like', "%{$search}%")
                            ->orWhereHas('mahasiswa.user', function (EloquentBuilder $userQuery) use ($search): void {
                                $userQuery->where('nama', 'like', "%{$search}%")
                                    ->orWhere('nim_nip', 'like', "%{$search}%");
                            })
                            ->orWhereHas('tagihan', fn (EloquentBuilder $invoiceQuery) => $invoiceQuery->where('nomor', 'like', "%{$search}%"));
                    });
                })
                ->when($status !== '', fn (EloquentBuilder $query) => $query->where('status', $status))
                ->orderBy($sortBy, $sortDirection)
                ->paginate((int) ($filters['per_page'] ?? 10))
                ->withQueryString(),
            'cash_refunds' => $cashRefunds,
            'summary' => [
                'menunggu_verifikasi' => Pembayaran::where('status', 'menunggu_verifikasi')->count(),
                'lunas' => Pembayaran::where('status', 'lunas')->count(),
                'ditolak' => Pembayaran::where('status', 'ditolak')->count(),
                'total_nominal_lunas' => $totalNominalLunas,
                'total_refund_due' => $totalRefundDue,
                'total_refund_returned' => $totalRefundReturned,
                'refund_due_count' => $refundDueCount,
                'pendapatan_bersih' => round($totalNominalLunas - $totalRefundReturned, 2),
            ],
            'table_state' => [
                'search' => $search,
                'status' => $status,
                'sort_by' => $sortBy,
                'sort_direction' => $sortDirection,
                'error' => $validator->errors()->first() ?: null,
            ],
        ];
    }

    /** @return array<string, mixed> */
    private function freeResidenceApprovalPayload(Request $request): array
    {
        $validator = Validator::make($request->query(), [
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', Rule::in(array_column(FreeResidenceLetterStatus::cases(), 'value'))],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', Rule::in([10, 25, 50, 100])],
            'sort_by' => ['nullable', Rule::in(['created_at', 'nomor_pengajuan', 'status'])],
            'sort_direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ]);
        $filters = [];
        foreach (['search', 'status', 'page', 'per_page', 'sort_by', 'sort_direction'] as $key) {
            if (! $validator->errors()->has($key) && $request->query->has($key)) {
                $filters[$key] = $request->query($key);
            }
        }
        $sortBy = $filters['sort_by'] ?? 'created_at';
        $sortDirection = ($filters['sort_direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';
        $search = trim((string) ($filters['search'] ?? ''));
        $status = $filters['status'] ?? '';

        $applications = PengajuanBebasAsrama::query()
            ->select([
                'id',
                'mahasiswa_id',
                'nomor_pengajuan',
                'status',
                'legacy_verification_path',
                'payment_evidence_path',
                'bank_statement_path',
                'file_surat_path',
                'catatan_penolakan',
                'nomor_surat_resmi',
                'created_at',
            ])
            ->with(['mahasiswa:id,user_id', 'mahasiswa.user:id,nama,nim_nip'])
            ->when($search !== '', function (EloquentBuilder $query) use ($search): void {
                $query->where(function (EloquentBuilder $query) use ($search): void {
                    $query->where('nomor_pengajuan', 'like', "%{$search}%")
                        ->orWhereHas('mahasiswa.user', function (EloquentBuilder $userQuery) use ($search): void {
                            $userQuery->where('nama', 'like', "%{$search}%")
                                ->orWhere('nim_nip', 'like', "%{$search}%");
                        });
                });
            })
            ->when($status !== '', fn (EloquentBuilder $query) => $query->where('status', $status))
            ->orderBy($sortBy, $sortDirection)
            ->paginate((int) ($filters['per_page'] ?? 10))
            ->withQueryString();

        return [
            'bebas_asrama' => $applications,
            'table_state' => [
                'search' => $search,
                'status' => $status,
                'sort_by' => $sortBy,
                'sort_direction' => $sortDirection,
                'error' => $validator->errors()->first() ?: null,
            ],
            'bank_statements' => ResidencePaymentReference::latest()
                ->limit(30)
                ->get(['id', 'reference', 'source', 'evidence_path', 'paid_at', 'created_at']),
        ];
    }

    private function activityQuery(Request $request): EloquentBuilder
    {
        $user = $request->user();
        $query = Kegiatan::query();
        if ($user->hasRole('fasilitator')) {
            $query->whereIn('gedung_id', ResidenceBuildingAccess::ids($user));
        } elseif ($user->hasRole('mahasiswa')) {
            $buildingIds = Gedung::whereHas('lantai.kamar.penempatanKamar', fn ($placements) => $placements
                ->where('mahasiswa_id', $user->mahasiswaProfil?->id)->where('status', 'aktif'))->pluck('id');
            $query->whereIn('gedung_id', $buildingIds);
        }

        return $query;
    }

    private function activitiesPayload(Request $request): array
    {
        $buildings = Gedung::query()
            ->when($request->user()->hasRole('fasilitator') && ! $request->user()->hasRole('superadmin'), fn ($query) => $query->whereIn('id', ResidenceBuildingAccess::ids($request->user())))
            ->orderBy('nama_gedung')
            ->get(['id', 'kode_gedung', 'nama_gedung']);

        $selectedBuilding = $buildings->first();
        $month = is_string($request->query('month')) ? $request->query('month') : null;

        $isFacilitatorOnly = $request->user()->hasRole('fasilitator') && ! $request->user()->hasRole('superadmin');

        return [
            'kegiatan' => $this->activityQuery($request)->with(['gedung', 'attendanceSession'])->latest('tanggal_mulai')->get(),
            'jenis_kegiatan' => JenisKegiatan::query()
                ->when($isFacilitatorOnly, fn ($query) => $query->where('is_other', false))
                ->orderBy('is_other')
                ->orderBy('nama')
                ->get(),
            'gedung' => $buildings->map(fn (Gedung $g): array => ['id' => $g->id, 'kode_gedung' => $g->kode_gedung, 'nama_gedung' => $g->nama_gedung])->values(),
            'activity_session_id' => $request->session()->get('activity_session_id'),
            'can_manage' => $request->user()->can('kegiatan.manage'),
            'initial_tab' => is_string($request->query('tab')) ? $request->query('tab') : null,
            'initial_recap' => $selectedBuilding !== null
                ? app(MonthlyAttendanceRecapService::class)->buildingRecap($selectedBuilding, $month)
                : null,
        ];
    }

    /** @return array<string, mixed> */
    private function createActivityPayload(Request $request): array
    {
        abort_unless($request->user()->can('kegiatan.manage'), 403);

        $isFacilitatorOnly = $request->user()->hasRole('fasilitator') && ! $request->user()->hasRole('superadmin');

        $buildings = Gedung::query()
            ->when($isFacilitatorOnly, fn ($query) => $query->whereIn('id', ResidenceBuildingAccess::ids($request->user())))
            ->orderBy('nama_gedung')
            ->get(['id', 'kode_gedung', 'nama_gedung']);

        return [
            'jenis_kegiatan' => JenisKegiatan::query()
                ->when($isFacilitatorOnly, fn ($query) => $query->where('is_other', false))
                ->orderBy('is_other')
                ->orderBy('nama')
                ->get(),
            'gedung' => $buildings->map(fn (Gedung $g): array => ['id' => $g->id, 'kode_gedung' => $g->kode_gedung, 'nama_gedung' => $g->nama_gedung])->values(),
            'can_manage' => true,
            'default_coordinates' => [
                'latitude' => -0.9145,
                'longitude' => 100.4600,
            ],
        ];
    }

    /** @return array<string, mixed> */
    private function facilitatorDashboardSummary(Request $request): array
    {
        return app(FacilitatorDashboardMetrics::class)->build($request->user());
    }

    /** @return array<string, mixed> */
    private function residentDashboardSummary(Request $request): array
    {
        $student = $request->user()->mahasiswaProfil;
        if ($student === null) {
            return [
                'active_room' => null,
                'monthly_attendance' => null,
                'active_leave' => null,
                'open_damage_reports' => 0,
                'checkout_status' => null,
            ];
        }

        $placement = $student->penempatanKamar()
            ->with('kamar.lantai.gedung')
            ->where('status', 'aktif')
            ->latest('tanggal_mulai')
            ->first();

        $activeRoom = null;
        if ($placement?->kamar !== null) {
            $room = $placement->kamar;
            $activeRoom = [
                'gedung_nama' => $room->lantai?->gedung?->nama_gedung ?? '-',
                'gedung_kode' => $room->lantai?->gedung?->kode_gedung ?? '',
                'lantai_nama' => $room->lantai?->nama_lantai ?? ('Lantai '.($room->lantai?->nomor_lantai ?? '-')),
                'nomor_kamar' => $room->nomor_kamar,
                'tipe_kamar' => $room->tipe_kamar,
                'tanggal_mulai' => $placement->tanggal_mulai?->toDateString(),
                'tanggal_selesai' => $placement->tanggal_selesai?->toDateString(),
            ];
        }

        $monthlyAttendance = null;
        if (app(AttendanceEligibility::class)->isEligible($student, now())) {
            $recap = app(MonthlyAttendanceRecapService::class)->studentRecap($student);
            $summary = $recap['summary'] ?? [];
            $monthlyAttendance = [
                'mode' => $recap['mode'] ?? 'muslim',
                'month_label' => $recap['month_label'] ?? '',
                'hadir' => (int) ($summary['hadir'] ?? 0),
                'alfa' => (int) ($summary['alfa'] ?? 0),
                'sakit' => (int) ($summary['sakit'] ?? 0),
                'pulkam_izin' => (int) ($summary['pulkam_izin'] ?? 0),
                'status_key' => (string) ($summary['status_key'] ?? 'belum_ada_sesi'),
                'status_label' => (string) ($summary['status_label'] ?? 'Belum Ada Sesi'),
            ];
        }

        $activeLeaveModel = PengajuanIzinPulang::where('mahasiswa_id', $student->id)
            ->whereIn('status', ['sedang_izin', 'sudah_sampai', 'diajukan'])
            ->latest()
            ->first();
        $activeLeave = $activeLeaveModel ? [
            'id' => $activeLeaveModel->id,
            'jenis' => $activeLeaveModel->jenis,
            'status' => $activeLeaveModel->status->value,
            'tanggal_mulai' => $activeLeaveModel->tanggal_mulai->toDateString(),
            'tanggal_kembali' => $activeLeaveModel->tanggal_kembali->toDateString(),
            'tujuan_alamat' => $activeLeaveModel->tujuan_alamat,
            'needs_arrival_proof' => $activeLeaveModel->status->value === 'sedang_izin' && $activeLeaveModel->jenis !== 'sakit',
            'needs_return_proof' => $activeLeaveModel->status->value === 'sudah_sampai' && $activeLeaveModel->jenis !== 'sakit',
        ] : null;

        $openDamageReports = DamageReportAccess::query($request->user())
            ->whereNotIn('status', ['selesai', 'dibatalkan', 'ditolak'])
            ->count();

        $checkoutStatus = CheckoutRequest::where('mahasiswa_id', $student->id)
            ->whereNotIn('status', ['selesai', 'ditolak'])
            ->latest()
            ->value('status');

        $pendingPlacement = app(ApplyPendingRoomPlacement::class)->findMatchingPending($request->user());

        return [
            'active_room' => $activeRoom,
            'pending_room_placement' => $pendingPlacement === null ? null : [
                'gedung_nama' => $pendingPlacement->gedung?->nama_gedung ?? 'Asrama',
                'gedung_kode' => $pendingPlacement->gedung?->kode_gedung ?? '',
                'kamar_nomor' => $pendingPlacement->kamar?->nomor_kamar ?? '-',
                'catatan' => $pendingPlacement->catatan,
            ],
            'housing_profile_ready' => $student->hasCompleteHousingIdentity(),
            'housing_profile_url' => route('mahasiswa.data-hunian'),
            'monthly_attendance' => $monthlyAttendance,
            'active_leave' => $activeLeave,
            'open_damage_reports' => $openDamageReports,
            'checkout_status' => $checkoutStatus instanceof \BackedEnum ? $checkoutStatus->value : $checkoutStatus,
        ];
    }

    /**
     * Penghuni yang punya akses aplikasi. Penghuni sementara (Summer Course &
     * non-mahasiswa) memakai role non-login sehingga tidak masuk rekap mahasiswa.
     */
    /** @return EloquentBuilder<MahasiswaProfil> */
    private function residents(): EloquentBuilder
    {
        return MahasiswaProfil::whereDoesntHave(
            'user.roles',
            fn ($query) => $query->where('name', CreateTemporaryStay::OCCUPANT_ROLE)
        );
    }

    private function dashboardStats(Request $request): array
    {
        if ($request->user()->hasRole('fasilitator')) {
            $ids = ResidenceBuildingAccess::ids($request->user());
            $rooms = Kamar::whereHas('lantai', fn ($query) => $query->whereIn('gedung_id', $ids));

            return [
                'okupansi' => ['total_kamar' => (clone $rooms)->count(), 'penuh' => (clone $rooms)->where('status', 'penuh')->count(), 'kosong' => (clone $rooms)->where('status', 'kosong')->count()],
                'penghuni_aktif' => $this->residents()->where('status_huni', 'aktif')->whereHas('penempatanKamar', fn ($query) => $query->where('status', 'aktif')->whereHas('kamar.lantai', fn ($floors) => $floors->whereIn('gedung_id', $ids)))->count(),
            ];
        }

        return [
            'okupansi' => [
                'total_kamar' => Kamar::count(),
                'penuh' => Kamar::where('status', 'penuh')->count(),
                'kosong' => Kamar::where('status', 'kosong')->count(),
            ],
            'pembayaran_pending' => Pembayaran::where('status', 'menunggu_verifikasi')->count(),
            'tiket_aktif' => DamageReportAccess::query($request->user())->whereNotIn('status', ['selesai', 'dibatalkan'])->count(),
            'pengajuan_pending' => PengajuanBebasAsrama::where('status', 'diajukan')->count() + PengajuanIzinPulang::where('status', 'diajukan')->count(),
            'penghuni_aktif' => $this->residents()->where('status_huni', 'aktif')->count(),
        ];
    }

    private function keuanganStats(): array
    {
        $pemasukan = (float) TransaksiKeuangan::where('tipe', 'pemasukan')->sum('nominal');
        $pengeluaran = (float) TransaksiKeuangan::where('tipe', 'pengeluaran')->sum('nominal');

        return [
            'saldo' => $pemasukan - $pengeluaran,
            'pemasukan' => $pemasukan,
            'pengeluaran' => $pengeluaran,
            'pembayaran_pending' => (float) Pembayaran::where('status', 'menunggu_verifikasi')->sum('nominal'),
            'pembayaran_lunas' => (float) Pembayaran::where('status', 'lunas')->sum('nominal'),
            'jumlah_transaksi' => TransaksiKeuangan::count(),
        ];
    }

    private function teknisiPerformance(): array
    {
        $results = [];
        foreach (User::role('teknisi')->get() as $user) {
            $penilaian = PenilaianTeknisi::where('teknisi_id', $user->id)->where('status', 'final')->get();
            $tiketSelesai = LaporanKerusakan::where('teknisi_id', $user->id)->where('status', 'selesai')->count();
            $results[] = [
                'teknisi_id' => $user->id,
                'nama' => $user->nama,
                'nim_nip' => $user->nim_nip,
                'rata_skor' => $penilaian->avg('total_skor'),
                'total_tiket' => $tiketSelesai,
                'total_penilaian' => $penilaian->count(),
            ];
        }

        return $results;
    }

    /** @return list<array<string, mixed>> */
    private function buildingReport(): array
    {
        return array_values(Gedung::query()->orderBy('kode_gedung')->with([
            'lantai.kamar.penempatanKamar' => fn ($query) => $query->where('status', 'aktif'),
            'lantai.kamar.aset',
        ])->get()->map(function (Gedung $gedung): array {
            $kamar = $gedung->lantai->flatMap->kamar;

            return [
                'kode_gedung' => $gedung->kode_gedung,
                'nama_gedung' => $gedung->nama_gedung,
                'penghuni_aktif' => $kamar->flatMap->penempatanKamar->count(),
                'kamar_total' => $kamar->count(),
                'kamar_terisi' => $kamar->filter(fn ($room) => $room->penempatanKamar->isNotEmpty())->count(),
                'aset_rusak' => $kamar->flatMap->aset
                    ->filter(fn ($aset) => in_array($aset->kondisi->value, ['rusak_ringan', 'rusak_berat', 'hilang']))
                    ->count(),
            ];
        })->all());
    }

    private function gedungTree(?User $user = null): array
    {
        app(EndTemporaryStays::class)->releaseExpiredIfDue();

        $detailed = $user === null || ! $user->hasRole('mahasiswa');
        $isFacilitator = $user !== null && $user->hasRole('fasilitator') && ! $user->hasRole('superadmin');
        $isGo = $user !== null && $user->hasRole('go') && ! $user->hasRole('superadmin');
        $isAssignedGo = $isGo && ResidenceBuildingAccess::ids($user) !== [];
        $scoped = $isFacilitator || $isAssignedGo;
        $ids = $scoped ? ResidenceBuildingAccess::ids($user) : [];

        $openCheckoutsByRoom = CheckoutRequest::query()
            ->whereNotIn('status', ['selesai', 'ditolak'])
            ->with([
                'inspection:id,checkout_request_id,status,ready_for_checkin,inspected_at,inspector_id',
                'inspection.inspector:id,nama',
                'placement:id,kamar_id',
                'mahasiswa.user:id,nama',
            ])
            ->get()
            ->groupBy(fn (CheckoutRequest $req): string => $req->placement !== null ? (string) $req->placement->kamar_id : '');

        $latestCompletedByRoom = $isGo
            ? CheckoutRequest::query()
                ->whereHas('inspection', fn ($q) => $q->where('status', 'selesai'))
                ->with([
                    'inspection:id,checkout_request_id,status,ready_for_checkin,inspected_at,inspector_id',
                    'inspection.inspector:id,nama',
                    'placement:id,kamar_id',
                ])
                ->latest('updated_at')
                ->get()
                ->unique(fn (CheckoutRequest $req): string => $req->placement !== null ? (string) $req->placement->kamar_id : '')
                ->keyBy(fn (CheckoutRequest $req): string => $req->placement !== null ? (string) $req->placement->kamar_id : '')
            : collect();

        $openDamageByRoom = LaporanKerusakan::query()
            ->with([
                'aset:id,nama_aset',
                'pelapor:id,nama',
                'teknisi:id,nama',
                'items:id,laporan_kerusakan_id,description,location_label,completed_at',
            ])
            ->whereNotIn('status', ['selesai', 'ditolak', 'dibatalkan'])
            ->whereNotNull('kamar_id')
            ->latest('tanggal_lapor')
            ->get()
            ->groupBy('kamar_id');

        $activeTemporaryHoldsByRoom = app(RoomReservations::class)
            ->held()
            ->with(['studentProfile.user:id,nama', 'application:id,institution'])
            ->whereIn('stay_kind', ['non_student', 'summer_course'])
            ->get(['id', 'reserved_room_id', 'stay_kind', 'starts_at', 'ends_at', 'student_profile_id', 'residence_application_id'])
            ->groupBy('reserved_room_id');

        $buildings = Gedung::when($scoped, fn ($query) => $query->whereIn('id', $ids))
            ->when($isGo, fn ($query) => $query->requiresGoInspection())
            ->orderBy('kode_gedung')
            ->with([
                'lantai.kamar.penempatanKamar' => fn ($query) => $query->where('status', 'aktif'),
                'lantai.kamar.penempatanKamar.mahasiswa.user',
                ...$detailed ? [
                    'lantai.kamar.aset',
                    'lantai.kamar.penempatanKamar.mahasiswa.prodi',
                    'lantai.kamar.penempatanKamar.registration.tagihan',
                    'lantai.kamar.penempatanKamar.mahasiswa.pembayaran' => fn ($query) => $query->latest('tanggal_bayar'),
                ] : [],
            ])->get()->toArray();

        foreach ($buildings as $bIndex => $building) {
            $buildingRequiresGo = in_array(
                strtoupper(trim((string) ($building['kode_gedung'] ?? ''))),
                Gedung::GO_INSPECTION_CODES,
                true,
            );
            foreach ($building['lantai'] ?? [] as $fIndex => $floor) {
                foreach ($floor['kamar'] ?? [] as $rIndex => $room) {
                    $roomCheckouts = $openCheckoutsByRoom->get($room['id'], collect());
                    $uninspectedCheckout = $roomCheckouts->first(function (CheckoutRequest $c): bool {
                        if ($c->inspection === null) {
                            return false;
                        }

                        return $c->inspection->status->value !== 'selesai';
                    });
                    $completedOpenCheckout = $roomCheckouts->first(
                        fn (CheckoutRequest $c): bool => $c->inspection?->status?->value === 'selesai'
                    );
                    $latestCompleted = $completedOpenCheckout ?? $latestCompletedByRoom->get($room['id']);
                    $hasActiveOccupants = ! empty($room['penempatan_kamar']);

                    $needsGo = $buildingRequiresGo && $uninspectedCheckout !== null;
                    $goStatus = 'none';
                    $goCheckoutId = null;
                    $goInspectedAt = null;
                    $goInspectorName = null;

                    if ($needsGo && $uninspectedCheckout instanceof CheckoutRequest) {
                        $goStatus = 'uninspected';
                        $goCheckoutId = $uninspectedCheckout->id;
                    } elseif (
                        $buildingRequiresGo
                        && $latestCompleted instanceof CheckoutRequest
                        && ($completedOpenCheckout !== null || ! $hasActiveOccupants)
                    ) {
                        $ready = $latestCompleted->inspection?->ready_for_checkin;
                        $goStatus = $ready === false ? 'not_ready' : ($ready === true ? 'ready' : 'none');
                        $goCheckoutId = $latestCompleted->id;
                        $goInspectedAt = $latestCompleted->inspection?->inspected_at?->toIso8601String();
                        $goInspectorName = $latestCompleted->inspection?->inspector?->nama;
                    }

                    $roomDamages = $openDamageByRoom->get($room['id'], collect());
                    $roomTempHolds = $activeTemporaryHoldsByRoom->get($room['id'], collect());

                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['requires_go_inspection'] = $buildingRequiresGo;
                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['pending_checkout_count'] = $roomCheckouts->count();
                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['needs_go_inspection'] = $needsGo;
                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['go_inspection_status'] = $goStatus;
                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['go_checkout_request_id'] = $goCheckoutId;
                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['go_inspected_at'] = $goInspectedAt;
                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['go_inspector_name'] = $goInspectorName;
                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['go_pending_occupants'] = $roomCheckouts
                        ->map(fn (CheckoutRequest $c): ?string => $c->mahasiswa?->user?->nama)
                        ->filter()
                        ->unique()
                        ->values()
                        ->all();
                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['open_damage_count'] = $roomDamages->count();
                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['open_damage_reports'] = $roomDamages
                        ->map(fn (LaporanKerusakan $rep): array => [
                            'id' => $rep->id,
                            'nomor_tiket' => $rep->nomor_tiket,
                            'status' => $rep->status instanceof \BackedEnum ? $rep->status->value : (string) $rep->status,
                            'deskripsi' => $rep->deskripsi,
                            'aset_nama' => $rep->aset?->nama_aset,
                            'pelapor_nama' => $rep->pelapor?->nama,
                            'teknisi_nama' => $rep->teknisi?->nama,
                            'tanggal_lapor' => $rep->tanggal_lapor?->toIso8601String(),
                            'items' => $rep->items->map(fn (DamageReportItem $item): array => [
                                'id' => $item->id,
                                'description' => $item->description,
                                'location_label' => $item->location_label,
                                'completed' => $item->completed_at !== null,
                            ])->values()->all(),
                        ])
                        ->values()
                        ->all();
                    $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['temporary_stay_hold'] = $roomTempHolds->first() !== null
                        ? [
                            'stay_kind' => $roomTempHolds->first()->stay_kind,
                            'guest_name' => $roomTempHolds->first()->studentProfile?->user?->nama,
                            'institution' => $roomTempHolds->first()->application?->institution,
                            'starts_at' => $roomTempHolds->first()->starts_at?->toDateString(),
                            'ends_at' => $roomTempHolds->first()->ends_at?->toDateString(),
                        ]
                        : null;
                    if ($roomTempHolds->isNotEmpty() && ! in_array($room['status'] ?? '', Kamar::UNAVAILABLE_STATUSES, true)) {
                        $buildings[$bIndex]['lantai'][$fIndex]['kamar'][$rIndex]['status'] = 'penuh';
                    }
                }
            }
        }

        return $buildings;
    }

    /** @return array<string, mixed> */
    private function periodMapPayload(?User $user): array
    {
        $academicService = app(AcademicPeriodService::class);
        $currentPeriod = $academicService->currentActivePeriod();
        $upcomingPeriod = $academicService->upcomingOpenPeriod();
        $currentTree = $this->gedungTree($user);
        $upcomingTree = $upcomingPeriod !== null
            ? $this->gedungTreeForUpcomingPeriod($user, $upcomingPeriod, $currentPeriod)
            : null;

        $formatPeriod = fn (?Periode $period): ?array => $period === null ? null : [
            'id' => $period->id,
            'nama_periode' => $period->nama_periode,
            'angkatan_maba' => $period->angkatan_maba,
            'tanggal_mulai' => $period->tanggal_mulai?->toDateString(),
            'tanggal_selesai' => $period->tanggal_selesai?->toDateString(),
        ];

        return [
            'gedung' => $currentTree,
            'upcoming_gedung' => $upcomingTree,
            'period_maps' => [
                'current' => $formatPeriod($currentPeriod),
                'upcoming' => $formatPeriod($upcomingPeriod),
            ],
        ];
    }

    private function gedungTreeForUpcomingPeriod(?User $user, Periode $upcomingPeriod, ?Periode $currentPeriod): array
    {
        $detailed = $user === null || ! $user->hasRole('mahasiswa');
        $isFacilitator = $user !== null && $user->hasRole('fasilitator') && ! $user->hasRole('superadmin');
        $isGo = $user !== null && $user->hasRole('go') && ! $user->hasRole('superadmin');
        $isAssignedGo = $isGo && ResidenceBuildingAccess::ids($user) !== [];
        $scoped = $isFacilitator || $isAssignedGo;
        $ids = $scoped ? ResidenceBuildingAccess::ids($user) : [];

        $academicService = app(AcademicPeriodService::class);
        $reservations = app(RoomReservations::class);
        $upcomingStart = $upcomingPeriod->tanggal_mulai;

        $openDamageByRoom = LaporanKerusakan::query()
            ->with([
                'aset:id,nama_aset',
                'pelapor:id,nama',
                'teknisi:id,nama',
                'items:id,laporan_kerusakan_id,description,location_label,completed_at',
            ])
            ->whereNotIn('status', ['selesai', 'ditolak', 'dibatalkan'])
            ->whereNotNull('kamar_id')
            ->latest('tanggal_lapor')
            ->get()
            ->groupBy('kamar_id');

        $upcomingRegsByRoom = $reservations
            ->held(null, null, $upcomingPeriod->id)
            ->with([
                'studentProfile.user',
                'studentProfile.prodi',
                'tagihan',
                ...($detailed ? [
                    'studentProfile.pembayaran' => fn ($query) => $query->latest('tanggal_bayar'),
                ] : []),
            ])
            ->get()
            ->groupBy('reserved_room_id');

        $buildingModels = Gedung::when($scoped, fn ($query) => $query->whereIn('id', $ids))
            ->when($isGo, fn ($query) => $query->requiresGoInspection())
            ->orderBy('kode_gedung')
            ->with([
                'lantai.kamar.penempatanKamar' => fn ($query) => $query->where('status', 'aktif'),
                'lantai.kamar.penempatanKamar.mahasiswa.user',
                'lantai.kamar.penempatanKamar.mahasiswa.prodi',
                'lantai.kamar.penempatanKamar.registration.tagihan',
                'lantai.kamar.penempatanKamar.periode',
                ...$detailed ? [
                    'lantai.kamar.aset',
                    'lantai.kamar.penempatanKamar.mahasiswa.pembayaran' => fn ($query) => $query->latest('tanggal_bayar'),
                ] : [],
            ])
            ->get();

        return $buildingModels->map(function (Gedung $building) use (
            $academicService,
            $currentPeriod,
            $upcomingPeriod,
            $upcomingStart,
            $openDamageByRoom,
            $upcomingRegsByRoom,
            $detailed,
        ): array {
            $buildingRequiresGo = in_array(
                strtoupper(trim((string) $building->kode_gedung)),
                Gedung::GO_INSPECTION_CODES,
                true,
            );
            $buildingArray = $building->toArray();

            $buildingArray['lantai'] = $building->lantai->map(function ($floor) use (
                $academicService,
                $currentPeriod,
                $upcomingPeriod,
                $upcomingStart,
                $openDamageByRoom,
                $upcomingRegsByRoom,
                $buildingRequiresGo,
                $detailed,
            ): array {
                $floorArray = $floor->toArray();
                $floorArray['kamar'] = $floor->kamar->map(function (Kamar $room) use (
                    $academicService,
                    $currentPeriod,
                    $upcomingPeriod,
                    $upcomingStart,
                    $openDamageByRoom,
                    $upcomingRegsByRoom,
                    $buildingRequiresGo,
                    $detailed,
                ): array {
                    $carryOverPlacements = $room->penempatanKamar->filter(function (PenempatanKamar $placement) use (
                        $academicService,
                        $currentPeriod,
                        $upcomingPeriod,
                        $upcomingStart,
                    ): bool {
                        if ($placement->periode_id === $upcomingPeriod->id) {
                            return true;
                        }
                        $reg = $placement->registration;
                        if ($reg !== null && in_array($reg->stay_kind, ['non_student', 'summer_course'], true)) {
                            if ($reg->ends_at !== null && $upcomingStart !== null && $reg->ends_at->lte($upcomingStart)) {
                                return false;
                            }
                        }

                        return ! $academicService->isCurrentPeriodBinaanPlacement($placement, $currentPeriod);
                    })->values();

                    $placedStudentIds = $carryOverPlacements->pluck('mahasiswa_id')->filter()->all();
                    $entries = $carryOverPlacements->map(fn (PenempatanKamar $p): array => $p->toArray())->all();

                    $roomUpcomingRegs = $upcomingRegsByRoom->get($room->id, collect());
                    foreach ($roomUpcomingRegs as $reg) {
                        if (in_array($reg->student_profile_id, $placedStudentIds, true)) {
                            continue;
                        }
                        $profile = $reg->studentProfile;
                        $regUser = $profile?->user;
                        $entries[] = [
                            'id' => 'upcoming-reg-'.$reg->id,
                            'status' => 'terdaftar_ta_baru',
                            'tanggal_mulai' => $reg->starts_at?->toDateString() ?? $upcomingPeriod->tanggal_mulai?->toDateString(),
                            'tanggal_selesai' => $reg->ends_at?->toDateString() ?? $upcomingPeriod->tanggal_selesai?->toDateString(),
                            'registration' => [
                                'id' => $reg->id,
                                'status' => $reg->status,
                                'allocation_status' => $reg->allocation_status,
                                'tagihan' => $reg->tagihan?->toArray(),
                            ],
                            'mahasiswa' => [
                                'id' => $profile?->id,
                                'angkatan' => $profile?->angkatan,
                                'unit_kerja' => $profile?->unit_kerja,
                                'status_huni' => 'terdaftar_ta_baru',
                                'tanggal_masuk' => $reg->starts_at?->toDateString() ?? $upcomingPeriod->tanggal_mulai?->toDateString(),
                                'prodi' => $profile?->prodi?->toArray(),
                                'pembayaran' => $detailed ? ($profile?->pembayaran?->toArray() ?? []) : [],
                                'user' => $regUser !== null ? [
                                    'id' => $regUser->id,
                                    'nama' => $regUser->nama,
                                    'nim_nip' => $regUser->nim_nip,
                                    'email' => $regUser->email,
                                    'no_hp' => $regUser->no_hp,
                                    'gender' => $regUser->gender,
                                    'client_profile_category' => $regUser->getRawOriginal('client_profile_category'),
                                ] : null,
                            ],
                        ];
                    }

                    $hasExclusiveUpcoming = $roomUpcomingRegs->contains(fn (ResidenceRegistration $r): bool => in_array($r->billing_basis, ['room', 'group'], true)
                        || in_array($r->stay_kind, ['non_student', 'summer_course'], true));

                    $computedStatus = $room->isUnavailable()
                        ? $room->status
                        : ($hasExclusiveUpcoming || count($entries) >= (int) $room->kapasitas
                            ? 'penuh'
                            : (count($entries) === 0 ? 'kosong' : 'terisi_sebagian'));

                    $roomDamages = $openDamageByRoom->get($room->id, collect());
                    $roomArray = $room->toArray();
                    $roomArray['status'] = $computedStatus;
                    $roomArray['penempatan_kamar'] = $entries;
                    $roomArray['okupansi'] = count($entries);
                    $roomArray['requires_go_inspection'] = $buildingRequiresGo;
                    $roomArray['pending_checkout_count'] = 0;
                    $roomArray['needs_go_inspection'] = false;
                    $roomArray['go_inspection_status'] = 'none';
                    $roomArray['go_checkout_request_id'] = null;
                    $roomArray['go_inspected_at'] = null;
                    $roomArray['go_inspector_name'] = null;
                    $roomArray['go_pending_occupants'] = [];
                    $roomArray['temporary_stay_hold'] = null;
                    $roomArray['open_damage_count'] = $roomDamages->count();
                    $roomArray['open_damage_reports'] = $roomDamages
                        ->map(fn (LaporanKerusakan $rep): array => [
                            'id' => $rep->id,
                            'nomor_tiket' => $rep->nomor_tiket,
                            'status' => $rep->status instanceof \BackedEnum ? $rep->status->value : (string) $rep->status,
                            'deskripsi' => $rep->deskripsi,
                            'aset_nama' => $rep->aset?->nama_aset,
                            'pelapor_nama' => $rep->pelapor?->nama,
                            'teknisi_nama' => $rep->teknisi?->nama,
                            'tanggal_lapor' => $rep->tanggal_lapor?->toIso8601String(),
                            'items' => $rep->items->map(fn (DamageReportItem $item): array => [
                                'id' => $item->id,
                                'description' => $item->description,
                                'location_label' => $item->location_label,
                                'completed' => $item->completed_at !== null,
                            ])->values()->all(),
                        ])
                        ->values()
                        ->all();

                    return $roomArray;
                })->values()->all();

                return $floorArray;
            })->values()->all();

            return $buildingArray;
        })->values()->all();
    }

    private function leavePayload(Request $request): array
    {
        $student = $request->user()->mahasiswaProfil;
        $reviewer = $request->user()->hasAnyRole(['fasilitator', 'superadmin']);
        if ($reviewer) {
            $this->authorizePermission($request, 'perizinan.review');
        }
        $monitor = $request->user()->hasAnyRole(['staff_admin', 'pimpinan']);
        $query = PengajuanIzinPulang::with([
            'mahasiswa.user:id,nama,nim_nip,no_hp',
            'mahasiswa.penempatanKamar' => fn ($q) => $q->where('status', 'aktif')->with('kamar:id,nomor_kamar'),
            'gedung:id,kode_gedung,nama_gedung',
            'penyetuju:id,nama',
        ]);
        if ($reviewer && ! $request->user()->hasRole('superadmin')) {
            $query->whereIn('gedung_id', ResidenceBuildingAccess::ids($request->user()));
        } elseif (! $reviewer && ! $monitor) {
            $query->where('mahasiswa_id', $student?->id);
        }

        $leaves = $query->latest()->get();
        $buildingIds = $leaves->pluck('gedung_id')->filter()->unique()->values();
        $facilitatorsByBuilding = $buildingIds->isEmpty()
            ? collect()
            : FasilitatorWilayah::with('user:id,nama')
                ->whereIn('gedung_id', $buildingIds)
                ->get()
                ->groupBy('gedung_id')
                ->map(fn (Collection $rows): ?string => $rows->first()?->user?->nama);

        $studentIds = $leaves->pluck('mahasiswa_id');
        if ($student) {
            $studentIds = $studentIds->push($student->id);
        }
        $usedDaysByStudent = app(MonthlyLeaveAllowance::class)->usedDaysForStudents($studentIds);

        $serializedLeaves = $leaves->map(function (PengajuanIzinPulang $leave) use ($facilitatorsByBuilding, $usedDaysByStudent): array {
            $activePlacement = $leave->mahasiswa?->penempatanKamar?->first();

            return [
                ...$leave->toArray(),
                'facilitator_name' => $leave->penyetuju?->nama ?? $facilitatorsByBuilding->get($leave->gedung_id),
                'kuota_terpakai_bulan_ini' => (int) ($usedDaysByStudent[$leave->mahasiswa_id] ?? 0),
                'kamar_nomor' => $activePlacement?->kamar?->nomor_kamar,
                'mahasiswa_nim' => $leave->mahasiswa?->user?->nim_nip,
                'mahasiswa_no_hp' => $leave->mahasiswa?->user?->no_hp,
            ];
        })->values();

        return [
            'perizinan' => $serializedLeaves,
            'student_used_days' => $student ? (int) ($usedDaysByStudent[$student->id] ?? 0) : 0,
            'reviewer' => $reviewer,
            'monitor' => $monitor,
            'canSubmit' => ! $reviewer && ! $monitor && $student && app(ResidenceLifecycle::class)->isBinaan($student) && $student->status_huni === 'aktif' && $student->penempatanKamar()->where('status', 'aktif')->exists(),
        ];
    }

    private function stockPayload(Request $request): array
    {
        $this->authorizePermission($request, 'stok.manage');

        return ['stok' => StokAset::withSum('aset as jumlah_ditempatkan', 'jumlah')->orderBy('nama')->get()];
    }

    private function assetPayload(Request $request): array
    {
        $this->authorizePermission($request, 'aset.view');
        $scoped = $request->user()->hasRole('fasilitator') && ! $request->user()->hasRole('superadmin');
        $ids = ResidenceBuildingAccess::ids($request->user());

        $roomInventories = Kamar::query()
            ->with(['lantai.gedung:id,kode_gedung,nama_gedung', 'assetInventory'])
            ->when($scoped, fn ($query) => $query->whereHas('lantai', fn ($floors) => $floors->whereIn('gedung_id', $ids)))
            ->get()
            ->map(function (Kamar $room): array {
                $inv = $room->assetInventory;
                $hasInventory = $inv !== null;
                $kasurJumlah = (int) ($inv?->kasur_jumlah ?? 0);
                $kasurKurang = (int) ($inv?->kasur_kurang ?? 0);
                $dipanJumlah = (int) ($inv?->dipan_jumlah ?? 0);
                $dipanKurang = (int) ($inv?->dipan_kurang ?? 0);
                $mejaJumlah = (int) ($inv?->meja_jumlah ?? 0);
                $mejaKurang = (int) ($inv?->meja_kurang ?? 0);
                $kursiJumlah = (int) ($inv?->kursi_jumlah ?? 0);
                $kursiKurang = (int) ($inv?->kursi_kurang ?? 0);
                $lemariJumlah = (int) ($inv?->lemari_jumlah ?? 0);
                $lemariKurang = (int) ($inv?->lemari_kurang ?? 0);
                $lampuJumlah = (int) ($inv?->lampu_jumlah ?? 0);
                $lampuKurang = (int) ($inv?->lampu_kurang ?? 0);

                return [
                    'kamar_id' => $room->id,
                    'nomor_kamar' => $room->nomor_kamar,
                    'kapasitas' => (int) $room->kapasitas,
                    'lantai_id' => $room->lantai_id,
                    'nomor_lantai' => (int) ($room->lantai?->nomor_lantai ?? 0),
                    'lantai_nama' => $room->lantai?->nama_lantai ?: ('Lantai '.($room->lantai?->nomor_lantai ?? 1)),
                    'gedung_id' => $room->lantai?->gedung?->id ?? '',
                    'gedung_kode' => $room->lantai?->gedung?->kode_gedung ?? '',
                    'gedung_nama' => $room->lantai?->gedung?->nama_gedung ?? '-',
                    'has_inventory' => $hasInventory,
                    'kasur_jumlah' => $kasurJumlah,
                    'kasur_jenis' => $inv?->kasur_jenis ?? '',
                    'kasur_kurang' => $kasurKurang,
                    'kasur_catatan' => $inv?->kasur_catatan ?? '',
                    'dipan_jumlah' => $dipanJumlah,
                    'dipan_jenis' => $inv?->dipan_jenis ?? '',
                    'dipan_kurang' => $dipanKurang,
                    'dipan_catatan' => $inv?->dipan_catatan ?? '',
                    'meja_jumlah' => $mejaJumlah,
                    'meja_kurang' => $mejaKurang,
                    'meja_catatan' => $inv?->meja_catatan ?? '',
                    'kursi_jumlah' => $kursiJumlah,
                    'kursi_kurang' => $kursiKurang,
                    'kursi_catatan' => $inv?->kursi_catatan ?? '',
                    'lemari_jumlah' => $lemariJumlah,
                    'lemari_kurang' => $lemariKurang,
                    'lemari_catatan' => $inv?->lemari_catatan ?? '',
                    'lampu_jumlah' => $lampuJumlah,
                    'lampu_kurang' => $lampuKurang,
                    'lampu_catatan' => $inv?->lampu_catatan ?? '',
                    'total_ada' => $kasurJumlah + $dipanJumlah + $mejaJumlah + $kursiJumlah + $lemariJumlah + $lampuJumlah,
                    'total_kurang' => $kasurKurang + $dipanKurang + $mejaKurang + $kursiKurang + $lemariKurang + $lampuKurang,
                    'updated_at' => $inv?->updated_at?->toIso8601String(),
                ];
            })
            ->sort(function (array $a, array $b): int {
                return strcmp($a['gedung_kode'], $b['gedung_kode'])
                    ?: ($a['nomor_lantai'] <=> $b['nomor_lantai'])
                    ?: strnatcasecmp($a['nomor_kamar'], $b['nomor_kamar']);
            })
            ->values()
            ->all();

        return [
            'aset' => Aset::with(['stokAset', 'kamar.lantai.gedung', 'fasilitasUmum.gedung'])
                ->when($scoped, fn ($query) => $query->where(fn ($locations) => $locations->whereHas('kamar.lantai', fn ($rooms) => $rooms->whereIn('gedung_id', $ids))->orWhereHas('fasilitasUmum', fn ($facilities) => $facilities->whereIn('gedung_id', $ids))))->get(),
            'gedung' => array_values(array_filter($this->buildingManagementTree(), fn (array $building): bool => ! $scoped || in_array($building['id'], $ids, true))),
            'fasilitas_umum' => FasilitasUmum::with('gedung')->when($scoped, fn ($query) => $query->whereIn('gedung_id', $ids))->orderBy('nama_fasilitas')->get(),
            'stok' => StokAset::withSum('aset as jumlah_ditempatkan', 'jumlah')->orderBy('nama')->get(),
            'room_inventories' => $roomInventories,
            'scoped_building_only' => $scoped,
        ];
    }

    /** @return array<string, mixed> */
    private function registrationPayload(Request $request): array
    {
        $student = $request->user()->mahasiswaProfil;
        $targetPeriod = app(AcademicPeriodService::class)->registrationTargetPeriod();
        $policy = null;
        $policyService = app(ResidencePolicyService::class);
        $resolvedCategory = $student ? $policyService->category($student) : 'local_non_kipk';
        $policyClosedReason = $student ? null : 'Profil mahasiswa belum ditemukan. Hubungi admin layanan.';
        if ($student) {
            try {
                $policy = $policyService->current($resolvedCategory);
            } catch (ValidationException $exception) {
                $policyClosedReason = collect($exception->errors())->flatten()->first();
            }
        }
        $rooms = $policy && $student ? app(ResidencePolicyService::class)->catalog($policy, $student, $targetPeriod) : collect();
        $rates = collect($policy?->settings['rates'] ?? [])->map(fn ($rate) => new ResidenceRate([
            'gedung_id' => $rate['gedung_id'],
            'tipe_kamar' => $rate['type'],
            'unit' => $rate['unit'],
            'amount' => $rate['amount'],
            'student_amount' => $rate['student_amount'] ?? null,
            'room_amount' => $rate['room_amount'] ?? null,
        ]));
        $registrations = ResidenceRegistration::with([
            'studentProfile.user',
            'roomPreferences.kamar',
            'reservedRoom.lantai.gedung',
            'placement.kamar.lantai.gedung',
            'policy',
            'documents.reviewer:id,nama',
            'decisions',
            'periode',
            'tagihan.items',
            'tagihan.jadwalCicilan',
            'tagihan.dokumen',
            'tagihan.pembayaran' => fn ($q) => $q->latest(),
        ])->where('student_profile_id', $student?->id)->latest()->get();
        $reservations = app(RoomReservations::class);
        $heldIds = $reservations->held(null, null, $targetPeriod?->isUpcomingOpen() ? $targetPeriod->id : null)
            ->where('student_profile_id', $student?->id)
            ->pluck('id')
            ->merge(
                $targetPeriod?->isUpcomingOpen()
                    ? $reservations->held()->where('student_profile_id', $student?->id)->pluck('id')
                    : collect()
            )
            ->unique()
            ->all();
        $canInvite = $student && ! app(ResidenceLifecycle::class)->isKipk($student, $targetPeriod);
        $workflow = app(ResidenceWorkflow::class);
        $whatsappGroupUrls = ResidencePolicyService::whatsappGroupUrlsByCategory();
        foreach ($registrations as $registration) {
            $registration->setAttribute('can_invite', $canInvite && ! $registration->is_kipk && $registration->billing_basis === 'group' && $registration->rate_unit !== 'day' && ! $registration->ended_at
                && ($registration->periode?->status === 'aktif' || $registration->periode?->isUpcomingOpen())
                && ($rooms->contains('id', $registration->reserved_room_id ?? $registration->placement?->kamar_id) || $registration->reserved_room_id !== null)
                && ($registration->completed_at ? $registration->placement?->status === 'aktif' : in_array($registration->id, $heldIds, true)));
            $registration->setAttribute('has_pending_group_invitations', $workflow->hasPendingGroupInvitations($registration));
            $registration->setAttribute('blockers', $registration->completed_at ? [] : $workflow->blockers($registration));
            $registration->setAttribute('can_submit', true);
            $registration->setAttribute('can_cancel', $workflow->canStudentCancel($registration, $request->user()));
            $registration->setAttribute('payment_unlocked', $workflow->paymentUnlocked($registration));
            $registration->setAttribute('whatsapp_group_url', ResidencePolicyService::resolveWhatsappGroupUrl($registration->policy, $whatsappGroupUrls));
            $registration->setAttribute('policy_agreement_clauses', ResidencePolicyService::agreementClausesFor($registration->policy, $registration->policy?->category ?? $resolvedCategory));
            $registration->setAttribute('amendments', DB::table('residence_amendments')->where(function ($q) use ($registration): void {
                $q->where('subject_id', $registration->id)->orWhereJsonContains('after->registration_ids', $registration->id);
                if ($registration->room_contract_id) {
                    $q->orWhere('subject_id', $registration->room_contract_id);
                }
            })->orderByDesc('created_at')->get()->map(fn ($a) => ['id' => $a->id, 'kind' => $a->kind, 'reason' => $a->reason, 'created_at' => $a->created_at]));
        }
        $invitations = RoomInvitation::where(fn ($query) => $query->where('sender_id', $request->user()->id)->orWhere('invitee_id', $request->user()->id))
            ->with(['sender:id,nama', 'invitee:id,nama', 'room.lantai.gedung', 'registration'])->latest()->get()->map(fn (RoomInvitation $invitation): array => $this->invitationPayload($invitation, $request->user(), $rates));

        $activePeriod = $targetPeriod;
        $canContinue = $student !== null && $activePeriod !== null && app(ResidenceLifecycle::class)->canContinueToNewPeriod($student, $activePeriod);
        $continuation = null;
        if ($canContinue) {
            $activePlacement = $student->penempatanKamar()
                ->with(['kamar.lantai.gedung', 'periode'])
                ->where('status', 'aktif')
                ->latest('tanggal_mulai')
                ->first();
            $currentRoom = $activePlacement?->kamar;
            if ($activePlacement !== null && $currentRoom !== null) {
                $continuation = [
                    'eligible' => true,
                    'from_period' => $activePlacement->periode?->nama_periode,
                    'to_period' => $activePeriod->nama_periode,
                    'current_room' => [
                        'id' => $currentRoom->id,
                        'nomor_kamar' => $currentRoom->nomor_kamar,
                        'tipe_kamar' => $currentRoom->tipe_kamar,
                        'kapasitas' => (int) $currentRoom->kapasitas,
                        'gedung_id' => $currentRoom->lantai->gedung_id,
                        'gedung_nama' => $currentRoom->lantai->gedung->nama_gedung,
                        'lantai_nama' => $currentRoom->lantai->nama_lantai ?? ('Lantai '.$currentRoom->lantai->nomor_lantai),
                        'can_keep' => $rooms->contains('id', $currentRoom->id),
                    ],
                ];
            }
        }

        $effectiveCategory = $policy !== null ? $policy->category : $resolvedCategory;
        $requiredDocuments = array_values(array_filter(
            $policy?->settings['documents'] ?? [],
            fn (string $kind): bool => trim($kind) !== '' && $kind !== 'perjanjian',
        ));
        $pendingPlacement = app(ApplyPendingRoomPlacement::class)->findMatchingPending($request->user());
        $activeRoomPlacementModel = $student?->penempatanKamar()
            ->with('kamar.lantai.gedung')
            ->where('status', 'aktif')
            ->latest('tanggal_mulai')
            ->first();

        return [
            'policy_open' => $policy !== null,
            'policy_category' => $effectiveCategory,
            'policy_closed_reason' => $policy === null ? $policyClosedReason : null,
            'required_documents' => $requiredDocuments,
            'agreement_clauses' => ResidencePolicyService::agreementClausesFor($policy, $effectiveCategory),
            'policy_monthly_allowed' => (bool) ($policy?->settings['monthly_allowed'] ?? false),
            'policy_month_days' => $policy?->settings['month_days'] ?? 30,
            'policy_day_basis' => $policy?->settings['day_basis'] ?? 'nights',
            'rates' => $rates,
            'periode' => collect([$targetPeriod])->filter()->values(),
            'is_upcoming_academic_year' => (bool) $targetPeriod?->isUpcomingOpen(),
            'billing' => Tagihan::with(['items', 'jadwalCicilan', 'dokumen'])->where('mahasiswa_id', $student?->id)->latest()->get(),
            'rooms' => $rooms,
            'continuation' => $continuation,
            'templates' => ResidenceDocumentTemplate::orderBy('category')->orderBy('kind')->get(['id', 'category', 'kind', 'original_name', 'updated_at']),
            'virtual_accounts' => VirtualAccount::where('mahasiswa_id', $student?->id)->where('aktif', true)->get(),
            'payment_accounts' => PaymentBankAccount::where('is_active', true)->orderBy('bank_name')->orderBy('account_number')->get(),
            'registration' => $registrations, 'room_invitations' => $invitations,
            'housingProfileUrl' => route('mahasiswa.data-hunian'),
            'housingStatusUrl' => route('mahasiswa.registration.status'),
            'housingProfileReady' => $student?->hasCompleteHousingIdentity() ?? false,
            'pending_room_placement' => $pendingPlacement === null ? null : [
                'gedung_nama' => $pendingPlacement->gedung?->nama_gedung ?? 'Asrama',
                'gedung_kode' => $pendingPlacement->gedung?->kode_gedung ?? '',
                'kamar_nomor' => $pendingPlacement->kamar?->nomor_kamar ?? '-',
                'catatan' => $pendingPlacement->catatan,
            ],
            'active_room_placement' => $activeRoomPlacementModel?->kamar === null ? null : [
                'gedung_nama' => $activeRoomPlacementModel->kamar->lantai?->gedung?->nama_gedung ?? 'Asrama',
                'gedung_kode' => $activeRoomPlacementModel->kamar->lantai?->gedung?->kode_gedung ?? '',
                'kamar_nomor' => $activeRoomPlacementModel->kamar->nomor_kamar ?? '-',
            ],
        ];
    }

    /**
     * @param  Collection<int, ResidenceRate>  $rates
     * @return array<string, mixed>
     */
    private function invitationPayload(RoomInvitation $invitation, User $user, Collection $rates): array
    {
        $host = $invitation->registration;
        $room = $invitation->room;
        $unit = in_array($host->rate_unit, ['year', 'period'], true) ? 'year' : $host->rate_unit;
        $rate = $rates->first(fn ($rate) => $rate->gedung_id === $room->lantai->gedung_id && $rate->tipe_kamar === $room->tipe_kamar && $rate->unit === $unit)
            ?? ($unit === 'day' ? $rates->first(fn ($rate) => $rate->gedung_id === $room->lantai->gedung_id && $rate->tipe_kamar === 'umum' && $rate->unit === 'day') : null);
        $amount = (float) ($unit === 'day' ? ((float) ($rate->student_amount ?? 0) > 0 ? $rate->student_amount : ($rate->amount ?? 0)) : ($rate->amount ?? ($unit === 'year' ? $room->tarif_per_periode : 0)));
        $starts = $host->starts_at?->max(today()) ?? today();
        $days = $host->ends_at ? max(1, (int) $starts->diffInDays($host->ends_at)) : 1;
        $quantity = match ($unit) {
            'day' => $days, 'month' => max(1, (int) ceil($days / 30)), default => 1
        };

        return [
            'id' => $invitation->id, 'incoming' => $invitation->invitee_id === $user->id,
            'status' => $invitation->status === 'pending' && $invitation->expires_at->isPast() ? 'expired' : $invitation->status,
            'expires_at' => $invitation->expires_at->toIso8601String(), 'sender_name' => $invitation->sender->nama, 'invitee_name' => $invitation->invitee->nama,
            'room_number' => $room->nomor_kamar, 'building_name' => $room->lantai->gedung->nama_gedung,
            'floor_name' => $room->lantai->nama_lantai, 'rate_unit' => $unit,
            'estimated_total' => in_array($host->billing_basis, ['room', 'group'], true) ? null : $amount * $quantity, 'starts_at' => $starts->toDateString(), 'ends_at' => $host->ends_at?->toDateString(),
        ];
    }

    private function buildingManagementTree(?User $scopedUser = null): array
    {
        return Gedung::query()
            ->when(
                $scopedUser !== null,
                fn (EloquentBuilder $query): EloquentBuilder => $query->whereIn('id', ResidenceBuildingAccess::ids($scopedUser)),
            )
            ->select(['id', 'kode_gedung', 'nama_gedung', 'gender_peruntukan', 'alamat', 'deskripsi', 'foto', 'photos', 'room_types', 'allowed_categories'])
            ->with([
                'lantai:id,gedung_id,nomor_lantai,nama_lantai,booking_open,booking_priority',
                'lantai.kamar:id,lantai_id,nomor_kamar,kapasitas,status,tipe_kamar,tarif_per_periode,fasilitas,foto,photos',
            ])
            ->orderBy('kode_gedung')
            ->get()
            ->toArray();
    }

    private function internalUsers(): ?array
    {
        $request = request();
        if (! $this->isSuperadmin($request) && ! $request->user()?->hasRole('staff_admin')) {
            return null;
        }

        $allowedRoles = $this->isSuperadmin($request)
            ? ['superadmin', 'pimpinan', 'admin_layanan', 'admin_aset', 'staff_admin', 'fasilitator', 'teknisi', 'go']
            : ['fasilitator', 'go'];

        return User::whereHas('roles', fn ($q) => $q->whereIn('name', $allowedRoles)->where('guard_name', 'web'))
            ->with(['roles', 'fasilitatorWilayah.gedung'])
            ->orderBy('nama')
            ->get()
            ->map(function (User $u): array {
                $assignment = $u->fasilitatorWilayah->first();

                return [
                    'id' => $u->id,
                    'nim_nip' => $u->nim_nip,
                    'nama' => $u->nama,
                    'email' => $u->email,
                    'no_hp' => $u->no_hp,
                    'status' => $u->status,
                    'roles' => $u->roles->pluck('name'),
                    'assigned_gedung_id' => $assignment?->gedung_id,
                    'assigned_gedung_nama' => $assignment?->gedung?->nama_gedung,
                    'profile_summary' => app(UserProfileSummary::class)->forUser($u),
                ];
            })
            ->values()
            ->all();
    }

    private function internalRoles(): ?array
    {
        $request = request();
        if (! $this->isSuperadmin($request) && ! $request->user()?->hasRole('staff_admin')) {
            return null;
        }

        return Role::where('guard_name', 'web')
            ->whereNotIn('name', ['mahasiswa'])
            ->when(! $this->isSuperadmin($request), fn ($q) => $q->where('name', 'fasilitator'))
            ->orderBy('name')
            ->get()
            ->map(fn (Role $r) => [
                'name' => $r->name,
                'users_count' => User::role($r->name)->count(),
            ])
            ->values()
            ->all();
    }

    private function isSuperadmin(Request $request): bool
    {
        return $request->user()?->hasRole('superadmin') ?? false;
    }

    private function payments(Request $request)
    {
        if (! $request->user()->hasAnyRole(['mahasiswa', 'admin_layanan', 'staff_admin', 'superadmin', 'pimpinan'])) {
            return collect();
        }

        return Pembayaran::with(['mahasiswa.user', 'mahasiswa.prodi', 'tagihan', 'verifikator'])
            ->when(
                $request->user()->hasRole('mahasiswa'),
                fn ($q) => $q->where('mahasiswa_id', $request->user()->mahasiswaProfil?->id)
            )
            ->latest()
            ->get();
    }

    /** @return array<string, mixed> */
    private function damageReportPayload(Request $request): array
    {
        $placement = $request->user()->mahasiswaProfil?->penempatanKamar()
            ->where('status', 'aktif')->with('kamar.lantai.gedung')->first();
        $canReport = $request->user()->can('create', LaporanKerusakan::class);

        return [
            'can_report' => $canReport,
            'room' => $placement?->kamar,
            'assets' => $canReport && $placement
                ? Aset::query()->reportableFor($placement->kamar)->with(['kamar.lantai.gedung', 'fasilitasUmum.gedung'])->orderBy('nama_aset')->get()
                : [],
            'reports' => DamageReportAccess::query($request->user())
                ->with(['aset.fasilitasUmum', 'kamar', 'penilaian', 'photos', 'items.photos', 'statusHistories.actor', 'progress.user', 'assignments.technician'])->latest('tanggal_lapor')->limit(100)->get(),
            'notifications' => $request->user()->unreadNotifications()->where('type', SendDamageReportNotification::class)->latest()->limit(10)->get(['id', 'data']),
        ];
    }

    private function tickets(Request $request)
    {
        return DamageReportAccess::query($request->user())->with(['aset.fasilitasUmum.gedung', 'kamar.lantai.gedung', 'pelapor', 'teknisi', 'penilaian', 'photos'])
            ->latest('tanggal_lapor')
            ->limit(100)
            ->get();
    }

    /** @return array<string, mixed> */
    private function detailKamarPayload(Request $request): array
    {
        $user = $request->user();
        $profile = $user?->mahasiswaProfil;
        $placements = PenempatanKamar::with('kamar.lantai.gedung')
            ->where('status', 'aktif')
            ->whereHas('mahasiswa', fn ($q) => $q->where('user_id', $user?->id))
            ->latest()
            ->get();

        $hasActivePlacement = $placements->isNotEmpty();
        $items = $placements->map(fn (PenempatanKamar $p): array => $p->toArray())->values()->all();

        if (! $hasActivePlacement && $profile && $profile->status_huni !== 'keluar') {
            $activeReg = ResidenceRegistration::with(['reservedRoom.lantai.gedung', 'tagihan.pembayaran'])
                ->where('student_profile_id', $profile->id)
                ->whereNotNull('reserved_room_id')
                ->whereNull('ended_at')
                ->whereNull('keys_returned_at')
                ->where('allocation_status', '!=', 'released')
                ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
                ->whereDoesntHave('placement', fn ($q) => $q->where('status', '!=', 'aktif'))
                ->latest()
                ->first();

            if ($activeReg && $activeReg->reservedRoom) {
                $workflow = app(ResidenceWorkflow::class);
                $hasPaymentProof = ($activeReg->tagihan !== null ? $activeReg->tagihan->pembayaran : collect())->contains(
                    fn ($p): bool => in_array($p->status, ['menunggu_verifikasi', 'lunas'], true),
                );
                $atStageFive = $activeReg->completed_at !== null
                    || $activeReg->ready_at !== null
                    || $activeReg->allocation_status === 'admin_occupied'
                    || $hasPaymentProof
                    || ($activeReg->is_kipk && $workflow->documentsUploaded($activeReg));

                if ($atStageFive) {
                    array_unshift($items, [
                        'id' => $activeReg->id,
                        'status' => $activeReg->completed_at ? 'aktif' : 'belum_checkin',
                        'tanggal_mulai' => $activeReg->starts_at?->toDateString(),
                        'tanggal_selesai' => $activeReg->ends_at?->toDateString(),
                        'kamar' => $activeReg->reservedRoom->toArray(),
                    ]);
                }
            }
        }

        if ($items !== []) {
            $roomId = $items[0]['kamar']['id'] ?? null;
            if ($roomId) {
                $placedUsers = PenempatanKamar::with('mahasiswa.user')
                    ->where('kamar_id', $roomId)
                    ->where('status', 'aktif')
                    ->get()
                    ->map(fn (PenempatanKamar $p) => $p->mahasiswa?->user)
                    ->filter();

                $registeredUsers = ResidenceRegistration::with('studentProfile.user')
                    ->where('reserved_room_id', $roomId)
                    ->where('stay_kind', 'regular')
                    ->whereNull('ended_at')
                    ->whereNull('keys_returned_at')
                    ->where('allocation_status', '!=', 'released')
                    ->whereNotIn('status', ['draft', 'rejected', 'cancelled'])
                    ->get()
                    ->map(fn (ResidenceRegistration $r) => $r->studentProfile?->user)
                    ->filter();

                $roommates = $placedUsers->concat($registeredUsers)
                    ->unique('id')
                    ->reject(fn ($u): bool => $u->id === $user?->id)
                    ->map(fn ($u): array => [
                        'id' => $u->id,
                        'nama' => $u->nama,
                        'nim_nip' => $u->nim_nip,
                        'no_hp' => $u->no_hp,
                    ])
                    ->values()
                    ->all();

                $items[0]['roommates'] = $roommates;
            }
        }

        $targetPeriod = app(AcademicPeriodService::class)->registrationTargetPeriod();
        $canContinue = $profile !== null && $targetPeriod !== null && app(ResidenceLifecycle::class)->canContinueToNewPeriod($profile, $targetPeriod);
        $activePeriodName = $canContinue ? $targetPeriod->nama_periode : null;

        return [
            'penempatan' => $items,
            'can_continue_period' => $canContinue,
            'active_period_name' => $activePeriodName,
            'is_asn' => $user?->client_profile_category === ClientProfileCategory::Asn,
        ];
    }

    private function pendingRoomPlacementPayload(Request $request): array
    {
        $user = $request->user();
        $isFacilitator = $user->hasRole('fasilitator') && ! $user->hasRole('superadmin');
        $buildingIds = $isFacilitator ? ResidenceBuildingAccess::ids($user) : null;

        $allBuildings = Gedung::query()
            ->orderBy('kode_gedung')
            ->with(['lantai' => fn ($q) => $q->orderBy('nomor_lantai'), 'lantai.kamar' => fn ($q) => $q->orderBy('nomor_kamar')])
            ->get();

        $buildings = $buildingIds !== null
            ? $allBuildings->whereIn('id', $buildingIds)->values()
            : $allBuildings;

        $allRoomIds = $allBuildings
            ->flatMap(fn (Gedung $b) => $b->lantai->flatMap(fn ($l) => $l->kamar->pluck('id')))
            ->values();

        $activePlacementsByRoom = $allRoomIds->isEmpty()
            ? collect()
            : PenempatanKamar::query()
                ->with([
                    'mahasiswa.user:id,nama,nim_nip,email,gender,client_profile_category',
                    'mahasiswa.tagihan' => fn ($q) => $q->where('status', '!=', 'batal')->latest(),
                    'registration:id,penempatan_kamar_id,tagihan_id,billing_basis,rate_unit,stay_kind,room_contract_id',
                    'registration.tagihan:id,nomor,total,total_dibayar,status',
                    'registration.roomContract:id,members',
                ])
                ->whereIn('kamar_id', $allRoomIds)
                ->where('status', 'aktif')
                ->get()
                ->groupBy('kamar_id');

        $waitingPlacementsByRoom = $allRoomIds->isEmpty()
            ? collect()
            : PendingRoomPlacement::query()
                ->with(['matchedUser:id,nama,nim_nip,email,gender'])
                ->whereIn('kamar_id', $allRoomIds)
                ->where('status', PendingRoomPlacement::STATUS_WAITING)
                ->get()
                ->groupBy('kamar_id');

        $ratesByBuildingType = ResidenceRate::query()
            ->get(['gedung_id', 'tipe_kamar', 'unit', 'category', 'amount', 'room_amount', 'student_amount'])
            ->groupBy(fn (ResidenceRate $rate): string => $rate->gedung_id.'|'.$rate->tipe_kamar);

        $reservations = app(RoomReservations::class);
        $lifecycle = app(ResidenceLifecycle::class);
        $activePeriod = Periode::where('status', 'aktif')->first();
        $scopedBuildingSet = $buildingIds !== null ? array_flip($buildingIds) : null;

        $rooms = [];
        $moveTargetRooms = [];
        $activeResidents = [];

        foreach ($allBuildings as $building) {
            $isScopedBuilding = $scopedBuildingSet === null || isset($scopedBuildingSet[$building->id]);
            $isAsnBuilding = $building->isAsnBuilding();
            $isNakesBuilding = strtoupper(trim((string) $building->kode_gedung)) === 'NAKES'
                || stripos((string) $building->nama_gedung, 'nakes') !== false;

            foreach ($building->lantai as $floor) {
                foreach ($floor->kamar as $room) {
                    $activeRows = $activePlacementsByRoom->get($room->id, collect());
                    $waitingRows = $waitingPlacementsByRoom->get($room->id, collect());
                    $active = $activeRows->count();
                    $waiting = $waitingRows->count();
                    $reserved = $reservations->count($room);
                    $available = max(0, (int) $room->kapasitas - $active - $waiting - $reserved);
                    $roomGender = RoomEligibility::roomGender($building, $room->tipe_kamar);

                    $roomRates = $ratesByBuildingType->get($building->id.'|'.$room->tipe_kamar, collect());
                    $umumRates = $ratesByBuildingType->get($building->id.'|umum', collect());
                    $tarifEstimates = [];
                    foreach (['year', 'semester', 'month', 'day'] as $unit) {
                        $picked = $roomRates->first(fn (ResidenceRate $r): bool => $r->unit === $unit && $r->category === ResidenceRate::DEFAULT_CATEGORY)
                            ?? $roomRates->first(fn (ResidenceRate $r): bool => $r->unit === $unit);
                        $derivedHalf = false;
                        if ($picked === null && $unit === 'semester') {
                            $picked = $roomRates->first(fn (ResidenceRate $r): bool => $r->unit === 'year' && $r->category === ResidenceRate::DEFAULT_CATEGORY)
                                ?? $roomRates->first(fn (ResidenceRate $r): bool => $r->unit === 'year');
                            $derivedHalf = $picked !== null;
                        }
                        if ($picked === null && $unit === 'day') {
                            $picked = $umumRates->first(fn (ResidenceRate $r): bool => $r->unit === 'day' && $r->category === ResidenceRate::DEFAULT_CATEGORY)
                                ?? $umumRates->first(fn (ResidenceRate $r): bool => $r->unit === 'day');
                        }
                        if ($picked !== null) {
                            $personAmt = ($unit === 'day' && (float) ($picked->student_amount ?? 0) > 0)
                                ? (float) $picked->student_amount
                                : (float) $picked->amount;
                            $roomAmt = (float) ($picked->room_amount ?? 0);
                            if ($derivedHalf) {
                                $personAmt = round($personAmt / 2);
                                $roomAmt = round($roomAmt / 2);
                            }
                            if ($roomAmt <= 0 && $personAmt > 0) {
                                $roomAmt = $personAmt * max(1, (int) $room->kapasitas);
                            }
                            $tarifEstimates[$unit.'_person'] = $personAmt;
                            $tarifEstimates[$unit.'_room'] = $roomAmt;
                        } elseif ($unit === 'year' && (float) $room->tarif_per_periode > 0) {
                            $tarifEstimates['year_person'] = (float) $room->tarif_per_periode;
                            $tarifEstimates['year_room'] = (float) $room->tarif_per_periode * max(1, (int) $room->kapasitas);
                            $tarifEstimates['semester_person'] = round((float) $room->tarif_per_periode / 2);
                            $tarifEstimates['semester_room'] = round((float) $room->tarif_per_periode * max(1, (int) $room->kapasitas) / 2);
                        }
                    }

                    $moveTargetRooms[] = [
                        'id' => $room->id,
                        'nomor_kamar' => $room->nomor_kamar,
                        'tipe_kamar' => $room->tipe_kamar,
                        'room_gender' => $roomGender,
                        'gedung_id' => $building->id,
                        'gedung_kode' => $building->kode_gedung,
                        'gedung_nama' => $building->nama_gedung,
                        'is_own_building' => $isScopedBuilding,
                        'is_asn_building' => $isAsnBuilding,
                        'is_nakes_building' => $isNakesBuilding,
                        'lantai_nama' => $floor->nama_lantai ?? 'Lantai '.$floor->nomor_lantai,
                        'nomor_lantai' => (int) $floor->nomor_lantai,
                        'kapasitas' => (int) $room->kapasitas,
                        'active_count' => $active,
                        'waiting_count' => $waiting,
                        'reserved_count' => $reserved,
                        'available_slots' => $available,
                        'status' => $room->status,
                        'tarif_estimates' => $tarifEstimates,
                    ];

                    if (! $isScopedBuilding) {
                        continue;
                    }

                    $occupants = [];
                    foreach ($activeRows as $placement) {
                        $occupantUser = $placement->mahasiswa?->user;
                        $nim = $occupantUser !== null && ! $occupantUser->hasPendingNim() ? (string) $occupantUser->nim_nip : '';
                        $email = (string) ($occupantUser?->email ?? '');
                        $reg = $placement->registration;
                        $groupCount = $reg?->roomContract !== null ? count($reg->roomContract->members ?? []) : 0;
                        $invoice = $reg?->tagihan ?? $placement->mahasiswa?->tagihan?->first();
                        $isMaba = $placement->mahasiswa !== null
                            && $occupantUser?->client_profile_category !== ClientProfileCategory::Asn
                            && $lifecycle->isMaba($placement->mahasiswa, $activePeriod);

                        $occupants[] = [
                            'kind' => 'active',
                            'id' => $placement->id,
                            'nama' => (string) ($occupantUser?->nama ?? 'Penghuni Aktif'),
                            'nim_nip' => $nim,
                            'email' => $email,
                            'gender' => $occupantUser?->gender,
                            'identifier' => $nim !== '' ? $nim : $email,
                            'catatan' => $placement->catatan,
                        ];

                        $activeResidents[] = [
                            'placement_id' => $placement->id,
                            'mahasiswa_id' => $placement->mahasiswa_id,
                            'nama' => (string) ($occupantUser?->nama ?? 'Penghuni Aktif'),
                            'nim_nip' => $nim,
                            'email' => $email,
                            'gender' => $occupantUser?->gender,
                            'client_profile_category' => $occupantUser?->getRawOriginal('client_profile_category'),
                            'is_maba' => $isMaba,
                            'current_room_id' => $room->id,
                            'current_room_nomor' => $room->nomor_kamar,
                            'current_room_type' => $room->tipe_kamar,
                            'current_gedung_id' => $building->id,
                            'current_gedung_nama' => $building->nama_gedung,
                            'current_lantai_nama' => $floor->nama_lantai ?? 'Lantai '.$floor->nomor_lantai,
                            'billing_basis' => $reg?->billing_basis ?? 'person',
                            'rate_unit' => $reg?->rate_unit ?? 'year',
                            'stay_kind' => $reg?->stay_kind ?? 'regular',
                            'has_registration' => $reg !== null,
                            'group_member_count' => $groupCount,
                            'tagihan_total' => $invoice !== null ? (float) $invoice->total : 0.0,
                            'tagihan_dibayar' => $invoice !== null ? (float) $invoice->total_dibayar : 0.0,
                            'tagihan_status' => $invoice !== null ? ($invoice->status instanceof \BackedEnum ? $invoice->status->value : (string) $invoice->status) : null,
                        ];
                    }
                    foreach ($waitingRows as $waitRow) {
                        $occupants[] = [
                            'kind' => 'waiting',
                            'id' => $waitRow->id,
                            'nama' => (string) ($waitRow->matchedUser?->nama ?? 'Antrean Pra-Daftar'),
                            'nim_nip' => (string) ($waitRow->matchedUser?->nim_nip ?? ''),
                            'email' => (string) ($waitRow->matchedUser?->email ?? ''),
                            'gender' => $waitRow->matchedUser?->gender,
                            'identifier' => (string) $waitRow->identifier,
                            'catatan' => $waitRow->catatan,
                        ];
                    }

                    $rooms[] = [
                        'id' => $room->id,
                        'nomor_kamar' => $room->nomor_kamar,
                        'tipe_kamar' => $room->tipe_kamar,
                        'room_gender' => $roomGender,
                        'gedung_id' => $building->id,
                        'gedung_nama' => $building->nama_gedung,
                        'lantai_nama' => $floor->nama_lantai ?? 'Lantai '.$floor->nomor_lantai,
                        'kapasitas' => (int) $room->kapasitas,
                        'active_count' => $active,
                        'waiting_count' => $waiting,
                        'reserved_count' => $reserved,
                        'available_slots' => $available,
                        'status' => $room->status,
                        'occupants' => $occupants,
                    ];
                }
            }
        }

        usort($activeResidents, fn (array $a, array $b): int => strcasecmp($a['nama'], $b['nama']));

        $pendingPlacements = PendingRoomPlacement::query()
            ->with(['gedung:id,kode_gedung,nama_gedung', 'kamar:id,nomor_kamar', 'matchedUser:id,nama,nim_nip,email'])
            ->when($buildingIds !== null, fn ($q) => $q->whereIn('gedung_id', $buildingIds))
            ->latest()
            ->get();

        $buildingLabel = $buildings->pluck('nama_gedung')->filter()->implode(', ');

        return [
            'rooms' => $rooms,
            'move_target_rooms' => $moveTargetRooms,
            'active_residents' => $activeResidents,
            'pending_placements' => $pendingPlacements,
            'building_label' => $buildingLabel !== '' ? $buildingLabel : 'Asrama Penugasan',
            'is_asn_building' => $buildings->isNotEmpty() && $buildings->every(fn (Gedung $b): bool => $b->isAsnBuilding()),
        ];
    }

    public function userPayload(Request $request): array
    {
        /** @var User $user */
        $user = $request->user()->load('roles', 'mahasiswaProfil.prodi');
        $role = $user->roles->first()?->name ?? 'mahasiswa';

        $hasPendingRoomPlacement = $role === 'mahasiswa'
            && $user->mahasiswaProfil?->status_huni !== 'aktif'
            && app(ApplyPendingRoomPlacement::class)->findMatchingPending($user) !== null;

        $assignedBuildingIsAsn = false;
        $assignedBuildingSupportsBinaan = true;
        $assignedBuildingRequiresGo = true;
        if ($role === 'fasilitator') {
            $assignedIds = ResidenceBuildingAccess::ids($user);
            if ($assignedIds !== []) {
                $assignedBuildings = Gedung::whereIn('id', $assignedIds)->get(['id', 'kode_gedung', 'allowed_categories']);
                if ($assignedBuildings->isNotEmpty()) {
                    $assignedBuildingIsAsn = $assignedBuildings->every(fn (Gedung $b): bool => $b->isAsnBuilding());
                    $assignedBuildingSupportsBinaan = $assignedBuildings->contains(fn (Gedung $b): bool => $b->supportsStudentCoaching());
                    $assignedBuildingRequiresGo = $assignedBuildings->contains(fn (Gedung $b): bool => $b->requiresGoInspection());
                }
            }
        }

        return [
            'id' => $user->id,
            'nim' => $user->nim_nip,
            'nim_pending' => $user->hasPendingNim(),
            'nama' => $user->nama,
            'email' => $user->email,
            'role' => $role,
            'raw_role' => $role,
            'no_hp' => $user->no_hp,
            'prodi' => $user->mahasiswaProfil?->is_external_campus
                ? $user->mahasiswaProfil->external_program_name
                : $user->mahasiswaProfil?->prodi?->name,
            'angkatan' => $user->mahasiswaProfil?->angkatan,
            'is_external_campus' => (bool) $user->mahasiswaProfil?->is_external_campus,
            'external_campus_name' => $user->mahasiswaProfil?->external_campus_name,
            'external_program_name' => $user->mahasiswaProfil?->external_program_name,
            'unit_kerja' => $user->mahasiswaProfil?->unit_kerja,
            'student_stage' => $user->mahasiswaProfil ? ($user->client_profile_category?->value === 'asn' ? 'Penghuni ASN / Dosen' : (app(ResidenceLifecycle::class)->isBinaan($user->mahasiswaProfil) ? 'Mahasiswa binaan' : 'Mahasiswa hunian')) : null,
            'residence_state' => $user->mahasiswaProfil ? app(ResidenceLifecycle::class)->state($user->mahasiswaProfil) : null,
            'is_kipk' => $user->mahasiswaProfil && app(ResidenceLifecycle::class)->isKipk($user->mahasiswaProfil),
            'kipk_personal_payment' => $user->mahasiswaProfil && app(ResidenceLifecycle::class)->isKipk($user->mahasiswaProfil) && app(ResidenceLifecycle::class)->requiresKipkPersonalPayment($user->mahasiswaProfil),
            'can_use_sponsor' => $user->mahasiswaProfil && ! app(ResidenceLifecycle::class)->isLocal($user->mahasiswaProfil) && $user->client_profile_category?->value !== 'non_student',
            'status' => $user->status,
            'inactive_reason' => $user->inactive_reason,
            'has_pending_room_placement' => $hasPendingRoomPlacement,
            'needs_service_selection' => $user->status === 'aktif' && $user->mahasiswaProfil?->status_huni === 'calon' && ! $hasPendingRoomPlacement,
            'barcode_code' => $user->mahasiswaProfil?->barcode_code,
            'status_huni' => $user->mahasiswaProfil?->status_huni,
            'agama' => $user->mahasiswaProfil?->agama ?: 'islam',
            'agama_label' => $user->mahasiswaProfil?->agamaLabel(),
            'is_non_muslim' => $user->mahasiswaProfil?->isNonMuslim() ?? false,
            'client_profile_category' => $user->client_profile_category?->value,
            'attendance_eligible' => $user->mahasiswaProfil && app(AttendanceEligibility::class)->isEligible($user->mahasiswaProfil, now()),
            'assigned_building_is_asn' => $assignedBuildingIsAsn,
            'assigned_building_supports_binaan' => $assignedBuildingSupportsBinaan,
            'assigned_building_requires_go' => $assignedBuildingRequiresGo,
            'binaan_renewal_notice' => app(AcademicPeriodService::class)->binaanRenewalNoticeFor($user),
        ];
    }
}
