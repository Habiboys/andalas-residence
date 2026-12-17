<?php

use App\Models\PaymentBankAccount;
use App\Models\Pembayaran;
use App\Models\ResidenceDecision;
use App\Models\ResidencePolicy;
use App\Models\ResidenceRate;
use App\Models\RoomType;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function (): void {
    $this->withoutVite();
    Queue::fake();
    Notification::fake();
    Storage::fake('local');
});

it('syncs invoice due date and held reservation expiry to Termin 1 when manager approves an installment scheme', function (): void {
    $f = toBeFixture('local_non_kipk', 2);
    $r = toBeSubmit($f);
    toBeDocument($r, $f['manager']);

    $invoiceTotal = (float) $r->tagihan->total;
    $termin1Amount = 300000.0;
    $termin2Amount = $invoiceTotal - $termin1Amount;
    $termin1Date = today()->addDays(5)->toDateString();
    $termin2Date = today()->addDays(20)->toDateString();

    $decision = ResidenceDecision::factory()->create([
        'residence_registration_id' => $r->id,
        'kind' => 'installment',
        'reason' => 'Ajukan cicilan dua termin',
    ]);

    $this->actingAs($f['manager'])
        ->post(route('residence.decisions.review', $decision), [
            'status' => 'approved',
            'offline_approval' => true,
            'approval_basis' => 'Disetujui pimpinan secara luring',
            'initial_amount' => $termin1Amount,
            'schedule' => [
                ['jatuh_tempo' => $termin1Date, 'jumlah' => $termin1Amount],
                ['jatuh_tempo' => $termin2Date, 'jumlah' => $termin2Amount],
            ],
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $r->refresh();
    $invoice = $r->tagihan->fresh();
    $expectedExpiry = Carbon::parse($termin1Date.' 23:59:59', config('residence.timezone', 'Asia/Jakarta'))
        ->timezone(config('app.timezone', 'UTC'));

    expect($invoice->jatuh_tempo?->toDateString())->toBe($termin1Date)
        ->and($r->reservation_expires_at?->equalTo($expectedExpiry))->toBeTrue();
});

it('accepts above-term payment and subsequent installment submission while an earlier proof is pending verification', function (): void {
    $f = toBeFixture('local_non_kipk', 2);
    $r = toBeSubmit($f);
    toBeDocument($r, $f['manager']);

    $invoice = $r->tagihan->fresh();
    $invoiceTotal = (float) $invoice->total;
    $termin1Amount = 300000.0;
    $termin2Amount = $invoiceTotal - $termin1Amount;

    $bankAccount = PaymentBankAccount::create([
        'bank_name' => 'Bank Syariah Indonesia',
        'account_number' => '7004496277',
        'account_name' => 'PN UNAND DPUB',
        'is_active' => true,
    ]);

    $decision = ResidenceDecision::factory()->create([
        'residence_registration_id' => $r->id,
        'kind' => 'installment',
        'reason' => 'Cicilan',
    ]);

    $this->actingAs($f['manager'])
        ->post(route('residence.decisions.review', $decision), [
            'status' => 'approved',
            'offline_approval' => true,
            'approval_basis' => 'Persetujuan pimpinan',
            'initial_amount' => $termin1Amount,
            'schedule' => [
                ['jatuh_tempo' => today()->addDays(5)->toDateString(), 'jumlah' => $termin1Amount],
                ['jatuh_tempo' => today()->addDays(20)->toDateString(), 'jumlah' => $termin2Amount],
            ],
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    // Underpaying Termin 1 is rejected.
    $this->actingAs($f['user'])
        ->post(route('andalas.pembayaran.store'), [
            'tagihan_id' => $invoice->id,
            'jenis_pembayaran' => 'cicilan',
            'nominal' => $termin1Amount - 50000,
            'metode_pembayaran' => 'transfer_bank',
            'payment_bank_account_id' => $bankAccount->id,
            'bukti_transfer' => UploadedFile::fake()->create('kurang.pdf', 100, 'application/pdf'),
        ])
        ->assertSessionHasErrors('nominal');

    // Paying more than Termin 1 (up to total remaining) is accepted.
    $firstSubmitted = $termin1Amount + 100000.0;
    $this->actingAs($f['user'])
        ->post(route('andalas.pembayaran.store'), [
            'tagihan_id' => $invoice->id,
            'jenis_pembayaran' => 'cicilan',
            'nominal' => $firstSubmitted,
            'metode_pembayaran' => 'transfer_bank',
            'payment_bank_account_id' => $bankAccount->id,
            'bukti_transfer' => UploadedFile::fake()->create('termin1.pdf', 100, 'application/pdf'),
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    // Submitting the exact remaining balance while first proof is still pending succeeds and defaults to termin 2.
    $remainingBalance = $invoiceTotal - $firstSubmitted;
    $this->actingAs($f['user'])
        ->post(route('andalas.pembayaran.store'), [
            'tagihan_id' => $invoice->id,
            'jenis_pembayaran' => 'cicilan',
            'nominal' => $remainingBalance,
            'metode_pembayaran' => 'transfer_bank',
            'payment_bank_account_id' => $bankAccount->id,
            'bukti_transfer' => UploadedFile::fake()->create('termin2.pdf', 100, 'application/pdf'),
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $secondPayment = Pembayaran::where('tagihan_id', $invoice->id)->orderBy('created_at')->orderBy('id')->get()->last();
    expect($secondPayment)->not->toBeNull()
        ->and((int) $secondPayment->termin_ke)->toBe(2)
        ->and((float) $secondPayment->nominal)->toBe($remainingBalance);

    // Submitting beyond unsubmitted remaining balance is rejected.
    $this->actingAs($f['user'])
        ->post(route('andalas.pembayaran.store'), [
            'tagihan_id' => $invoice->id,
            'jenis_pembayaran' => 'cicilan',
            'nominal' => 50000,
            'metode_pembayaran' => 'transfer_bank',
            'payment_bank_account_id' => $bankAccount->id,
            'bukti_transfer' => UploadedFile::fake()->create('lebih.pdf', 100, 'application/pdf'),
        ])
        ->assertSessionHasErrors('nominal');
});

it('persists whatsapp_group_url per policy, rejects invalid URLs, and exposes the latest link to existing student registrations', function (): void {
    $f = toBeFixture('local_non_kipk', 2);
    $r = toBeSubmit($f);

    RoomType::firstOrCreate(['code' => 'standar'], ['name' => 'Standar', 'active' => true]);
    ResidenceRate::firstOrCreate(
        [
            'gedung_id' => $f['building']->id,
            'category' => ResidenceRate::DEFAULT_CATEGORY,
            'tipe_kamar' => 'standar',
            'unit' => 'year',
        ],
        ['amount' => 1000000],
    );

    $baseSettings = [
        'open' => true,
        'always_open' => false,
        'documents' => [],
        'agreement_clauses' => ['Saya menaati tata tertib.'],
        'building_ids' => [$f['building']->id],
        'month_days' => 30,
        'day_basis' => 'nights',
        'monthly_allowed' => true,
        'registration_deadline' => null,
    ];

    $this->actingAs($f['manager'])
        ->post(route('residence.policies'), [
            'category' => 'local_non_kipk',
            'settings' => [...$baseSettings, 'whatsapp_group_url' => 'bukan-url-valid'],
        ])
        ->assertSessionHasErrors('settings.whatsapp_group_url');

    $waUrl = 'https://chat.whatsapp.com/LokalNonKipk2026';
    $this->actingAs($f['manager'])
        ->post(route('residence.policies'), [
            'category' => 'local_non_kipk',
            'settings' => [...$baseSettings, 'whatsapp_group_url' => "  {$waUrl}  "],
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $latestPolicy = ResidencePolicy::where('category', 'local_non_kipk')->latest('version')->firstOrFail();
    expect($latestPolicy->settings['whatsapp_group_url'])->toBe($waUrl);

    $this->actingAs($f['user'])
        ->get(route('mahasiswa.registration'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('registration.0.id', $r->id)
            ->where('registration.0.whatsapp_group_url', $waUrl)
        );

    $this->actingAs($f['user'])
        ->get(route('mahasiswa.registration.status'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('registrations.data.0.id', $r->id)
            ->where('registrations.data.0.whatsapp_group_url', $waUrl)
        );
});

it('allows saving profile when unchanged or empty nim_nip is sent via JSON while still rejecting a modified nim_nip', function (): void {
    $f = toBeFixture('local_non_kipk', 2);
    toBeSubmit($f);

    $originalNim = $f['user']->nim_nip;
    expect($originalNim)->not->toBeNull();

    // Unchanged nim_nip in JSON payload (as sent by Inertia) succeeds.
    $this->actingAs($f['user'])
        ->patchJson(route('profile.update'), [
            'name' => 'Nama Diperbarui',
            'email' => $f['user']->email,
            'nim_nip' => $originalNim,
            'no_hp' => '081299988877',
            'alamat' => 'Jl. Baru No. 42',
        ])
        ->assertRedirect(route('profile.edit'))
        ->assertSessionHasNoErrors();

    expect($f['user']->fresh()->nama)->toBe('Nama Diperbarui')
        ->and($f['user']->fresh()->no_hp)->toBe('081299988877')
        ->and($f['profile']->fresh()->alamat)->toBe('Jl. Baru No. 42')
        ->and($f['user']->fresh()->nim_nip)->toBe($originalNim);

    // Attempting to alter nim_nip to a different value is still prohibited.
    $this->actingAs($f['user'])
        ->patchJson(route('profile.update'), [
            'name' => 'Nama Diperbarui',
            'email' => $f['user']->email,
            'nim_nip' => '9999999999',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('nim_nip');

    expect($f['user']->fresh()->nim_nip)->toBe($originalNim);
});
