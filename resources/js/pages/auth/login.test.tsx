import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import { AndalasAuthShell } from '@/andalas/components/AndalasAuthShell';

it('renders the aerial Asrama UNAND background photo and uses Andalas Residence spelling', () => {
    const html = renderToStaticMarkup(
        <AndalasAuthShell>
            <div>Form Login</div>
        </AndalasAuthShell>,
    );

    expect(html).toContain('/images/asrama-unand-view-langit.jpg');
    expect(html).toContain('Andalas Residence, Universitas Andalas');
    expect(html).not.toContain('Andalas Residen,');
});
