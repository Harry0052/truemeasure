import { defineConfig } from 'vite';

// DEMO_PORT keeps parallel local runs apart; the default suits a normal checkout.
const port = Number(process.env.DEMO_PORT ?? 4173);

export default defineConfig({
  base: './', // relative asset paths: the same build works at /<repo>/ on GitHub Pages and on localhost
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 800 },
  server: { host: '127.0.0.1', port, strictPort: true },
  preview: { host: '127.0.0.1', port, strictPort: true },
});
