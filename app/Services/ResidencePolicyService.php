<?php

namespace App\Services;

use App\Enums\ClientProfileCategory;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\MahasiswaProfil;
use App\Models\Periode;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\ResidenceRegistration;
use App\Models\RoomType;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

class ResidencePolicyService
{
    public const CATEGORIES = ['local_non_kipk', 'local_kipk', 'international', 'summer_course', 'non_student', 'asn'];

    /**
     * Categories that are always open year-round without a registration deadline.
     *
     * @var list<string>
     */
    public const ALWAYS_OPEN_CATEGORIES = ['international', 'summer_course', 'non_student', 'asn'];

    /**
     * Categories that do not require uploading a residence agreement document.
     *
     * @var list<string>
     */
    public const DOCUMENT_EXEMPT_CATEGORIES = ['summer_course', 'non_student'];

    public const RATE_UNITS = ['year', 'semester', 'month', 'day'];

    public static function isAlwaysOpenCategory(string $category): bool
    {
        return in_array($category, self::ALWAYS_OPEN_CATEGORIES, true);
    }

    public static function isAlwaysOpenPolicy(?ResidencePolicy $policy, string $category): bool
    {
        if (self::isAlwaysOpenCategory($category)) {
            return true;
        }

        return (bool) ($policy?->settings['always_open'] ?? false);
    }

    public static function isDocumentExemptCategory(string $category): bool
    {
        return in_array($category, self::DOCUMENT_EXEMPT_CATEGORIES, true);
    }

    /**
     * Resolve the latest configured WhatsApp registration group URL per category.
     *
     * @return array<string, string|null>
     */
    public static function whatsappGroupUrlsByCategory(): array
    {
        $urls = [];
        ResidencePolicy::query()
            ->whereNotNull('published_at')
            ->orderByDesc('version')
            ->get(['category', 'settings'])
            ->each(function (ResidencePolicy $policy) use (&$urls): void {
                if (array_key_exists($policy->category, $urls)) {
                    return;
                }
                $raw = $policy->settings['whatsapp_group_url'] ?? null;
                $urls[$policy->category] = is_string($raw) && trim($raw) !== '' ? trim($raw) : null;
            });

        return $urls;
    }

    /** @param array<string, string|null>|null $latestByCategory */
    public static function resolveWhatsappGroupUrl(?ResidencePolicy $policy, ?array $latestByCategory = null): ?string
    {
        $category = $policy?->category;
        $normalized = $category === 'postgraduate' ? 'international' : $category;
        if ($normalized !== null) {
            $map = $latestByCategory ?? self::whatsappGroupUrlsByCategory();
            if (array_key_exists($normalized, $map)) {
                return $map[$normalized];
            }
        }
        $raw = $policy?->settings['whatsapp_group_url'] ?? null;

        return is_string($raw) && trim($raw) !== '' ? trim($raw) : null;
    }

