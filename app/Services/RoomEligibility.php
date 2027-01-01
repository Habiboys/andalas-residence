<?php

namespace App\Services;

use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\ResidenceRegistration;
use App\Models\RoomType;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\ValidationException;

class RoomEligibility
{
    /** @var array<int, string> */
    public const STUDENT_EXCLUDED_ROOM_TYPES = ['umum', 'umum_vip'];

    public static function isStudentCategory(string $category): bool
    {
        return in_array(strtolower(trim($category)), [
            'local_kipk',
            'local_non_kipk',
            'international',
            'international_student',
            'international_free_facility',
            'student',
        ], true);
    }

    public static function isNakesBuilding(Gedung $building): bool
    {
        return strtoupper(trim($building->kode_gedung)) === 'NAKES'
            || stripos($building->nama_gedung, 'nakes') !== false;
    }

    public static function allowsRoomTypeForCategory(string $category, string $roomType): bool
    {
        $normalizedType = strtolower(trim($roomType));
        if (self::isStudentCategory($category) && in_array($normalizedType, self::STUDENT_EXCLUDED_ROOM_TYPES, true)) {
            return false;
        }

        return true;
    }

    /** @return 'campur'|'laki_laki'|'perempuan' */
    public static function buildingGender(Gedung $building): string
    {
        return match (strtoupper(trim($building->kode_gedung))) {
            'A', 'B', 'C', 'D', 'E' => 'perempuan',
            'F', 'G', 'H' => 'laki_laki',
            'NAKES', 'ASN' => 'campur',
            default => $building->gender_peruntukan ?? 'campur',
        };
    }

    /** @return 'campur'|'laki_laki'|'perempuan' */
    public static function roomGender(Gedung $building, string $roomType): string
    {
        $code = strtoupper(trim($building->kode_gedung));
        $normalizedType = strtolower(trim($roomType));

        if ($code === 'NAKES') {
            return match ($normalizedType) {
                'premium', 'medium' => 'perempuan',
                'umum', 'umum_vip' => 'campur',
                default => self::buildingGender($building),
            };
        }

        if (is_array($building->room_types)) {
            $definition = collect($building->room_types)->firstWhere('type', $normalizedType);
            if (is_array($definition) && in_array($definition['gender'] ?? null, ['campur', 'laki_laki', 'perempuan'], true)) {
                return (string) $definition['gender'];
            }
        }

        return self::buildingGender($building);
    }

    public static function allowsRoomGender(Gedung $building, string $roomType, ?string $gender): bool
    {
        $allowed = self::roomGender($building, $roomType);

        return $allowed === 'campur' || $allowed === $gender;
    }

    /** @return 'keluarga'|'orang' */
    public static function roomCapacityUnit(Gedung $building, string $roomType): string
    {
        $code = strtoupper(trim($building->kode_gedung));
        $normalizedType = strtolower(trim($roomType));

        if ($code === 'ASN' || ($code === 'NAKES' && in_array($normalizedType, ['umum', 'umum_vip'], true))) {
            return 'keluarga';
        }

        if (is_array($building->room_types)) {
            $definition = collect($building->room_types)->firstWhere('type', $normalizedType);
            if (is_array($definition) && in_array($definition['capacity_unit'] ?? null, ['keluarga', 'orang'], true)) {
                return (string) $definition['capacity_unit'];
            }
        }

        return 'orang';
    }

    public static function roomFacilities(Gedung $building, string $roomType, ?Kamar $room = null): string
    {
        if ($room !== null && $room->fasilitas !== null) {
            return trim((string) $room->fasilitas);
        }

        $normalizedType = strtolower(trim($roomType));
        if (! is_array($building->room_types)) {
            return '';
        }

        $definition = collect($building->room_types)->first(
            fn (mixed $item): bool => is_array($item)
                && strtolower(trim((string) ($item['type'] ?? ''))) === $normalizedType,
        );

        return is_array($definition) ? trim((string) ($definition['facilities'] ?? '')) : '';
    }

    public static function allowsCanonicalBuilding(string $category, Gedung $building, ?string $gender = null): bool
    {
        $code = strtoupper(trim($building->kode_gedung));
        $explicitCategories = is_array($building->allowed_categories) ? $building->allowed_categories : null;
        $genderMatches = $gender === null || in_array(self::buildingGender($building), ['campur', $gender], true);

        if ($category === 'asn') {
            if ($code === 'ASN') {
                return true;
            }

            return $explicitCategories !== null && in_array('asn', $explicitCategories, true) && $genderMatches;
        }

        if ($code === 'ASN') {
            return $explicitCategories !== null && (
                in_array($category, $explicitCategories, true)
                || ($category === 'international' && in_array('international_student', $explicitCategories, true))
            ) && $genderMatches;
        }

        if (! in_array($code, ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], true)) {
            return true;
        }

        if ($category === 'local_kipk') {
            if ($explicitCategories !== null && in_array('local_kipk', $explicitCategories, true)) {
                return $genderMatches;
            }

            return match ($gender) {
                'perempuan' => in_array($code, ['A', 'D'], true),
                'laki_laki' => $code === 'G',
                default => in_array($code, ['A', 'D', 'G'], true),
            };
        }

