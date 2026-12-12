import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { VitePWA } from "vite-plugin-pwa";
import { appVersion } from "./.github/scripts/app-version.mjs";

// "/" sur Cloudflare Workers (servi à la racine du domaine) ; sous-chemin du
// dépôt (ex: "/keskejevoeux/") sur GitHub Pages, où l'app est servie depuis un
// dépôt de projet plutôt qu'un domaine dédié — voir VITE_BASE_PATH dans
// .github/workflows/pages.yml et src/lib/basePath.ts pour le routeur.
const base = process.env.VITE_BASE_PATH || "/";

export default defineConfig({
  base,
  // Dernier tag v* (VER-09) : le checkout de CI doit avoir l'historique (fetch-depth: 0).
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  plugins: [
    cloudflare(),
    // VitePWA isn't aware of @cloudflare/vite-plugin's separate worker
    // build environment, so it also drops registerSW.js/manifest.webmanifest
    // next to the compiled Worker script (.cloudflare/output/.../bundle/) in
    // addition to the assets directory where they belong. Harmless: neither
    // ends up bundled inside index.js itself.
    VitePWA({
      registerType: "prompt",
      // Sert le manifest/service worker uniquement pour le build du client :
      // le plugin Cloudflare gère un environment "worker" séparé que VitePWA
      // ne doit pas toucher.
      manifest: {
        name: "KesKeJeVoeux",
        short_name: "KesKeJeVoeux",
        description: "Ma liste de souhaits, à partager en lecture seule.",
        lang: "fr",
        id: base,
        start_url: base,
        scope: base,
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#7a4cc2",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // La police des titres et le monogramme sont mis en cache avec le
        // reste, pour un affichage complet hors ligne.
        globPatterns: ["**/*.{js,css,html,woff2,svg}"],
        // L'app est une SPA à une seule route ; le reste (API, WebSocket)
        // ne doit jamais être servi depuis le cache.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
});
