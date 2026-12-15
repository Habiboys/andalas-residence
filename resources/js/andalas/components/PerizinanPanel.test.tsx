import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import PerizinanPanel from './PerizinanPanel';

it('explains the monthly allowance and offers only pulkam and kegiatan options without sakit', () => {
    const html = renderToStaticMarkup(<PerizinanPanel canSubmit />);
    expect(html).toContain('maksimal 6 hari per bulan');
    expect(html).toContain('Tanggal mulai dan kembali ikut dihitung');
    expect(html).toContain('<option value="pulkam">Pulang kampung</option>');
    expect(html).toContain('<option value="kegiatan">Kegiatan</option>');
    expect(html).not.toContain('<option value="sakit">Sakit</option>');
    expect(html).toContain('Ajukan Izin Baru');
});

it('renders prominent upload arrival proof action card when student has an active leave', () => {
    const html = renderToStaticMarkup(
        <PerizinanPanel
            canSubmit
            perizinan={[
                {
                    id: 'leave-active',
                    jenis: 'pulkam',
                    status: 'sedang_izin',
                    tanggal_mulai: '2099-12-15',
                    tanggal_kembali: '2099-12-17',
                    alasan: 'Pulang kampung',
                    tujuan_alamat: 'Bukittinggi',
                    facilitator_name: 'Uda Syauqi',
                },
            ]}
        />,
    );
    expect(html).toContain('Izin Sedang Berjalan');
    expect(html).toContain('Upload Foto Bukti Sampai di Tujuan');
    expect(html).toContain('Upload Bukti Sampai');
});

it('does not block new applications after a historical medical leave period has ended', () => {
    const html = renderToStaticMarkup(
        <PerizinanPanel
            canSubmit
            perizinan={[
                {
                    id: 'medical',
                    jenis: 'sakit',
                    status: 'disetujui',
                    tanggal_mulai: '2000-01-01',
                    tanggal_kembali: '2000-01-02',
                    alasan: 'Sakit',
                    tujuan_alamat: '',
                },
            ]}
        />,
    );
    expect(html).toContain('Ajukan izin baru');
    expect(html).toContain('Disetujui');
    expect(html).not.toContain('Izin Sedang Berjalan');
});
