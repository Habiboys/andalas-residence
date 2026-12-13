<?php

namespace App\Http\Controllers;

use App\Enums\ClientProfileCategory;
use App\Models\MahasiswaProfil;
use App\Models\User;
use App\Services\StudentCohort;
use App\Services\UnandSso;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class SsoAuthController extends Controller
{
    public function redirect(Request $request, UnandSso $sso): RedirectResponse
    {
        if (! $sso->isConfigured()) {
            return $this->fail('SSO Unand belum dikonfigurasi.');
        }

        $state = Str::random(64);
        $verifier = Str::random(96);
        $intent = $request->query('intent') === 'asn' ? 'asn' : 'default';
        $request->session()->put('unand_sso', [
            'state' => $state,
            'verifier' => $verifier,
            'intent' => $intent,
            'expires_at' => now()->addMinutes(10)->timestamp,
        ]);

        return redirect()->away($sso->endpoint('auth').'?'.http_build_query([
            'client_id' => config('services.unand_sso.client_id'),
            'redirect_uri' => config('services.unand_sso.redirect'),
            'response_type' => 'code',
            'scope' => 'openid profile email',
            'state' => $state,
            'code_challenge' => rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '='),
            'code_challenge_method' => 'S256',
        ], '', '&', PHP_QUERY_RFC3986));
    }

    public function callback(Request $request, UnandSso $sso): RedirectResponse
    {
        $flow = $request->session()->pull('unand_sso');
        $state = $request->query('state');
        if (! is_array($flow) || ! is_string($state) || $state === ''
            || ! hash_equals($flow['state'], $state) || $flow['expires_at'] < now()->timestamp) {
            return $this->fail('Sesi SSO tidak valid atau kedaluwarsa. Silakan login kembali.');
        }

        if ($request->has('error')) {
            return $this->fail('Login SSO dibatalkan atau ditolak. Silakan coba kembali.');
        }

        $code = $request->query('code');
        if (! $sso->isConfigured() || ! is_string($code) || $code === '') {
            return $this->fail('Konfigurasi atau kode login SSO tidak valid.');
        }

        try {
            $claims = $sso->user($code, $flow['verifier']);
        } catch (Throwable $exception) {
            Log::warning('SSO token/userinfo gagal', ['message' => $exception->getMessage()]);

            return $this->fail('Tidak dapat memverifikasi akun ke SSO Unand. Silakan coba kembali.');
        }

        $identifier = $sso->identifier($claims);
        $claimEmail = is_string($claims['email'] ?? null) ? trim($claims['email']) : null;
        $isAsnEmailClaim = $claimEmail !== null && $sso->isAsnEmail($claimEmail);
        Log::info('SSO userinfo claims', [
            'claims' => $claims,
            'extracted_identifier' => $identifier,
            'is_asn_email' => $isAsnEmailClaim,
        ]);
        if ($identifier === null && ! $isAsnEmailClaim) {
            Log::warning('SSO identifier tidak valid', ['claims' => $claims]);

            return $this->fail('SSO tidak memberikan NIM/NIP yang valid. Hubungi administrator.');
        }

        $intent = (string) ($flow['intent'] ?? 'default');

        try {
            $user = DB::transaction(function () use ($claims, $identifier, $sso, $intent, $isAsnEmailClaim): User {
                $subject = $claims['sub'];
                $linkedUser = User::query()->where('sso_id', $subject)->first();
                $user = $linkedUser ?? ($identifier !== null ? User::query()->where('nim_nip', $identifier)->first() : null);

                if ($user && (($identifier !== null && ! $user->hasPendingNim() && $user->nim_nip !== $identifier) || ($user->sso_id && $user->sso_id !== $subject))) {
                    throw ValidationException::withMessages(['sso' => 'Identitas SSO tidak sesuai dengan akun Residence. Hubungi administrator.']);
                }

                if ($user && $user->status !== 'aktif' && $user->inactive_reason !== 'letter_issued') {
                    throw ValidationException::withMessages(['sso' => 'Akun Residence dinonaktifkan oleh administrator.']);
                }

                if (! $user) {
                    $email = $claims['email'] ?? null;
                    $name = $sso->displayName($claims);
                    $isStudentEmail = is_string($email) && $sso->isStudentEmail($email);
                    $isAsnEmail = $isAsnEmailClaim || (is_string($email) && $sso->isAsnEmail($email));
                    $isStudentNim = $identifier !== null && preg_match('/^\d{10}$/D', $identifier) === 1;
                    $isAsn = $isAsnEmail || ($intent === 'asn' && ! $isStudentEmail);

                    if (! $isAsn && ! $isStudentNim && $identifier !== null && preg_match('/^\d{4,50}$/D', $identifier) === 1) {
                        throw ValidationException::withMessages(['sso' => 'Akun NIP dosen/ASN belum terdaftar. Gunakan email UNAND non-student atau tombol "Masuk dengan SSO Dosen / ASN" untuk mendaftar hunian Rusun ASN.']);
                    }

                    $resolvedIdentifier = $identifier;
                    if ($isAsn && $resolvedIdentifier === null) {
                        $resolvedIdentifier = User::PENDING_NIM_PREFIX.strtoupper(Str::random(10));
                    }

                    if ((! $isAsn && ! $isStudentNim)
                        || ($isAsn && $identifier !== null && ! preg_match('/^\d{4,50}$/D', $identifier))
                        || $resolvedIdentifier === null
                        || ! is_string($email) || strlen($email) > 255 || ! filter_var($email, FILTER_VALIDATE_EMAIL)
                        || ! is_string($name) || trim($name) === '' || mb_strlen($name) > 255) {
                        Log::warning('SSO auto-create ditolak', [
                            'identifier' => $identifier,
                            'intent' => $intent,
                            'email' => $email,
                            'name' => $name,
                            'preferred_username' => $claims['preferred_username'] ?? null,
                            'claims' => $claims,
                        ]);

                        throw ValidationException::withMessages(['sso' => 'Pembuatan akun otomatis memerlukan NIM mahasiswa 10 digit atau NIP dosen/ASN, nama, dan email dari SSO.']);
                    }

                    if (User::query()->where('email', $email)->exists()) {
                        throw ValidationException::withMessages(['sso' => 'Email SSO sudah digunakan akun lain. Hubungi administrator.']);
                    }

                    $cohort = $isAsn ? null : StudentCohort::fromNim($resolvedIdentifier);
                    $user = User::create([
                        'nim_nip' => $resolvedIdentifier,
                        'nama' => trim($name),
                        'email' => $email,
                        'email_verified_at' => now(),
                        'password' => Str::random(64),
                        'client_profile_category' => $isAsn ? ClientProfileCategory::Asn : ClientProfileCategory::Student,
                        'status' => 'aktif',
                    ]);
                    $user->assignRole('mahasiswa');
                    MahasiswaProfil::create([
                        'user_id' => $user->id,
                        'angkatan' => $cohort,
                        'barcode_code' => 'BC-'.Str::uuid(),
                        'status_huni' => 'calon',
                    ]);
                } else {
                    $claimEmail = is_string($claims['email'] ?? null) ? $claims['email'] : $user->email;
                    $isPortalResidentOnly = $user->getRoleNames()->all() === ['mahasiswa'];
                    if ($isPortalResidentOnly
                        && $sso->isAsnEmail($claimEmail)
                        && $user->client_profile_category !== ClientProfileCategory::Asn
                        && $user->mahasiswaProfil !== null
                        && $user->mahasiswaProfil->status_huni === 'calon'
                        && ! $user->mahasiswaProfil->penempatanKamar()->where('status', 'aktif')->exists()) {
                        $user->forceFill(['client_profile_category' => ClientProfileCategory::Asn]);
                        $user->mahasiswaProfil->update([
                            'prodi_id' => null,
                            'angkatan' => null,
                        ]);
                    }
                }

                $user->forceFill([
                    'sso_id' => $subject,
                    'email_verified_at' => $user->email_verified_at ?? now(),
                ])->save();

                return $user;
            });
        } catch (ValidationException $exception) {
            return $this->fail(collect($exception->errors())->flatten()->first());
        }

        Auth::guard('web')->login($user);
        $request->session()->regenerate();
        $request->session()->put('unand_sso_authenticated', true);

        $profile = $user->mahasiswaProfil;
        if ($user->client_profile_category === ClientProfileCategory::Asn) {
            if ($profile && ! $profile->hasCompleteHousingIdentity()) {
                return redirect()->route('mahasiswa.data-hunian');
            }

            return redirect()->intended(route('mahasiswa.registration'));
        }
        if ($user->hasRole('mahasiswa') && $profile && (! $user->gender || (! $profile->is_external_campus && ! $profile->prodi_id) || ! $profile->angkatan)) {
            return redirect()->route('mahasiswa.registration');
        }

        return redirect()->intended(route('dashboard.redirect'));
    }

    public function logout(Request $request, UnandSso $sso): Response
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        Inertia::clearHistory();

        if (! $sso->isConfigured()) {
            $landing = route('landing');

            return $request->header('X-Inertia') ? Inertia::location($landing) : redirect()->away($landing);
        }

        $url = $sso->endpoint('logout').'?'.http_build_query([
            'client_id' => config('services.unand_sso.client_id'),
            'post_logout_redirect_uri' => config('services.unand_sso.post_logout_redirect_uri') ?: rtrim(config('app.url'), '/').'/',
        ], '', '&', PHP_QUERY_RFC3986);

        return $request->header('X-Inertia') ? Inertia::location($url) : redirect()->away($url);
    }

    private function fail(string $message): RedirectResponse
    {
        Log::warning('SSO login gagal: '.$message);

        return redirect()->route('login')->withErrors(['sso' => $message]);
    }
}
