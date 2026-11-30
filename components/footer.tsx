export function Footer() {
  return (
    <footer className="border-t border-[var(--border)] py-6">
      <div className="mx-auto max-w-[1280px] px-14">
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          Disclaimer: informational/educational only, not investment advice. Community
          uploaders&apos; views are their own.
          <br />
          <span className="serif font-semibold text-[var(--ink)]">Valuation Community</span>
          {" · © "}
          {new Date().getFullYear()}. All rights reserved. · Charts powered by{" "}
          <a
            href="https://www.tradingview.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[var(--accent)]"
          >
            TradingView
          </a>
          &apos;s Lightweight Charts.
        </p>
      </div>
    </footer>
  );
}
