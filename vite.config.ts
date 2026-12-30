import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Zeitpunkt des Builds in deutscher Zeit, steht unten auf der Startseite („Stand 30.12.2026, 18:03“)
const stand = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
}).format(new Date());

export default defineConfig({
  define: { __STAND__: JSON.stringify(stand) },
  // Relative Pfade, damit die App unter /laenderquiz/ auf GitHub Pages läuft
  base: './',
  build: {
    // Flaggen immer als eigene Datei, damit sie erst beim Hinweis geladen werden
    assetsInlineLimit: (file) => (file.includes('/flags/') ? false : undefined),
    // Die Länderdaten sind eine große Datei (gzip ca. 400 KB), das ist gewollt
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        main: 'index.html',
        // Übersicht aller Umrisse zum Prüfen der Daten
        uebersicht: 'uebersicht.html',
      },
    },
  },
  plugins: [
    // Installierbar als App (Manifest) und offline nach dem ersten Start (Service Worker).
    // Updates still: Die neue Version wartet, bis die App geschlossen ist, und gilt beim nächsten Start.
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'script',
      includeAssets: ['apple-touch-icon.png', 'icon-192.png'],
      manifest: {
        id: './',
        name: 'Länderquiz',
        short_name: 'Länderquiz',
        description: 'Erkennst du die Länder an ihrem Umriss?',
        lang: 'de',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#e60000',
        background_color: '#e9e9e9',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Alles, was das Quiz braucht, inklusive Flaggen, damit auch der Hinweis offline klappt.
        // Die Bestenliste (Supabase) bleibt bewusst online.
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        globIgnores: ['og.png', 'uebersicht.html', 'assets/uebersicht-*'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/uebersicht\.html/],
        cleanupOutdatedCaches: true,
        // Push-Nachrichten anzeigen und beim Antippen die App öffnen
        importScripts: ['push-sw.js'],
      },
    }),
  ],
});
