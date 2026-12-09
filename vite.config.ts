/*
 * Referee Simulator build configuration.
 * Based on Open Clutch XI vite.config.ts (Copyright (c) 2026 Christopher Guindon), simplified.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __REPO_URL__: JSON.stringify('') },
  server: { host: '0.0.0.0', port: 5173 },
  preview: { host: '0.0.0.0', port: 4173 },
  build: {
    target: 'es2022',
    assetsDir: 'static',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: { main: 'index.html', anim: 'anim.html', qa: 'qa.html' },
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three')) return 'three';
          return undefined;
        },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 600000,
  },
} as never);
