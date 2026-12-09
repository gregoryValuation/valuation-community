// NASDAQ's own public company-profile endpoint — free, no key. Gives a
// GICS-equivalent Sector/Industry pair (e.g. "Technology" / "Computer
// Manufacturing") that's meaningfully finer than SEC's SIC Division
// grouping, plus a company-authored description (closer to the company's
// own voice than a Wikipedia editorial summary, though it is NASDAQ's own
// aggregation, not literal 10-K filing text). Covers NYSE and NASDAQ
// listings alike. Best-effort: an unlisted/uncovered ticker just returns
// nulls rather than throwing.
export type NasdaqProfile = {
  sector: string | null;
  industry: string | null;
  description: string | null;
};

export async function getNasdaqProfile(ticker: string): Promise<NasdaqProfile> {
  const empty: NasdaqProfile = { sector: null, industry: null, description: null };
  try {
    const res = await fetch(
      `https://api.nasdaq.com/api/company/${encodeURIComponent(ticker)}/company-profile`,
      { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, next: { revalidate: 86400 } }
    );
    if (!res.ok) return empty;
    const data = await res.json();
    const p = data?.data;
    if (!p) return empty;
    return {
      sector: p.Sector?.value || null,
      industry: p.Industry?.value || null,
      description: p.CompanyDescription?.value || null,
    };
  } catch {
    return empty;
  }
}
