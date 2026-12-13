<?php

namespace Database\Seeders;

use App\Enums\CheckoutRequestStatus;
use App\Enums\ClientProfileCategory;
use App\Enums\KondisiAset;
use App\Enums\LaporanKerusakanStatus;
use App\Enums\RoomInspectionStatus;
use App\Enums\TagihanStatus;
use App\Models\Aset;
use App\Models\CheckoutRequest;
use App\Models\City;
use App\Models\DamageReportItem;
use App\Models\Departemen;
use App\Models\Faculty;
use App\Models\FasilitatorWilayah;
use App\Models\Gedung;
use App\Models\Kamar;
use App\Models\Lantai;
use App\Models\LaporanKerusakan;
use App\Models\MahasiswaProfil;
use App\Models\PaymentBankAccount;
use App\Models\Pembayaran;
use App\Models\PenempatanKamar;
use App\Models\Periode;
use App\Models\Prodi;
use App\Models\RoomInspection;
use App\Models\Tagihan;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class FullBusinessUatSeeder extends Seeder
{
    /**
     * Tiny valid 1x1 PNG binary (base64) for seeded UAT payment proof previews.
     */
    private const SAMPLE_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    public function run(): void
    {
        $this->call(ResidenceRegistrationUatSeeder::class);

        $password = 'password';

        DB::transaction(function () use ($password): void {
            $period = Periode::where('status', 'aktif')->firstOrFail();
            $intake = (int) ($period->angkatan_maba ?: date('Y'));
            $cityId = City::query()->value('id');

            $faculty = Faculty::firstOrCreate(['name' => 'Fakultas UAT Pendaftaran']);
            $department = Departemen::firstOrCreate(['name' => 'Departemen UAT Pendaftaran', 'faculty_id' => $faculty->id]);
            $prodiS1 = Prodi::firstOrCreate(['name' => 'Program UAT S1', 'departemen_id' => $department->id, 'jenjang' => 'S1']);

            $fasilitator = User::where('email', 'uat.fasilitator@unand.ac.id')->first();
            $teknisi = User::where('email', 'uat.teknisi@unand.ac.id')->first();
            $pengelola = User::where('email', 'uat.pengelola@unand.ac.id')->first();

            $building = $fasilitator
                ? FasilitatorWilayah::where('user_id', $fasilitator->id)->with('gedung')->first()?->gedung
                : null;
            $building ??= Gedung::where('gender_peruntukan', 'perempuan')->orderBy('kode_gedung')->firstOrFail();

            $floor = Lantai::where('gedung_id', $building->id)->orderBy('nomor_lantai')->first()
                ?? Lantai::create(['gedung_id' => $building->id, 'nomor_lantai' => 1, 'nama_lantai' => 'Lantai 1']);

            $findOrCreateUatRoom = function (string $code, int $capacity = 4) use ($building, $floor): Kamar {
                $existing = Kamar::where('lantai_id', $floor->id)->where('nomor_kamar', $code)->first();
                if ($existing) {
                    return $existing;
                }

                $candidate = Kamar::whereHas('lantai', fn ($q) => $q->where('gedung_id', $building->id))
                    ->where('status', '!=', 'maintenance')
                    ->where('kapasitas', '>=', 1)
                    ->whereDoesntHave('penempatanKamar', fn ($q) => $q->where('status', 'aktif'))
                    ->orderBy('nomor_kamar')
                    ->first();

                if ($candidate) {
                    return $candidate;
                }

                return Kamar::create([
                    'lantai_id' => $floor->id,
                    'nomor_kamar' => $code,
                    'tipe_kamar' => 'standar',
                    'kapasitas' => $capacity,
                    'tarif_per_periode' => 2500000,
                    'status' => 'kosong',
                ]);
            };

            $ensureRoomAssets = static function (Kamar $room, string $prefix): void {
                $defaults = [
                    ['code' => $prefix.'-DPN', 'name' => 'Dipan Tempat Tidur', 'kategori' => 'Furnitur', 'jumlah' => 2, 'nilai' => 850000],
                    ['code' => $prefix.'-LMR', 'name' => 'Lemari Pakaian', 'kategori' => 'Furnitur', 'jumlah' => 2, 'nilai' => 650000],
                    ['code' => $prefix.'-MJA', 'name' => 'Meja Belajar', 'kategori' => 'Furnitur', 'jumlah' => 2, 'nilai' => 450000],
                ];
                foreach ($defaults as $asset) {
                    Aset::firstOrCreate(
                        ['kode_inventaris' => $asset['code']],
                        [
                            'kamar_id' => $room->id,
                            'nama_aset' => $asset['name'],
                            'kategori' => $asset['kategori'],
                            'jumlah' => $asset['jumlah'],
                            'kondisi' => KondisiAset::Baik,
                            'nilai_aset' => $asset['nilai'],
                        ],
                    );
                }
            };

            $upsertResident = function (array $spec) use ($password, $prodiS1, $period, $cityId): array {
                $user = User::firstOrCreate(
                    ['email' => $spec['email']],
                    [
                        'nim_nip' => $spec['nim'],
                        'nama' => $spec['nama'],
                        'password' => $password,
                        'no_hp' => $spec['no_hp'] ?? '081234560000',
                        'gender' => 'perempuan',
                        'status' => 'aktif',
                        'email_verified_at' => now(),
                        'client_profile_category' => ClientProfileCategory::LocalNonKipk,
                    ],
                );
                $user->forceFill([
                    'password' => $password,
                    'status' => 'aktif',
                    'email_verified_at' => now(),
                    'client_profile_category' => ClientProfileCategory::LocalNonKipk,
                ])->save();
                if (! $user->hasRole('mahasiswa')) {
                    $user->assignRole('mahasiswa');
                }

                $profile = MahasiswaProfil::firstOrCreate(
                    ['user_id' => $user->id],
                    [
                        'prodi_id' => $prodiS1->id,
                        'angkatan' => (string) $spec['angkatan'],
                        'periode_id' => $period->id,
                        'barcode_code' => 'UAT-'.$spec['nim'],
                        'nik' => '1371010101'.$spec['nim_suffix'],
                        'city_id' => $cityId,
                        'alamat' => 'Kampus Unand Limau Manis, Padang',
                        'agama' => $spec['agama'] ?? 'islam',
                        'status_huni' => $spec['status_huni'],
                    ],
                );
                $profile->update([
                    'agama' => $spec['agama'] ?? 'islam',
                    'angkatan' => (string) $spec['angkatan'],
                    'periode_id' => $period->id,
                ]);

                return [$user, $profile];
            };

            $ensureActivePlacement = static function (MahasiswaProfil $profile, Kamar $room, Periode $period, ?User $officer): PenempatanKamar {
                $placement = PenempatanKamar::where('mahasiswa_id', $profile->id)
                    ->where('status', 'aktif')
                    ->first();

                if (! $placement) {
                    $placement = PenempatanKamar::create([
                        'mahasiswa_id' => $profile->id,
                        'kamar_id' => $room->id,
                        'periode_id' => $period->id,
                        'tanggal_mulai' => now()->subDays(14)->toDateString(),
                        'tanggal_selesai' => now()->addMonths(10)->toDateString(),
                        'status' => 'aktif',
                        'diproses_oleh' => $officer?->id,
                        'catatan' => 'Penempatan UAT operasional siap pakai.',
                    ]);
                }

                $profile->update(['status_huni' => 'aktif']);

                $activeCount = PenempatanKamar::where('kamar_id', $placement->kamar_id)
                    ->where('status', 'aktif')
                    ->count();
                $targetRoom = Kamar::find($placement->kamar_id);
                if ($targetRoom && $targetRoom->status !== 'maintenance') {
                    if ($targetRoom->kapasitas < $activeCount) {
                        $targetRoom->kapasitas = $activeCount;
                    }
                    $targetRoom->status = $activeCount >= $targetRoom->kapasitas ? 'penuh' : 'terisi_sebagian';
                    $targetRoom->save();
                }

                return $placement;
            };

            // 1. Mahasiswa Binaan Muslim — siap Absensi QR & Perizinan
            [, $binaanMuslim] = $upsertResident([
                'email' => 'uat.binaan.muslim@student.unand.ac.id',
                'nim' => substr((string) $intake, -2).'99770001',
                'nim_suffix' => '000001',
                'nama' => 'UAT Binaan Muslim (Absensi & Izin)',
                'no_hp' => '081234560001',
                'angkatan' => $intake,
                'agama' => 'islam',
                'status_huni' => 'aktif',
            ]);
            $roomAbsensi = $findOrCreateUatRoom('UAT-01', 4);
            $ensureActivePlacement($binaanMuslim, $roomAbsensi, $period, $fasilitator);

            // 2. Mahasiswa Binaan Non-Muslim — siap Absensi Ibadah Akhir Pekan (Sabtu/Minggu)
            [, $binaanNonMuslim] = $upsertResident([
                'email' => 'uat.binaan.nonmuslim@student.unand.ac.id',
                'nim' => substr((string) $intake, -2).'99770002',
                'nim_suffix' => '000002',
                'nama' => 'UAT Binaan Non-Muslim (Ibadah)',
                'no_hp' => '081234560002',
                'angkatan' => $intake,
                'agama' => 'kristen',
                'status_huni' => 'aktif',
            ]);
            $ensureActivePlacement($binaanNonMuslim, $roomAbsensi, $period, $fasilitator);

            // 3. Penghuni Pelaporan Kerusakan + 1 Tiket Siap Diambil Teknisi + 1 Tiket Selesai (Siap Rating/Komplain)
            [$laporUser, $laporProfile] = $upsertResident([
                'email' => 'uat.lapor.rusak@student.unand.ac.id',
                'nim' => substr((string) $intake, -2).'99770003',
                'nim_suffix' => '000003',
                'nama' => 'UAT Penghuni Lapor Kerusakan',
                'no_hp' => '081234560003',
                'angkatan' => $intake,
                'agama' => 'islam',
                'status_huni' => 'aktif',
            ]);
            $roomLapor = $findOrCreateUatRoom('UAT-02', 4);
            $ensureRoomAssets($roomLapor, 'UAT-AST-R2');
            $laporPlacement = $ensureActivePlacement($laporProfile, $roomLapor, $period, $fasilitator);
            $laporRoom = Kamar::with('lantai.gedung')->findOrFail($laporPlacement->kamar_id);

            $openTicketNumber = 'UAT-0001/'.$building->kode_gedung.'/'.$laporRoom->nomor_kamar.'/'.date('Y');
            $openReport = LaporanKerusakan::firstOrCreate(
                ['nomor_tiket' => $openTicketNumber],
                [
                    'gedung_id' => $building->id,
                    'kamar_id' => $laporRoom->id,
                    'dilaporkan_oleh' => $laporUser->id,
                    'deskripsi' => 'Keran kamar mandi menetes terus sejak kemarin',
                    'status' => LaporanKerusakanStatus::MenungguTriage,
                    'tanggal_lapor' => now()->subHours(3),
                    'source' => 'resident',
                    'location_label' => 'Kamar '.$laporRoom->nomor_kamar,
                    'priority' => 'sedang',
                ],
            );
            if (! $openReport->items()->exists()) {
                DamageReportItem::create([
                    'laporan_kerusakan_id' => $openReport->id,
                    'reported_by' => $laporUser->id,
                    'description' => 'Keran kamar mandi menetes terus',
                    'location_label' => 'Kamar mandi dalam',
                    'is_new' => false,
                ]);
            }

            $doneTicketNumber = 'UAT-0002/'.$building->kode_gedung.'/'.$laporRoom->nomor_kamar.'/'.date('Y');
            $doneReport = LaporanKerusakan::firstOrCreate(
                ['nomor_tiket' => $doneTicketNumber],
                [
                    'gedung_id' => $building->id,
                    'kamar_id' => $laporRoom->id,
                    'dilaporkan_oleh' => $laporUser->id,
                    'teknisi_id' => $teknisi?->id,
                    'deskripsi' => 'Lampu utama kamar redup berkedip',
                    'status' => LaporanKerusakanStatus::Selesai,
                    'tanggal_lapor' => now()->subDays(3),
                    'tanggal_selesai' => now()->subDay(),
                    'catatan_penyelesaian' => 'Bola lampu LED 15W sudah diganti baru dan menyala normal.',
                    'source' => 'resident',
                    'location_label' => 'Kamar '.$laporRoom->nomor_kamar,
                    'priority' => 'rendah',
                ],
            );
            if (! $doneReport->items()->exists()) {
                DamageReportItem::create([
                    'laporan_kerusakan_id' => $doneReport->id,
                    'reported_by' => $laporUser->id,
                    'description' => 'Lampu utama kamar redup berkedip',
                    'location_label' => 'Plafon tengah kamar',
                    'completed_at' => now()->subDay(),
                    'completed_by' => $teknisi?->id,
                    'completion_note' => 'Sudah diganti LED baru.',
                    'is_new' => false,
                ]);
            }

            // 4. Penghuni Check-out Mahasiswa Binaan (siap klik Ajukan Check-out)
            [, $coBinaan] = $upsertResident([
                'email' => 'uat.co.binaan@student.unand.ac.id',
                'nim' => substr((string) $intake, -2).'99770004',
                'nim_suffix' => '000004',
                'nama' => 'UAT Check-out Binaan',
                'no_hp' => '081234560004',
                'angkatan' => $intake,
                'agama' => 'islam',
                'status_huni' => 'aktif',
            ]);
            $roomCoBinaan = $findOrCreateUatRoom('UAT-03', 4);
            $ensureRoomAssets($roomCoBinaan, 'UAT-AST-R3');
            $ensureActivePlacement($coBinaan, $roomCoBinaan, $period, $fasilitator);

            // 5. Penghuni Check-out Mahasiswa Hunian (angkatan senior, siap klik Ajukan Check-out)
            [, $coHunian] = $upsertResident([
                'email' => 'uat.co.hunian@student.unand.ac.id',
                'nim' => substr((string) ($intake - 1), -2).'99770005',
                'nim_suffix' => '000005',
                'nama' => 'UAT Check-out Hunian',
                'no_hp' => '081234560005',
                'angkatan' => $intake - 1,
                'agama' => 'islam',
                'status_huni' => 'aktif',
            ]);
            $roomCoHunian = $findOrCreateUatRoom('UAT-04', 4);
            $ensureRoomAssets($roomCoHunian, 'UAT-AST-R4');
            $ensureActivePlacement($coHunian, $roomCoHunian, $period, $fasilitator);

            // 6. Antrean Inspeksi Check-out Siap Periksa untuk Role GO (uat.inspeksi@unand.ac.id)
            [, $coInspeksi] = $upsertResident([
                'email' => 'uat.co.inspeksi@student.unand.ac.id',
                'nim' => substr((string) $intake, -2).'99770006',
                'nim_suffix' => '000006',
                'nama' => 'UAT Siap Inspeksi GO',
                'no_hp' => '081234560006',
                'angkatan' => $intake,
                'agama' => 'islam',
                'status_huni' => 'aktif',
            ]);
            $roomCoInspeksi = $findOrCreateUatRoom('UAT-05', 2);
            $ensureRoomAssets($roomCoInspeksi, 'UAT-AST-R5');
            $coInspeksiPlacement = $ensureActivePlacement($coInspeksi, $roomCoInspeksi, $period, $fasilitator);

            $checkoutReq = CheckoutRequest::firstOrCreate(
                [
                    'mahasiswa_id' => $coInspeksi->id,
                    'penempatan_kamar_id' => $coInspeksiPlacement->id,
                ],
                [
                    'status' => CheckoutRequestStatus::Diajukan,
                    'alasan' => 'Masa tinggal periode ini selesai (data UAT siap inspeksi GO).',
                    'diajukan_at' => now()->subHours(2),
                ],
            );
            RoomInspection::firstOrCreate(
                ['checkout_request_id' => $checkoutReq->id],
                ['status' => RoomInspectionStatus::Menunggu],
            );

            // Siapkan sample file bukti pembayaran di disk lokal
            $proofNormalPath = 'bukti-pembayaran/uat-bukti-normal.png';
            $proofLebihPath = 'bukti-pembayaran/uat-bukti-lebih.png';
            if (! Storage::disk('local')->exists($proofNormalPath)) {
                Storage::disk('local')->put($proofNormalPath, (string) base64_decode(self::SAMPLE_PNG_BASE64));
            }
            if (! Storage::disk('local')->exists($proofLebihPath)) {
                Storage::disk('local')->put($proofLebihPath, (string) base64_decode(self::SAMPLE_PNG_BASE64));
            }
            $bankAccount = PaymentBankAccount::where('is_active', true)->first();

            // 7. Verifikasi Pembayaran Normal (nominal pas Rp 2.500.000, menunggu verifikasi)
            [, $bayarNormal] = $upsertResident([
                'email' => 'uat.bayar.normal@student.unand.ac.id',
                'nim' => substr((string) $intake, -2).'99770007',
                'nim_suffix' => '000007',
                'nama' => 'UAT Verifikasi Bayar Normal',
                'no_hp' => '081234560007',
                'angkatan' => $intake,
                'agama' => 'islam',
                'status_huni' => 'calon',
            ]);
            $invoiceNormal = Tagihan::firstOrCreate(
                ['nomor' => 'UAT-INV-NORMAL-001'],
                [
                    'mahasiswa_id' => $bayarNormal->id,
                    'status' => TagihanStatus::Terbit,
                    'mata_uang' => 'IDR',
                    'tanggal_terbit' => today(),
                    'jatuh_tempo' => today()->addDays(7),
                    'subtotal' => 2500000,
                    'total_penyesuaian' => 0,
                    'total' => 2500000,
                    'total_dibayar' => 0,
                ],
            );
            Pembayaran::firstOrCreate(
                ['kode_transaksi' => 'UAT-PAY-NORMAL-001'],
                [
                    'tagihan_id' => $invoiceNormal->id,
                    'mahasiswa_id' => $bayarNormal->id,
                    'jenis_pembayaran' => 'sewa_asrama',
                    'nominal' => 2500000,
                    'termin_ke' => 1,
                    'metode_pembayaran' => 'transfer_bank',
                    'payment_bank_account_id' => $bankAccount?->id,
                    'rekening_tujuan' => $bankAccount ? ($bankAccount->bank_name.' - '.$bankAccount->account_number) : 'BSI - 7004496277 a.n. PN UNAND DPUB',
                    'nama_bank' => 'BSI',
                    'nomor_rekening_pengirim' => '7123456789',
                    'atas_nama_pengirim' => 'UAT Verifikasi Bayar Normal',
                    'bukti_transfer_path' => $proofNormalPath,
                    'status' => 'menunggu_verifikasi',
                    'tanggal_bayar' => now()->subHour(),
                ],
            );

            // 8. Verifikasi Pembayaran Lebih Bayar (Tagihan Rp 500.000, Transfer Rp 600.000 -> Refund Rp 100.000)
            [, $bayarLebih] = $upsertResident([
                'email' => 'uat.bayar.lebih@student.unand.ac.id',
                'nim' => substr((string) $intake, -2).'99770008',
                'nim_suffix' => '000008',
                'nama' => 'UAT Bayar Lebih (Tes Refund)',
                'no_hp' => '081234560008',
                'angkatan' => $intake,
                'agama' => 'islam',
                'status_huni' => 'calon',
            ]);
            $invoiceLebih = Tagihan::firstOrCreate(
                ['nomor' => 'UAT-INV-LEBIH-001'],
                [
                    'mahasiswa_id' => $bayarLebih->id,
                    'status' => TagihanStatus::Terbit,
                    'mata_uang' => 'IDR',
                    'tanggal_terbit' => today(),
                    'jatuh_tempo' => today()->addDays(7),
                    'subtotal' => 500000,
                    'total_penyesuaian' => 0,
                    'total' => 500000,
                    'total_dibayar' => 0,
                ],
            );
            Pembayaran::firstOrCreate(
                ['kode_transaksi' => 'UAT-PAY-LEBIH-001'],
                [
                    'tagihan_id' => $invoiceLebih->id,
                    'mahasiswa_id' => $bayarLebih->id,
                    'jenis_pembayaran' => 'sewa_asrama',
                    'nominal' => 600000,
                    'termin_ke' => 1,
                    'metode_pembayaran' => 'transfer_bank',
                    'payment_bank_account_id' => $bankAccount?->id,
                    'rekening_tujuan' => $bankAccount ? ($bankAccount->bank_name.' - '.$bankAccount->account_number) : 'BSI - 7004496277 a.n. PN UNAND DPUB',
                    'nama_bank' => 'BSI',
                    'nomor_rekening_pengirim' => '7987654321',
                    'atas_nama_pengirim' => 'UAT Bayar Lebih',
                    'bukti_transfer_path' => $proofLebihPath,
                    'status' => 'menunggu_verifikasi',
                    'tanggal_bayar' => now()->subMinutes(30),
                ],
            );

            // 9. Eks-Penghuni Siap Ajukan Surat Bebas Asrama (sudah keluar, 0 tunggakan)
            [, $bebasAsrama] = $upsertResident([
                'email' => 'uat.bebas.asrama@student.unand.ac.id',
                'nim' => substr((string) ($intake - 1), -2).'99770009',
                'nim_suffix' => '000009',
                'nama' => 'UAT Eks-Penghuni (Bebas Asrama)',
                'no_hp' => '081234560009',
                'angkatan' => $intake - 1,
                'agama' => 'islam',
                'status_huni' => 'keluar',
            ]);
            if (! PenempatanKamar::where('mahasiswa_id', $bebasAsrama->id)->exists()) {
                PenempatanKamar::create([
                    'mahasiswa_id' => $bebasAsrama->id,
                    'kamar_id' => $roomAbsensi->id,
                    'periode_id' => $period->id,
                    'tanggal_mulai' => now()->subYear()->toDateString(),
                    'tanggal_selesai' => now()->subMonth()->toDateString(),
                    'status' => 'berakhir',
                    'diproses_oleh' => $pengelola !== null ? $pengelola->id : ($fasilitator !== null ? $fasilitator->id : null),
                    'catatan' => 'Riwayat tinggal selesai (siap uji Surat Bebas Asrama).',
                ]);
            }
            $bebasAsrama->update(['status_huni' => 'keluar']);
            Tagihan::firstOrCreate(
                ['nomor' => 'UAT-INV-BEBAS-001'],
                [
                    'mahasiswa_id' => $bebasAsrama->id,
                    'status' => TagihanStatus::Lunas,
                    'mata_uang' => 'IDR',
                    'tanggal_terbit' => today()->subYear(),
                    'jatuh_tempo' => today()->subMonths(11),
                    'subtotal' => 2500000,
                    'total_penyesuaian' => 0,
                    'total' => 2500000,
                    'total_dibayar' => 2500000,
                ],
            );
        });
    }
}
