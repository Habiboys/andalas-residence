<?php

namespace App\Actions\Dev;

use App\Actions\Registration\CreateTemporaryStay;
use App\Models\Kamar;
use App\Models\MahasiswaProfil;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Throwable;

class ResetResidentAccounts
{
    /** @var list<string> */
    public const PROTECTED_ROLES = [
        'superadmin',
        'staff_admin',
        'admin_layanan',
        'fasilitator',
        'go',
        'teknisi',
        'admin_aset',
        'pimpinan',
        'orang_tua',
    ];

    /** @var list<string> */
    public const TARGET_ROLES = [
        'mahasiswa',
        CreateTemporaryStay::OCCUPANT_ROLE,
    ];

    /**
     * Query builder for all eligible non-staff resident accounts that can safely be reset.
     *
     * @return Builder<User>
     */
    public function eligibleUsersQuery(): Builder
    {
        return User::query()
            ->where(function (Builder $query): void {
                $query->whereHas('roles', static function (Builder $roles): void {
                    $roles->whereIn('name', self::TARGET_ROLES);
                })->orWhereHas('mahasiswaProfil');
            })
            ->whereDoesntHave('roles', static function (Builder $roles): void {
                $roles->whereIn('name', self::PROTECTED_ROLES);
            });
    }

    /**
     * Return a dry-run preview of how many accounts and transactional records will be affected.
     *
     * @param  list<string>  $userIds
     * @return array{
     *     scope: string,
     *     users_count: int,
     *     uat_users_count: int,
     *     profiles_count: int,
     *     counts: array<string, int>,
     *     total_records: int,
     *     affected_rooms: int,
     *     delete_accounts: bool,
     *     clear_attendance_sessions: bool,
     *     sample_users: list<array{id: string, nama: string, email: string, nim_nip: string|null, is_uat: bool}>
     * }
     */
    public function preview(
        string $scope,
        array $userIds = [],
        bool $deleteAccounts = false,
        bool $clearAttendanceSessions = false,
    ): array {
        $users = $this->resolveTargets($scope, $userIds);
        $targetUserIds = $users->pluck('id')->all();
        $profileIds = $this->profileIdsForUsers($targetUserIds);
        $graph = $this->collectGraph($targetUserIds, $profileIds, $scope === 'all_residents', $clearAttendanceSessions);

        $counts = [
            'pendaftaran' => count($graph['registration_ids']),
            'penempatan_kamar' => count($graph['placement_ids']),
            'tagihan' => count($graph['invoice_ids']),
            'pembayaran' => count($graph['payment_ids']),
            'dokumen_pendaftaran' => $this->countWhereIn('registration_documents', 'residence_registration_id', $graph['registration_ids']),
            'absensi' => $this->countAttendance($profileIds, $targetUserIds, $graph['session_ids']),
            'perizinan' => $this->countWhereIn('pengajuan_izin_pulang', 'mahasiswa_id', $profileIds),
            'laporan_kerusakan' => count($graph['damage_report_ids']),
            'checkout' => count($graph['checkout_ids']),
            'notifikasi' => $this->countNotifications($targetUserIds),
        ];

        return [
            'scope' => $scope,
            'users_count' => $users->count(),
            'uat_users_count' => $users->filter(static fn (User $u): bool => self::isUatEmail((string) $u->email))->count(),
            'profiles_count' => count($profileIds),
            'counts' => $counts,
            'total_records' => array_sum($counts),
            'affected_rooms' => count($graph['room_ids']),
            'delete_accounts' => $deleteAccounts,
            'clear_attendance_sessions' => $clearAttendanceSessions && $scope === 'all_residents',
            'sample_users' => $users->take(10)->map(static fn (User $u): array => [
                'id' => (string) $u->id,
                'nama' => (string) $u->nama,
                'email' => (string) $u->email,
                'nim_nip' => $u->nim_nip,
                'is_uat' => self::isUatEmail((string) $u->email),
            ])->values()->all(),
        ];
    }

