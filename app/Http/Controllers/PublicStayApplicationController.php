<?php

namespace App\Http\Controllers;

use App\Actions\Checkout\EndTemporaryStays;
use App\Actions\Registration\AllocateResidenceRoom;
use App\Actions\Registration\CreateTemporaryStay;
use App\Enums\TagihanStatus;
use App\Models\Kamar;
use App\Models\MahasiswaProfil;
use App\Models\PaymentBankAccount;
use App\Models\Pembayaran;
use App\Models\Periode;
use App\Models\ResidenceApplication;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRegistration;
use App\Models\RoomType;
use App\Models\Tagihan;
use App\Models\User;
use App\Services\AuditLogService;
use App\Services\LandingContentService;
use App\Services\PaymentReceiptMailer;
use App\Services\PublicStaySchedule;
use App\Services\ResidencePolicyService;
use App\Services\ResidenceWorkflow;
use App\Services\RoomEligibility;
use App\Services\RoomReservations;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Spatie\Permission\Models\Role;

class PublicStayApplicationController extends Controller
{
    /**
     * Build public available rooms & active tariff payload for Umum ('non_student')
     * and Summer Course ('summer_course') booking directly from the Home page
     * as well as the unified Admin / Fasilitator booking workspace.
     *
     * Only truly empty rooms (0 active placements AND 0 active reservations/holds)
     * are exposed for Sewa Umum and Summer Course.
     *
     * @param  list<string>|null  $buildingIdsFilter
     * @return array<string, array{
     *     open: bool,
     *     month_days: int,
     *     day_basis: string,
     *     rooms: list<array<string, mixed>>
     * }>
     */
    public static function availableCatalog(?array $buildingIdsFilter = null): array
    {
        app(EndTemporaryStays::class)->releaseExpiredIfDue();

        $policyService = app(ResidencePolicyService::class);
        $reservations = app(RoomReservations::class);
        $holds = $reservations->held()->get(['reserved_room_id', 'billing_basis'])->groupBy('reserved_room_id');
        $roomTypeNames = RoomType::pluck('name', 'code');
        $result = [];

        $earliestDate = PublicStaySchedule::earliestCheckInDate();
        $earliestStartsAt = $earliestDate->toDateString();
        $defaultEndsAt = $earliestDate->copy()->addDay()->toDateString();
        $workingHoursNote = PublicStaySchedule::workingHoursNote();

        foreach (['non_student', 'summer_course'] as $category) {
            $policy = $policyService->ensureAlwaysOpenPolicy($category)
                ?? ResidencePolicy::where('category', $category)
                    ->whereNotNull('published_at')
                    ->latest('version')
                    ->first();

            $deadline = $policy ? $policyService->registrationDeadline($policy) : null;
            $isOpen = $policy !== null && (bool) ($policy->settings['open'] ?? false) && ! ($deadline?->isPast() ?? false);

            if (! $isOpen) {
                $result[$category] = [
                    'open' => false,
                    'month_days' => 30,
                    'day_basis' => 'nights',
                    'earliest_starts_at' => $earliestStartsAt,
                    'default_ends_at' => $defaultEndsAt,
                    'working_hours_note' => $workingHoursNote,
                    'rooms' => [],
                ];

                continue;
            }

            $buildingIds = $policy->settings['building_ids'] ?? [];
            if ($buildingIdsFilter !== null) {
                $buildingIds = array_values(array_intersect($buildingIds, $buildingIdsFilter));
            }
            $policyRates = collect($policy->settings['rates'] ?? []);

            $rooms = $buildingIds === [] ? [] : Kamar::with([
                'lantai.gedung',
                'penempatanKamar' => fn ($q) => $q->where('status', 'aktif')->with('registration:id,billing_basis'),
            ])
                ->whereNotIn('status', Kamar::UNAVAILABLE_STATUSES)
                ->whereHas('lantai', fn ($q) => $q->whereIn('gedung_id', $buildingIds)->where('booking_open', true))
                ->get()
                ->filter(function (Kamar $room) use ($category, $policyRates, $holds): bool {
                    $building = $room->lantai->gedung;
                    if (! RoomEligibility::allowsCanonicalBuilding($category, $building)
                        || ! RoomEligibility::allowsType($building, $room->tipe_kamar, $room->kapasitas)) {
                        return false;
                    }

                    $roomHolds = $holds->get($room->id);
                    $occupiedCount = $room->penempatanKamar->count();
                    $heldCount = $roomHolds?->count() ?? 0;

                    if ($occupiedCount > 0 || $heldCount > 0) {
                        return false;
                    }

                    return $policyRates->contains(fn (array $r): bool => $r['gedung_id'] === $building->id && $r['type'] === $room->tipe_kamar && (float) $r['amount'] > 0);
                })
                ->sortBy(fn (Kamar $room): array => [
                    $room->lantai->gedung->kode_gedung,
                    $room->lantai->nomor_lantai,
                    $room->nomor_kamar,
                ])
                ->map(function (Kamar $room) use ($policyRates, $roomTypeNames): array {
                    $building = $room->lantai->gedung;
                    $unitRates = $policyRates
                        ->filter(fn (array $r): bool => $r['gedung_id'] === $building->id && $r['type'] === $room->tipe_kamar && (float) $r['amount'] > 0)
                        ->mapWithKeys(fn (array $r): array => [$r['unit'] => (int) round((float) $r['amount'])])
                        ->all();
                    $rawPhotos = is_array($room->photos) && $room->photos !== []
                        ? $room->photos
                        : ($room->foto ? [$room->foto] : (is_array($building->photos) && $building->photos !== []
                            ? $building->photos
                            : ($building->foto ? [$building->foto] : [])));
                    $photoUrls = array_values(array_map(
                        fn (string $path): string => str_starts_with($path, '/') || str_starts_with($path, 'http')
                            ? $path
                            : '/storage/'.ltrim($path, '/'),
                        array_filter($rawPhotos, fn (string $p): bool => trim($p) !== ''),
                    ));
                    $facilitiesRaw = RoomEligibility::roomFacilities($building, $room->tipe_kamar, $room);
                    $facilitiesList = array_values(array_filter(
                        array_map('trim', explode(',', $facilitiesRaw)),
                        fn (string $item): bool => $item !== '',
                    ));

                    return [
                        'id' => $room->id,
                        'nomor_kamar' => $room->nomor_kamar,
                        'tipe_kamar' => $room->tipe_kamar,
                        'type_name' => (string) ($roomTypeNames[$room->tipe_kamar] ?? ucwords(str_replace('_', ' ', $room->tipe_kamar))),
                        'kapasitas' => (int) $room->kapasitas,
                        'available_places' => (int) $room->kapasitas,
                        'building_id' => $building->id,
                        'building_name' => $building->nama_gedung,
                        'building_code' => $building->kode_gedung,
                        'gender' => RoomEligibility::roomGender($building, $room->tipe_kamar),
                        'capacity_unit' => RoomEligibility::roomCapacityUnit($building, $room->tipe_kamar),
                        'floor_name' => $room->lantai->nama_lantai ?? ('Lantai '.$room->lantai->nomor_lantai),
                        'foto' => $photoUrls[0] ?? null,
                        'photos' => $photoUrls,
                        'facilities' => $facilitiesList,
                        'rates' => $unitRates,
                    ];
                })
                ->values()
                ->all();

            $result[$category] = [
                'open' => true,
                'month_days' => (int) ($policy->settings['month_days'] ?? 30),
                'day_basis' => (string) ($policy->settings['day_basis'] ?? 'nights'),
                'earliest_starts_at' => $earliestStartsAt,
                'default_ends_at' => $defaultEndsAt,
                'working_hours_note' => $workingHoursNote,
                'rooms' => array_values($rooms),
            ];
        }

        return $result;
    }

