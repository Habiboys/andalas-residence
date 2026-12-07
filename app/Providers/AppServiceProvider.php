<?php

namespace App\Providers;

use App\Auth\ResidenceUserProvider;
use Carbon\CarbonImmutable;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureDefaults();
        Auth::provider('residence', static function ($app, array $config): ResidenceUserProvider {
            return new ResidenceUserProvider($app['hash'], $config['model']);
        });
        TrustProxies::at(config('app.trusted_proxies', []));
        if (! $this->isGeneratingWayfinder()) {
            $publicUrl = rtrim((string) config('app.url'), '/');
            $scheme = parse_url($publicUrl, PHP_URL_SCHEME);
            if (in_array($scheme, ['http', 'https'], true) && parse_url($publicUrl, PHP_URL_HOST)) {
                URL::useOrigin($publicUrl);
                URL::useAssetOrigin($publicUrl);
                URL::forceScheme($scheme);
            }
        }
    }

    private function isGeneratingWayfinder(): bool
    {
        return $this->app->runningInConsole()
            && collect($_SERVER['argv'] ?? [])->contains(
                fn (mixed $arg): bool => is_string($arg) && str_starts_with($arg, 'wayfinder:generate'),
            );
    }

    /**
     * Configure default behaviors for production-ready applications.
     */
    protected function configureDefaults(): void
    {
        Date::use(CarbonImmutable::class);

        DB::prohibitDestructiveCommands(
            app()->isProduction(),
        );

        Password::defaults(fn (): ?Password => app()->isProduction()
            ? Password::min(12)
                ->mixedCase()
                ->letters()
                ->numbers()
                ->symbols()
                ->uncompromised()
            : null,
        );
    }
}