    /**
     * Reset transactional records for the targeted resident accounts without touching master/CMS/staff data.
     *
     * @param  list<string>  $userIds
     * @return array{
     *     scope: string,
     *     users_reset: int,
     *     users_deleted: int,
     *     rooms_recalculated: int,
     *     files_deleted: int,
     *     deleted_counts: array<string, int>,
     *     target_emails: list<string>
     * }
     */
    public function handle(
        string $scope,
        array $userIds = [],
        bool $deleteAccounts = false,
        bool $clearAttendanceSessions = false,
    ): array {
        if (app()->isProduction()) {
            throw new RuntimeException('Fitur reset akun dinonaktifkan pada lingkungan production.');
        }

        $users = $this->resolveTargets($scope, $userIds);
        $targetUserIds = $users->pluck('id')->all();
        $targetEmails = $users->pluck('email')->map(static fn (mixed $e): string => (string) $e)->values()->all();

        if ($targetUserIds === []) {
            return [
                'scope' => $scope,
                'users_reset' => 0,
                'users_deleted' => 0,
                'rooms_recalculated' => 0,
                'files_deleted' => 0,
                'deleted_counts' => [],
                'target_emails' => [],
            ];
        }

        $result = $this->executeForTargets(
            targetUserIds: $targetUserIds,
            profileIds: $this->profileIdsForUsers($targetUserIds),
            deleteAccounts: $deleteAccounts,
            clearAll: $scope === 'all_residents',
            clearSessions: $clearAttendanceSessions && $scope === 'all_residents',
        );

        return [
            'scope' => $scope,
            'users_reset' => count($targetUserIds),
            'users_deleted' => $result['users_deleted'],
            'rooms_recalculated' => $result['rooms_recalculated'],
            'files_deleted' => $result['files_deleted'],
            'deleted_counts' => $result['deleted_counts'],
            'target_emails' => $targetEmails,
        ];
    }

    /**
     * Permanently delete a single resident profile and account along with all dependent
     * transactional records, freeing any active room placements and cleaning up uploaded files.
     *
     * @return array{
     *     users_deleted: int,
     *     rooms_recalculated: int,
     *     files_deleted: int,
     *     deleted_counts: array<string, int>
     * }
     */
    public function deleteSingleResident(MahasiswaProfil $mahasiswa): array
    {
        $mahasiswa->loadMissing('user.roles');
        $user = $mahasiswa->user;

        if ($user !== null && $user->hasAnyRole(self::PROTECTED_ROLES)) {
            throw ValidationException::withMessages([
                'mahasiswa' => 'Akun internal/staf tidak dapat dihapus melalui menu Data Penghuni.',
            ]);
        }

        $targetUserIds = $user !== null ? [(string) $user->id] : [];
        $profileIds = [(string) $mahasiswa->id];

        return $this->executeForTargets(
            targetUserIds: $targetUserIds,
            profileIds: $profileIds,
            deleteAccounts: true,
            clearAll: false,
            clearSessions: false,
        );
    }