    public function store(Request $request, ResidencePolicyService $policyService, AllocateResidenceRoom $allocate): RedirectResponse
    {
        $data = $request->validate([
            'kind' => ['required', 'in:non_student,summer_course'],
            'nama' => ['required', 'string', 'max:255'],
            'identity_number' => ['required', 'string', 'max:50'],
            'email' => ['required', 'string', 'email', 'max:255'],
            'no_hp' => ['required', 'string', 'max:30'],
            'gender' => ['required', 'in:laki_laki,perempuan'],
            'institution' => ['nullable', 'required_if:kind,summer_course', 'string', 'max:255'],
            'kamar_id' => ['required_without:kamar_ids', 'nullable', 'uuid', 'exists:kamar,id'],
            'kamar_ids' => ['required_without:kamar_id', 'nullable', 'array', 'min:1', 'max:20'],
            'kamar_ids.*' => ['required', 'uuid', 'exists:kamar,id', 'distinct'],
            'rate_unit' => ['required', 'in:day,month,semester,year'],
            'starts_at' => ['required', 'date'],
            'ends_at' => ['required', 'date', 'after:starts_at'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ], [
            'institution.required_if' => 'Nama instansi / kampus penyelenggara wajib diisi untuk Summer Course.',
            'ends_at.after' => 'Tanggal keluar harus setelah tanggal masuk.',
            'kamar_ids.required_without' => 'Pilih minimal satu kamar kosong terlebih dahulu.',
        ]);

        PublicStaySchedule::validateCheckInDate((string) $data['starts_at']);

        /** @var list<string> $roomIds */
        $roomIds = ! empty($data['kamar_ids'])
            ? array_values(array_unique(array_map('strval', $data['kamar_ids'])))
            : [(string) $data['kamar_id']];

        $token = DB::transaction(function () use ($data, $roomIds, $policyService, $allocate): string {
            app(EndTemporaryStays::class)->releaseExpiredIfDue();
            app(RoomReservations::class)->expire();

            $period = Periode::where('status', 'aktif')->lockForUpdate()->first();
            if (! $period) {
                $year = (int) now()->format('Y');
                $period = Periode::firstOrCreate(
                    ['nama_periode' => $year.'/'.($year + 1)],
                    [
                        'status' => 'aktif',
                        'angkatan_maba' => $year,
                        'tanggal_mulai' => today()->toDateString(),
                        'tanggal_selesai' => today()->addYear()->toDateString(),
                    ],
                );
                if ($period->status !== 'aktif') {
                    $period->update(['status' => 'aktif']);
                }
            }

            $policy = $policyService->current($data['kind']);

            $lockedRooms = Kamar::with('lantai.gedung')->whereIn('id', $roomIds)->lockForUpdate()->get()->keyBy('id');
            foreach ($roomIds as $roomId) {
                $room = $lockedRooms->get($roomId);
                if (! $room || $room->isUnavailable()) {
                    throw ValidationException::withMessages(['kamar_ids' => 'Salah satu kamar yang dipilih tidak tersedia.']);
                }
                $occupied = $room->penempatanKamar()->where('status', 'aktif')->count();
                $held = app(RoomReservations::class)->count($room);
                if ($occupied > 0 || $held > 0) {
                    $message = 'Kamar '.$room->nomor_kamar.' tidak kosong sepenuhnya. Hanya kamar yang benar-benar kosong dapat dipesan untuk Sewa Umum & Summer Course.';

                    throw ValidationException::withMessages([
                        'kamar_ids' => $message,
                        'preferences' => $message,
                    ]);
                }
            }

            $identity = trim((string) $data['identity_number']);
            $email = strtolower(trim((string) $data['email']));

            $user = User::where('nim_nip', $identity)->lockForUpdate()->first();
            if ($user) {
                if (! $user->hasAnyRole(['mahasiswa', CreateTemporaryStay::OCCUPANT_ROLE]) || ! $user->mahasiswaProfil || $user->status !== 'aktif') {
                    throw ValidationException::withMessages(['identity_number' => 'Nomor identitas sudah terdaftar pada akun yang tidak dapat dipakai pengajuan umum.']);
                }
                $student = $user->mahasiswaProfil()->lockForUpdate()->firstOrFail();
                if ($student->penempatanKamar()->where('status', 'aktif')->exists()
                    || $student->residenceRegistrations()->whereNull('completed_at')->whereNull('ended_at')->whereNotIn('status', ['draft', 'rejected', 'cancelled'])->exists()) {
                    throw ValidationException::withMessages(['identity_number' => 'Nomor identitas tersebut masih memiliki reservasi atau hunian aktif yang berjalan.']);
                }
                $user->update([
                    'nama' => trim((string) $data['nama']),
                    'no_hp' => trim((string) $data['no_hp']),
                    'gender' => $data['gender'],
                ]);
            } else {
                $existingEmailUser = User::where('email', $email)->exists();
                $storedEmail = $existingEmailUser
                    ? 'guest-'.Str::uuid().'@guest.invalid'
                    : $email;

                Role::firstOrCreate(['name' => CreateTemporaryStay::OCCUPANT_ROLE, 'guard_name' => 'web']);
                $user = User::create([
                    'nama' => trim((string) $data['nama']),
                    'nim_nip' => $identity,
                    'email' => $storedEmail,
                    'no_hp' => trim((string) $data['no_hp']),
                    'password' => Str::password(32),
                    'gender' => $data['gender'],
                    'status' => 'aktif',
                    'client_profile_category' => 'non_student',
                ]);
                $user->forceFill(['email_verified_at' => now()])->save();
                $user->assignRole(CreateTemporaryStay::OCCUPANT_ROLE);
                $student = MahasiswaProfil::create([
                    'user_id' => $user->id,
                    'barcode_code' => 'BC-'.Str::uuid(),
                    'email_pribadi' => $email,
                    'status_huni' => 'calon',
                ]);
            }

            $bookingToken = Str::random(40);
            $application = ResidenceApplication::create([
                'number' => 'PUB-'.now()->format('Ymd').'-'.strtoupper(Str::random(5)),
                'kind' => $data['kind'],
                'institution' => filled($data['institution'] ?? null) ? trim((string) $data['institution']) : 'Perorangan / Umum',
                'recipient_email' => $email,
                'applicant_phone' => trim((string) $data['no_hp']),
                'booking_token' => $bookingToken,
                'letter_path' => '',
                'starts_at' => $data['starts_at'],
                'ends_at' => $data['ends_at'],
                'funding' => 'personal',
                'approved_at' => now(),
                'approved_by' => null,
                'created_by' => $user->id,
            ]);

            $tz = config('residence.timezone', 'Asia/Jakarta');
            $appTz = config('app.timezone', 'UTC');
            $startsAt = Carbon::parse($data['starts_at'], $tz)->startOfDay();
            $hMinusOne = $startsAt->copy()->subDay()->endOfDay()->timezone($appTz);
            $expiresAt = $hMinusOne->isFuture() ? $hMinusOne : now()->addHours(24);

            $registrationIds = [];
            foreach ($roomIds as $roomId) {
                $registration = ResidenceRegistration::create([
                    'workflow_version' => 2,
                    'residence_policy_id' => $policy->id,
                    'residence_application_id' => $application->id,
                    'student_profile_id' => $student->id,
                    'periode_id' => $period->id,
                    'stay_kind' => $data['kind'],
                    'status' => 'accepted',
                    'is_kipk' => false,
                    'guest_count' => 1,
                    'submitted_at' => now(),
                    'reviewed_at' => now(),
                    'starts_at' => $data['starts_at'],
                    'ends_at' => $data['ends_at'],
                    'rate_unit' => $data['rate_unit'],
                    'funding' => 'personal',
                    'allocation_status' => 'waiting',
                    'reservation_expires_at' => $expiresAt,
                    'notes' => $data['notes'] ?? null,
                ]);

                $registration->roomPreferences()->create(['kamar_id' => $roomId, 'priority' => 1]);
                $allocate->handle($registration, $roomId);
                $registration->statusHistories()->create(['from_status' => 'draft', 'to_status' => 'accepted', 'changed_by' => $user->id]);
                $registrationIds[] = $registration->id;
            }

            AuditLogService::log($user, 'public_stay_booking_created', $application, null, [
                'kind' => $data['kind'],
                'kamar_ids' => $roomIds,
                'registration_ids' => $registrationIds,
            ]);

            return $bookingToken;
        }, 3);

        return redirect()
            ->route('public-booking.show', ['token' => $token])
            ->with('toast', ['type' => 'success', 'message' => count($roomIds).' kamar berhasil ditahan dan tagihan telah diterbitkan. Silakan selesaikan pembayaran sebelum batas waktu.']);
    }

    public function show(string $token): Response
    {
        $application = ResidenceApplication::where('booking_token', $token)->firstOrFail();
        $registrations = $application->registrations()
            ->with([
                'studentProfile.user',
                'reservedRoom.lantai.gedung',
                'placement.kamar.lantai.gedung',
                'tagihan.items',
                'tagihan.pembayaran' => fn ($q) => $q->latest(),
            ])
            ->orderBy('created_at')
            ->get();

        abort_if($registrations->isEmpty(), 404);
        /** @var ResidenceRegistration $registration */
        $registration = $registrations->first();

        $roomsPayload = $registrations
            ->filter(fn (ResidenceRegistration $r): bool => $r->reservedRoom !== null)
            ->map(fn (ResidenceRegistration $r): array => [
                'id' => $r->reservedRoom->id,
                'nomor_kamar' => $r->reservedRoom->nomor_kamar,
                'tipe_kamar' => $r->reservedRoom->tipe_kamar,
                'gedung' => $r->reservedRoom->lantai->gedung->nama_gedung,
                'lantai' => $r->reservedRoom->lantai->nama_lantai ?? ('Lantai '.$r->reservedRoom->lantai->nomor_lantai),
                'allocation_status' => $r->allocation_status,
                'invoice_nomor' => $r->tagihan?->nomor,
                'invoice_total' => $r->tagihan ? (float) $r->tagihan->total : 0.0,
            ])
            ->values()
            ->all();

        $invoices = $registrations->pluck('tagihan')->filter()->values();
        $invoicePayload = null;
        if ($invoices->isNotEmpty()) {
            $total = (float) $invoices->sum(fn (Tagihan $inv): float => (float) $inv->total);
            $paid = (float) $invoices->sum(fn (Tagihan $inv): float => (float) $inv->total_dibayar);
            $allPaid = $invoices->every(fn (Tagihan $inv): bool => $inv->status === TagihanStatus::Lunas || (float) $inv->total_dibayar >= (float) $inv->total);
            /** @var Tagihan $primaryInvoice */
            $primaryInvoice = $invoices->first();
            $invoiceItems = [];
            $invoicePayments = [];
            foreach ($invoices as $inv) {
                foreach ($inv->items as $item) {
                    $invoiceItems[] = [
                        'deskripsi' => $item->deskripsi,
                        'kuantitas' => (int) $item->kuantitas,
                        'harga_satuan' => (float) $item->harga_satuan,
                        'subtotal' => (float) $item->kuantitas * (float) $item->harga_satuan,
                    ];
                }
                foreach ($inv->pembayaran as $p) {
                    $invoicePayments[] = [
                        'id' => $p->id,
                        'kode_transaksi' => $p->kode_transaksi,
                        'nominal' => (float) $p->nominal,
                        'status' => $p->status,
                        'rekening_tujuan' => $p->rekening_tujuan,
                        'created_at' => $p->created_at?->toIso8601String(),
                    ];
                }
            }

            $invoicePayload = [
                'id' => $primaryInvoice->id,
                'nomor' => $invoices->pluck('nomor')->implode(', '),
                'total' => $total,
                'total_dibayar' => $paid,
                'remaining' => max(0.0, $total - $paid),
                'status' => $allPaid ? TagihanStatus::Lunas->value : $primaryInvoice->status->value,
                'items' => $invoiceItems,
                'payments' => $invoicePayments,
            ];
        }

        $anyExpired = $registrations->contains(
            fn (ResidenceRegistration $r): bool => ! $r->completed_at && $r->allocation_status === 'held' && ($r->reservation_expires_at?->isPast() ?? false),
        );

        return Inertia::render('landing/pengajuan-hunian-status', [
            'landingSettings' => LandingContentService::settings(),
            'booking' => [
                'token' => $application->booking_token,
                'number' => $application->number,
                'kind' => $application->kind,
                'institution' => $application->institution,
                'email' => $application->recipient_email,
                'phone' => $application->applicant_phone,
                'applicant_name' => $registration->studentProfile->user->nama,
                'identity_number' => $registration->studentProfile->user->nim_nip,
                'starts_at' => $registration->starts_at?->toDateString(),
                'ends_at' => $registration->ends_at?->toDateString(),
                'rate_unit' => $registration->rate_unit,
                'allocation_status' => $registration->allocation_status,
                'status' => $registration->status,
                'reservation_expires_at' => $registration->reservation_expires_at?->toIso8601String(),
                'expired' => $anyExpired,
                'room' => $roomsPayload[0] ?? null,
                'rooms' => $roomsPayload,
                'invoice' => $invoicePayload,
            ],
            'paymentAccounts' => PaymentBankAccount::where('is_active', true)
                ->orderBy('bank_name')
                ->orderBy('account_number')
                ->get(['id', 'bank_name', 'account_number', 'account_name', 'instructions']),
        ]);
    }

    public function uploadProof(Request $request, string $token): RedirectResponse
    {
        $application = ResidenceApplication::where('booking_token', $token)->firstOrFail();

        $validated = $request->validate([
            'payment_bank_account_id' => ['required', 'uuid', Rule::exists('payment_bank_accounts', 'id')->where('is_active', true)],
            'nama_bank' => ['required', 'string', 'max:50'],
            'nomor_rekening_pengirim' => ['nullable', 'string', 'max:50'],
            'atas_nama_pengirim' => ['required', 'string', 'max:150'],
            'tanggal_bayar' => ['required', 'date'],
            'bukti_transfer' => ['required', 'file', 'mimes:jpg,jpeg,png,pdf', 'max:5120'],
        ]);

        DB::transaction(function () use ($request, $application, $validated): void {
            $registrations = $application->registrations()->lockForUpdate()->get();
            abort_if($registrations->isEmpty(), 404);

            foreach ($registrations as $registration) {
                if ($registration->isClosed()) {
                    throw ValidationException::withMessages(['bukti_transfer' => 'Reservasi ini telah dibatalkan atau kedaluwarsa.']);
                }
                if (! $registration->completed_at && $registration->allocation_status === 'held' && $registration->reservation_expires_at?->isPast()) {
                    throw ValidationException::withMessages(['bukti_transfer' => 'Batas waktu reservasi sudah lewat. Silakan ajukan ulang dari halaman Beranda.']);
                }
            }

            $invoiceIds = $registrations->pluck('tagihan_id')->filter()->values()->all();
            $invoices = Tagihan::whereIn('id', $invoiceIds)->lockForUpdate()->get()->keyBy('id');

            $unpaidPairs = [];
            foreach ($registrations as $registration) {
                $invoice = $registration->tagihan_id ? $invoices->get($registration->tagihan_id) : null;
                if (! $invoice) {
                    continue;
                }
                $remaining = max(0.0, (float) $invoice->total - (float) $invoice->total_dibayar);
                if ($remaining <= 0 || $invoice->status === TagihanStatus::Lunas) {
                    continue;
                }
                if (Pembayaran::where('tagihan_id', $invoice->id)->where('status', 'menunggu_verifikasi')->exists()) {
                    throw ValidationException::withMessages(['bukti_transfer' => 'Bukti pembayaran sebelumnya sedang menunggu verifikasi bagian keuangan.']);
                }
                $unpaidPairs[] = ['registration' => $registration, 'invoice' => $invoice, 'remaining' => $remaining];
            }

            if ($unpaidPairs === []) {
                throw ValidationException::withMessages(['bukti_transfer' => 'Tagihan ini sudah lunas.']);
            }

            $account = PaymentBankAccount::whereKey($validated['payment_bank_account_id'])->where('is_active', true)->firstOrFail();
            $targetLabel = "{$account->bank_name} · {$account->account_number} · a.n. {$account->account_name}";
            $path = $request->file('bukti_transfer')->store('bukti_pembayaran', 'local');

            $firstPayment = null;
            $totalNominal = 0.0;
            foreach ($unpaidPairs as $pair) {
                /** @var ResidenceRegistration $registration */
                $registration = $pair['registration'];
                /** @var Tagihan $invoice */
                $invoice = $pair['invoice'];
                $remaining = (float) $pair['remaining'];
                $totalNominal += $remaining;

                $payment = Pembayaran::create([
                    'kode_transaksi' => 'PUB-PAY-'.strtoupper(Str::random(10)),
                    'mahasiswa_id' => $registration->student_profile_id,
                    'tagihan_id' => $invoice->id,
                    'jenis_pembayaran' => 'sewa_asrama',
                    'nominal' => $remaining,
                    'metode_pembayaran' => 'transfer_bank',
                    'rekening_tujuan' => $targetLabel,
                    'nama_bank' => $validated['nama_bank'],
                    'nomor_rekening_pengirim' => filled($validated['nomor_rekening_pengirim'] ?? null)
                        ? trim((string) $validated['nomor_rekening_pengirim'])
                        : null,
                    'atas_nama_pengirim' => $validated['atas_nama_pengirim'],
                    'tanggal_bayar' => Carbon::parse($validated['tanggal_bayar']),
                    'bukti_transfer_path' => $path,
                    'status' => 'menunggu_verifikasi',
                ]);
                $firstPayment ??= $payment;

                if ($registration->allocation_status === 'held') {
                    $registration->update(['allocation_status' => 'admin_occupied']);
                }

                app(ResidenceWorkflow::class)->evaluate($registration->fresh());
            }

            /** @var ResidenceRegistration $primaryReg */
            $primaryReg = $registrations->first();
            AuditLogService::log($primaryReg->studentProfile->user, 'public_stay_payment_proof_uploaded', $firstPayment, null, [
                'application_id' => $application->id,
                'nominal' => $totalNominal,
                'room_count' => count($unpaidPairs),
            ]);

            DB::afterCommit(static function () use ($firstPayment): void {
                app(PaymentReceiptMailer::class)->send($firstPayment->fresh() ?? $firstPayment);
            });
        });

        return back()->with('toast', [
            'type' => 'success',
            'message' => 'Bukti pembayaran diterima. Kamar Anda diamankan secara administratif sambil menunggu verifikasi lunas oleh bagian keuangan.',
        ]);
    }
}
