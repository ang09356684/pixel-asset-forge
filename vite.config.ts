/// <reference types="vitest" />
import fs from 'node:fs';
import { defineConfig } from 'vitest/config';

// STANDIN=<folder>[,<folder>] npm test: the tests on drawings that are not finished yet (preview/preview_setup.ts)
const standins = process.env.STANDIN;
if (standins) for (const d of standins.split(',')) if (!fs.existsSync(`${d}/manifest.json`)) throw new Error(`no manifest.json in ${d}`);

export default defineConfig({
  server: { open: false },
  build: { assetsInlineLimit: 0 },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'preview/**/*.test.ts'],
    setupFiles: ['./preview/preview_setup.ts'],
  },
});
