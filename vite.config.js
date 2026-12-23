import { resolve } from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import wasm from 'vite-plugin-wasm';
import topLevelAwait from 'vite-plugin-top-level-await';

// Cloudflare Pages doesn't set VITE_GIT_COMMIT_SHA itself, but it exposes the
// deployed commit as CF_PAGES_COMMIT_SHA. Bridge it so Vite's normal VITE_ env
// handling picks it up, matching what CI already sets explicitly.
if (!process.env.VITE_GIT_COMMIT_SHA && process.env.CF_PAGES_COMMIT_SHA) {
  process.env.VITE_GIT_COMMIT_SHA = process.env.CF_PAGES_COMMIT_SHA;
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react({
      include: '**/*.{jsx,js,tsx,ts}',
      jsxRuntime: 'automatic',
      babel: {
        plugins: ['babel-plugin-react-compiler'],
      },
    }),
    wasm(),
    topLevelAwait(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'auto',
      // Single source of truth for the PWA manifest: vite-plugin-pwa injects
      // the <link rel="manifest"> for the generated manifest.webmanifest into
      // index.html at build time. (There used to also be a hand-written
      // public/manifest.json linked from index.html, so the page shipped two
      // conflicting manifests.)
      manifest: {
        name: 'NeoFoodClub',
        short_name: 'NFC',
        description: 'Create and share Food Club bets on Neopets.',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icon-16x16.png',
            sizes: '16x16',
            type: 'image/png',
          },
          {
            src: '/icon-32x32.png',
            sizes: '32x32',
            type: 'image/png',
          },
          {
            src: '/icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm}'],
        // A new service worker takes over as soon as it has installed. Without this, it waits until
        // every tab of the site is closed, and until then the site keeps serving the old version
        // (a normal refresh doesn't change that), old links and all.
        skipWaiting: true,
        clientsClaim: true,
        // The userscript has to come from the network when someone clicks its install link.
        // A userscript manager (Tampermonkey etc.) only takes over a *.user.js response it sees on
        // the network, so don't precache it, and don't answer navigations to it with index.html.
        globIgnores: ['**/*.user.js'],
        navigateFallbackDenylist: [/\.user\.js$/],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
    // Native tsconfig `paths` resolution (replaces the deprecated
    // vite-tsconfig-paths plugin), so `@wasm/*` and `@/*` resolve from tsconfig.json.
    tsconfigPaths: true,
    extensions: ['.mjs', '.js', '.jsx', '.ts', '.tsx', '.json'],
  },
  define: {
    'import.meta.env.DISABLE_REACT_SCAN': JSON.stringify(process.env.DISABLE_REACT_SCAN === 'true'),
  },
  // Configure the public directory to serve static assets
  publicDir: 'public',
  server: {
    port: 3000,
  },
  build: {
    outDir: 'build',
    // vite-plugin-top-level-await downlevels TLA-transformed chunks to Vite's
    // legacy default target unless build.target is explicitly "esnext", and
    // that downlevel pass fails on Rolldown's output. WASM already requires a
    // modern browser baseline, so esnext is not a meaningful regression.
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          // Split Chakra UI into its own chunk
          if (id.includes('/@chakra-ui/react') || id.includes('/@emotion/react')) {
            return 'chakra-ui';
          }
          // Split Chart.js into its own chunk
          if (
            id.includes('/chart.js') ||
            id.includes('/react-chartjs-2') ||
            id.includes('/chartjs-plugin-annotation')
          ) {
            return 'chart';
          }
          // Split React libraries
          if (id.includes('/react/') || id.includes('/react-dom/')) {
            return 'react-vendor';
          }
          // Split icons and other UI libraries
          if (
            id.includes('/react-icons') ||
            id.includes('/date-fns/') ||
            id.includes('/date-fns-tz')
          ) {
            return 'ui-vendor';
          }
        },
      },
    },
  },
  optimizeDeps: {
    rolldownOptions: {
      moduleTypes: {
        '.js': 'jsx',
      },
    },
  },
});
