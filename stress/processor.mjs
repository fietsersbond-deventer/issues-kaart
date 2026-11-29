// Hulpfuncties voor bezoekers.yml. Artillery roept ze aan per virtuele gebruiker.

/** Kiest een van de doelen uit TARGETS (kommagescheiden) als basis-URL. */
export function pickTarget(context, _events, done) {
  const targets = (process.env.TARGETS ?? "")
    .split(",")
    .map((target) => target.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (targets.length === 0) return done(new Error("TARGETS is leeg."));
  context.vars.baseUrl = targets[Math.floor(Math.random() * targets.length)];
  return done();
}

function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function parseJson(response) {
  try {
    return JSON.parse(response.body);
  } catch {
    return null;
  }
}

/** Kiest een willekeurig onderwerp uit de respons van /api/issues. */
export function pickIssue(_request, response, context, _events, next) {
  const issues = parseJson(response);
  const issue = Array.isArray(issues) && issues.length && randomItem(issues);
  context.vars.issueId = issue ? issue.id : 0;
  context.vars.issueSlug = issue ? issue.slug || issue.id : 0;
  return next();
}

/** Verzamelt de thumbnail-URL's die de lijstpagina in de browser laadt. */
export function collectThumbnails(_request, response, context, _events, next) {
  const result = parseJson(response);
  const items = Array.isArray(result?.items) ? result.items : [];
  context.vars.thumbnails = items
    .map((item) => item.imageUrl)
    .filter(Boolean)
    .map((url) => `${url}${url.includes("?") ? "&" : "?"}width=300&height=300`);
  return next();
}