    /**
     * Default digital agreement clauses per registration category (shown in the interactive consent popup).
     *
     * @return list<string>
     */
    public static function defaultAgreementClauses(string $category): array
    {
        return match ($category) {
            'local_kipk' => [
                'Saya bersedia menaati seluruh tata tertib, jam malam, dan aturan pembinaan yang berlaku di Andalas Residence Universitas Andalas.',
                'Saya bersedia mengikuti seluruh program pembinaan Mahasiswa Binaan KIP-K dan melakukan presensi sesuai jadwal yang ditetapkan.',
                'Saya menyetujui penyelesaian kewajiban biaya asrama dari dana KIP-K sesuai jadwal pencairan dan ketentuan pengelola.',
                'Saya bertanggung jawab menjaga kebersihan, ketertiban, serta keutuhan fasilitas dan inventaris kamar selama masa hunian.',
                'Saya tidak akan memindahtangankan kamar kepada pihak lain dan bersedia menyelesaikan prosedur check-out resmi saat masa hunian berakhir.',
            ],
            'international' => [
                'Saya bersedia menaati seluruh peraturan Andalas Residence, ketentuan Universitas Andalas, dan hukum yang berlaku di Republik Indonesia.',
                'Saya bertanggung jawab menjaga kebersihan, ketenangan, dan seluruh fasilitas inventaris kamar selama masa tinggal.',
                'Saya bersedia menyelesaikan kewajiban pembayaran sewa atau administrasi beasiswa sesuai skema yang telah ditetapkan.',
                'Saya akan melaporkan setiap perubahan masa tinggal dan menyelesaikan pemeriksaan kamar serta pengembalian kunci saat check-out.',
            ],
            'asn' => [
                'Saya bersedia menaati seluruh tata tertib dan ketentuan penghunian Rusun ASN Universitas Andalas.',
                'Saya akan menggunakan unit hunian sesuai peruntukan ASN/keluarga dan tidak menyewakan kembali kepada pihak lain.',
                'Saya bersedia menyelesaikan pembayaran sewa berkala tepat waktu serta melaporkan kerusakan fasilitas melalui sistem.',
                'Saya bersedia menjaga keutuhan inventaris unit dan menyelesaikan prosedur check-out resmi saat masa hunian berakhir.',
            ],
            'summer_course' => [
                'Saya bersedia menaati seluruh tata tertib Andalas Residence selama mengikuti kegiatan Summer Course.',
                'Saya bertanggung jawab menjaga kebersihan serta keutuhan fasilitas dan inventaris kamar yang ditempati.',
                'Saya akan mengembalikan kunci kamar tepat waktu dan mengikuti pemeriksaan kamar saat kegiatan berakhir.',
            ],
            'non_student' => [
                'Saya bersedia menaati seluruh tata tertib dan ketentuan tamu/penyewa umum Andalas Residence Universitas Andalas.',
                'Saya bertanggung jawab menjaga kebersihan, ketertiban, dan keutuhan fasilitas kamar selama masa sewa.',
                'Saya bersedia menyelesaikan pembayaran sesuai ketentuan serta melakukan check-out dan pengembalian kunci tepat waktu.',
            ],
            default => [
                'Saya bersedia menaati seluruh tata tertib, etika, dan jam operasional yang berlaku di Andalas Residence Universitas Andalas.',
                'Saya bersedia menyelesaikan pembayaran biaya hunian sesuai skema dan batas waktu yang telah ditetapkan.',
                'Saya bertanggung jawab menjaga kebersihan, ketertiban, serta keutuhan fasilitas dan inventaris kamar selama masa hunian.',
                'Saya tidak akan memindahtangankan hak huni atau kamar kepada pihak lain tanpa izin tertulis pengelola.',
                'Saya bersedia mengikuti prosedur pemeriksaan kamar dan pengembalian kunci secara resmi saat melakukan check-out.',
            ],
        };
    }

    /**
     * Resolve effective agreement clauses for a policy, falling back to category defaults when unset.
     *
     * @return list<string>
     */
    public static function agreementClausesFor(?ResidencePolicy $policy, string $fallbackCategory = 'local_non_kipk'): array
    {
        if ($policy !== null && array_key_exists('agreement_clauses', $policy->settings)) {
            return array_values(array_filter(
                array_map(fn (string $item): string => trim($item), $policy->settings['agreement_clauses']),
                fn (string $item): bool => $item !== '',
            ));
        }

        return self::defaultAgreementClauses($policy !== null ? $policy->category : $fallbackCategory);
    }

    /** @return Collection<int, array{id: string, name: string, rates: list<array<string, mixed>>, issue: string|null}> */
    public function masterCatalog(string $category): Collection
    {
        $masterCategory = $category === 'international' ? 'international_student' : $category;
        $types = RoomType::where('active', true)->pluck('name', 'code');
        $rates = ResidenceRate::query()
            ->where(fn ($query) => $query->where('amount', '>', 0)->orWhere('room_amount', '>', 0)->orWhere('student_amount', '>', 0))
            ->whereIn('category', [$category, ResidenceRate::DEFAULT_CATEGORY])
            ->get()
            ->groupBy('gedung_id');

        $catalog = collect();
        foreach (Gedung::with('lantai.kamar')->orderBy('kode_gedung')->get() as $building) {
            $isCanonicalAsnBuilding = $category === 'asn' && strtoupper(trim($building->kode_gedung)) === 'ASN';
            $allowsNonMabaLocal = $category === 'local_non_kipk'
                && is_array($building->allowed_categories)
                && in_array('student', $building->allowed_categories, true);
            if (! (($isCanonicalAsnBuilding
                || $allowsNonMabaLocal
                || $building->allowed_categories === null
                || in_array($masterCategory, $building->allowed_categories, true)
                || in_array($category, $building->allowed_categories, true))
                && RoomEligibility::allowsCanonicalBuilding($category, $building))) {
                continue;
            }

            $catalog->push($this->buildMasterCatalogEntry(
                $building,
                $category,
                $types,
                $rates->get($building->id, collect())->values(),
            ));
        }

        return $catalog->values();
    }

