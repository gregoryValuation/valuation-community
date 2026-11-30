// Free, no-key company description source — SEC/Yahoo don't expose a
// narrative business summary (Yahoo's `assetProfile` module, which used to,
// is now gated behind an auth crumb). Best-effort: a small/obscure company
// or an ambiguous name may not resolve, in which case callers get `null`
// and render nothing rather than a broken section.

// SEC's legal entity name ("THE GOLDMAN SACHS GROUP INC") rarely matches a
// Wikipedia page title ("Goldman Sachs") exactly — stripping the leading
// "The" and common corporate suffixes fixes most of them without a second
// network round-trip (a search-API fallback would cost one).
const LEADING_THE = /^the\s+/i;
const CORPORATE_SUFFIX =
  /[,.]?\s+(inc\.?|incorporated|corp\.?|corporation|co\.?|company|group|holdings?|ltd\.?|llc|plc|l\.?p\.?)$/i;

function normalizeForWikipedia(name: string): string {
  let n = name.trim().replace(LEADING_THE, "");
  // Strip one suffix at a time (e.g. "Group, Inc." -> "Group" -> "").
  let prev = "";
  while (n !== prev) {
    prev = n;
    n = n.replace(CORPORATE_SUFFIX, "").trim();
  }
  n = n || name;
  // SEC names are ALL CAPS; Wikipedia's API is case-sensitive on titles
  // (it only auto-capitalizes the first letter, not whole-word casing).
  if (n === n.toUpperCase()) {
    n = n
      .toLowerCase()
      .split(" ")
      .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
      .join(" ");
  }
  return n;
}

async function fetchSummary(title: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
      { headers: { "User-Agent": "ValuationCommunity/1.0" }, next: { revalidate: 86400 } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (data.type === "disambiguation") return null;
    return typeof data.extract === "string" && data.extract.length > 0 ? data.extract : null;
  } catch {
    return null;
  }
}

export async function getCompanySummary(companyName: string): Promise<string | null> {
  const direct = await fetchSummary(companyName);
  if (direct) return direct;
  const normalized = normalizeForWikipedia(companyName);
  if (normalized === companyName) return null;
  return fetchSummary(normalized);
}
