/**
 * Click handler for rich text rendered with v-html: opens links to this site
 * (relative, or absolute with the same origin) inside the app with
 * navigateTo() instead of letting the browser follow them (Quill stores links
 * with target="_blank").
 */
export function handleLocalLinks(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element)) {
    return;
  }

  const link = target.closest("a");
  const href = link?.getAttribute("href");
  if (!link || !href || href.startsWith("#")) {
    return;
  }

  // Other sites and schemes like mailto: (origin "null") stay with the browser.
  const destination = new URL(href, window.location.href);
  if (destination.origin !== window.location.origin) {
    return;
  }

  event.preventDefault();
  navigateTo(
    `${withSlug(destination.pathname)}${destination.search}${destination.hash}`,
  );
}

/**
 * Vervangt in /kaart/<id> het id door de slug, als het onderwerp bekend is.
 * Anders laadt de pagina twee keer: voor het id en na de redirect voor de slug.
 */
function withSlug(path: string) {
  const id = /^\/kaart\/(\d+)$/.exec(path)?.[1];
  if (!id) return path;
  const issue = useIssues().issues.find((issue) => issue.id === Number(id));
  return issue?.slug ? `/kaart/${issue.slug}` : path;
}