    /**
     * @param  Collection<string, string>  $types
     * @param  Collection<int, ResidenceRate>  $buildingRawRates
     * @return array{id: string, name: string, rates: list<array<string, mixed>>, issue: string|null}
     */
    private function buildMasterCatalogEntry(Gedung $building, string $category, Collection $types, Collection $buildingRawRates): array
    {
        $roomTypes = $building->lantai->flatMap->kamar->pluck('tipe_kamar')->unique()
            ->filter(fn (string $type): bool => $types->has($type) && ($building->room_types === null
                || (bool) (collect($building->room_types)->firstWhere('type', $type)['enabled'] ?? false)))
            ->values();
        $buildingRates = $this->resolveBuildingRatesForCategory($building->id, $category, $roomTypes, $buildingRawRates, $types);

        $requiredUnit = match ($category) {
            'local_kipk' => 'year',
            'summer_course' => 'day',
            default => null,
        };
        $eligibleRates = $requiredUnit ? $buildingRates->where('unit', $requiredUnit) : $buildingRates;
        $missing = $roomTypes->diff($eligibleRates->pluck('type'))->map(fn ($type) => $types[$type])->values();
        $rateLabel = match ($requiredUnit) {
            'year' => 'Tarif tahunan',
            'day' => 'Tarif harian',
            default => 'Tarif',
        };
        if ($roomTypes->isEmpty()) {
            $issue = 'Belum ada kamar dengan tipe aktif.';
        } elseif ($category === 'summer_course') {
            $issue = $eligibleRates->isEmpty()
                ? 'Tarif harian belum tersedia untuk kamar aktif di gedung ini.'
                : null;
        } else {
            $issue = $missing->isNotEmpty()
                ? $rateLabel.' belum tersedia untuk '.$missing->implode(', ').'.'
                : null;
        }

        return [
            'id' => (string) $building->id,
            'name' => (string) $building->nama_gedung,
            'rates' => array_values($buildingRates->all()),
            'issue' => $issue,
        ];
    }

