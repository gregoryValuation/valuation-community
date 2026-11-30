export function Footer() {
  return (
    <footer className="border-t border-[var(--border)] px-6 py-10 text-center">
      <p className="serif mb-2 text-sm font-semibold text-[var(--ink)]">
        Valuation Community — Independent Fundamental Research &amp; Valuation Tools
      </p>
      <p className="mx-auto max-w-2xl text-xs leading-relaxed text-[var(--muted)]">
        Disclaimer: all data, models, and valuation outputs provided on this platform are for
        informational and educational purposes only and do not constitute investment, financial,
        or legal advice. Views expressed by Community uploaders are their own.
      </p>
      <p className="mt-3 text-xs text-[var(--muted)]">
        © {new Date().getFullYear()} Valuation Community. All rights reserved.
      </p>
    </footer>
  );
}
