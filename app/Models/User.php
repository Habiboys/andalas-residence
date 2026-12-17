<?php

namespace App\Models;

use App\Enums\ClientProfileCategory;
use App\Services\EmailVerificationCodeService;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Spatie\Permission\Traits\HasRoles;

/**
 * @property string $id
 * @property string|null $sso_id
 * @property string $nim_nip
 * @property string $nama
 * @property string $email
 * @property Carbon|null $email_verified_at
 * @property string $password
 * @property string|null $no_hp
 * @property string|null $gender
 * @property string|null $inactive_reason
 * @property string $status
 * @property ClientProfileCategory|null $client_profile_category
 * @property string|null $foto_profil
 * @property-read MahasiswaProfil|null $mahasiswaProfil
 */
#[Fillable(['nim_nip', 'nama', 'email', 'password', 'no_hp', 'gender', 'status', 'client_profile_category', 'foto_profil', 'inactive_reason'])]
#[Hidden(['password', 'two_factor_secret', 'two_factor_recovery_codes', 'remember_token'])]
class User extends Authenticatable implements MustVerifyEmail
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, HasRoles, Notifiable;

    use HasUuids;

    public const PENDING_NIM_PREFIX = 'PENDING-';

    protected $keyType = 'string';

    public $incrementing = false;

    public function sendEmailVerificationNotification(): void
    {
        app(EmailVerificationCodeService::class)->issueAndSend($this, enforceCooldown: true);
    }

    public function hasPendingNim(): bool
    {
        return str_starts_with((string) $this->nim_nip, self::PENDING_NIM_PREFIX);
    }

    public function getNameAttribute(): string
    {
        return $this->nama;
    }

    public function setNameAttribute(string $value): void
    {
        $this->attributes['nama'] = $value;
    }

    /** @return HasOne<MahasiswaProfil, $this> */
    public function mahasiswaProfil(): HasOne
    {
        return $this->hasOne(MahasiswaProfil::class);
    }

    public function canCreateAttendanceSession(): bool
    {
        return $this->hasPermissionTo('attendance.session.manage');
    }

    /** @return HasMany<FasilitatorWilayah, $this> */
    public function fasilitatorWilayah(): HasMany
    {
        return $this->hasMany(FasilitatorWilayah::class);
    }

    /** @return HasMany<ParentStudentLink, $this> */
    public function parentStudentLinks(): HasMany
    {
        return $this->hasMany(ParentStudentLink::class, 'parent_user_id');
    }

    /** @return HasMany<ResidenceRegistration, $this> */
    public function reviewedResidenceRegistrations(): HasMany
    {
        return $this->hasMany(ResidenceRegistration::class, 'reviewed_by');
    }

    /** @return HasMany<ResidenceRegistrationStatusHistory, $this> */
    public function residenceRegistrationStatusChanges(): HasMany
    {
        return $this->hasMany(ResidenceRegistrationStatusHistory::class, 'changed_by');
    }

    public function primaryRole(): ?string
    {
        return $this->getRoleNames()->first();
    }

    /**
     * Route mail notifications to both the account email and personal email (when set and distinct),
     * skipping synthetic placeholder emails so SSO and imported accounts reliably receive emails.
     *
     * @return string|list<string>
     */
    public function routeNotificationForMail(): string|array
    {
        $candidates = [];
        $primary = strtolower(trim((string) $this->email));
        if ($primary !== '' && filter_var($primary, FILTER_VALIDATE_EMAIL)
            && ! str_ends_with($primary, '@import.invalid')
            && ! str_ends_with($primary, '@guest.invalid')) {
            $candidates[] = $primary;
        }

        $profile = $this->mahasiswaProfil;
        $personal = $profile !== null ? strtolower(trim((string) ($profile->email_pribadi ?? ''))) : '';
        if ($personal !== '' && filter_var($personal, FILTER_VALIDATE_EMAIL)
            && ! in_array($personal, $candidates, true)) {
            $candidates[] = $personal;
        }

        if ($candidates === []) {
            return $this->email;
        }

        return count($candidates) === 1 ? $candidates[0] : $candidates;
    }

    protected function casts(): array
    {
        return [
            'client_profile_category' => ClientProfileCategory::class,
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'two_factor_confirmed_at' => 'datetime',
        ];
    }
}
