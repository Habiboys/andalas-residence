<?php

namespace App\Auth;

use Illuminate\Auth\EloquentUserProvider;
use Illuminate\Contracts\Auth\Authenticatable;

class ResidenceUserProvider extends EloquentUserProvider
{
    /**
     * Allow lookup by account email, NIM/NIP, or mahasiswa_profil.email_pribadi
     * so password resets and authentication work seamlessly with personal emails
     * registered on SSO UNAND accounts.
     *
     * @param  array<string, mixed>  $credentials
     */
    public function retrieveByCredentials(array $credentials): ?Authenticatable
    {
        $nonPasswordKeys = array_values(array_filter(
            array_keys($credentials),
            static fn (string $key): bool => ! str_contains($key, 'password'),
        ));

        if ($nonPasswordKeys === ['email'] && is_string($credentials['email'] ?? null)) {
            $login = trim($credentials['email']);
            if ($login === '') {
                return null;
            }
            $lower = strtolower($login);

            $user = $this->newModelQuery($this->createModel())
                ->whereRaw('LOWER(email) = ?', [$lower])
                ->orWhere('nim_nip', $login)
                ->orWhereHas('mahasiswaProfil', static function ($query) use ($lower): void {
                    $query->whereRaw('LOWER(email_pribadi) = ?', [$lower]);
                })
                ->first();

            return $user instanceof Authenticatable ? $user : null;
        }

        return parent::retrieveByCredentials($credentials);
    }
}
