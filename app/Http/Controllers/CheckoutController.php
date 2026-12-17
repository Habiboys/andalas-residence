<?php

namespace App\Http\Controllers;

use App\Actions\Checkout\CompleteCheckout;
use App\Actions\Checkout\CreateCheckoutRequest;
use App\Actions\Checkout\CreateDamageReportFromFinding;
use App\Enums\CheckoutRequestStatus;
use App\Enums\RoomInspectionStatus;
use App\Models\Aset;
use App\Models\CheckoutRequest;
use App\Models\Gedung;
use App\Models\PenempatanKamar;
use App\Models\RoomInspectionFinding;
use App\Services\ResidenceBuildingAccess;
use App\Support\GoInspectionChecklist;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CheckoutController extends Controller
{
    public function store(Request $request, CreateCheckoutRequest $createCheckoutRequest): RedirectResponse
    {
        $this->authorizePermission($request, 'checkout.submit');

        $student = $request->user()->mahasiswaProfil;
        abort_unless($student, 403);

        $validated = $request->validate([
            'alasan' => 'nullable|string|max:1000',
            'scope' => ['nullable', Rule::in([CheckoutRequest::SCOPE_INDIVIDUAL, CheckoutRequest::SCOPE_ROOM])],
        ]);
        $scope = (string) ($validated['scope'] ?? CheckoutRequest::SCOPE_INDIVIDUAL);
        $createCheckoutRequest->handle($student, $validated['alasan'] ?? null, $scope, $request->user()->id);

        $message = $scope === CheckoutRequest::SCOPE_ROOM
            ? 'Pengajuan Check-Out Sekamar berhasil dikirim untuk seluruh penghuni kamar.'
            : 'Pengajuan Check-Out Sendiri berhasil dikirim.';

        return back()->with('toast', ['type' => 'success', 'message' => $message]);
    }

    public function initiateByOfficer(Request $request, PenempatanKamar $placement, CreateCheckoutRequest $createCheckoutRequest): RedirectResponse
    {
        $this->authorizePermission($request, 'checkout.manage');
        $placement->loadMissing(['kamar.lantai.gedung', 'mahasiswa']);
        $building = $placement->kamar->lantai->gedung;
        $buildingId = $placement->kamar->lantai->gedung_id;
        abort_unless($request->user()->hasAnyRole(['superadmin', 'staff_admin', 'admin_layanan']) || ResidenceBuildingAccess::allows($request->user(), $buildingId), 403);

        $validated = $request->validate([
            'alasan' => 'nullable|string|max:1000',
            'scope' => ['nullable', Rule::in([CheckoutRequest::SCOPE_INDIVIDUAL, CheckoutRequest::SCOPE_ROOM])],
        ]);
        $scope = (string) ($validated['scope'] ?? CheckoutRequest::SCOPE_INDIVIDUAL);
        $createCheckoutRequest->handle(
            $placement->mahasiswa,
            $validated['alasan'] ?? 'Checkout diproses oleh fasilitator gedung.',
            $scope,
            $request->user()->id,
        );

        $message = $building instanceof Gedung && $building->requiresGoInspection()
            ? 'Pengajuan checkout penghuni berhasil dibuat dan diteruskan ke GO untuk pengecekan kamar.'
            : 'Pengajuan checkout penghuni berhasil dibuat dan siap difinalisasi (gedung ini tidak memerlukan inspeksi GO).';

        return back()->with('toast', ['type' => 'success', 'message' => $message]);
    }

    public function inspect(Request $request, CheckoutRequest $checkoutRequest, CreateDamageReportFromFinding $create): RedirectResponse
    {
        $this->authorizePermission($request, 'inspection.manage');
        $checkoutRequest->loadMissing(['placement.kamar.lantai.gedung', 'inspection']);
        $building = $checkoutRequest->placement->kamar->lantai->gedung;
        $buildingId = $checkoutRequest->placement->kamar->lantai->gedung_id;

        abort_unless(
            $building instanceof Gedung && $building->requiresGoInspection(),
            403,
            'Pemeriksaan GO hanya berlaku untuk Asrama A sampai H.'
        );

        if ($request->user()->hasRole('go') && ! $request->user()->hasRole('superadmin') && ResidenceBuildingAccess::ids($request->user()) !== []) {
            abort_unless(ResidenceBuildingAccess::allows($request->user(), $buildingId), 403);
        }

        if (in_array($checkoutRequest->status, [CheckoutRequestStatus::Selesai, CheckoutRequestStatus::Ditolak], true)
            || $checkoutRequest->inspection?->status === RoomInspectionStatus::Selesai) {
            throw ValidationException::withMessages(['status' => 'Inspeksi yang sudah selesai tidak dapat diubah.']);
        }

        $validated = $request->validate([
            'status' => 'required|in:menunggu,berlangsung,selesai',
            'ready_for_checkin' => ['required_if:status,selesai', 'nullable', 'boolean'],
            'catatan' => 'nullable|string|max:2000',
            'checklist_data' => ['nullable', 'array'],
            'checklist_data.items' => ['nullable', 'array'],
            'checklist_data.items.*.key' => ['required', 'string', 'max:120'],
            'checklist_data.items.*.condition' => ['required', Rule::in(array_keys(GoInspectionChecklist::ITEM_CONDITIONS))],
            'checklist_data.items.*.missing_qty' => ['nullable', 'integer', 'min:1', 'max:100'],
            'checklist_data.items.*.note' => ['nullable', 'string', 'max:500'],
            'checklist_data.cleanliness' => ['nullable', 'array'],
            'checklist_data.cleanliness.*.key' => ['required', 'string', 'max:120'],
            'checklist_data.cleanliness.*.status' => ['required', Rule::in(array_keys(GoInspectionChecklist::CLEANLINESS_STATUSES))],
            'checklist_data.cleanliness.*.note' => ['nullable', 'string', 'max:500'],
            'findings' => ['nullable', 'array'],
            'findings.*.aset_id' => ['nullable', 'uuid', Rule::exists('aset', 'id')->where('kamar_id', $checkoutRequest->placement->kamar_id)],
            'findings.*.description' => ['required', 'string', 'max:2000'],
            'findings.*.severity' => ['required', 'in:rusak_ringan,rusak_berat,hilang'],
        ]);

        $template = GoInspectionChecklist::forBuilding($building->kode_gedung);
        $rawItems = collect($validated['checklist_data']['items'] ?? [])->keyBy('key');
        $rawCleanliness = collect($validated['checklist_data']['cleanliness'] ?? [])->keyBy('key');
        $isCompleting = $validated['status'] === RoomInspectionStatus::Selesai->value;

        if ($isCompleting) {
            $missingItems = collect($template['items'])
                ->filter(fn (array $entry): bool => ! $rawItems->has($entry['key']))
                ->pluck('label')
                ->all();
            if ($missingItems !== []) {
                throw ValidationException::withMessages([
                    'checklist_data' => 'Lengkapi pengecekan barang terlebih dahulu: '.implode(', ', $missingItems).'.',
                ]);
            }

            $missingCleanliness = collect($template['cleanliness'])
                ->filter(fn (array $entry): bool => ! $rawCleanliness->has($entry['key']))
                ->pluck('label')
                ->all();
            if ($missingCleanliness !== []) {
                throw ValidationException::withMessages([
                    'checklist_data' => 'Lengkapi pengecekan kebersihan terlebih dahulu: '.implode(', ', $missingCleanliness).'.',
                ]);
            }
        }

        $normalizedItems = [];
        foreach ($template['items'] as $entry) {
            $row = $rawItems->get($entry['key']);
            if ($row === null) {
                continue;
            }
            $condition = (string) $row['condition'];
            $missingQty = $condition === 'kurang' ? (isset($row['missing_qty']) ? (int) $row['missing_qty'] : null) : null;
            if ($condition === 'kurang' && ($missingQty === null || $missingQty < 1)) {
                throw ValidationException::withMessages([
                    'checklist_data' => "Jumlah kurang wajib diisi untuk barang {$entry['label']}.",
                ]);
            }
            $normalizedItems[] = [
                'key' => $entry['key'],
                'label' => $entry['label'],
                'condition' => $condition,
                'missing_qty' => $missingQty,
                'note' => filled($row['note'] ?? null) ? trim((string) $row['note']) : null,
            ];
        }

        $normalizedCleanliness = [];
        foreach ($template['cleanliness'] as $entry) {
            $row = $rawCleanliness->get($entry['key']);
            if ($row === null) {
                continue;
            }
            $normalizedCleanliness[] = [
                'key' => $entry['key'],
                'label' => $entry['label'],
                'status' => (string) $row['status'],
                'note' => filled($row['note'] ?? null) ? trim((string) $row['note']) : null,
            ];
        }

        $checklistSnapshot = ($normalizedItems !== [] || $normalizedCleanliness !== [])
            ? [
                'building_code' => $template['code'],
                'building_label' => $template['label'],
                'items' => $normalizedItems,
                'cleanliness' => $normalizedCleanliness,
            ]
            : null;

        $findings = $validated['findings'] ?? [];
        $readyForCheckin = array_key_exists('ready_for_checkin', $validated) && $validated['ready_for_checkin'] !== null
            ? (bool) $validated['ready_for_checkin']
            : null;

        DB::transaction(function () use ($request, $checkoutRequest, $validated, $checklistSnapshot, $readyForCheckin, $findings, $create, $isCompleting): void {
            $locked = CheckoutRequest::query()->lockForUpdate()->findOrFail($checkoutRequest->id);
            if (in_array($locked->status, [CheckoutRequestStatus::Selesai, CheckoutRequestStatus::Ditolak], true)
                || $locked->inspection?->status === RoomInspectionStatus::Selesai) {
                throw ValidationException::withMessages(['status' => 'Inspeksi yang sudah selesai tidak dapat diubah.']);
            }

            $payload = [
                'inspector_id' => $request->user()->id,
                'status' => RoomInspectionStatus::from($validated['status']),
                'ready_for_checkin' => $readyForCheckin,
                'catatan' => filled($validated['catatan'] ?? null) ? trim((string) $validated['catatan']) : null,
                'checklist_data' => $checklistSnapshot,
                'inspected_at' => $isCompleting ? now() : null,
            ];

            $inspection = $locked->inspection()->updateOrCreate([], $payload);

            if ($locked->scope === CheckoutRequest::SCOPE_ROOM && filled($locked->room_checkout_group_id)) {
                $siblings = CheckoutRequest::query()
                    ->where('room_checkout_group_id', $locked->room_checkout_group_id)
                    ->where('id', '!=', $locked->id)
                    ->whereNotIn('status', [CheckoutRequestStatus::Selesai, CheckoutRequestStatus::Ditolak])
                    ->lockForUpdate()
                    ->get();

                foreach ($siblings as $sibling) {
                    $sibling->inspection()->updateOrCreate([], $payload);
                }
            }

            foreach ($findings as $data) {
                if (! empty($data['aset_id'])) {
                    $finding = $inspection->findings()->updateOrCreate(['aset_id' => $data['aset_id']], $data);
                    Aset::whereKey($data['aset_id'])->update(['kondisi' => $data['severity']]);
                } else {
                    $finding = $inspection->findings()->create([
                        'aset_id' => null,
                        'description' => trim((string) $data['description']),
                        'severity' => $data['severity'],
                    ]);
                }
                $create->handle($finding, $request->user()->id);
            }
        });

        return back()->with('toast', ['type' => 'success', 'message' => 'Hasil inspeksi kamar berhasil disimpan.']);
    }

    public function createDamageReport(Request $request, RoomInspectionFinding $finding, CreateDamageReportFromFinding $create): RedirectResponse
    {
        $this->authorizePermission($request, 'inspection.manage');
        $create->handle($finding, $request->user()->id);

        return back()->with('toast', ['type' => 'success', 'message' => 'Laporan kerusakan dari temuan inspeksi dibuat.']);
    }

    public function complete(Request $request, CheckoutRequest $checkoutRequest, CompleteCheckout $completeCheckout): RedirectResponse
    {
        $this->authorizePermission($request, 'checkout.manage');
        $checkoutRequest->loadMissing('placement.kamar.lantai');
        $buildingId = $checkoutRequest->placement->kamar->lantai->gedung_id;
        abort_unless($request->user()->hasAnyRole(['superadmin', 'staff_admin', 'admin_layanan']) || ResidenceBuildingAccess::allows($request->user(), $buildingId), 403);

        $validated = $request->validate([
            'keys_returned' => ['sometimes', 'boolean'],
            'room_empty' => ['sometimes', 'boolean'],
            'admin_complete' => ['sometimes', 'boolean'],
            'room_status' => ['nullable', 'in:ready,maintenance'],
        ]);

        $completed = $completeCheckout->handle($checkoutRequest, $request->user()->id, $validated);

        $message = $completed->scope === CheckoutRequest::SCOPE_ROOM
            ? 'Check-out sekamar berhasil diselesaikan dan status kamar telah diperbarui.'
            : 'Check-out penghuni berhasil diselesaikan.';

        return back()->with('toast', ['type' => 'success', 'message' => $message]);
    }
}
