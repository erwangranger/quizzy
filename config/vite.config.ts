/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA, type VitePWAOptions } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'
import pkg from '../package.json' with { type: 'json' }

// Date the question banks last changed (weekly news merges don't bump the semver).
// Falls back to the build date when git history isn't available.
const contentDate = (() => {
  try {
    const d = execSync('git log -1 --format=%cs -- questions public', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
    if (d) return d
  } catch {
    // no git or shallow clone: fall through
  }
  return new Date().toISOString().slice(0, 10)
})()

// The PWA options live in a named export so src/pwa-precache.test.ts can assert
// on exactly the object the build consumes (vite only reads the default export).
export const pwaOptions: Partial<VitePWAOptions> = {
  registerType: 'prompt',
  injectRegister: null,
  manifest: {
    name: 'Quizzy 🥴 — Road Trip Quiz',
    short_name: 'Quizzy',
    description: 'A single or multiplayer (local) quiz game for the road.',
    theme_color: '#1187d6',
    background_color: '#1a1a2e',
    display: 'standalone',
    orientation: 'portrait',
    scope: './',
    start_url: './',
    icons: [
      {
        src: 'icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: 'icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: 'icons/icon-maskable-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: 'icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  },
  workbox: {
    // Explicit generous ceiling: the 2 MiB workbox default silently drops the
    // main chunk from the precache (build-time warning only) once it grows past
    // it, which would break the offline shell with CI still green. The main
    // chunk is ~816 KB today; 5 MiB leaves ~6x headroom and is asserted by
    // src/pwa-precache.test.ts (main entry must appear in the built manifest).
    maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
    globPatterns: ['**/*.{html,js,css,svg,json,woff2}'],
    runtimeCaching: [
      {
        urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'google-fonts-cache',
          expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        // The woff2 binaries live on gstatic, not on the CSS origin:
        // without this entry the stylesheets were cached offline but
        // every font file request missed, so offline launches fell back
        // to sans-serif and Material Icons ligatures rendered as literal
        // text ("menu", "close", "star") (issue #36).
        urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'google-fonts-webfonts',
          expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 365 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
    ],
  },
  devOptions: {
    enabled: true,
    type: 'module',
  },
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __CONTENT_DATE__: JSON.stringify(contentDate),
  },
  base: './',
  plugins: [vue(), VitePWA(pwaOptions)],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.ts'],
    // vmThreads keeps per-file isolation but builds jsdom once per worker
    // instead of once per file (jsdom setup was ~48-55% of tracked time).
    pool: 'vmThreads',
    // Seeds Math.random for every test file (see src/test-setup.ts), then
    // preloads the question banks (they load over fetch, not as imports).
    setupFiles: ['src/test-setup.ts', 'src/test-setup-banks.ts'],
  },
})
