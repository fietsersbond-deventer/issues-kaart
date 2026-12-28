import { lookup } from "node:dns/promises";
import { BlockList } from "node:net";

/**
 * Safety limit only: images are scaled down before they are stored, but the
 * original is held in server memory while it is processed.
 */
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
  "image/avif",
]);

const MAX_REDIRECTS = 5;

/** Addresses of this server and its private network. */
const internalAddresses = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  internalAddresses.addSubnet(network, prefix);
}
for (const [network, prefix] of [
  ["::", 127],
  ["fc00::", 7],
  ["fe80::", 10],
] as const) {
  internalAddresses.addSubnet(network, prefix, "ipv6");
}

/**
 * Refuses other protocols and internal addresses, so the server does not
 * request its own services for a user.
 * shortcut: fetch looks the host up again, so a host that changes its address
 * in between slips through; pin the address if import opens to untrusted users.
 */
async function requirePublicUrl(url: URL) {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Protocol ${url.protocol} wordt niet ondersteund`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  for (const { address } of await lookup(host, { all: true })) {
    const family = address.includes(":") ? "ipv6" : "ipv4";
    if (internalAddresses.check(address, family)) {
      throw new Error("De URL verwijst naar een intern adres");
    }
  }
}

/** Follows redirects one by one, so every address is checked. */
async function fetchPublicUrl(url: URL): Promise<Response> {
  const signal = AbortSignal.timeout(20_000);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await requirePublicUrl(url);
    const response = await fetch(url, { signal, redirect: "manual" });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) {
      return response;
    }
    await response.body?.cancel();
    url = new URL(location, url);
  }
  throw new Error("Te veel doorverwijzingen");
}

/** Reads the body, but stops as soon as it is too large. */
async function readImageBytes(response: Response): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > MAX_IMAGE_BYTES) {
      throw new Error("Afbeelding is groter dan 50 MB");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Downloads an image, so it keeps working after the source (e.g. a deleted
 * Google My Maps map) is gone.
 */
export async function downloadImage(url: string): Promise<Buffer> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("Ongeldige URL");
  }

  const response = await fetchPublicUrl(parsedUrl);
  if (!response.ok) {
    throw new Error(`Downloaden mislukt (HTTP ${response.status})`);
  }

  const contentType = response.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
  if (!contentType || !IMAGE_TYPES.has(contentType)) {
    throw new Error(
      `Geen ondersteunde afbeelding (${contentType ?? "onbekend type"})`,
    );
  }

  return readImageBytes(response);
}
