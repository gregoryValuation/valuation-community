import Link from "next/link";
import { getChangePercent } from "@/lib/yahoo";

const TICKERS = [
  "AAPL", "MSFT", "NVDA", "BHP.AX", "CBA.AX", "SPY", "TSLA", "WES.AX",
  "AMZN", "CSL.AX", "GOOGL", "IEF", "META", "QAN.AX", "WOW.AX", "GS", "JPM", "MS", "TSLA","ANT","SPCX", "AVGO"];

export default async function Home() {
  const quotes = await Promise.all(TICKERS.map((t) => getChangePercent(t)));

  return (
    <div>
      {/* Hero */}
      <div className="relative overflow-hidden bg-[var(--background)]">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(var(--accent) 1px, transparent 1px), linear-gradient(90deg, var(--accent) 1px, transparent 1px)",
            backgroundSize: "42px 42px",
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 60% 50% at 50% 0%, rgba(11,46,89,0.08), transparent)",
          }}
        />

        <div className="relative mx-auto max-w-5xl px-6 pb-16 pt-28">
          <p className="mb-6 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
            Valuation Community
          </p>
          <h1 className="serif mb-7 max-w-3xl text-[clamp(2rem,5vw,3.75rem)] font-semibold leading-[1.1] tracking-tight text-[var(--ink)]">
            Markets reward conviction.
            <br />
            We help you test it <span className="text-[var(--accent)]">first</span>.
          </h1>
          <p className="mb-10 max-w-lg text-[15px] leading-relaxed text-[var(--muted)]">
            Read a company&apos;s real financials, build a portfolio and run
            it against decades of real prices, or put a number on a company
            and publish it — three tools, one discipline.
          </p>
          <div className="flex flex-wrap gap-4">
            <Link
              href="/lab"
              className="rounded bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--background)] hover:opacity-90"
            >
              Enter the Lab
            </Link>
            <Link
              href="/community"
              className="rounded border border-[var(--border-strong)] px-5 py-2.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--panel-hover)]"
            >
              Browse Community
            </Link>
          </div>
        </div>

        {/* Scrolling ticker strip — real last-session change %, not invented */}
        <div className="relative border-t border-[var(--border)]">
          <div className="ticker-tape">
            <div className="ticker-tape-track">
              {[...quotes, ...quotes].map((q, i) => (
                <span
                  key={i}
                  className="mono flex items-center gap-2 px-6 py-4 text-sm text-[var(--muted)]"
                >
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                  {q.symbol}
                  {q.changePercent != null && (
                    <span style={{ color: q.changePercent >= 0 ? "var(--up)" : "var(--down)" }}>
                      {q.changePercent >= 0 ? "+" : ""}
                      {q.changePercent.toFixed(2)}%
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Philosophy statement */}
      <section className="border-t border-[var(--border)] bg-[var(--panel)]">
        <div className="mx-auto max-w-3xl px-6 py-20 text-center">
          <p className="serif text-[clamp(1.25rem,2.6vw,1.75rem)] font-medium leading-snug text-[var(--ink)]">
            Every price target is a claim about the future. Most are never
            checked against it.
          </p>
          <p className="serif mt-4 text-[clamp(1.25rem,2.6vw,1.75rem)] font-medium leading-snug text-[var(--muted)]">
            We built three ways to check yours.
          </p>
        </div>
      </section>

      {/* Three pillars */}
      <section className="border-t border-[var(--border)] bg-[var(--background)]">
        <div className="mx-auto max-w-5xl px-6 py-20">
          <div className="grid gap-px overflow-hidden border border-[var(--border)] bg-[var(--border)] sm:grid-cols-3">
            <div className="card-hover bg-[var(--background)] p-10">
              <p className="mono mb-6 text-sm text-[var(--border-strong)]">01</p>
              <h2 className="serif mb-3 text-xl font-semibold text-[var(--ink)]">Valuation</h2>
              <p className="mb-6 text-sm leading-relaxed text-[var(--muted)]">
                Pull a company&apos;s real financials from SEC filings, see
                the trends and ratios behind them, then build a comps-based
                price from companies you choose.
              </p>
              <Link
                href="/valuation"
                className="group inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)]"
              >
                Open Valuation
                <span aria-hidden className="inline-block transition-transform group-hover:translate-x-1">→</span>
              </Link>
            </div>
            <div className="card-hover bg-[var(--background)] p-10">
              <p className="mono mb-6 text-sm text-[var(--border-strong)]">02</p>
              <h2 className="serif mb-3 text-xl font-semibold text-[var(--ink)]">Portfolio Lab</h2>
              <p className="mb-6 text-sm leading-relaxed text-[var(--muted)]">
                Pick a start date. Build a portfolio across US and Australian
                tickers. Watch how it actually performed — then change your
                mind partway through and rerun it. Real historical prices,
                no account required.
              </p>
              <Link
                href="/lab"
                className="group inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)]"
              >
                Open the Lab
                <span aria-hidden className="inline-block transition-transform group-hover:translate-x-1">→</span>
              </Link>
            </div>
            <div className="card-hover bg-[var(--background)] p-10">
              <p className="mono mb-6 text-sm text-[var(--border-strong)]">03</p>
              <h2 className="serif mb-3 text-xl font-semibold text-[var(--ink)]">Community</h2>
              <p className="mb-6 text-sm leading-relaxed text-[var(--muted)]">
                Upload a DCF model with a target price and a time horizon.
                It&apos;s filed under the ticker, next to everyone else&apos;s
                coverage of the same name — browsable by anyone, downloadable
                once you&apos;re signed in.
              </p>
              <Link
                href="/community"
                className="group inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)]"
              >
                Browse coverage
                <span aria-hidden className="inline-block transition-transform group-hover:translate-x-1">→</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Capability strip — true statements, not invented stats */}
      <section className="border-t border-[var(--border)] bg-[var(--panel)]">
        <div className="mx-auto max-w-5xl px-6 py-14">
          <div className="grid gap-10 sm:grid-cols-3">
            <div>
              <p className="mono mb-1 text-2xl font-bold text-[var(--ink)]">US + AU</p>
              <p className="text-xs uppercase tracking-wider text-[var(--muted)]">
                Markets covered
              </p>
            </div>
            <div>
              <p className="mono mb-1 text-2xl font-bold text-[var(--ink)]">Daily</p>
              <p className="text-xs uppercase tracking-wider text-[var(--muted)]">
                Adjusted historical prices
              </p>
            </div>
            <div>
              <p className="mono mb-1 text-2xl font-bold text-[var(--ink)]">$0</p>
              <p className="text-xs uppercase tracking-wider text-[var(--muted)]">
                To explore — no account needed
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="border-t border-[var(--border)] bg-[var(--background)]">
        <div className="mx-auto max-w-3xl px-6 py-20 text-center">
          <h2 className="serif mb-6 text-2xl font-semibold text-[var(--ink)]">
            Start with a number.
          </h2>
          <Link
            href="/valuation"
            className="inline-block rounded bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-white hover:opacity-90"
          >
            Open Valuation
          </Link>
        </div>
      </section>
    </div>
  );
}
