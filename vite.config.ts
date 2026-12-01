import { defineConfig } from 'vitest/config';
import { swPlugin } from './build/swPlugin.js';

// Port 5183 jest stały (CLAUDE.md): 5173 może zajmować inny projekt w katalogu nadrzędnym.
export default defineConfig({
  // base './': ścieżki względne, bo strona leży w podkatalogu GitHub Pages (adresy lekcji idą przez #).
  base: './',
  plugins: [swPlugin()],
  server: { port: 5183, strictPort: true, host: 'localhost' },
  preview: { port: 5183, strictPort: true, host: 'localhost' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  // maxWorkers: 2 — komputer jest niestabilny pod pełnym obciążeniem wszystkich rdzeni (BSOD), więc testy idą najwyżej w dwóch procesach.
  test: { environment: 'node', include: ['tests/**/*.test.ts'], maxWorkers: 2 },
});
