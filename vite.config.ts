import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** `npm run build:page` puts everything into one HTML file that opens anywhere, with no server and no key. */
const onePage = (): Plugin => ({
  name: 'one-page',
  enforce: 'post',
  // Last of all, once Vite has filled in the parts it loads later.
  generateBundle: { order: 'post', handler(_options, bundle) {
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
      } else if (!name.includes('.worker-')) continue; // the workers are already in the code
      delete bundle[name];
    }
    const icon = readFileSync(new URL('./public/favicon.svg', import.meta.url)).toString('base64');
    page.source = html.replace('/favicon.svg', `data:image/svg+xml;base64,${icon}`);
  } },
});

/** One file can't point to others, so there the workers travel inside the page. */
const workersInside = (): Plugin => ({
  name: 'workers-inside',
  enforce: 'pre',
  transform: (code, id) => (/\/src\/.*\.ts$/.test(id) && code.includes(".worker.ts?worker'") ? code.replaceAll(".worker.ts?worker'", ".worker.ts?worker&inline'") : null),
});

/** Link previews. The picture needs a full address, which Vercel gives at build time and SITE_URL can give anywhere else. */
const preview = (): Plugin => ({
  name: 'link-preview',
  transformIndexHtml() {
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    const site = process.env.SITE_URL ?? (host ? `https://${host}` : '');
    const tag = (key: 'property' | 'name', name: string, content: string) => ({ tag: 'meta', attrs: { [key]: name, content }, injectTo: 'head' as const });
    return [
      tag('property', 'og:type', 'website'),
      tag('property', 'og:title', "Ferret: find your store's free money before shoppers do"),
      tag('property', 'og:description', 'Give it a store’s rules. It hunts for the order that walks out with the money, writes the rule that stops it, and checks that normal customers pay the same.'),
      ...(site ? [tag('property', 'og:url', site), tag('property', 'og:image', new URL('/share.jpg', site).href), tag('name', 'twitter:card', 'summary_large_image')] : [tag('name', 'twitter:card', 'summary')]),
    ];
  },
});

/** Vercel serves 404.html for a wrong address. It is the same page, which shows Ferret's own "not found". */
const wrongAddress = (): Plugin => ({
  name: 'wrong-address',
  enforce: 'post',
  generateBundle(_options, bundle) {
    const page = bundle['index.html'];
    if (page?.type === 'asset') this.emitFile({ type: 'asset', fileName: '404.html', source: page.source });
  },
});

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'page' ? [workersInside(), onePage()] : [preview(), wrongAddress()])],
  ...(mode === 'page' ? { publicDir: false as const, build: { outDir: 'dist-page', assetsInlineLimit: 10_000_000, modulePreload: false, rolldownOptions: { output: { codeSplitting: false } } } } : {}),
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  // Opened straight from a file, a browser only allows workers of the older kind.
  worker: { format: mode === 'page' ? 'iife' as const : 'es' as const },
  // Some tests play whole runs, which takes a while on a slow or busy machine.
  test: { testTimeout: 120_000 },
}));
