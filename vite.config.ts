import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** `npm run build:page` puts everything into one HTML file that opens anywhere, with no server and no key. */
const onePage = (): Plugin => ({
  name: 'one-page',
  enforce: 'post',
  generateBundle(_options, bundle) {
    const page = Object.values(bundle).find((f) => f.fileName === 'index.html');
    if (page?.type !== 'asset') return;
    let html = String(page.source);
    for (const [name, file] of Object.entries(bundle)) {
      if (file.type === 'chunk') {
        html = html.replace(/<script type="module"[^>]*><\/script>/, '');
        // "</script" inside the code would end the tag early. A function keeps "$&" in the code from being read as a pattern.
        html = html.replace('</body>', () => `<script type="module">${file.code.replaceAll('</script', '<\\/script')}</script></body>`);
      } else if (name.endsWith('.css')) {
        html = html.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${String(file.source)}</style>`);
      } else continue;
      delete bundle[name];
    }
    const icon = readFileSync(new URL('./public/favicon.svg', import.meta.url)).toString('base64');
    page.source = html.replace('/favicon.svg', `data:image/svg+xml;base64,${icon}`);
  },
});

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'page' ? [onePage()] : [])],
  ...(mode === 'page' ? { publicDir: false as const, build: { outDir: 'dist-page', assetsInlineLimit: 10_000_000, modulePreload: { polyfill: false } } } : {}),
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  worker: { format: 'es' as const },
}));
