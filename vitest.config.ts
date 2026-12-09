/// <reference types="vitest" />
import { resolve } from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import wasm from 'vite-plugin-wasm';
import topLevelAwait from 'vite-plugin-top-level-await';

export default defineConfig({
  plugins: [
    react(),
    wasm(),
    topLevelAwait(),
    // vite-plugin-wasm detects Vitest by looking for a plugin literally named "vitest" to
    // decide whether to inline wasm as a base64 data URI (needed because Vitest runs code
    // in SSR/Node, where a plain "/path/to.wasm" URL can't be fetch()'d). Vitest 5 renamed
    // all of its internal plugins to "vitest:*", so that detection silently breaks and wasm
    // loading fails with "Failed to parse URL from /wasm/pkg/...wasm". Register a no-op
    // plugin under the exact name it looks for until vite-plugin-wasm ships a real fix
    // (https://github.com/Menci/vite-plugin-wasm - checks `plugin.name === 'vitest'`).
    { name: 'vitest' },
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
    // Native tsconfig `paths` resolution (replaces the deprecated
    // vite-tsconfig-paths plugin), so `@wasm/*` and `@/*` resolve from tsconfig.json.
    tsconfigPaths: true,
  },
  define: {
    'import.meta.env.DISABLE_REACT_SCAN': JSON.stringify(true),
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    env: {
      NODE_ENV: 'test',
      VITEST: 'true',
      DISABLE_REACT_SCAN: 'true',
    },
    // Enable parallel execution with multiple threads
    pool: 'threads',
    // Only include unit tests in src directory, exclude e2e tests
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/coverage/**',
      '**/e2e/**',
      '**/.{idea,git,cache,output,temp}/**',
      '**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build}.config.*',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov', 'cobertura'],
      exclude: [
        'node_modules/',
        'src/test/',
        'e2e/',
        '**/*.d.ts',
        '**/*.config.*',
        '**/coverage/**',
        '**/dist/**',
        '**/build/**',
        'src/vite-env.d.ts',
        'src/service-worker.ts',
        '**/*.spec.ts',
        '**/*.test.ts',
        '**/*.test.tsx',
      ],
      include: ['src/**/*.{ts,tsx}'],
      lines: 80,
      functions: 80,
      branches: 80,
      statements: 80,
    },
    // Increase timeout for slower tests
    testTimeout: 20000,
    // Allow for longer setup times
    hookTimeout: 20000,
  },
});
