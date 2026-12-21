/**
 * Of een verzoek van een pagina op onze eigen host komt. Een browser stuurt
 * cookies ook mee met verzoeken van andere sites, ook van zuster-subdomeinen
 * die SameSite=Lax doorlaat; daarom telt de sessiecookie alleen bij dezelfde
 * origin. Zonder Origin-header is het geen browser en gaan er geen cookies mee.
 */
export function isSameOrigin(headers: Headers | undefined) {
  const origin = headers?.get("origin");
  if (!origin) return true;
  const host = headers?.get("x-forwarded-host") ?? headers?.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
