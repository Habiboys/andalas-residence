export const formatRupiah = (n: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
    }).format(n);

export function formatDate(value?: string | number | Date | null): string {
    if (!value) {
        return '-';
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? '-'
        : date.toLocaleDateString('id-ID');
}

export function formatDateTime(value?: string | number | Date | null): string {
    if (!value) {
        return '-';
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? '-'
        : date.toLocaleString('id-ID', {
              dateStyle: 'medium',
              timeStyle: 'short',
          });
}

export function formatBuildingLabel(
    building?: {
        nama_gedung?: string | null;
        kode_gedung?: string | null;
    } | null,
): string {
    const rawName = (building?.nama_gedung ?? '').trim();
    const rawCode = (building?.kode_gedung ?? '').trim();
    if (!rawName && !rawCode) {
        return '-';
    }
    if (!rawCode) {
        return rawName;
    }
    const escapedCode = rawCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const codeToken = new RegExp(`\\(${escapedCode}\\)`, 'i');
    // Remove accidental duplicate trailing "(CODE)" if name already begins with "(CODE)".
    const cleanedName = rawName
        .replace(new RegExp(`\\s*\\(${escapedCode}\\)\\s*$`, 'i'), '')
        .trim();
    if (codeToken.test(cleanedName)) {
        return cleanedName;
    }
    if (!cleanedName) {
        return `(${rawCode})`;
    }
    return `(${rawCode}) ${cleanedName}`;
}

export function mapPaymentStatus(status: string): string {
    const map: Record<string, string> = {
        menunggu_verifikasi: 'pending',
        lunas: 'terverifikasi',
        ditolak: 'ditolak',
        kadaluarsa: 'ditolak',
    };
    return map[status] ?? status;
}

export function mapTicketStatus(status: string): string {
    const map: Record<string, string> = {
        menunggu_triage: 'baru',
        didisposisikan: 'diproses',
        sedang_dikerjakan: 'diproses',
        selesai: 'selesai',
        dibatalkan: 'ditolak',
    };
    return map[status] ?? status;
}

export function mapPengajuanStatus(status: string): string {
    const map: Record<string, string> = {
        diajukan: 'pending',
        diverifikasi: 'pending',
        disetujui: 'disetujui',
        ditolak: 'ditolak',
        selesai_kembali: 'disetujui',
    };
    return map[status] ?? status;
}