    /**
     * Resolve effective rates for one building & category, preferring category-specific overrides
     * over 'default' rates, inheriting building-level 'umum' daily rates onto physical room types,
     * and auto-deriving 6-month ('semester') rates as half of yearly rates (or 6x monthly for ASN).
     *
     * @param  Collection<int, string>  $roomTypes
     * @param  Collection<int, ResidenceRate>  $rawBuildingRates
     * @param  Collection<string, string>  $typeNames
     * @return Collection<int, array<string, mixed>>
     */
    private function resolveBuildingRatesForCategory(
        string $buildingId,
        string $category,
        Collection $roomTypes,
        Collection $rawBuildingRates,
        Collection $typeNames,
    ): Collection {
        $resolved = collect();
        $umumDaySpecific = $rawBuildingRates->first(fn (ResidenceRate $r): bool => $r->tipe_kamar === 'umum' && $r->unit === 'day' && $r->category === $category);
        $umumDayDefault = $rawBuildingRates->first(fn (ResidenceRate $r): bool => $r->tipe_kamar === 'umum' && $r->unit === 'day' && $r->category === ResidenceRate::DEFAULT_CATEGORY);
        $umumDay = $umumDaySpecific ?? $umumDayDefault;

        foreach ($roomTypes as $type) {
            $typeRates = $rawBuildingRates->where('tipe_kamar', $type);
            $byUnit = [];

            foreach (self::RATE_UNITS as $unit) {
                /** @var ResidenceRate|null $specific */
                $specific = $typeRates->first(fn (ResidenceRate $r): bool => $r->unit === $unit && $r->category === $category);
                /** @var ResidenceRate|null $default */
                $default = $typeRates->first(fn (ResidenceRate $r): bool => $r->unit === $unit && $r->category === ResidenceRate::DEFAULT_CATEGORY);
                $chosen = $specific ?? $default;
                if (! $chosen) {
                    continue;
                }

                $amount = $specific === null && ! in_array($category, ['non_student', 'summer_course'], true) && $unit === 'day' && (float) ($chosen->student_amount ?? 0) > 0
                    ? (float) $chosen->student_amount
                    : (float) $chosen->amount;
                $roomAmount = $chosen->room_amount !== null ? (float) $chosen->room_amount : null;

                if ($amount <= 0 && ($roomAmount === null || $roomAmount <= 0)) {
                    continue;
                }

                $byUnit[$unit] = [
                    'gedung_id' => $buildingId,
                    'type' => $type,
                    'type_name' => $typeNames[$type] ?? $type,
                    'unit' => $unit,
                    'amount' => $amount,
                    'room_amount' => $roomAmount,
                ];
            }

            if (! isset($byUnit['day']) && $umumDay !== null && $category !== 'local_kipk') {
                $umumAmount = $umumDaySpecific === null && ! in_array($category, ['non_student', 'summer_course'], true) && (float) ($umumDay->student_amount ?? 0) > 0
                    ? (float) $umumDay->student_amount
                    : (float) $umumDay->amount;
                $umumRoomAmount = $umumDay->room_amount !== null ? (float) $umumDay->room_amount : null;

                if ($umumAmount > 0 || ($umumRoomAmount !== null && $umumRoomAmount > 0)) {
                    $byUnit['day'] = [
                        'gedung_id' => $buildingId,
                        'type' => $type,
                        'type_name' => $typeNames[$type] ?? $type,
                        'unit' => 'day',
                        'amount' => $umumAmount,
                        'room_amount' => $umumRoomAmount,
                    ];
                }
            }

            if ($category === 'asn' && isset($byUnit['month'])) {
                $monthAmount = (float) $byUnit['month']['amount'];
                if (! isset($byUnit['semester']) && $monthAmount > 0) {
                    $byUnit['semester'] = [
                        'gedung_id' => $buildingId,
                        'type' => $type,
                        'type_name' => $typeNames[$type] ?? $type,
                        'unit' => 'semester',
                        'amount' => round($monthAmount * 6),
                        'room_amount' => null,
                    ];
                }
                if (! isset($byUnit['year']) && $monthAmount > 0) {
                    $byUnit['year'] = [
                        'gedung_id' => $buildingId,
                        'type' => $type,
                        'type_name' => $typeNames[$type] ?? $type,
                        'unit' => 'year',
                        'amount' => round($monthAmount * 12),
                        'room_amount' => null,
                    ];
                }
            }

            if (! isset($byUnit['semester']) && isset($byUnit['year']) && ! in_array($category, ['local_kipk', 'summer_course'], true)) {
                $yearRate = $byUnit['year'];
                $byUnit['semester'] = [
                    'gedung_id' => $buildingId,
                    'type' => $type,
                    'type_name' => $typeNames[$type] ?? $type,
                    'unit' => 'semester',
                    'amount' => round((float) $yearRate['amount'] / 2),
                    'room_amount' => $yearRate['room_amount'] !== null && (float) $yearRate['room_amount'] > 0
                        ? round((float) $yearRate['room_amount'] / 2)
                        : null,
                ];
            }

            foreach (self::RATE_UNITS as $unit) {
                if (isset($byUnit[$unit])) {
                    $resolved->push($byUnit[$unit]);
                }
            }

            $customUnits = $typeRates
                ->pluck('unit')
                ->unique()
                ->reject(fn (string $unit): bool => in_array($unit, self::RATE_UNITS, true))
                ->values();

            foreach ($customUnits as $customUnit) {
                /** @var ResidenceRate|null $specific */
                $specific = $typeRates->first(fn (ResidenceRate $r): bool => $r->unit === $customUnit && $r->category === $category);
                /** @var ResidenceRate|null $default */
                $default = $typeRates->first(fn (ResidenceRate $r): bool => $r->unit === $customUnit && $r->category === ResidenceRate::DEFAULT_CATEGORY);
                $chosen = $specific ?? $default;
                if (! $chosen) {
                    continue;
                }
                $amount = (float) $chosen->amount;
                $roomAmount = $chosen->room_amount !== null ? (float) $chosen->room_amount : null;
                if ($amount <= 0 && ($roomAmount === null || $roomAmount <= 0)) {
                    continue;
                }
                $resolved->push([
                    'gedung_id' => $buildingId,
                    'type' => $type,
                    'type_name' => $typeNames[$type] ?? $type,
                    'unit' => $customUnit,
                    'unit_label' => $chosen->unit_label,
                    'duration_days' => $chosen->duration_days !== null ? (int) $chosen->duration_days : null,
                    'amount' => $amount,
                    'room_amount' => $roomAmount,
                ]);
            }
        }

        return $resolved->values();
    }

    /**
     * @param  list<string>  $buildingIds
     * @return list<array<string, mixed>>
     */
    public function snapshotRates(string $category, array $buildingIds): array
    {
        $catalog = $this->masterCatalog($category)->keyBy('id');
        $rates = [];
        foreach ($buildingIds as $id) {
            $building = $catalog->get($id);
            if (! $building || $building['issue']) {
                throw ValidationException::withMessages(['settings.building_ids' => $building
                    ? $building['name'].': '.$building['issue'].' Lengkapi Master Gedung.'
                    : 'Gedung tidak menerima kategori pendaftaran ini.']);
            }
            foreach ($building['rates'] as $rate) {
                unset($rate['type_name']);
                $rates[] = $rate;
            }
        }

        return $rates;
    }

