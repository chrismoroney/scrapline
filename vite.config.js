import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)));

// `vite build --mode single` folds everything into one HTML file that can be shared or hosted anywhere.
const singleFile = () => ({
  name: 'single-file',
  enforce: 'post',
  generateBundle(_, bundle) {
    const page = bundle['index.html'];
    let html = page.source.replace(/<!-- web-only -->[\s\S]*?<!-- \/web-only -->/, '');
    for (const [name, f] of Object.entries(bundle)) {
      if (f.type === 'chunk') {
        html = html.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/, '');
        const code = f.code.replace(/<\/script/g, '<\\/script');
        html = html.replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
        delete bundle[name];
      } else if (name.endsWith('.css')) {
        html = html.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${f.source}</style>`);
        delete bundle[name];
      } else if (name !== 'index.html') delete bundle[name];
    }
    page.source = html;
  },
});

export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    define: { __VERSION__: JSON.stringify(version) },
    publicDir: single ? false : 'public',
    build: {
      target: 'safari16',
      chunkSizeWarningLimit: 900,
      outDir: single ? 'dist-single' : 'dist',
      assetsInlineLimit: single ? 1e6 : 4096,
    },
    plugins: single ? [singleFile()] : [],
  };
});
