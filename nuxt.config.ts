import { transformAssetUrls } from "vite-plugin-vuetify";
import { nl } from "vuetify/locale";

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2025-04-25",
  future: { compatibilityVersion: 4 },
  ssr: true,
  app: {
    head: {
      link: [{ rel: "icon", type: "image/jpeg", href: "/fietsersbond.jpeg" }],
      htmlAttrs: {
        lang: "nl",
      },
    },
  },
  css: [
    "ol/ol.css",
    "vue3-openlayers/vue3-openlayers.css",
    "@/assets/css/main.css", // Make sure our CSS is last to take precedence
  ],
  runtimeConfig: {
    matomo: {
      // Basis configuratie - leeg betekent Matomo is uitgeschakeld
      url: process.env.MATOMO_URL,
      // Server-side paths
      trackerUrl: process.env.MATOMO_TRACKER_URL,
      scriptUrl: process.env.MATOMO_SCRIPT_URL,
      // Auth token voor API toegang
      authToken: process.env.MATOMO_AUTH_TOKEN,
    },
    nodemailer: {
      host: process.env.NUXT_NODEMAILER_HOST,
      port: Number(process.env.NUXT_NODEMAILER_PORT) || 587,
      secure: process.env.NUXT_NODEMAILER_SECURE === "true",
      auth: {
        user: process.env.NUXT_NODEMAILER_AUTH_USER,
        pass: process.env.NUXT_NODEMAILER_AUTH_PASSWORD,
      },
      // nuxt-nodemailer gebruikt dit als afzender (zie useNodeMailer), maar het
      // veld ontbreekt in het SMTPTransportOptions-type dat Nuxt 4.6.4+ afdwingt.
      // @ts-expect-error from is geen SMTP-optie maar wordt wel door de module gelezen
      from: process.env.NUXT_NODEMAILER_FROM,
    },
    public: {
      adminName: "",
      // Organisatie configuratie
      organization: {
        name: "",
        shortName: "",
        website: "",
        contactUrl: "",
        githubRepoUrl: "",
      },
      // Kaart configuratie
      map: {
        centerLat: "",
        centerLon: "",
        initialZoom: "",
        searchBbox: "",
        clusteringEnabled: true,
      },
      matomo: {
        siteId: "",
      },
      // NUXT_PUBLIC_LOCATIONIQ_API_KEY
      locationiq: {
        apiKey: "",
      },
    },
    isProduction: process.env.NODE_ENV === "production",
  },
  modules: [
    "@nuxt/eslint",
    "@sidebase/nuxt-auth",
    "vuetify-nuxt-module",
    "@pinia/nuxt",
    "nuxt-nodemailer",
    "@nuxt/icon",
    "@nuxtjs/sitemap",
  ],
  sitemap: {
    excludeAppSources: true,
    // "/" redirect-only hiervandaan weglaten: dat is geen eigen content,
    // maar enkel een doorverwijzing naar /kaart (anders dubbel met /kaart).
    urls: ["/kaart", "/lijst"],
    sources: ["/api/sitemap/urls"],
    exclude: ["/admin/**", "/login", "/reset-password/**", "/kaart/new"],
    cacheMaxAgeSeconds: 60,
  },
  auth: {
    baseURL: process.env.AUTH_ORIGIN,
    provider: {
      type: "local",
      // Secure in productie: de cookies gaan dan alleen over HTTPS. Niet
      // httpOnly: de local provider leest het token in de browser.
      token: {
        secureCookieAttribute: process.env.NODE_ENV === "production",
      },
      session: {
        // hiervan wordt de typescript SessionData type gegenereerd
        dataType: {
          id: "string",
          username: "string",
          name: "string",
          role: "string",
        },
      },
      endpoints: {
        signIn: { path: "/login", method: "post" },
        signOut: false,
        getSession: { path: "/session", method: "get" },
      },
      refresh: {
        isEnabled: true,
        refreshOnlyToken: false,
        endpoint: { path: "/refresh", method: "post" },
        token: {
          secureCookieAttribute: process.env.NODE_ENV === "production",
        },
      },
    },
    sessionRefresh: {
      enableOnWindowFocus: false,
    },
  },
  nitro: {
    // Responsecache op schijf in plaats van in het geheugen.
    storage: {
      cache: { driver: "fs", base: "./.data/cache" },
    },
    devStorage: {
      cache: { driver: "fs", base: "./.data/cache" },
    },
    experimental: {
      openAPI: true,
      websocket: true,
    },
  },
  // security: {
  //   headers: {
  //     contentSecurityPolicy: {
  //       "default-src": ["'self'"],
  //       "script-src": ["'self'"],
  //       "style-src": [
  //         "'self'",
  //         "'unsafe-inline'",
  //         "https://fonts.googleapis.com",
  //       ],
  //       "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
  //       "img-src": [
  //         "'self'",
  //         "data:",
  //         "blob:",
  //         "https://*.global.ssl.fastly.net",
  //         "https://*.tile-cyclosm.openstreetmap.fr",
  //         "https://service.pdok.nl",
  //       ],
  //       "connect-src": [
  //         "'self'",
  //         "https://photon.komoot.io",
  //         "https://nominatim.openstreetmap.org",
  //         "https://service.pdok.nl",
  //       ],
  //       "worker-src": ["'self'", "blob:"],
  //       "frame-ancestors": ["'none'"],
  //       "base-uri": ["'self'"],
  //       "object-src": ["'none'"],
  //       "form-action": ["'self'"],
  //     },
  //   },
  // },
  devtools: { enabled: true },
  vuetify: {
    moduleOptions: {
      prefixComposables: true,
      ssrClientHints: {
        viewportSize: true,
        reloadOnFirstRequest: true,
      },
    },
    vuetifyOptions: {
      /* vuetify options */
      locale: {
        locale: "nl",
        fallback: "en",
        messages: { nl },
      },
      display: {
        mobileBreakpoint: "sm",
      },
      theme: {
        defaultTheme: "light",
        themes: {
          light: {
            colors: {
              primary: "#000000",
              secondary: "#afaeae",
              accent: "#82B1FF",
              error: "#FF5252",
              info: "#2196F3",
              success: "#4CAF50",
              warning: "#FFC107",
            },
          },
        },
      },
      defaults: {
        // Round page buttons as on the Fietsersbond site; see main.css for the
        // yellow active page and the border on hover.
        VPagination: {
          color: "primary",
          variant: "outlined",
          rounded: "circle",
          prevIcon: "mdi-arrow-left",
          nextIcon: "mdi-arrow-right",
          firstIcon: "mdi-arrow-collapse-left",
          lastIcon: "mdi-arrow-collapse-right",
          density: "comfortable",
        },
      },
    },
  },
  vite: {
    vue: {
      template: {
        transformAssetUrls,
      },
    },
    optimizeDeps: {
      include: [
        "@turf/bbox",
        "@turf/helpers",
        "@turf/union",
        "@vueup/vue-quill",
        "@vueuse/core",
        "color",
        "mitt",
        "ol",
        "ol/control",
        "ol/easing",
        "ol/events/condition",
        "ol/extent",
        "ol/format",
        "ol/format/GeoJSON",
        "ol/geom",
        "ol/geom/Point",
        "ol/proj",
        "ol/proj/Projection",
        "ol/proj/proj4.js",
        "ol/style",
        "proj4",
        "quill-image-compress", // CJS
        "sanitize-html", // CJS
        "vue3-openlayers",
      ],
    },

    build: {
      // The entry chunk holds the framework (Vue, Nuxt, Vuetify, router,
      // pinia) at ~575 kB minified. OpenLayers is split into the map chunks.
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        checks: {
          // Timing report per build; informational, not actionable.
          bundlerTimings: false,
        },
      },
    },

    server: {
      allowedHosts: true,
    },
  },
});
