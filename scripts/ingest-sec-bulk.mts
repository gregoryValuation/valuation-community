// Manually-run, offline ingestion job — NOT part of the Next.js app or
// any deployed route. Downloads SEC's own daily bulk companyfacts.zip
// (every US filer's XBRL facts, ~1.4GB, refreshed by SEC roughly daily)
// and writes one compact, already-parsed JSON file per live ticker to
// Vercel Blob (`financials/{TICKER}.json`). `lib/sec-edgar.ts`'s
// `fetchCompanyFinancials` reads from that cache first, so normal site
// traffic stops hitting SEC's per-ticker companyfacts endpoint for any
// ticker this has ingested.
//
// This is annual (10-K) data — a company's figures only change when it
// files a new 10-K, a few times a year across the whole market, never
// intraday for any one company — so there is no cron here. Re-run this
// by hand every few months, or after a season of 10-K filings, via:
//
//   node scripts/ingest-sec-bulk.mts            (full run)
//   node scripts/ingest-sec-bulk.mts --limit=20 (smoke test)
//
// Requires BLOB_READ_WRITE_TOKEN and SEC_EDGAR_CONTACT in .env.local
// (run `vercel env pull .env.local` if the Blob token is missing).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import unzipper from "unzipper";
import { tickerLookupMap, buildFinancialsFromRawCompanyFacts, putCachedFinancials } from "../lib/sec-edgar.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Standalone scripts don't get Next.js's automatic .env.local loading.
function loadEnvLocal() {
  const envPath = path.resolve(__dirname, "..", ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}
loadEnvLocal();

const BULK_URL = "https://www.sec.gov/Archives/edgar/daily-index/xbrl/companyfacts.zip";

function userAgent(): string {
  const contact = process.env.SEC_EDGAR_CONTACT;
  if (!contact) throw new Error("SEC_EDGAR_CONTACT is not set in .env.local.");
  return `ValuationCommunity/1.0 (${contact})`;
}

function parseLimitArg(): number | null {
  const arg = process.argv.find((a) => a.startsWith("--limit="));
  if (!arg) return null;
  const n = Number(arg.slice("--limit=".length));
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function main() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("BLOB_READ_WRITE_TOKEN is not set — run `vercel env pull .env.local` first.");
  }
  const limit = parseLimitArg();

  console.log("Building ticker lookup map from SEC's own company_tickers.json...");
  const forward = await tickerLookupMap();
  const byCik = new Map<string, { ticker: string; companyName: string }>();
  for (const [ticker, { cik, title }] of forward) {
    // Same "first/shortest-sorted ticker per CIK wins" convention as
    // reverseTickerMap() in lib/sec-edgar.ts, for consistency.
    if (!byCik.has(cik)) byCik.set(cik, { ticker, companyName: title });
  }
  console.log(`${byCik.size} CIKs have a live ticker mapping.`);
  if (limit) console.log(`--limit=${limit}: stopping after ${limit} matched companies (smoke test mode).`);

  console.log(`Downloading ${BULK_URL} ...`);
  const res = await fetch(BULK_URL, { headers: { "User-Agent": userAgent() } });
  if (!res.ok || !res.body) throw new Error(`Failed to download bulk zip: HTTP ${res.status}`);
  console.log("Download started — streaming + unzipping as it arrives (this takes a while for ~1.4GB).");

  const nodeStream = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);

  let matched = 0;
  let written = 0;
  let failed = 0;
  let skippedNoTicker = 0;
  const pending: Promise<void>[] = [];
  let stopped = false;

  await new Promise<void>((resolve, reject) => {
    const zipStream = nodeStream.pipe(unzipper.Parse());

    zipStream.on("entry", (entry: unzipper.Entry) => {
      if (stopped) {
        entry.autodrain();
        return;
      }
      const match = /^CIK(\d{10})\.json$/.exec(entry.path);
      if (!match) {
        entry.autodrain();
        return;
      }
      const cik = match[1];
      const info = byCik.get(cik);
      if (!info) {
        skippedNoTicker++;
        if (skippedNoTicker % 500 === 0) console.log(`  ...scanned ${skippedNoTicker} CIKs with no live ticker so far`);
        entry.autodrain();
        return;
      }

      matched++;
      const isLastOne = limit != null && matched >= limit;
      if (isLastOne) stopped = true;

      const task = entry
        .buffer()
        .then(async (buf) => {
          try {
            const raw = JSON.parse(buf.toString("utf8"));
            const result = buildFinancialsFromRawCompanyFacts(raw, info.companyName, cik, info.ticker);
            if (result) {
              await putCachedFinancials(info.ticker, result);
              written++;
            } else {
              failed++;
            }
          } catch (e) {
            failed++;
            console.warn(`  ! ${info.ticker}: ${e instanceof Error ? e.message : String(e)}`);
          }
          if ((written + failed) % 200 === 0) {
            console.log(`  ...${written + failed} processed (${written} cached, ${failed} failed)`);
          }
        })
        .catch((e) => {
          failed++;
          console.warn(`  ! ${info.ticker}: stream error: ${e instanceof Error ? e.message : String(e)}`);
        });
      pending.push(task);

      // Destroying the zip stream immediately would cut off THIS entry's
      // own in-flight buffer() read, leaving its promise hung forever
      // (found by hand — the first version of this script would just
      // stop producing output partway through the limit-triggering
      // entry). Only tear the stream down once this last entry has
      // actually finished being read.
      if (isLastOne) {
        task.then(() => zipStream.destroy());
      }
    });

    zipStream.on("close", () => Promise.all(pending).then(() => resolve(), reject));
    zipStream.on("error", (e: unknown) => {
      // A deliberate early stop (--limit) destroys the stream mid-read,
      // which surfaces as a stream error here — not a real failure.
      if (stopped) {
        Promise.all(pending).then(() => resolve(), reject);
      } else {
        reject(e);
      }
    });
  });

  console.log("\nDone.");
  console.log(`  Live tickers known:        ${byCik.size}`);
  console.log(`  Matched entries in zip:     ${matched}`);
  console.log(`  Written to Blob:            ${written}`);
  console.log(`  Failed to parse/cache:      ${failed}`);
  console.log(`  CIKs in zip with no ticker: ${skippedNoTicker}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