    /**
     * @param  list<string>  $targetUserIds
     * @param  list<string>  $profileIds
     * @return array{
     *     users_deleted: int,
     *     rooms_recalculated: int,
     *     files_deleted: int,
     *     deleted_counts: array<string, int>
     * }
     */
    private function executeForTargets(
        array $targetUserIds,
        array $profileIds,
        bool $deleteAccounts,
        bool $clearAll,
        bool $clearSessions,
    ): array {
        $filesToDelete = [];
        $deletedCounts = [];
        $roomsRecalculated = 0;
        $usersDeleted = 0;

        DB::transaction(function () use (
            $targetUserIds,
            $profileIds,
            $deleteAccounts,
            $clearAll,
            $clearSessions,
            &$filesToDelete,
            &$deletedCounts,
            &$roomsRecalculated,
            &$usersDeleted,
        ): void {
            $graph = $this->collectGraph($targetUserIds, $profileIds, $clearAll, $clearSessions);
            $filesToDelete = $this->collectFilePaths($graph, $profileIds);

            $regIds = $graph['registration_ids'];
            $contractIds = $graph['contract_ids'];
            $applicationIds = $graph['application_ids'];
            $invoiceIds = $graph['invoice_ids'];
            $paymentIds = $graph['payment_ids'];
            $postedPaymentIds = $graph['posted_payment_ids'];
            $placementIds = $graph['placement_ids'];
            $checkoutIds = $graph['checkout_ids'];
            $inspectionIds = $graph['inspection_ids'];
            $reportIds = $graph['damage_report_ids'];
            $ratingIds = $graph['rating_ids'];
            $letterIds = $graph['letter_ids'];
            $sessionIds = $graph['session_ids'];
            $activityIds = $graph['activity_ids'];

            // 1. Free-residence letters (references checkout_requests with restrictOnDelete).
            $this->deleteWhereIn($deletedCounts, 'pengajuan_bebas_asrama_status_histories', 'pengajuan_id', $letterIds);
            $this->deleteWhereIn($deletedCounts, 'free_residence_letter_document_intents', 'pengajuan_id', $letterIds);
            $this->deleteWhereIn($deletedCounts, 'pengajuan_bebas_asrama', 'id', $letterIds);

            // 2. Checkout & room inspections (references penempatan_kamar with restrictOnDelete).
            $this->deleteWhereIn($deletedCounts, 'room_inspection_checklist_items', 'room_inspection_id', $inspectionIds);
            $this->deleteWhereIn($deletedCounts, 'room_inspection_findings', 'room_inspection_id', $inspectionIds);
            $this->deleteWhereIn($deletedCounts, 'room_inspections', 'id', $inspectionIds);
            $this->deleteWhereIn($deletedCounts, 'asset_clearances', 'checkout_request_id', $checkoutIds);
            $this->deleteWhereIn($deletedCounts, 'finance_clearances', 'checkout_request_id', $checkoutIds);
            $this->deleteWhereIn($deletedCounts, 'checkout_requests', 'id', $checkoutIds);

            // 3. Damage reports & technician ratings (strict child -> parent order for restrictOnDelete).
            $this->deleteWhereIn($deletedCounts, 'jawaban_penilaian_teknisi', 'penilaian_teknisi_id', $ratingIds);
            $this->deleteWhereIn($deletedCounts, 'penilaian_teknisi', 'id', $ratingIds);
            if ($deleteAccounts && $targetUserIds !== [] && $this->tableExists('penilaian_teknisi')) {
                $extraRatingIds = DB::table('penilaian_teknisi')->whereIn('dinilai_oleh', $targetUserIds)->pluck('id')->all();
                $this->deleteWhereIn($deletedCounts, 'jawaban_penilaian_teknisi', 'penilaian_teknisi_id', $extraRatingIds);
                $this->deleteWhereIn($deletedCounts, 'penilaian_teknisi', 'id', $extraRatingIds);
            }
            $this->deleteWhereIn($deletedCounts, 'damage_report_complaints', 'laporan_kerusakan_id', $reportIds);
            $this->deleteWhereIn($deletedCounts, 'damage_report_progress', 'laporan_kerusakan_id', $reportIds);
            $this->deleteWhereIn($deletedCounts, 'damage_report_confirmations', 'laporan_kerusakan_id', $reportIds);
            $this->deleteWhereIn($deletedCounts, 'damage_report_notifications', 'laporan_kerusakan_id', $reportIds);
            $this->deleteWhereIn($deletedCounts, 'damage_report_submissions', 'laporan_kerusakan_id', $reportIds);
            $this->deleteWhereIn($deletedCounts, 'laporan_kerusakan_photos', 'laporan_kerusakan_id', $reportIds);
            $this->deleteWhereIn($deletedCounts, 'laporan_kerusakan_status_histories', 'laporan_kerusakan_id', $reportIds);
            $this->deleteWhereIn($deletedCounts, 'laporan_kerusakan_assignments', 'laporan_kerusakan_id', $reportIds);
            if ($deleteAccounts && $targetUserIds !== []) {
                $extraItemIds = $this->tableExists('damage_report_items')
                    ? DB::table('damage_report_items')->whereIn('reported_by', $targetUserIds)->pluck('id')->all()
                    : [];
                $this->deleteWhereIn($deletedCounts, 'damage_report_complaints', 'item_id', $extraItemIds);
                $this->deleteWhereIn($deletedCounts, 'laporan_kerusakan_photos', 'item_id', $extraItemIds);
                $this->deleteWhereIn($deletedCounts, 'damage_report_complaints', 'user_id', $targetUserIds);
                $this->deleteWhereIn($deletedCounts, 'damage_report_progress', 'user_id', $targetUserIds);
                $this->deleteWhereIn($deletedCounts, 'damage_report_confirmations', 'user_id', $targetUserIds);
                $this->deleteWhereIn($deletedCounts, 'damage_report_notifications', 'user_id', $targetUserIds);
                $this->deleteWhereIn($deletedCounts, 'damage_report_submissions', 'user_id', $targetUserIds);
                $this->deleteWhereIn($deletedCounts, 'laporan_kerusakan_photos', 'uploaded_by', $targetUserIds);
                $this->deleteWhereIn($deletedCounts, 'laporan_kerusakan_status_histories', 'changed_by', $targetUserIds);
                $this->deleteWhereIn($deletedCounts, 'damage_report_items', 'reported_by', $targetUserIds);
                if ($this->tableExists('damage_report_items')) {
                    DB::table('damage_report_items')->whereIn('completed_by', $targetUserIds)->update(['completed_by' => null]);
                }
                if ($this->tableExists('laporan_kerusakan')) {
                    DB::table('laporan_kerusakan')->whereIn('cancelled_by', $targetUserIds)->update(['cancelled_by' => null]);
                }
            }
            $this->deleteWhereIn($deletedCounts, 'damage_report_items', 'laporan_kerusakan_id', $reportIds);
            $this->deleteWhereIn($deletedCounts, 'laporan_kerusakan', 'id', $reportIds);

            // 4. Attendance & leave monitoring.
            if ($this->tableExists('activity_attendances')) {
                $this->deleteWhereIn($deletedCounts, 'activity_attendances', 'mahasiswa_id', $profileIds);
                $this->deleteWhereIn($deletedCounts, 'activity_attendances', 'attendance_session_id', $sessionIds);
            }
            $this->deleteWhereIn($deletedCounts, 'attendance_attempts', 'mahasiswa_id', $profileIds);
            $this->deleteWhereIn($deletedCounts, 'attendance_attempts', 'attendance_session_id', $sessionIds);
            $this->deleteWhereIn($deletedCounts, 'attendance_participants', 'mahasiswa_id', $profileIds);
            $this->deleteWhereIn($deletedCounts, 'attendance_participants', 'attendance_session_id', $sessionIds);
            $this->deleteWhereIn($deletedCounts, 'attendance_monthly_status_overrides', 'mahasiswa_id', $profileIds);
            $this->deleteWhereIn($deletedCounts, 'absensi_sholat', 'mahasiswa_id', $profileIds);
            $this->deleteWhereIn($deletedCounts, 'non_muslim_worship_attendances', 'mahasiswa_id', $profileIds);
            $this->deleteWhereIn($deletedCounts, 'pengajuan_izin_pulang', 'mahasiswa_id', $profileIds);
            $this->deleteWhereIn($deletedCounts, 'kegiatan_partisipan', 'user_id', $targetUserIds);
            if ($clearSessions) {
                $this->deleteWhereIn($deletedCounts, 'attendance_sessions', 'id', $sessionIds);
                $this->deleteWhereIn($deletedCounts, 'kegiatan', 'id', $activityIds);
            }

            // 5. Resident service orders (references penempatan_kamar with restrictOnDelete).
            $this->deleteWhereIn($deletedCounts, 'pesanan_laundry', 'penempatan_kamar_id', $placementIds);
            $this->deleteWhereIn($deletedCounts, 'pesanan_galon', 'penempatan_kamar_id', $placementIds);

            // 6. Registration children & registrations (must precede penempatan_kamar, tagihan, contracts, applications).
            $this->deleteWhereIn($deletedCounts, 'room_invitations', 'residence_registration_id', $regIds);
            $this->deleteWhereIn($deletedCounts, 'room_invitations', 'sender_id', $targetUserIds);
            $this->deleteWhereIn($deletedCounts, 'room_invitations', 'invitee_id', $targetUserIds);
            $this->deleteWhereIn($deletedCounts, 'room_preferences', 'residence_registration_id', $regIds);
            $this->deleteWhereIn($deletedCounts, 'residence_registration_status_histories', 'residence_registration_id', $regIds);
            $this->deleteWhereIn($deletedCounts, 'registration_documents', 'residence_registration_id', $regIds);
            $this->deleteWhereIn($deletedCounts, 'residence_decisions', 'residence_registration_id', $regIds);
            $this->deleteWhereIn($deletedCounts, 'residence_cash_refunds', 'residence_registration_id', $regIds);
            if ($deleteAccounts) {
                $this->deleteWhereIn($deletedCounts, 'registration_documents', 'uploaded_by', $targetUserIds);
                $this->deleteWhereIn($deletedCounts, 'residence_decisions', 'requested_by', $targetUserIds);
            }
            $this->deleteWhereIn($deletedCounts, 'residence_registrations', 'id', $regIds);

            // Clean up amendments pointing to removed registrations/contracts.
            $amendmentSubjects = array_values(array_unique(array_merge($regIds, $contractIds)));
            $this->deleteWhereIn($deletedCounts, 'residence_amendments', 'subject_id', $amendmentSubjects);

            // Remove orphaned room_contracts (not referenced by any remaining registration).
            if ($contractIds !== [] && $this->tableExists('room_contracts')) {
                $stillUsedContracts = DB::table('residence_registrations')
                    ->whereIn('room_contract_id', $contractIds)
                    ->whereNotNull('room_contract_id')
                    ->pluck('room_contract_id')
                    ->all();
                $orphanContracts = array_values(array_diff($contractIds, $stillUsedContracts));
                $this->deleteWhereIn($deletedCounts, 'room_contracts', 'id', $orphanContracts);
            }

            // 7. Pending placements, placements, checkins, and residence histories.
            $this->deleteWhereIn($deletedCounts, 'pending_room_placements', 'penempatan_kamar_id', $placementIds);
            if ($deleteAccounts) {
                $this->deleteWhereIn($deletedCounts, 'pending_room_placements', 'matched_user_id', $targetUserIds);
            }
            $this->deleteWhereIn($deletedCounts, 'penempatan_kamar', 'id', $placementIds);
            $this->deleteWhereIn($deletedCounts, 'checkin', 'mahasiswa_id', $profileIds);
            $this->deleteWhereIn($deletedCounts, 'residence_histories', 'mahasiswa_id', $profileIds);

            // 8. Billing & payments (strict child -> parent order for restrictOnDelete).
            $this->deleteWhereIn($deletedCounts, 'payment_reminders', 'tagihan_id', $invoiceIds);
            $this->deleteWhereIn($deletedCounts, 'residence_cash_refunds', 'tagihan_id', $invoiceIds);
            $this->deleteWhereIn($deletedCounts, 'alokasi_pembayaran', 'tagihan_id', $invoiceIds);
            $this->deleteWhereIn($deletedCounts, 'alokasi_pembayaran', 'pembayaran_tagihan_id', $postedPaymentIds);
            $this->deleteWhereIn($deletedCounts, 'dokumen_tagihan', 'tagihan_id', $invoiceIds);
            $this->deleteWhereIn($deletedCounts, 'dokumen_tagihan', 'pembayaran_tagihan_id', $postedPaymentIds);
            $this->deleteWhereIn($deletedCounts, 'jadwal_cicilan', 'tagihan_id', $invoiceIds);
            $this->deleteWhereIn($deletedCounts, 'tagihan_items', 'tagihan_id', $invoiceIds);
            $this->deleteWhereIn($deletedCounts, 'tagihan_penyesuaian', 'tagihan_id', $invoiceIds);
            $this->deleteWhereIn($deletedCounts, 'transaksi_keuangan', 'pembayaran_mahasiswa_id', $paymentIds);
            $this->deleteWhereIn($deletedCounts, 'pembayaran', 'id', $paymentIds);
            $this->deleteWhereIn($deletedCounts, 'pembayaran_tagihan', 'id', $postedPaymentIds);
            $this->deleteWhereIn($deletedCounts, 'virtual_accounts', 'mahasiswa_id', $profileIds);
            $this->deleteWhereIn($deletedCounts, 'tagihan', 'id', $invoiceIds);

            // Remove orphaned applications & invoice groups.
            if ($applicationIds !== [] && $this->tableExists('residence_applications')) {
                $stillUsedApps = DB::table('residence_registrations')
                    ->whereIn('residence_application_id', $applicationIds)
                    ->whereNotNull('residence_application_id')
                    ->pluck('residence_application_id')
                    ->all();
                $orphanApps = array_values(array_diff($applicationIds, $stillUsedApps));
                if ($orphanApps !== [] && $this->tableExists('invoice_groups')) {
                    $groupIds = DB::table('invoice_groups')->whereIn('residence_application_id', $orphanApps)->pluck('id')->all();
                    $this->deleteWhereIn($deletedCounts, 'sponsor_payments', 'invoice_group_id', $groupIds);
                    $this->deleteWhereIn($deletedCounts, 'invoice_groups', 'id', $groupIds);
                }
                $this->deleteWhereIn($deletedCounts, 'residence_applications', 'id', $orphanApps);
            }

            if ($clearAll && $this->tableExists('residence_payment_references')) {
                $count = DB::table('residence_payment_references')->delete();
                if ($count > 0) {
                    $deletedCounts['residence_payment_references'] = $count;
                }
            }

            // 9. Parent links, notifications, verification codes, and sessions.
            $this->deleteWhereIn($deletedCounts, 'parent_student_links', 'student_profile_id', $profileIds);
            $this->deleteWhereIn($deletedCounts, 'parent_student_links', 'parent_user_id', $targetUserIds);
            $this->deleteWhereIn($deletedCounts, 'email_verification_codes', 'user_id', $targetUserIds);
            $this->deleteWhereIn($deletedCounts, 'sessions', 'user_id', $targetUserIds);
            if ($targetUserIds !== [] && $this->tableExists('notifications')) {
                $notifCount = DB::table('notifications')
                    ->where('notifiable_type', User::class)
                    ->whereIn('notifiable_id', $targetUserIds)
                    ->delete();
                if ($notifCount > 0) {
                    $deletedCounts['notifications'] = $notifCount;
                }
            }

            // 10. Reset profile state or delete target accounts.
            if ($deleteAccounts) {
                $this->deleteWhereIn($deletedCounts, 'mahasiswa_profil', 'id', $profileIds);
                if ($targetUserIds !== [] && $this->tableExists('model_has_roles')) {
                    DB::table('model_has_roles')->where('model_type', User::class)->whereIn('model_id', $targetUserIds)->delete();
                }
                if ($targetUserIds !== [] && $this->tableExists('model_has_permissions')) {
                    DB::table('model_has_permissions')->where('model_type', User::class)->whereIn('model_id', $targetUserIds)->delete();
                }
                if ($targetUserIds !== []) {
                    $usersDeleted = DB::table('users')->whereIn('id', $targetUserIds)->delete();
                    if ($usersDeleted > 0) {
                        $deletedCounts['users'] = $usersDeleted;
                    }
                }
            } else {
                if ($profileIds !== []) {
                    DB::table('mahasiswa_profil')
                        ->whereIn('id', $profileIds)
                        ->update([
                            'status_huni' => 'calon',
                            'tanggal_masuk' => null,
                            'updated_at' => now(),
                        ]);
                }
                if ($targetUserIds !== []) {
                    DB::table('users')
                        ->whereIn('id', $targetUserIds)
                        ->update([
                            'status' => 'aktif',
                            'inactive_reason' => null,
                            'updated_at' => now(),
                        ]);
                }
            }

            // 11. Recalculate room statuses for affected rooms (preserving maintenance/kotor).
            $roomsRecalculated = $this->recalculateRoomStatuses($graph['room_ids']);
        });

        $filesDeleted = $this->purgeFiles($filesToDelete);

        return [
            'users_deleted' => $usersDeleted,
            'rooms_recalculated' => $roomsRecalculated,
            'files_deleted' => $filesDeleted,
            'deleted_counts' => $deletedCounts,
        ];
    }

