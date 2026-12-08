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
      // 'json-summary' feeds scripts/check-core-coverage.mjs (per-area floors,
      // which Vitest cannot express natively - it has no per-glob thresholds).
      reporter: ['text', 'json', 'json-summary', 'html', 'lcov', 'cobertura'],
      exclude: [
        'node_modules/',
        // Test infrastructure (the old 'src/test/' pattern silently matched
        // nothing - coverage reports included src/test/utils.tsx).
        'src/test/**',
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
        // Generated Chakra CLI components - not hand-written code.
        'src/components/ui/**',
        // Dev-tooling code that is not part of the user-facing product:
        // the react-scan wrapper, and the 11 modals that are reachable only
        // from the easter-egg-gated DevModeDrawer (verified: DevModeDrawer is
        // their only importer). They live in their own lazy chunk now.
        'src/app/util/reactScan.ts',
        'src/app/components/modals/AllBetsModal.tsx',
        'src/app/components/modals/ArenaInsightsModal.tsx',
        'src/app/components/modals/BacktestComparisonModal.tsx',
        'src/app/components/modals/BetSimulatorModal.tsx',
        'src/app/components/modals/FcDataModal.tsx',
        'src/app/components/modals/PirateFoodAdjustmentsModal.tsx',
        'src/app/components/modals/PirateHallOfFameModal.tsx',
        'src/app/components/modals/PirateMatchupModal.tsx',
        'src/app/components/modals/RoundEndDriftModal.tsx',
        'src/app/components/modals/RoundJsonModal.tsx',
        'src/app/components/modals/WasmEnginePerfModal.tsx',
      ],
      include: ['src/**/*.{ts,tsx}'],
      thresholds: {
        // ENFORCED FLOOR. History: the flat `lines: 80`-style keys that used
        // to sit here are ignored by Vitest 5 (thresholds must live under
        // `coverage.thresholds`), so the "80% gate" never ran - actual
        // coverage was ~62% with CI green. These floors are set just below
        // current actuals (~67 stmts / ~52 branches / ~66 funcs after the
        // dev-tooling excludes above) so the gate is real and green on day
        // one. Ratchet plan: 70/55/70, then 75/60/75, as component tests
        // land - bump these numbers in the same PR as the tests that earn
        // them. Per-area floors for the strong core (stores, util, wasm
        // boundary, analysis, ...) are enforced by
        // scripts/check-core-coverage.mjs, which runs after vitest in the
        // test:coverage script.
        lines: 65,
        statements: 65,
        branches: 50,
        functions: 65,
      },
    },
    // Increase timeout for slower tests
    testTimeout: 20000,
    // Allow for longer setup times
    hookTimeout: 20000,
  },
});
