<?php

namespace App\Services;

use App\Enums\LaporanKerusakanStatus as Status;
use App\Models\Aset;
use App\Models\DamageReportComplaint;
use App\Models\DamageReportItem;
use App\Models\FasilitasUmum;
use App\Models\Kamar;
use App\Models\Kuesioner;
use App\Models\LaporanKerusakan;
use App\Models\PenilaianTeknisi;
use App\Models\TechnicianLogbook;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class DamageReportRevision
{
    /** @param list<array{description:string,aset_id?:string|null,location_label?:string|null,paths?:list<string>}> $items */
    public function submit(User $actor, array $items, ?string $facilityId = null, ?string $key = null, ?string $hash = null): LaporanKerusakan
    {
        Gate::forUser($actor)->authorize('create', LaporanKerusakan::class);
        if ($items === []) {
            throw ValidationException::withMessages(['items' => 'Minimal satu item kerusakan wajib diisi.']);
        }
        $hash ??= hash('sha256', json_encode([$items, $facilityId], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($actor, $items, $facilityId, $key, $hash): LaporanKerusakan {
            $profile = $actor->mahasiswaProfil;
            if (! $profile || $profile->status_huni !== 'aktif') {
                abort(403);
            }
            $placement = $profile->penempatanKamar()->where('status', 'aktif')->latest('tanggal_mulai')->lockForUpdate()->firstOrFail();
            $room = Kamar::whereKey($placement->kamar_id)->lockForUpdate()->firstOrFail();
            $buildingId = $room->lantai->gedung_id;
            // Common facility is independent from a private room report.
            $facility = $facilityId ? FasilitasUmum::whereKey($facilityId)->where('gedung_id', $buildingId)->lockForUpdate()->first() : null;
            if ($facilityId && ! $facility) {
                throw ValidationException::withMessages(['fasilitas_umum_id' => 'Fasilitas harus berada di gedung hunian Anda.']);
            }
            User::whereKey($actor->id)->lockForUpdate()->firstOrFail();
            if ($key) {
                $previous = DB::table('damage_report_submissions')->where('user_id', $actor->id)->where('request_key', $key)->lockForUpdate()->first();
                if ($previous) {
                    if (! hash_equals($previous->request_hash, $hash)) {
                        throw ValidationException::withMessages(['request_key' => 'Kunci pengiriman sudah dipakai dengan isi berbeda.']);
                    }
                    $old = LaporanKerusakan::whereKey($previous->laporan_kerusakan_id)->firstOrFail();
                    Gate::forUser($actor)->authorize('view', $old);

                    return $old->load(['items.photos', 'photos', 'statusHistories']);
                }
            }
            $prepared = [];
            foreach ($items as $index => $item) {
                if (trim($item['description']) === '') {
                    throw ValidationException::withMessages(["items.$index.description" => 'Deskripsi setiap item wajib diisi.']);
                }
                $assetId = $item['aset_id'] ?? null;
                $asset = $assetId ? Aset::reportableFor($room)->whereKey($assetId)->first() : null;
                if ($assetId && (! $asset || ($facilityId ? $asset->fasilitas_umum_id !== $facilityId : $asset->kamar_id !== $room->id))) {
                    throw ValidationException::withMessages(['aset_id' => 'Pilih barang di kamar Anda atau fasilitas umum gedung Anda yang masih digunakan.']);
                }
                $prepared[] = [...$item, 'aset_id' => $assetId, 'location_label' => $asset ? $asset->nama_aset : ($item['location_label'] ?? 'Kamar '.$room->nomor_kamar)];
            }
            $report = LaporanKerusakan::where('kamar_id', $facilityId ? null : $room->id)->where('fasilitas_umum_id', $facilityId)->where('gedung_id', $buildingId)
                ->whereIn('status', [Status::MenungguTriage, Status::Didisposisikan, Status::SedangDikerjakan])->orderBy('tanggal_lapor')->lockForUpdate()->first();
            $existing = $report !== null;
            if ($report) {
                Gate::forUser($actor)->authorize('view', $report);
            } else {
                $report = LaporanKerusakan::create([
                    'nomor_tiket' => LaporanKerusakan::generateReportNumber($room->lantai->gedung, $facility ? null : $room, $facility),
                    'gedung_id' => $buildingId,
                    'kamar_id' => $facilityId ? null : $room->id,
                    'fasilitas_umum_id' => $facilityId,
                    'aset_id' => $prepared[0]['aset_id'],
                    'dilaporkan_oleh' => $actor->id,
                    'source' => 'resident',
                    'location_label' => $facility ? $facility->nama_fasilitas : 'Kamar '.$room->nomor_kamar,
                    'deskripsi' => $prepared[0]['description'],
                    'status' => Status::MenungguTriage,
                    'tanggal_lapor' => now(),
                ]);
                app(DamageReportWorkflow::class)->history($report, $actor, null, Status::MenungguTriage, 'Permohonan perbaikan penghuni dibuat.');
            }
            foreach ($prepared as $item) {
                $created = $report->items()->create([
                    'aset_id' => $item['aset_id'],
                    'reported_by' => $actor->id,
                    'description' => trim($item['description']),
                    'location_label' => $item['location_label'],
                    'is_new' => $existing,
                ]);
                foreach ($item['paths'] ?? [] as $path) {
                    $this->privatePath($path);
                    $report->photos()->create(['item_id' => $created->id, 'path' => $path, 'type' => 'before', 'uploaded_by' => $actor->id]);
                }
            }
            if ($existing) {
                $report->touch();
                app(DamageReportWorkflow::class)->history($report, $actor, $report->status, $report->status, count($prepared).' keluhan baru ditambahkan pada laporan berjalan.');
            }
            if ($key) {
                DB::table('damage_report_submissions')->insert(['user_id' => $actor->id, 'request_key' => $key, 'request_hash' => $hash, 'laporan_kerusakan_id' => $report->id, 'created_at' => now(), 'updated_at' => now()]);
            }

            return $report->load(['items.photos', 'photos', 'statusHistories']);
        }, 3);
    }

    /** @param list<string> $paths */
    public function completeItem(DamageReportItem $item, User $actor, string $note, array $paths, bool $autoCompleteReport = false): bool
    {
        return DB::transaction(function () use ($item, $actor, $note, $paths, $autoCompleteReport): bool {
            $workflow = app(DamageReportWorkflow::class);
            $report = $workflow->locked($item->report);
            Gate::forUser($actor)->authorize('complete', $report);
            $item = DamageReportItem::whereKey($item->id)->lockForUpdate()->firstOrFail();
            if ($item->completed_at) {
                if ($item->completion_note !== trim($note)) {
                    throw ValidationException::withMessages(['note' => 'Penyelesaian item sudah tercatat dengan catatan berbeda.']);
                }

                return $report->status === Status::Selesai;
            }
            if ($report->status !== Status::SedangDikerjakan || trim($note) === '') {
                throw ValidationException::withMessages(['note' => 'Item hanya dapat diselesaikan saat laporan dikerjakan dengan catatan hasil.']);
            }
            $trimmedNote = trim($note);
            $item->update(['completed_at' => now(), 'completed_by' => $actor->id, 'completion_note' => $trimmedNote, 'is_new' => false]);
            foreach ($paths as $path) {
                $this->privatePath($path);
                $report->photos()->create(['item_id' => $item->id, 'path' => $path, 'type' => 'after', 'uploaded_by' => $actor->id]);
            }
            $workflow->history($report, $actor, $report->status, $report->status, 'Item selesai: '.$item->description.'. '.$trimmedNote);

            if (! $autoCompleteReport || $report->items()->whereNull('completed_at')->exists()) {
                return false;
            }

            $allItems = $report->items()->orderBy('created_at')->get();
            $summary = $allItems->count() === 1
                ? $trimmedNote
                : $allItems->map(fn (DamageReportItem $done): string => $done->description.': '.($done->completion_note ?: 'Selesai'))->implode('; ');

            $report->update([
                'status' => Status::Selesai,
                'catatan_penyelesaian' => $summary,
                'tanggal_selesai' => now(),
                'is_blocked' => false,
            ]);

            $requestKey = (string) Str::uuid();
            $report->progress()->create([
                'user_id' => $actor->id,
                'work_date' => today()->toDateString(),
                'description' => 'Penyelesaian: '.$summary,
                'is_blocked' => false,
                'request_key' => $requestKey,
                'request_hash' => hash('sha256', 'complete-item|'.$report->id.'|'.$item->id.'|'.$summary),
            ]);

            $assetIds = array_values(array_unique(array_filter([
                $report->aset_id,
                ...$allItems->pluck('aset_id')->all(),
            ])));
            foreach ($assetIds as $assetId) {
                $asset = Aset::whereKey($assetId)->lockForUpdate()->first();
                $active = DB::table('damage_report_items')
                    ->join('laporan_kerusakan', 'laporan_kerusakan.id', '=', 'damage_report_items.laporan_kerusakan_id')
                    ->where('damage_report_items.aset_id', $assetId)
                    ->where('laporan_kerusakan.id', '!=', $report->id)
                    ->whereNotIn('laporan_kerusakan.status', [Status::Selesai, Status::Dibatalkan])
                    ->select('damage_report_items.id')
                    ->lockForUpdate()
                    ->first() !== null;
                if ($asset && ! $active) {
                    $asset->update(['kondisi' => 'baik']);
                }
            }

            $report->assignments()->whereNull('ended_at')->update(['ended_at' => now()]);
            $workflow->history($report, $actor, Status::SedangDikerjakan, Status::Selesai, $summary);
            $workflow->notifyCompletion($report);

            return true;
        }, 3);
    }

    /** @param list<string> $paths */
    public function logbook(User $actor, string $date, string $description, string $source, array $paths, string $key, string $hash): TechnicianLogbook
    {
        abort_unless($actor->status === 'aktif' && $actor->hasRole('teknisi') && $actor->can('tiket.update'), 403);

        return DB::transaction(function () use ($actor, $date, $description, $source, $paths, $key, $hash): TechnicianLogbook {
            User::whereKey($actor->id)->lockForUpdate()->firstOrFail();
            $previous = TechnicianLogbook::where('user_id', $actor->id)->where('request_key', $key)->first();
            if ($previous) {
                if (! hash_equals($previous->request_hash, $hash)) {
                    throw ValidationException::withMessages(['request_key' => 'Kunci logbook sudah dipakai dengan isi berbeda.']);
                }

                return $previous->load('photos');
            }
            if ($paths === [] || trim($description) === '') {
                throw ValidationException::withMessages(['photos' => 'Uraian dan foto dokumentasi pekerjaan wajib diisi.']);
            }
            $entry = TechnicianLogbook::create(['user_id' => $actor->id, 'work_date' => $date, 'description' => trim($description), 'source' => $source, 'request_key' => $key, 'request_hash' => $hash]);
            foreach ($paths as $path) {
                $this->privatePath($path);
                $entry->photos()->create(['path' => $path]);
            }

            return $entry->load('photos');
        }, 3);
    }

    /** @param list<string> $paths */
    public function complain(LaporanKerusakan $report, User $actor, string $reason, ?string $itemId, string $key, ?int $rating = null, bool $requestRework = false, array $paths = []): DamageReportComplaint
    {
        return DB::transaction(function () use ($report, $actor, $reason, $itemId, $key, $rating, $requestRework, $paths): DamageReportComplaint {
            $report = app(DamageReportWorkflow::class)->locked($report);
            Gate::forUser($actor)->authorize('view', $report);
            abort_unless($actor->status === 'aktif' && $actor->hasRole('mahasiswa') && $report->status === Status::Selesai, 403);
            if (trim($reason) === '' || ($itemId && ! $report->items()->whereKey($itemId)->exists())) {
                throw ValidationException::withMessages(['reason' => 'Alasan dan referensi item harus sesuai laporan selesai ini.']);
            }
            if ($rating !== null && ($rating < 1 || $rating > 5)) {
                throw ValidationException::withMessages(['rating' => 'Rating harus antara 1 sampai 5 bintang.']);
            }
            User::whereKey($actor->id)->lockForUpdate()->firstOrFail();
            $previous = DamageReportComplaint::where('user_id', $actor->id)->where('request_key', $key)->first();
            if ($previous) {
                if ($previous->reason !== trim($reason) || $previous->laporan_kerusakan_id !== $report->id || $previous->item_id !== $itemId) {
                    throw ValidationException::withMessages(['request_key' => 'Pengajuan komplain sudah tercatat dengan isi berbeda.']);
                }

                return $previous;
            }
            $reworkId = null;
            if ($requestRework) {
                $report->loadMissing('gedung', 'kamar.lantai.gedung', 'fasilitasUmum');
                $targetItem = $itemId ? $report->items()->whereKey($itemId)->first() : null;
                $reworkDescription = '[Perbaikan Ulang] '.trim($reason);

                // Merge into any existing open ticket for the same room/facility so technicians don't collide.
                $openTarget = LaporanKerusakan::where('kamar_id', $report->kamar_id)
                    ->where('fasilitas_umum_id', $report->fasilitas_umum_id)
                    ->where('gedung_id', $report->gedung_id)
                    ->whereIn('status', [Status::MenungguTriage, Status::Didisposisikan, Status::SedangDikerjakan])
                    ->orderBy('tanggal_lapor')
                    ->lockForUpdate()
                    ->first();

                if ($openTarget !== null) {
                    $rework = $openTarget;
                    $reworkItem = $rework->items()->create([
                        'aset_id' => $targetItem?->aset_id ?? $report->aset_id,
                        'reported_by' => $actor->id,
                        'description' => $reworkDescription,
                        'location_label' => $targetItem?->location_label ?? $report->location_label,
                        'is_new' => true,
                    ]);
                    foreach ($paths as $path) {
                        $this->privatePath($path);
                        $rework->photos()->create(['item_id' => $reworkItem->id, 'path' => $path, 'type' => 'before', 'uploaded_by' => $actor->id]);
                    }
                    $rework->touch();
                    app(DamageReportWorkflow::class)->history($rework, $actor, $rework->status, $rework->status, 'Keluhan perbaikan ulang dari '.$report->nomor_tiket.' digabungkan ke laporan berjalan.');
                } else {
                    $rework = LaporanKerusakan::create([
                        'nomor_tiket' => LaporanKerusakan::generateReportNumber($report->gedung, $report->kamar, $report->fasilitasUmum),
                        'gedung_id' => $report->gedung_id,
                        'kamar_id' => $report->kamar_id,
                        'fasilitas_umum_id' => $report->fasilitas_umum_id,
                        'aset_id' => $targetItem?->aset_id ?? $report->aset_id,
                        'dilaporkan_oleh' => $actor->id,
                        'source' => 'resident',
                        'location_label' => $targetItem?->location_label ?? $report->location_label,
                        'deskripsi' => $reworkDescription,
                        'status' => Status::MenungguTriage,
                        'tanggal_lapor' => now(),
                    ]);
                    $reworkItem = $rework->items()->create([
                        'aset_id' => $targetItem?->aset_id ?? $report->aset_id,
                        'reported_by' => $actor->id,
                        'description' => $reworkDescription,
                        'location_label' => $targetItem?->location_label ?? $report->location_label,
                        'is_new' => true,
                    ]);
                    foreach ($paths as $path) {
                        $this->privatePath($path);
                        $rework->photos()->create(['item_id' => $reworkItem->id, 'path' => $path, 'type' => 'before', 'uploaded_by' => $actor->id]);
                    }
                    app(DamageReportWorkflow::class)->history($rework, $actor, null, Status::MenungguTriage, 'Permohonan perbaikan ulang dari '.$report->nomor_tiket.'.');
                }
                $reworkId = $rework->id;
            }
            $complaint = $report->complaints()->create([
                'user_id' => $actor->id,
                'item_id' => $itemId,
                'reason' => trim($reason),
                'rating' => $rating,
                'rework_report_id' => $reworkId,
                'request_key' => $key,
            ]);
            if ($rating !== null && $report->teknisi_id && ! $report->penilaian()->exists()) {
                $kuesioner = Kuesioner::where('status', 'aktif')->where('jenis', 'penilaian_teknisi')->with('pertanyaan')->first();
                if ($kuesioner && $kuesioner->pertanyaan->isNotEmpty()) {
                    $answers = [];
                    foreach ($kuesioner->pertanyaan as $question) {
                        if ($question->tipe_jawaban === 'skala') {
                            $min = (float) ($question->skor_minimal ?? 1);
                            $max = (float) ($question->skor_maksimal ?? 5);
                            $answers[$question->id] = ['nilai_skor' => round($min + (($rating - 1) / 4) * ($max - $min), 2)];
                        } else {
                            $answers[$question->id] = ['jawaban_teks' => trim($reason)];
                        }
                    }
                    $penilaian = PenilaianTeknisi::create([
                        'laporan_kerusakan_id' => $report->id,
                        'kuesioner_id' => $kuesioner->id,
                        'teknisi_id' => $report->teknisi_id,
                        'dinilai_oleh' => $actor->id,
                        'status' => 'draft',
                        'catatan_umum' => trim($reason),
                    ]);
                    $penilaian->setRelation('kuesioner', $kuesioner);
                    app(QuestionnaireScoringService::class)->finalize($penilaian, $answers);
                }
            }
            app(DamageReportWorkflow::class)->history($report, $actor, $report->status, $report->status, 'Komplain ulang diajukan: '.trim($reason));

            return $complaint;
        }, 3);
    }

    public function rate(LaporanKerusakan $report, User $actor, int $rating, ?string $note = null): PenilaianTeknisi
    {
        return DB::transaction(function () use ($report, $actor, $rating, $note): PenilaianTeknisi {
            $report = app(DamageReportWorkflow::class)->locked($report);
            Gate::forUser($actor)->authorize('view', $report);
            abort_unless($actor->status === 'aktif' && $actor->hasRole('mahasiswa') && $report->status === Status::Selesai, 403);

            if ($rating < 1 || $rating > 5) {
                throw ValidationException::withMessages(['rating' => 'Rating harus antara 1 sampai 5 bintang.']);
            }
            if ($report->penilaian()->exists()) {
                throw ValidationException::withMessages(['rating' => 'Anda sudah memberikan rating untuk perbaikan ini.']);
            }

            $technicianId = $report->teknisi_id ?? $report->assignments()->latest('assigned_at')->value('technician_id');
            if (! $technicianId) {
                throw ValidationException::withMessages(['rating' => 'Belum ada teknisi yang tercatat pada perbaikan ini.']);
            }

            $kuesioner = Kuesioner::where('status', 'aktif')->where('jenis', 'penilaian_teknisi')->with('pertanyaan')->first();
            if (! $kuesioner) {
                $kuesioner = Kuesioner::create([
                    'kode' => 'K-RATING-'.Str::upper(Str::random(6)),
                    'nama' => 'Penilaian Hasil Perbaikan Teknisi',
                    'jenis' => 'penilaian_teknisi',
                    'versi' => 1,
                    'status' => 'aktif',
                    'dibuat_oleh' => $actor->id,
                ]);
            }
            if ($kuesioner->pertanyaan->isEmpty()) {
                $kuesioner->pertanyaan()->create([
                    'kode_pertanyaan' => 'Q1',
                    'teks_pertanyaan' => 'Kualitas hasil perbaikan teknisi',
                    'tipe_jawaban' => 'skala',
                    'bobot' => 1,
                    'skor_minimal' => 1,
                    'skor_maksimal' => 5,
                    'wajib' => true,
                    'urutan' => 1,
                ]);
                $kuesioner->load('pertanyaan');
            }

            $trimmedNote = filled($note) ? trim((string) $note) : null;
            $answers = [];
            foreach ($kuesioner->pertanyaan as $question) {
                if ($question->tipe_jawaban === 'skala') {
                    $min = (float) ($question->skor_minimal ?? 1);
                    $max = (float) ($question->skor_maksimal ?? 5);
                    $answers[$question->id] = ['nilai_skor' => round($min + (($rating - 1) / 4) * ($max - $min), 2)];
                } else {
                    $answers[$question->id] = ['jawaban_teks' => $trimmedNote ?? 'Penilaian bintang '.$rating.'/5'];
                }
            }

            $penilaian = PenilaianTeknisi::create([
                'laporan_kerusakan_id' => $report->id,
                'kuesioner_id' => $kuesioner->id,
                'teknisi_id' => $technicianId,
                'dinilai_oleh' => $actor->id,
                'status' => 'draft',
                'catatan_umum' => $trimmedNote,
            ]);
            $penilaian->setRelation('kuesioner', $kuesioner);
            $final = app(QuestionnaireScoringService::class)->finalize($penilaian, $answers);

            app(DamageReportWorkflow::class)->history(
                $report,
                $actor,
                $report->status,
                $report->status,
                'Penghuni memberikan rating '.$rating.'/5 bintang'.($trimmedNote ? ': '.$trimmedNote : '.'),
            );

            return $final;
        }, 3);
    }

    private function privatePath(string $path): void
    {
        if ($path === '' || Str::startsWith($path, ['/', '\\', 'public/', 'http://', 'https://']) || str_contains($path, '..')) {
            throw ValidationException::withMessages(['photos' => 'Foto harus berada pada penyimpanan privat.']);
        }
    }
}