    /**
     * Refresh rate snapshots on currently published policies whenever admin updates master pricing.
     */
    public function syncPublishedPolicyRates(?string $category = null, ?string $actorId = null): int
    {
        $categories = $category !== null && $category !== ResidenceRate::DEFAULT_CATEGORY
            ? [$category]
            : self::CATEGORIES;
        $updated = 0;

        foreach ($categories as $cat) {
            $latest = ResidencePolicy::where('category', $cat)
                ->whereNotNull('published_at')
                ->latest('version')
                ->first();
            if (! $latest) {
                continue;
            }
            $buildingIds = $latest->settings['building_ids'];
            if ($buildingIds === []) {
                continue;
            }

            $catalog = $this->masterCatalog($cat)->keyBy('id');
            $newRates = [];
            foreach ($buildingIds as $buildingId) {
                $entry = $catalog->get($buildingId);
                if (! $entry) {
                    continue;
                }
                foreach ($entry['rates'] as $rate) {
                    unset($rate['type_name']);
                    $newRates[] = $rate;
                }
            }

            if ($newRates === []) {
                continue;
            }

            $settings = [...$latest->settings, 'rates' => $newRates];
            $hasRegistrations = ResidenceRegistration::where('residence_policy_id', $latest->id)->exists();
            if ($hasRegistrations) {
                ResidencePolicy::create([
                    'category' => $cat,
                    'version' => (int) $latest->version + 1,
                    'settings' => $settings,
                    'published_at' => now(),
                    'created_by' => $actorId ?? $latest->created_by,
                ]);
            } else {
                $latest->update(['settings' => $settings]);
            }
            $updated++;
        }

        return $updated;
    }

    public function category(MahasiswaProfil $student, string $kind = 'regular'): string
    {
        if (in_array($kind, ['summer_course', 'non_student'], true)) {
            return $kind;
        }
        if ($student->user->client_profile_category === ClientProfileCategory::Asn) {
            return 'asn';
        }
        if (! app(ResidenceLifecycle::class)->isLocal($student)) {
            return 'international';
        }

        return app(ResidenceLifecycle::class)->isKipk($student) ? 'local_kipk' : 'local_non_kipk';
    }

    public function parseDeadline(?string $raw): ?Carbon
    {
        if (! is_string($raw) || trim($raw) === '') {
            return null;
        }

        return Carbon::parse($raw, config('residence.timezone', 'Asia/Jakarta'))
            ->timezone(config('app.timezone', 'UTC'));
    }

    public function registrationDeadline(ResidencePolicy $policy): ?Carbon
    {
        if (self::isAlwaysOpenPolicy($policy, $policy->category)) {
            return null;
        }

        $raw = $policy->settings['registration_deadline'] ?? null;

        return is_string($raw) ? $this->parseDeadline($raw) : null;
    }

    /**
     * Ensure an always-open category ('international', 'summer_course', 'non_student', 'asn') has a published,
     * deadline-free open policy whenever at least one ready building exists in the master catalog.
     */
    public function ensureAlwaysOpenPolicy(string $category): ?ResidencePolicy
    {
        if (! self::isAlwaysOpenCategory($category)) {
            return null;
        }

        $latest = ResidencePolicy::where('category', $category)
            ->whereNotNull('published_at')
            ->latest('version')
            ->first();

        if ($latest !== null && ($latest->settings['open'] ?? false) && ! empty($latest->settings['building_ids']) && ! empty($latest->settings['rates'])) {
            return $latest;
        }

        $ready = $this->masterCatalog($category)->whereNull('issue')->values();
        if ($ready->isEmpty()) {
            return $latest;
        }

        $buildingIds = $ready->pluck('id')->all();
        $rates = [];
        foreach ($ready as $building) {
            foreach ($building['rates'] as $rate) {
                unset($rate['type_name']);
                $rates[] = $rate;
            }
        }

        $existingDocs = is_array($latest?->settings['documents'] ?? null)
            ? array_values(array_filter($latest->settings['documents'], fn (mixed $doc): bool => $doc !== 'perjanjian'))
            : [];

        $settings = [
            'open' => true,
            'always_open' => true,
            'documents' => self::isDocumentExemptCategory($category)
                ? []
                : $existingDocs,
            'agreement_clauses' => self::agreementClausesFor($latest, $category),
            'building_ids' => $buildingIds,
            'rates' => $rates,
            'month_days' => (int) ($latest?->settings['month_days'] ?? 30),
            'day_basis' => (string) ($latest?->settings['day_basis'] ?? 'nights'),
            'monthly_allowed' => (bool) ($latest?->settings['monthly_allowed'] ?? ($category !== 'summer_course')),
            'registration_deadline' => null,
            'whatsapp_group_url' => is_string($latest?->settings['whatsapp_group_url'] ?? null) && trim($latest->settings['whatsapp_group_url']) !== ''
                ? trim($latest->settings['whatsapp_group_url'])
                : null,
        ];

        $version = (int) ResidencePolicy::where('category', $category)->max('version') + 1;

        return ResidencePolicy::create([
            'category' => $category,
            'version' => $version,
            'settings' => $settings,
            'published_at' => now(),
            'created_by' => $latest?->created_by,
        ]);
    }

