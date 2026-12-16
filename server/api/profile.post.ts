import type { H3Event } from "h3";

/**
 * Velden die Matomo alleen accepteert met token_auth. Het token voegt de
 * server toe, dus deze velden komen nooit van de bezoeker; cip zet de server
 * zelf. Zie "Other parameters (require authentication via token_auth)" in de
 * Matomo Tracking HTTP API.
 */
const PROTECTED_FIELDS = new Set([
  "token_auth",
  "cip",
  "cdt",
  "country",
  "region",
  "city",
  "lat",
  "long",
]);

/** De trackingparameters van de bezoeker, zonder beschermde velden. */
function visitorParams(...sources: unknown[]): Record<string, string> {
  const params: Record<string, string> = {};
  for (const source of sources) {
    if (!source || typeof source !== "object" || Array.isArray(source)) {
      continue;
    }
    for (const [key, value] of Object.entries(source)) {
      if (PROTECTED_FIELDS.has(key) || key === "idsite") continue;
      if (value === undefined || value === null) continue;
      params[key] = String(value);
    }
  }
  return params;
}

/**
 * Matomo proxy endpoint
 * This endpoint proxies requests to Matomo, bypassing CORS restrictions
 * Client requests to /api/profile are forwarded to the configured Matomo server
 */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const matomoUrl = config.matomo?.url;
  const siteId = config.public?.matomo?.siteId;

  // Check required configuration
  if (!matomoUrl) {
    throw createError({
      statusCode: 400,
      statusMessage: "Matomo URL is not configured",
    });
  }

  if (!config.matomo?.authToken) {
    throw createError({
      statusCode: 400,
      statusMessage:
        "Matomo auth token is not configured. Set MATOMO_AUTH_TOKEN in your environment.",
    });
  }

  if (!siteId) {
    throw createError({
      statusCode: 400,
      statusMessage: "Matomo site ID is not configured",
    });
  }

  try {
    const body = await readBody(event);
    const query = getQuery(event);

    // Get the real client IP (handles proxies correctly)
    const clientIP = getClientIP(event);

    // Build the Matomo tracker URL
    const trackerUrl = config.matomo?.trackerUrl;
    const targetUrl = trackerUrl?.startsWith("http")
      ? trackerUrl
      : `${matomoUrl.replace(/\/$/, "")}/${trackerUrl || "matomo.php"}`;

    // De bezoeker kiest de site niet: het token geldt mogelijk voor meer sites.
    const params = {
      ...visitorParams(body, query),
      idsite: String(siteId),
      token_auth: config.matomo.authToken,
      cip: clientIP, // Client IP - very important for accurate tracking
    };

    // Forward the request to Matomo
    const response = await $fetch(targetUrl, {
      method: "POST",
      // Matomo verwacht form-urlencoded data, geen JSON
      body: new URLSearchParams(params).toString(),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": event.node.req.headers["user-agent"] || "",
        Referer: event.node.req.headers["referer"] || "",
        "X-Forwarded-For": clientIP, // Also pass as header for Matomo server
      },
    });

    return response;
  } catch (error) {
    console.error("[Matomo Proxy] Error forwarding request:", error);
  }
});

/**
 * Het IP-adres van de bezoeker. nginx voegt het adres dat het zelf zag als
 * laatste toe aan X-Forwarded-For; de eerdere adressen (en X-Real-IP, als
 * nginx die niet zet) kan de bezoeker zelf meesturen.
 */
function getClientIP(event: H3Event): string {
  const forwarded = event.node.req.headers["x-forwarded-for"];
  const forwardedList = Array.isArray(forwarded)
    ? forwarded.join(",")
    : forwarded;
  const lastForwarded = forwardedList?.split(",").at(-1)?.trim();
  if (lastForwarded) return lastForwarded;

  return event.node.req.socket.remoteAddress || "0.0.0.0";
}
