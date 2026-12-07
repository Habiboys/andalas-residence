<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Http\Controllers\RolePageController;
use App\Http\Requests\Settings\PasswordUpdateRequest;
use App\Http\Requests\Settings\TwoFactorAuthenticationRequest;
use Illuminate\Http\RedirectResponse;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Inertia\Response;

class SecurityController extends Controller
{
    /**
     * Show the user's security settings page.
     */
    public function edit(TwoFactorAuthenticationRequest $request): Response
    {
        $user = $request->user();
        $isSsoAccount = filled($user->sso_id);
        $props = [
            'passwordRules' => Password::defaults()->toPasswordRulesString(),
            'isSsoAccount' => $isSsoAccount,
            'canSetPasswordWithoutCurrent' => $isSsoAccount && $request->session()->get('unand_sso_authenticated') === true,
            'role' => $user->roles->first()?->name ?? 'mahasiswa',
            'page' => 'settings-security',
            'initialUser' => app(RolePageController::class)->userPayload($request),
        ];

        return Inertia::render('settings/security', $props);
    }

    /**
     * Update the user's password.
     */
    public function update(PasswordUpdateRequest $request): RedirectResponse
    {
        $request->user()->update([
            'password' => $request->password,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => __('Password updated.')]);

        return back();
    }
}