    public function current(string $category): ResidencePolicy
    {
        $policy = ResidencePolicy::where('category', $category)->whereNotNull('published_at')->latest('version')->first();
        if (self::isAlwaysOpenCategory($category) && (! $policy || ! ($policy->settings['open'] ?? false))) {
            $policy = $this->ensureAlwaysOpenPolicy($category);
        }
        if (! $policy || ! ($policy->settings['open'] ?? false)) {
            throw ValidationException::withMessages(['policy' => 'Pendaftaran kategori ini belum dibuka. Pengelola perlu menerbitkan konfigurasi tarif, dokumen, dan gedung yang lengkap.']);
        }
        $deadline = $this->registrationDeadline($policy);
        if ($deadline?->isPast()) {
            throw ValidationException::withMessages(['policy' => 'Batas waktu pendaftaran jalur ini telah berakhir.']);
        }

        return $policy;
    }

    public function assertProfile(MahasiswaProfil $student): void
    {
        $isAsn = $student->user->client_profile_category === ClientProfileCategory::Asn;
        if ($isAsn) {
            if (! in_array($student->user->gender, ['laki_laki', 'perempuan'], true)) {
                throw ValidationException::withMessages(['profile' => 'Lengkapi jenis kelamin sebelum mendaftar hunian ASN.']);
            }

            return;
        }

        if ($student->is_external_campus) {
            if (! in_array($student->user->gender, ['laki_laki', 'perempuan'], true)
                || ! filled($student->external_campus_name)
                || ! filled($student->external_program_name)
                || ! $student->angkatan) {
                throw ValidationException::withMessages(['profile' => 'Lengkapi jenis kelamin, nama kampus asal, program studi, dan angkatan sebelum mendaftar.']);
            }

            return;
        }

        if (! in_array($student->user->gender, ['laki_laki', 'perempuan'], true) || ! $student->prodi_id || ! $student->angkatan) {
            throw ValidationException::withMessages(['profile' => 'Lengkapi jenis kelamin, program studi, dan angkatan sebelum mendaftar.']);
        }
    }

    public function validateRoom(ResidencePolicy $policy, Kamar $room, MahasiswaProfil $student, ?Periode $targetPeriod = null): void
    {
        $building = $room->lantai->gedung;
        if (! RoomEligibility::allowsRoomTypeForCategory($policy->category, $room->tipe_kamar)) {
            throw ValidationException::withMessages(['kamar_id' => 'Tipe kamar Umum tidak tersedia untuk pendaftaran mahasiswa.']);
        }
        if (! in_array($room->lantai->gedung_id, $policy->settings['building_ids'], true)
            || ! in_array(RoomEligibility::buildingGender($building), ['campur', $student->user->gender], true)
            || ! RoomEligibility::allowsRoomGender($building, $room->tipe_kamar, $student->user->gender)
            || ! RoomEligibility::allowsCanonicalBuilding($policy->category, $building, $student->user->gender)) {
            throw ValidationException::withMessages(['kamar_id' => 'Gedung atau tipe kamar tidak sesuai kebijakan kategori dan jenis kelamin.']);
        }
        $lifecycle = app(ResidenceLifecycle::class);
        $period = $targetPeriod ?? app(AcademicPeriodService::class)->registrationTargetPeriod();
        $isFreshmanUndergraduate = ($lifecycle->isMaba($student, $period) || $lifecycle->isBinaanForPeriod($student, $period))
            && ! in_array($student->prodi?->jenjang, ['S2', 'S3'], true);
        if (RoomEligibility::isStudentCategory($policy->category)
            && RoomEligibility::isNakesBuilding($building)
            && $isFreshmanUndergraduate) {
            throw ValidationException::withMessages(['kamar_id' => 'Rusun Nakes hanya diperuntukkan bagi mahasiswa semester 3 ke atas (bukan mahasiswa baru).']);
        }
        if ($policy->category === 'local_non_kipk'
            && is_array($building->allowed_categories)
            && ! in_array('local_non_kipk', $building->allowed_categories, true)
            && in_array('student', $building->allowed_categories, true)
            && $lifecycle->isBinaanForPeriod($student, $period)) {
            throw ValidationException::withMessages(['kamar_id' => 'Gedung ini hanya tersedia untuk mahasiswa non-Maba (S1 senior) atau penyewa umum.']);
        }
    }

