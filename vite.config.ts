import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Auf GitHub Pages läuft die App unter /<repo-name>/. Der Workflow setzt VITE_BASE_PATH.
const base = process.env.VITE_BASE_PATH || '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'Satzbuch – Krafttraining-Tracker',
        short_name: 'Satzbuch',
        description: 'Sätze, Gewichte und Fortschritt deines Krafttrainings im Blick.',
        lang: 'de',
        dir: 'ltr',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        background_color: '#0b0c0e',
        theme_color: '#0b0c0e',
        categories: ['health', 'fitness', 'sports'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // Startbildschirme lädt iOS nur bei der Installation – nicht in den Offline-Cache
        globIgnores: ['**/splash/**'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Push-Mitteilungen am Pausenende (public/push-sw.js)
        importScripts: ['push-sw.js'],
        // Supabase-Anfragen gehen an eine andere Domain und werden nie gecacht –
        // die Offline-Logik für Daten steckt in src/data/store.ts.
      },
      devOptions: { enabled: false },
    }),
  ],
  build: { chunkSizeWarningLimit: 1000 },
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true },
})
