/**
 * Click handler for rich text rendered with v-html: opens relative links
 * inside the app with navigateTo() instead of letting the browser follow
 * them (Quill stores links with target="_blank").
 */
export function handleLocalLinks(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element)) {
    return;
  }

  const link = target.closest("a");
  const href = link?.getAttribute("href");
  if (
    !link ||
    !href ||
    /^[a-z][a-z\d+.-]*:/i.test(href) ||
    href.startsWith("//") ||
    href.startsWith("#")
  ) {
    return;
  }

  event.preventDefault();
  const destination = new URL(href, window.location.href);
  navigateTo(`${destination.pathname}${destination.search}${destination.hash}`);
}
