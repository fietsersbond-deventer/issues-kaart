import { transformAssetUrls } from "vite-plugin-vuetify";
import { nl } from "vuetify/locale";

/**
 * Lokale verzoeken (e2e-tests, smoketest) tellen niet mee voor de rate
 * limiter. In productie komt alles via nginx binnen, met het IP van de
 * bezoeker in X-Forwarded-For.
 */
const LOOPBACK = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

/** Maximaal `requests` verzoeken per IP per `minutes` minuten op deze route. */
function rateLimit(requests: number, minutes: number) {
  return {
    security: {
      rateLimiter: {
        tokensPerInterval: requests,
        interval: minutes * 60 * 1000,
        whiteList: LOOPBACK,
      },
    },
  };
}

/** Voor routes zonder login die alleen kleine bodies verwachten. */
const SMALL_BODY = { maxRequestSizeInBytes: 100 * 1024 };

/** Rate limit plus een kleine maximale body voor een publieke route. */
function publicRoute(requests: number, minutes: number) {
  const { security } = rateLimit(requests, minutes);
  return { security: { ...security, requestSizeLimiter: SMALL_BODY } };
}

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
    "nuxt-security",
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
  security: {
    headers: {
      // Kaarttegels, Street View-iframes en Google-embeds zijn cross-origin
      // en sturen geen CORP/COEP-headers mee; cross-origin-isolatie is niet nodig.
      crossOriginEmbedderPolicy: false,
      // De tegelservers van OpenStreetMap (CyclOSM) eisen een Referer.
      referrerPolicy: "strict-origin-when-cross-origin",
      // Afgedwongen; overtredingen komen via /api/csp-report in de PM2-log.
      contentSecurityPolicy: {
        "default-src": ["'self'"],
        // Domeinen die de app met fetch aanroept. Kaarttegels vallen onder
        // img-src (elke https-bron); een nieuwe ondergrondlaag hoeft hier
        // alleen bij als die data ophaalt, zoals vectortiles of GeoJSON.
        "connect-src": [
          "'self'",
          "https://eu1.locationiq.com",
          "https://api.iconify.design",
          "https://raw.githubusercontent.com",
          "https://service.pdok.nl",
        ],
        // https: omdat beschrijvingen afbeeldingen van elders kunnen bevatten.
        "img-src": ["'self'", "data:", "blob:", "https:"],
        "frame-src": ["https://www.google.com", "https://www.google.nl"],
        "worker-src": ["'self'", "blob:"],
        "frame-ancestors": ["'self'"],
        // Uit: anders laden e2e-tests en lokale builds op http niets meer.
        // nginx en HSTS zorgen in productie voor https.
        "upgrade-insecure-requests": false,
        "report-uri": ["/api/csp-report"],
      },
      permissionsPolicy: {
        // Street View mag schermvullend; de rest van de lijst blijft uit.
        fullscreen: false,
      },
    },
    contentSecurityPolicyReportOnly: false,
    // Er wordt alleen eigen HTML-invoer opgeslagen, en die wordt al met
    // sanitizeHtml opgeschoond; de validator zou beschrijvingen weigeren.
    xssValidator: false,
    // De app gebruikt geen cross-origin API-verzoeken.
    corsHandler: false,
    // Alleen op de routes in routeRules hieronder: een globale limiet raakt
    // ook gewone paginabezoeken en kaartgebruik.
    rateLimiter: false,
    requestSizeLimiter: {
      // Gelijk aan client_max_body_size in nginx: beschrijvingen bevatten
      // afbeeldingen als data-URL, soms veel.
      maxRequestSizeInBytes: 100 * 1024 * 1024,
    },
    // console.* in de browser laten staan; helpt bij foutzoeken.
    removeLoggers: false,
  },
  routeRules: {
    // Permanent (301) en vóór de Vue-app: "/" heeft geen eigen content en
    // hoort niet als losse pagina naast /kaart geïndexeerd te worden.
    "/": { redirect: { to: "/kaart", statusCode: 301 } },
    "/api/auth/login": rateLimit(10, 5),
    "/api/auth/reset-password/request": rateLimit(5, 15),
    "/api/auth/reset-password/confirm": rateLimit(10, 5),
    // Wordt tijdens het typen aangeroepen.
    "/api/auth/check-password": rateLimit(120, 5),
    "/api/csp-report": publicRoute(30, 1),
    // Matomo-proxy: stuurt door naar de Matomo-server. Ruim genoeg voor een
    // bezoeker die snel door de kaart klikt, ook achter een gedeeld IP.
    "/api/profile": publicRoute(120, 1),
    // Bereikbaar zonder login, met alleen kleine bodies.
    "/api/auth/**": { security: { requestSizeLimiter: SMALL_BODY } },
  },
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
      // "custom": de module laadt dan geen @mdi/font; zie plugins/vuetify-icons.ts.
      icons: { defaultSet: "custom" },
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
            // Standaard 0,6: grijze labels halen dan geen 4,5:1 contrast.
            variables: { "medium-emphasis-opacity": 0.7 },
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
