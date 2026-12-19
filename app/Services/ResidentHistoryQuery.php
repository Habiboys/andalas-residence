<?php

namespace App\Services;

use App\Actions\Registration\CreateTemporaryStay;
use App\Models\Gedung;
use App\Models\LegacyResident;
use App\Models\PenempatanKamar;
use Illuminate\Support\Collection;

class ResidentHistoryQuery
{
    /**
     * Build year-by-year resident history records across all buildings (current placements, ended placements, and legacy alumni archives).
     *
     * @param  array{year?: string, gedung_id?: string, status?: string, search?: string}  $filters
     * @return array{
     *     records: list<array<string, mixed>>,
     *     yearly_summary: list<array<string, mixed>>,
     *     years: list<int>,
     *     gedung: list<array{id: string, kode_gedung: string, nama_gedung: string}>
     * }
     */
    public function fetch(array $filters = []): array
    {
        $yearFilter = trim((string) ($filters['year'] ?? ''));
        $gedungFilter = trim((string) ($filters['gedung_id'] ?? ''));
        $statusFilter = trim((string) ($filters['status'] ?? ''));
        $search = mb_strtolower(trim((string) ($filters['search'] ?? '')), 'UTF-8');

        $buildings = Gedung::query()
            ->orderBy('kode_gedung')
            ->get(['id', 'kode_gedung', 'nama_gedung']);
        $buildingMap = $buildings->keyBy('id');

        $profileSummary = app(UserProfileSummary::class);

        $placements = PenempatanKamar::query()
            ->whereHas('mahasiswa', fn ($q) => $q->whereDoesntHave('user.roles', fn ($r) => $r->where('name', CreateTemporaryStay::OCCUPANT_ROLE)))
            ->with([
                'mahasiswa.user.roles',
                'mahasiswa.prodi',
                'kamar.lantai.gedung',
                'periode',
            ])
            ->orderByDesc('tanggal_mulai')
            ->get();

        $placementRecords = $placements->map(function (PenempatanKamar $placement) use ($profileSummary): array {
            $student = $placement->mahasiswa;
            $user = $student?->user;
            if ($user !== null && $student !== null) {
                $user->setRelation('mahasiswaProfil', $student);
            }
            $summary = $user !== null ? $profileSummary->forUser($user) : ['category' => '-'];
            $room = $placement->kamar;
            $building = $room?->lantai?->gedung;

            $year = $placement->periode?->tanggal_mulai?->year
                ?? $placement->tanggal_mulai?->year
                ?? (int) now()->year;
            $periodLabel = $placement->periode?->nama_periode ?? (string) $year;

            return [
                'id' => 'placement-'.$placement->id,
                'resident_id' => $student?->id,
                'source' => 'sistem',
                'year' => (int) $year,
                'period_label' => $periodLabel,
                'gedung_id' => $building?->id ?? '',
                'gedung_kode' => $building?->kode_gedung ?? '-',
                'gedung_nama' => $building?->nama_gedung ?? '-',
                'kamar_nomor' => $room?->nomor_kamar ?? '-',
                'nama' => $user?->nama ?? '-',
                'nim_nip' => $user?->nim_nip ?? '-',
                'email' => $user?->email ?? '-',
                'no_hp' => $user?->no_hp ?? '-',
                'gender' => $user?->gender ?? '',
                'kategori' => $summary['category'] ?? '-',
                'prodi' => $student?->prodi?->name ?? '-',
                'angkatan' => $student?->angkatan ? (string) $student->angkatan : '-',
                'tanggal_mulai' => $placement->tanggal_mulai?->toDateString(),
                'tanggal_selesai' => $placement->tanggal_selesai?->toDateString(),
                'status' => (string) $placement->status,
            ];
        });

        $legacyRecords = LegacyResident::query()
            ->orderByDesc('angkatan')
            ->get()
            ->map(function (LegacyResident $legacy) use ($buildingMap): array {
                $building = $legacy->gedung_id ? $buildingMap->get($legacy->gedung_id) : null;
                $year = $legacy->checked_out_at?->year ?? (int) $legacy->angkatan;

                return [
                    'id' => 'legacy-'.$legacy->id,
                    'resident_id' => null,
                    'source' => 'arsip_lama',
                    'year' => (int) $year,
                    'period_label' => 'Angkatan '.$legacy->angkatan.' (Arsip)',
                    'gedung_id' => $building?->id ?? '',
                    'gedung_kode' => $building?->kode_gedung ?? '-',
                    'gedung_nama' => $building?->nama_gedung ?? '-',
                    'kamar_nomor' => '-',
                    'nama' => $legacy->nama,
                    'nim_nip' => $legacy->nim,
                    'email' => '-',
                    'no_hp' => '-',
                    'gender' => '',
                    'kategori' => 'Alumni / Arsip Lama',
                    'prodi' => '-',
                    'angkatan' => (string) $legacy->angkatan,
                    'tanggal_mulai' => null,
                    'tanggal_selesai' => $legacy->checked_out_at?->toDateString(),
                    'status' => 'arsip',
                ];
            });

        /** @var Collection<int, array<string, mixed>> $all */
        $all = $placementRecords->concat($legacyRecords)
            ->sortByDesc(fn (array $row): string => sprintf('%04d-%s-%s', $row['year'], $row['tanggal_mulai'] ?? '0000-00-00', $row['nama']))
            ->values();

        $years = $all->pluck('year')->filter()->unique()->sortDesc()->values()->all();

        $filtered = $all->filter(function (array $row) use ($yearFilter, $gedungFilter, $statusFilter, $search): bool {
            if ($yearFilter !== '' && (string) $row['year'] !== $yearFilter) {
                return false;
            }
            if ($gedungFilter !== '' && $row['gedung_id'] !== $gedungFilter) {
                return false;
            }
            if ($statusFilter !== '' && $row['status'] !== $statusFilter) {
                return false;
            }
            if ($search !== '') {
                $haystack = mb_strtolower(implode(' ', [
                    $row['nama'],
                    $row['nim_nip'],
                    $row['email'],
                    $row['gedung_nama'],
                    $row['kamar_nomor'],
                    $row['prodi'],
                    $row['period_label'],
                ]), 'UTF-8');
                if (! str_contains($haystack, $search)) {
                    return false;
                }
            }

            return true;
        })->values();

        $yearlySummary = $filtered
            ->groupBy(fn (array $row): string => $row['year'].'|'.$row['gedung_id'])
            ->map(function (Collection $group): array {
                $first = $group->first();

                return [
                    'year' => (int) $first['year'],
                    'gedung_id' => $first['gedung_id'],
                    'gedung_kode' => $first['gedung_kode'],
                    'gedung_nama' => $first['gedung_nama'],
                    'total' => $group->count(),
                    'aktif' => $group->where('status', 'aktif')->count(),
                    'berakhir' => $group->where('status', 'berakhir')->count(),
                    'arsip' => $group->where('status', 'arsip')->count(),
                ];
            })
            ->sortBy([
                ['year', 'desc'],
                ['gedung_kode', 'asc'],
            ])
            ->values()
            ->all();

        return [
            'records' => $filtered->all(),
            'yearly_summary' => $yearlySummary,
            'years' => $years,
            'gedung' => $buildings->map(fn (Gedung $b): array => [
                'id' => $b->id,
                'kode_gedung' => $b->kode_gedung,
                'nama_gedung' => $b->nama_gedung,
            ])->values()->all(),
        ];
    }
}
