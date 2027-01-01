<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('kamar')) {
            $driver = DB::getDriverName();
            if (in_array($driver, ['mysql', 'mariadb'], true)) {
                DB::statement("ALTER TABLE kamar MODIFY status ENUM('kosong', 'terisi_sebagian', 'penuh', 'maintenance', 'kotor') NOT NULL DEFAULT 'kosong'");
            } else {
                Schema::table('kamar', function (Blueprint $table): void {
                    $table->string('status', 30)->default('kosong')->change();
                });
            }

            Schema::table('kamar', function (Blueprint $table): void {
                if (! Schema::hasColumn('kamar', 'condition_photos')) {
                    $table->json('condition_photos')->nullable()->after('photos');
                }
                if (! Schema::hasColumn('kamar', 'condition_notes')) {
                    $table->text('condition_notes')->nullable()->after('condition_photos');
                }
            });
        }

        if (Schema::hasTable('roles') && Schema::hasTable('permissions')) {
            $layananPermissions = [
                'gedung.view',
                'gedung.manage',
                'room-availability.manage',
                'stok.manage',
                'aset.view',
                'aset.create',
                'aset.update',
                'aset.delete',
                'landing.manage',
            ];

            foreach ([...$layananPermissions, 'mahasiswa.update'] as $permName) {
                Permission::firstOrCreate(['name' => $permName, 'guard_name' => 'web']);
            }

            $adminLayanan = Role::where('name', 'admin_layanan')->where('guard_name', 'web')->first();
            if ($adminLayanan !== null) {
                $adminLayanan->givePermissionTo($layananPermissions);
            }

            $fasilitator = Role::where('name', 'fasilitator')->where('guard_name', 'web')->first();
            if ($fasilitator !== null) {
                $fasilitator->givePermissionTo('mahasiswa.update');
            }

            app(PermissionRegistrar::class)->forgetCachedPermissions();
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('kamar')) {
            DB::table('kamar')->where('status', 'kotor')->update(['status' => 'kosong']);

            Schema::table('kamar', function (Blueprint $table): void {
                $drop = [];
                if (Schema::hasColumn('kamar', 'condition_notes')) {
                    $drop[] = 'condition_notes';
                }
                if (Schema::hasColumn('kamar', 'condition_photos')) {
                    $drop[] = 'condition_photos';
                }
                if ($drop !== []) {
                    $table->dropColumn($drop);
                }
            });

            $driver = DB::getDriverName();
            if (in_array($driver, ['mysql', 'mariadb'], true)) {
                DB::statement("ALTER TABLE kamar MODIFY status ENUM('kosong', 'terisi_sebagian', 'penuh', 'maintenance') NOT NULL DEFAULT 'kosong'");
            }
        }
    }
};
