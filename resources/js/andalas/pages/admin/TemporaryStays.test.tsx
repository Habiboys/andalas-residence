import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import TemporaryStays from './TemporaryStays';

it('shows the temporary stay list and links the unified registration workflow', () => {
    const html = renderToStaticMarkup(
        <TemporaryStays
            rooms={[
                { id: 'room-1', nomor_kamar: '101', tipe_kamar: 'Standar' },
            ]}
            stays={[]}
        />,
    );

    expect(html).toContain('Sewa Umum &amp; Summer Course');
    expect(html).toContain('Buka Daftar Pengajuan');
    expect(html).toContain('Tambah Pengajuan Sewa');
    expect(html).toContain('Daftar Sewaan (0)');
    expect(html).toContain('kamar kosong');
    expect(html).not.toContain('dilepas otomatis');
    expect(html).not.toContain('Input Pendaftaran Sewa Umum');
    expect(html).toContain('Belum ada data di sini');
});
