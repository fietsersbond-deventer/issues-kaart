import { addAPIProvider } from "@iconify/vue";

/**
 * Laat @iconify/vue (de iconen in de kaartmarkers, zie iconCanvas) iconen bij
 * de eigen server halen in plaats van bij api.iconify.design. Het endpoint
 * van @nuxt/icon heeft hetzelfde formaat als de Iconify-API: lokaal
 * geïnstalleerde sets komen uit de build, andere sets haalt de server zelf
 * bij Iconify op. Zo ziet Iconify geen bezoekers van de kaart.
 */
export function configureLocalIconApi(origin = window.location.origin) {
  addAPIProvider("", {
    resources: [origin],
    path: "/api/_nuxt_icon/",
  });
}
