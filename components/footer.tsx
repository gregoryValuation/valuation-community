export function Footer() {
  return (
    <footer className="border-t border-[var(--border)] py-6">
      <div className="mx-auto max-w-[1280px] px-14">
        <p className="text-xs text-[var(--muted)]">
          <span className="serif font-semibold text-[var(--ink)]">Valuation Community</span>
          {" — Independent Fundamental Research & Valuation Tools · "}
          © {new Date().getFullYear()}. All rights reserved.
        </p>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-[var(--muted)]">
          Disclaimer: for informational and educational purposes only — not investment, financial,
          or legal advice. Views expressed by Community uploaders are their own.
        </p>
      </div>
    </footer>
  );
}
