// SEC's own SIC code structure groups every 2-4 digit code into one of 10
// official "Divisions" — a real, documented government classification
// (pre-dating and coarser than modern GICS sectors), used here as "Sector"
// alongside the per-company `sicDescription` ("Industry"). Not an invented
// mapping: https://www.osha.gov/data/sic-manual (Division structure).
const DIVISIONS: { max: number; label: string }[] = [
  { max: 999, label: "Agriculture, Forestry & Fishing" },
  { max: 1499, label: "Mining" },
  { max: 1799, label: "Construction" },
  { max: 1999, label: "Manufacturing" }, // 1800-1999 unassigned, folds into the next band
  { max: 3999, label: "Manufacturing" },
  { max: 4999, label: "Transportation & Public Utilities" },
  { max: 5199, label: "Wholesale Trade" },
  { max: 5999, label: "Retail Trade" },
  { max: 6799, label: "Finance, Insurance & Real Estate" },
  { max: 8999, label: "Services" },
  { max: 9729, label: "Public Administration" },
];

export function getSicDivision(sic: string | null): string | null {
  if (!sic) return null;
  const code = Number(sic);
  if (!Number.isFinite(code)) return null;
  for (const d of DIVISIONS) {
    if (code <= d.max) return d.label;
  }
  return null;
}