    public static function isUatEmail(string $email): bool
    {
        return str_starts_with(strtolower(trim($email)), 'uat.');
    }

    /**
     * @param  list<string>  $userIds
     * @return Collection<int, User>
     */
    private function resolveTargets(string $scope, array $userIds): Collection
    {
        $query = $this->eligibleUsersQuery()->orderBy('email');

        if ($scope === 'uat') {
            $query->whereRaw('LOWER(email) LIKE ?', ['uat.%']);
        } elseif ($scope === 'selected') {
            if ($userIds === []) {
                return new Collection;
            }
            $query->whereIn('id', $userIds);
        } elseif ($scope !== 'all_residents') {
            return new Collection;
        }

        return $query->get(['id', 'nama', 'email', 'nim_nip']);
    }

    /**
     * @param  list<string>  $userIds
     * @return list<string>
     */
    private function profileIdsForUsers(array $userIds): array
    {
        if ($userIds === []) {
            return [];
        }

        return DB::table('mahasiswa_profil')->whereIn('user_id', $userIds)->pluck('id')->all();
    }

    /**
     * @param  list<string>  $userIds
     * @param  list<string>  $profileIds
     * @return array{
     *     registration_ids: list<string>,
     *     contract_ids: list<string>,
     *     application_ids: list<string>,
     *     invoice_ids: list<string>,
     *     payment_ids: list<string>,
     *     posted_payment_ids: list<string>,
     *     placement_ids: list<string>,
     *     checkout_ids: list<string>,
     *     inspection_ids: list<string>,
     *     damage_report_ids: list<string>,
     *     rating_ids: list<string>,
     *     letter_ids: list<string>,
     *     session_ids: list<string>,
     *     activity_ids: list<string>,
     *     room_ids: list<string>
     * }
     */
    private function collectGraph(array $userIds, array $profileIds, bool $clearAll, bool $clearSessions): array
    {
        $regs = $profileIds !== []
            ? DB::table('residence_registrations')
                ->whereIn('student_profile_id', $profileIds)
                ->get(['id', 'room_contract_id', 'residence_application_id', 'tagihan_id', 'penempatan_kamar_id', 'reserved_room_id'])
            : collect();

        $registrationIds = $regs->pluck('id')->all();
        $contractIds = $regs->pluck('room_contract_id')->filter()->unique()->values()->all();
        $applicationIdsFromRegs = $regs->pluck('residence_application_id')->filter()->unique()->values()->all();
        $applicationIdsFromCreator = $userIds !== [] && $this->tableExists('residence_applications')
            ? DB::table('residence_applications')->whereIn('created_by', $userIds)->pluck('id')->all()
            : [];
        $applicationIds = array_values(array_unique(array_merge($applicationIdsFromRegs, $applicationIdsFromCreator)));

        $invoiceIdsFromProfiles = $profileIds !== []
            ? DB::table('tagihan')->whereIn('mahasiswa_id', $profileIds)->pluck('id')->all()
            : [];
        $invoiceIds = array_values(array_unique(array_merge(
            $invoiceIdsFromProfiles,
            $regs->pluck('tagihan_id')->filter()->all(),
        )));

        $paymentIdsFromProfiles = $profileIds !== []
            ? DB::table('pembayaran')->whereIn('mahasiswa_id', $profileIds)->pluck('id')->all()
            : [];
        $paymentIdsFromInvoices = $invoiceIds !== []
            ? DB::table('pembayaran')->whereIn('tagihan_id', $invoiceIds)->pluck('id')->all()
            : [];
        $paymentIds = array_values(array_unique(array_merge($paymentIdsFromProfiles, $paymentIdsFromInvoices)));

        $postedPaymentIds = $profileIds !== [] && $this->tableExists('pembayaran_tagihan')
            ? DB::table('pembayaran_tagihan')->whereIn('mahasiswa_id', $profileIds)->pluck('id')->all()
            : [];

        $placements = $profileIds !== []
            ? DB::table('penempatan_kamar')->whereIn('mahasiswa_id', $profileIds)->get(['id', 'kamar_id'])
            : collect();
        $placementIds = array_values(array_unique(array_merge(
            $placements->pluck('id')->all(),
            $regs->pluck('penempatan_kamar_id')->filter()->all(),
        )));

        $checkoutIds = ($profileIds !== [] || $placementIds !== []) && $this->tableExists('checkout_requests')
            ? DB::table('checkout_requests')
                ->where(function ($query) use ($profileIds, $placementIds): void {
                    if ($profileIds !== []) {
                        $query->whereIn('mahasiswa_id', $profileIds);
                    }
                    if ($placementIds !== []) {
                        $query->orWhereIn('penempatan_kamar_id', $placementIds);
                    }
                })
                ->pluck('id')
                ->all()
            : [];

        $inspectionIds = $checkoutIds !== [] && $this->tableExists('room_inspections')
            ? DB::table('room_inspections')->whereIn('checkout_request_id', $checkoutIds)->pluck('id')->all()
            : [];

        $damageReportIds = $userIds !== [] && $this->tableExists('laporan_kerusakan')
            ? DB::table('laporan_kerusakan')->whereIn('dilaporkan_oleh', $userIds)->pluck('id')->all()
            : [];

        $ratingIds = $damageReportIds !== [] && $this->tableExists('penilaian_teknisi')
            ? DB::table('penilaian_teknisi')->whereIn('laporan_kerusakan_id', $damageReportIds)->pluck('id')->all()
            : [];

        $letterIds = ($profileIds !== [] || $checkoutIds !== []) && $this->tableExists('pengajuan_bebas_asrama')
            ? DB::table('pengajuan_bebas_asrama')
                ->where(function ($query) use ($profileIds, $checkoutIds): void {
                    if ($profileIds !== []) {
                        $query->whereIn('mahasiswa_id', $profileIds);
                    }
                    if ($checkoutIds !== []) {
                        $query->orWhereIn('checkout_request_id', $checkoutIds);
                    }
                })
                ->pluck('id')
                ->all()
            : [];

        $sessionIds = [];
        $activityIds = [];
        if ($clearAll && $clearSessions) {
            if ($this->tableExists('attendance_sessions')) {
                $sessionIds = DB::table('attendance_sessions')->pluck('id')->all();
            }
            if ($this->tableExists('kegiatan')) {
                $activityIds = DB::table('kegiatan')->pluck('id')->all();
            }
        }

        $roomIds = array_values(array_unique(array_filter(array_merge(
            $placements->pluck('kamar_id')->all(),
            $regs->pluck('reserved_room_id')->all(),
        ))));

        return [
            'registration_ids' => $registrationIds,
            'contract_ids' => $contractIds,
            'application_ids' => $applicationIds,
            'invoice_ids' => $invoiceIds,
            'payment_ids' => $paymentIds,
            'posted_payment_ids' => $postedPaymentIds,
            'placement_ids' => $placementIds,
            'checkout_ids' => $checkoutIds,
            'inspection_ids' => $inspectionIds,
            'damage_report_ids' => $damageReportIds,
            'rating_ids' => $ratingIds,
            'letter_ids' => $letterIds,
            'session_ids' => $sessionIds,
            'activity_ids' => $activityIds,
            'room_ids' => $roomIds,
        ];
    }

