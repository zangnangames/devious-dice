import { defineConfig } from 'vite';
import { readFileSync } from 'fs';
import { resolve } from 'path';

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'emit-rapier-wasm',
      generateBundle() {
        const wasmPath = resolve(
          __dirname,
          'node_modules/@dimforge/rapier3d-compat/rapier_wasm3d_bg.wasm',
        );
        this.emitFile({
          type: 'asset',
          fileName: 'assets/rapier_wasm3d_bg.wasm',
          source: readFileSync(wasmPath),
        });
      },
    },
    {
      name: 'strip-crossorigin',
      transformIndexHtml(html: string) {
        return html.replace(/ crossorigin/g, '');
      },
    },
  ],
});