    /** @return array<string, mixed> */
    public function rate(ResidenceRegistration $registration, Kamar $room): array
    {
        $unit = $registration->rate_unit === 'period' ? 'year' : $registration->rate_unit;
        $policyRates = collect($registration->policy->settings['rates']);
        $rate = $policyRates->first(fn (array $rate): bool => $rate['gedung_id'] === $room->lantai->gedung_id && $rate['type'] === $room->tipe_kamar && $rate['unit'] === $unit);

        if (! $rate && $unit === 'semester') {
            $yearRate = $policyRates->first(fn (array $rate): bool => $rate['gedung_id'] === $room->lantai->gedung_id && $rate['type'] === $room->tipe_kamar && $rate['unit'] === 'year');
            if ($yearRate) {
                $rate = [
                    ...$yearRate,
                    'unit' => 'semester',
                    'amount' => round((float) $yearRate['amount'] / 2),
                    'room_amount' => ! empty($yearRate['room_amount']) && (float) $yearRate['room_amount'] > 0
                        ? round((float) $yearRate['room_amount'] / 2)
                        : null,
                ];
            }
        }

        if (! $rate && $unit === 'day') {
            $rate = $policyRates->first(fn (array $rate): bool => $rate['gedung_id'] === $room->lantai->gedung_id && $rate['type'] === 'umum' && $rate['unit'] === 'day');
            if (! $rate) {
                $cat = $registration->policy->category;
                $umumDb = ResidenceRate::where('gedung_id', $room->lantai->gedung_id)
                    ->where('tipe_kamar', 'umum')
                    ->where('unit', 'day')
                    ->where('category', $cat)
                    ->first()
                    ?? ResidenceRate::where('gedung_id', $room->lantai->gedung_id)
                        ->where('tipe_kamar', 'umum')
                        ->where('unit', 'day')
                        ->where('category', ResidenceRate::DEFAULT_CATEGORY)
                        ->first();
                if ($umumDb) {
                    $effectiveAmount = ! in_array($cat, ['non_student', 'summer_course'], true) && (float) ($umumDb->student_amount ?? 0) > 0
                        ? (float) $umumDb->student_amount
                        : (float) $umumDb->amount;
                    if ($effectiveAmount > 0) {
                        $rate = [
                            'gedung_id' => $room->lantai->gedung_id,
                            'type' => $room->tipe_kamar,
                            'unit' => 'day',
                            'amount' => $effectiveAmount,
                            'room_amount' => $umumDb->room_amount !== null ? (float) $umumDb->room_amount : null,
                        ];
                    }
                }
            }
        }

        if (! $rate) {
            throw ValidationException::withMessages(['kamar_id' => 'Tarif kamar belum tersedia pada versi kebijakan pendaftaran ini.']);
        }
        if (((float) $rate['amount']) <= 0 && ((float) ($rate['room_amount'] ?? 0)) > 0) {
            $rate['amount'] = (float) $rate['room_amount'] / max(1, (int) $room->kapasitas);
        }

        return $rate;
    }