        if (in_array($category, ['international', 'international_student'], true)) {
            if ($explicitCategories !== null && (in_array('international', $explicitCategories, true) || in_array('international_student', $explicitCategories, true))) {
                return $genderMatches;
            }

            return match ($gender) {
                'perempuan' => $code === 'B',
                'laki_laki' => in_array($code, ['F', 'H'], true),
                default => in_array($code, ['B', 'F', 'H'], true),
            };
        }

        return true;
    }

    public static function allows(Gedung $building, User $user): bool
    {
        $category = $user->client_profile_category?->value;
        if ($user->mahasiswaProfil && app(ResidenceLifecycle::class)->isLocal($user->mahasiswaProfil)) {
            $category = app(ResidenceLifecycle::class)->isKipk($user->mahasiswaProfil) ? 'local_kipk' : 'local_non_kipk';
            if (! app(ResidenceLifecycle::class)->isBinaan($user->mahasiswaProfil) && $category !== 'local_kipk') {
                $category = 'student';
            }
        }
        if ($user->mahasiswaProfil?->residenceRegistrations()->where('stay_kind', 'summer_course')->whereNull('ended_at')->where('status', 'accepted')->exists()) {
            $category = 'summer_course';
        }

        if ($user->mahasiswaProfil
            && self::isStudentCategory((string) $category)
            && self::isNakesBuilding($building)
            && ! in_array($user->mahasiswaProfil->prodi?->jenjang, ['S2', 'S3'], true)) {
            $lifecycle = app(ResidenceLifecycle::class);
            if ($lifecycle->isMaba($user->mahasiswaProfil) || $lifecycle->isBinaan($user->mahasiswaProfil)) {
                return false;
            }
        }

        return in_array(self::buildingGender($building), ['campur', $user->gender], true)
            && self::allowsCanonicalBuilding((string) $category, $building, $user->gender)
            && ($building->allowed_categories === null || in_array($category, $building->allowed_categories, true));
    }

    public static function allowsType(Gedung $building, string $type, ?int $capacity = null): bool
    {
        if (! RoomType::where('code', $type)->where('active', true)->exists()) {
            return false;
        }
        if ($building->room_types === null) {
            return true;
        }
        $definition = collect($building->room_types)->firstWhere('type', $type);

        return ($definition['enabled'] ?? false)
            && ($capacity === null || $definition['max_capacity'] === null || $capacity <= $definition['max_capacity']);
    }

    /** @return Builder<Kamar> */
    public static function available(): Builder
    {
        return Kamar::whereIn('status', ['kosong', 'terisi_sebagian'])
            ->whereIn('tipe_kamar', RoomType::where('active', true)->select('code'))
            ->whereRaw('(select count(*) from penempatan_kamar where penempatan_kamar.kamar_id = kamar.id and penempatan_kamar.status = ?) < kamar.kapasitas', ['aktif'])
            ->with('lantai.gedung');
    }

    public static function validate(Kamar $room, User $user, string $field = 'kamar_id', ?string $registrationId = null): void
    {
        $registration = $registrationId ? ResidenceRegistration::with('periode')->find($registrationId) : null;
        if ($registration?->workflow_version === 2) {
            app(ResidencePolicyService::class)->validateRoom($registration->policy, $room, $registration->studentProfile, $registration->periode);
        } elseif (! $room->lantai?->gedung || ! self::allows($room->lantai->gedung, $user)) {
            throw ValidationException::withMessages([$field => 'Gedung tidak menerima kategori atau jenis kelamin penghuni Anda.']);
        }

        if (! self::allowsRoomGender($room->lantai->gedung, $room->tipe_kamar, $user->gender)) {
            throw ValidationException::withMessages([$field => 'Tipe kamar pada gedung ini tidak sesuai dengan jenis kelamin penghuni.']);
        }

        if (! self::allowsType($room->lantai->gedung, $room->tipe_kamar, $room->kapasitas)) {
            throw ValidationException::withMessages([$field => 'Tipe atau kapasitas kamar tidak sesuai master tipe gedung.']);
        }

        $targetPeriod = $registration?->periode;
        $ownStudentId = $registration !== null ? $registration->student_profile_id : $user->mahasiswaProfil?->id;
        $reservations = app(RoomReservations::class);
        $otherOccupants = $reservations->occupiedCountForPeriod(
            $room,
            $targetPeriod,
            ($registration !== null && $ownStudentId !== null) ? $ownStudentId : null,
        );
        $heldCount = $reservations->count(
            $room,
            $registrationId,
            null,
            null,
            $targetPeriod?->isUpcomingOpen() ? $targetPeriod->id : null,
        );
        if ($room->isUnavailable() || $otherOccupants + $heldCount >= $room->kapasitas) {
            throw ValidationException::withMessages([$field => 'Kamar tidak tersedia atau sudah penuh. Pilih kamar lain.']);
        }
        if ($registration?->workflow_version !== 2) {
            app(FloorRoomAvailability::class)->validate($room, $user, $field, $registrationId);
        }
    }
}