    /**
     * @param  array<string, list<string>>  $graph
     * @param  list<string>  $profileIds
     * @return list<string>
     */
    private function collectFilePaths(array $graph, array $profileIds): array
    {
        $paths = [];
        $pull = function (string $table, string $keyCol, array $ids, array $cols) use (&$paths): void {
            if ($ids === [] || ! $this->tableExists($table)) {
                return;
            }
            $existingCols = array_values(array_filter($cols, fn (string $col): bool => Schema::hasColumn($table, $col)));
            if ($existingCols === []) {
                return;
            }
            foreach (DB::table($table)->whereIn($keyCol, $ids)->get($existingCols) as $row) {
                foreach ($existingCols as $col) {
                    $val = $row->{$col} ?? null;
                    if (is_string($val) && trim($val) !== '') {
                        $paths[] = trim($val);
                    }
                }
            }
        };

        $pull('pembayaran', 'id', $graph['payment_ids'], ['bukti_transfer_path']);
        $pull('registration_documents', 'residence_registration_id', $graph['registration_ids'], ['path']);
        $pull('dokumen_tagihan', 'tagihan_id', $graph['invoice_ids'], ['path']);
        $pull('laporan_kerusakan', 'id', $graph['damage_report_ids'], ['foto_sebelum', 'foto_sesudah']);
        $pull('laporan_kerusakan_photos', 'laporan_kerusakan_id', $graph['damage_report_ids'], ['path']);
        $pull('pengajuan_izin_pulang', 'mahasiswa_id', $profileIds, ['dokumen_path', 'sampai_foto_path', 'kembali_foto_path']);
        $pull('non_muslim_worship_attendances', 'mahasiswa_id', $profileIds, ['selfie_path']);
        $pull('pengajuan_bebas_asrama', 'id', $graph['letter_ids'], ['file_surat_path', 'payment_evidence_path']);
        $pull('transaksi_keuangan', 'pembayaran_mahasiswa_id', $graph['payment_ids'], ['lampiran_path']);
        $pull('residence_applications', 'id', $graph['application_ids'], ['letter_path']);

        return array_values(array_unique(array_filter($paths, static function (string $path): bool {
            $normalized = str_replace('\\', '/', $path);
            if (str_starts_with($normalized, 'http://') || str_starts_with($normalized, 'https://')) {
                return false;
            }

            return ! str_contains($normalized, 'photos/buildings/') && ! str_contains($normalized, 'photos/rooms/');
        })));
    }

