<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->makeForeignKeyNullableSetNull('penempatan_kamar', 'kamar_id', 'kamar');
        $this->makeForeignKeyNullableSetNull('room_contracts', 'kamar_id', 'kamar');
        $this->makeForeignKeyNullableSetNull('residence_registrations', 'reserved_room_id', 'kamar');
    }

    public function down(): void
    {
        // Keep historical null references intact on rollback to prevent data loss.
    }

    private function makeForeignKeyNullableSetNull(string $tableName, string $column, string $referencedTable): void
    {
        if (! Schema::hasTable($tableName) || ! Schema::hasColumn($tableName, $column)) {
            return;
        }

        $foreignKeys = collect(Schema::getForeignKeys($tableName))
            ->filter(fn (array $fk): bool => ($fk['columns'] ?? []) === [$column])
            ->values();

        Schema::table($tableName, function (Blueprint $table) use ($foreignKeys, $column): void {
            foreach ($foreignKeys as $fk) {
                $name = $fk['name'] ?? null;
                if (is_string($name) && $name !== '') {
                    $table->dropForeign($name);
                } else {
                    $table->dropForeign([$column]);
                }
            }
        });

        Schema::table($tableName, function (Blueprint $table) use ($column, $referencedTable): void {
            $table->uuid($column)->nullable()->change();
            $table->foreign($column)->references('id')->on($referencedTable)->nullOnDelete();
        });
    }
};