    /** @return Collection<int, Kamar> */
    public function catalog(ResidencePolicy $policy, MahasiswaProfil $student, ?Periode $targetPeriod = null): Collection
    {
        $period = $targetPeriod ?? app(AcademicPeriodService::class)->registrationTargetPeriod();
        $canContinue = app(ResidenceLifecycle::class)->canContinueToNewPeriod($student, $period);
        $currentRoomId = $canContinue
            ? $student->penempatanKamar()->where('status', 'aktif')->latest('tanggal_mulai')->value('kamar_id')
            : null;
        $reservations = app(RoomReservations::class);

        $fallbackRateFacilities = ResidenceRate::query()
            ->whereIn('gedung_id', $policy->settings['building_ids'])
            ->whereNotNull('facilities')
            ->where('facilities', '!=', '')
            ->get(['gedung_id', 'tipe_kamar', 'facilities'])
            ->mapWithKeys(fn (ResidenceRate $rate): array => [
                $rate->gedung_id.'|'.strtolower(trim((string) $rate->tipe_kamar)) => trim((string) $rate->facilities),
            ]);

        $rooms = Kamar::with('lantai.gedung')
            ->whereNotIn('status', Kamar::UNAVAILABLE_STATUSES)
            ->where(function ($query) use ($policy, $currentRoomId): void {
                $query->whereHas('lantai', fn ($q) => $q->whereIn('gedung_id', $policy->settings['building_ids'])->where('booking_open', true));
                if ($currentRoomId !== null) {
                    $query->orWhere(function ($own) use ($policy, $currentRoomId): void {
                        $own->whereKey($currentRoomId)
                            ->whereHas('lantai', fn ($q) => $q->whereIn('gedung_id', $policy->settings['building_ids']));
                    });
                }
            })
            ->get()
            ->filter(function (Kamar $room) use ($student, $policy, $period, $currentRoomId, $fallbackRateFacilities, $reservations): bool {
                $building = $room->lantai->gedung;
                if (! RoomEligibility::allowsRoomTypeForCategory($policy->category, $room->tipe_kamar)
                    || ! in_array(RoomEligibility::buildingGender($building), ['campur', $student->user->gender], true)
                    || ! RoomEligibility::allowsRoomGender($building, $room->tipe_kamar, $student->user->gender)
                    || ! RoomEligibility::allowsCanonicalBuilding($policy->category, $building, $student->user->gender)
                    || ! RoomEligibility::allowsType($building, $room->tipe_kamar, $room->kapasitas)) {
                    return false;
                }
                $lifecycle = app(ResidenceLifecycle::class);
                $isFreshmanUndergraduate = ($lifecycle->isMaba($student, $period) || $lifecycle->isBinaanForPeriod($student, $period))
                    && ! in_array($student->prodi?->jenjang, ['S2', 'S3'], true);
                if (RoomEligibility::isStudentCategory($policy->category)
                    && RoomEligibility::isNakesBuilding($building)
                    && $isFreshmanUndergraduate) {
                    return false;
                }
                if ($policy->category === 'local_non_kipk'
                    && is_array($building->allowed_categories)
                    && ! in_array('local_non_kipk', $building->allowed_categories, true)
                    && in_array('student', $building->allowed_categories, true)
                    && $lifecycle->isBinaanForPeriod($student, $period)) {
                    return false;
                }
                $occupied = $reservations->occupiedCountForPeriod(
                    $room,
                    $period,
                    ($currentRoomId !== null && $room->id === $currentRoomId) ? $student->id : null,
                );
                $held = $reservations->count(
                    $room,
                    null,
                    null,
                    null,
                    $period?->isUpcomingOpen() ? $period->id : null,
                );
                $available = max(0, $room->kapasitas - $occupied - $held);
                $facilities = RoomEligibility::roomFacilities($building, $room->tipe_kamar, $room);
                if ($facilities === '' && $room->fasilitas === null) {
                    $facilities = (string) ($fallbackRateFacilities->get($building->id.'|'.strtolower(trim((string) $room->tipe_kamar))) ?? '');
                }
                $room->setAttribute('available_places', $available);
                $room->setAttribute('capacity_unit', RoomEligibility::roomCapacityUnit($building, $room->tipe_kamar));
                $room->setAttribute('room_gender', RoomEligibility::roomGender($building, $room->tipe_kamar));
                $room->setAttribute('facilities', $facilities);

                return $available > 0 && collect($policy->settings['rates'])->contains(fn ($rate) => $rate['gedung_id'] === $room->lantai->gedung_id && $rate['type'] === $room->tipe_kamar);
            });

        return $rooms->groupBy(fn (Kamar $room): string => $room->lantai->gedung_id.'|'.$room->tipe_kamar)->flatMap(function ($buildingRooms) use ($currentRoomId) {
            $first = $buildingRooms->sortBy(fn (Kamar $room): array => [$room->lantai->booking_priority, $room->lantai->nomor_lantai, $room->lantai_id])->first();
            $floorRooms = $buildingRooms->where('lantai_id', $first->lantai_id);
            if ($currentRoomId !== null && ! $floorRooms->contains('id', $currentRoomId)) {
                $ownRoom = $buildingRooms->firstWhere('id', $currentRoomId);
                if ($ownRoom !== null) {
                    return $floorRooms->prepend($ownRoom);
                }
            }

            return $floorRooms;
        })->values();
    }
}