    /**
     * @param  list<string>  $roomIds
     */
    private function recalculateRoomStatuses(array $roomIds): int
    {
        if ($roomIds === []) {
            return 0;
        }

        $updated = 0;
        foreach (Kamar::query()->whereIn('id', $roomIds)->lockForUpdate()->get() as $room) {
            if (in_array($room->status, ['maintenance', 'kotor'], true)) {
                continue;
            }
            $activeCount = DB::table('penempatan_kamar')
                ->where('kamar_id', $room->id)
                ->where('status', 'aktif')
                ->count();
            $hasFullRoomActive = $activeCount > 0 && DB::table('residence_registrations')
                ->whereIn('billing_basis', ['room', 'group'])
                ->whereIn('penempatan_kamar_id', static function ($query) use ($room): void {
                    $query->select('id')->from('penempatan_kamar')->where('kamar_id', $room->id)->where('status', 'aktif');
                })
                ->exists();
            $nextStatus = $activeCount === 0
                ? 'kosong'
                : ($hasFullRoomActive || $activeCount >= (int) $room->kapasitas ? 'penuh' : 'terisi_sebagian');
            if ($room->status !== $nextStatus) {
                $room->update(['status' => $nextStatus]);
                $updated++;
            }
        }

        return $updated;
    }

    /**
     * @param  list<string>  $paths
     */
    private function purgeFiles(array $paths): int
    {
        $deleted = 0;
        foreach ($paths as $path) {
            foreach (['local', 'public'] as $disk) {
                try {
                    if (Storage::disk($disk)->exists($path)) {
                        Storage::disk($disk)->delete($path);
                        $deleted++;
                    }
                } catch (Throwable) {
                    // Best-effort cleanup; ignore missing/unreadable paths after commit.
                }
            }
        }

        return $deleted;
    }

