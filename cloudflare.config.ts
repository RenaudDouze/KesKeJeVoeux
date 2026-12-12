import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "keskejevoeux",
    compatibilityDate: "2025-09-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "worker/index.ts",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      ITEM_IMAGES: bindings.r2({ name: "keskejevoeux-item-images" }),
      LIST_ROOM: bindings.durableObject({ worker: "keskejevoeux", exportName: "ListRoom" }),
      IMAGE_WRITE_RATE_LIMITER: bindings.rateLimit({ namespace: "1001", simple: { limit: 20, period: 60 } }),
      LIST_LOOKUP_RATE_LIMITER: bindings.rateLimit({ namespace: "1002", simple: { limit: 200, period: 60 } }),
      LIST_CREATE_RATE_LIMITER: bindings.rateLimit({ namespace: "1003", simple: { limit: 100, period: 60 } }),
    },
    // Remplace les `migrations` de l'ancien wrangler.json. La classe existe déjà
    // en production avec un stockage SQLite : ne jamais changer `storage`, ni
    // retirer l'entrée sans tombstone (les données seraient perdues).
    exports: {
      ListRoom: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
