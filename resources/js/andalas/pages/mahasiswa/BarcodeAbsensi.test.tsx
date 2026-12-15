import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import BarcodeAbsensi from './BarcodeAbsensi';

it('removes manual QR link paste and Konfirmasi Kehadiran button from the scan page', () => {
    const html = renderToStaticMarkup(
        <BarcodeAbsensi
            initialUser={{ attendance_eligible: true, is_non_muslim: false }}
        />,
    );
    expect(html).toContain('Buka kamera / Scan QR');
    expect(html).not.toContain('Tempel tautan QR');
    expect(html).not.toContain('Baca tautan');
    expect(html).not.toContain('Konfirmasi Kehadiran');
});

it('shows Absensi Sudah Selesai when an expired QR is scanned', () => {
    const html = renderToStaticMarkup(
        <BarcodeAbsensi
            initialUser={{ attendance_eligible: true, is_non_muslim: false }}
            attendance_attempt={{
                rejection_reason: 'token_expired',
                activity_title: 'Sholat Subuh',
            }}
        />,
    );
    expect(html).toContain('Absensi Sudah Selesai');
    expect(html).not.toContain('Konfirmasi Kehadiran');
});

it('shows Anda tidak berada dalam lokasi absensi when student is outside geofencing radius', () => {
    const html = renderToStaticMarkup(
        <BarcodeAbsensi
            initialUser={{ attendance_eligible: true, is_non_muslim: false }}
            attendance_attempt={{
                rejection_reason: 'outside_radius',
                distance_meters: 145,
                radius_meters: 50,
            }}
        />,
    );
    expect(html).toContain('Anda tidak berada dalam lokasi absensi');
    expect(html).toContain('145 meter');
    expect(html).toContain('50 meter');
});