    /**
     * @param  array<string, int>  $counts
     * @param  list<string>  $ids
     */
    private function deleteWhereIn(array &$counts, string $table, string $column, array $ids): void
    {
        if ($ids === [] || ! $this->tableExists($table) || ! Schema::hasColumn($table, $column)) {
            return;
        }
        $removed = DB::table($table)->whereIn($column, $ids)->delete();
        if ($removed > 0) {
            $counts[$table] = ($counts[$table] ?? 0) + $removed;
        }
    }

    /**
     * @param  list<string>  $ids
     */
    private function countWhereIn(string $table, string $column, array $ids): int
    {
        if ($ids === [] || ! $this->tableExists($table) || ! Schema::hasColumn($table, $column)) {
            return 0;
        }

        return (int) DB::table($table)->whereIn($column, $ids)->count();
    }

    /**
     * @param  list<string>  $profileIds
     * @param  list<string>  $userIds
     * @param  list<string>  $sessionIds
     */
    private function countAttendance(array $profileIds, array $userIds, array $sessionIds): int
    {
        return $this->countWhereIn('activity_attendances', 'mahasiswa_id', $profileIds)
            + $this->countWhereIn('absensi_sholat', 'mahasiswa_id', $profileIds)
            + $this->countWhereIn('non_muslim_worship_attendances', 'mahasiswa_id', $profileIds)
            + $this->countWhereIn('kegiatan_partisipan', 'user_id', $userIds)
            + ($sessionIds !== [] ? count($sessionIds) : 0);
    }

    /**
     * @param  list<string>  $userIds
     */
    private function countNotifications(array $userIds): int
    {
        if ($userIds === [] || ! $this->tableExists('notifications')) {
            return 0;
        }

        return (int) DB::table('notifications')
            ->where('notifiable_type', User::class)
            ->whereIn('notifiable_id', $userIds)
            ->count();
    }

    private function tableExists(string $table): bool
    {
        return Schema::hasTable($table);
    }
}
