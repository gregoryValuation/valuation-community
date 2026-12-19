"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NavLinks } from "@/components/nav-links";

/** Same scroll-fraction threshold components/cover.tsx uses to retract
 * itself (p > 0.42 flips the cover past its midpoint) — kept in sync by
 * this comment, not shared state, since Cover mounts inside the page
 * content and this shell mounts in the root layout. Only the homepage
 * ("/") has a cover to sit over, so every other route stays the
 * original static light nav regardless of scroll position. */
export function NavShell({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const [dark, setDark] = useState(isHome);

  useEffect(() => {
    if (!isHome) {
      const id = window.setTimeout(() => setDark(false), 0);
      return () => window.clearTimeout(id);
    }
    function update() {
      const vh = window.innerHeight;
      const p = Math.min(1, Math.max(0, window.scrollY / (vh * 0.92)));
      setDark(p <= 0.42);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [isHome]);

  // Dark (over the cover): a full-bleed transparent banner, flush to the
  // viewport edges — the hero-overlay convention. Light (scrolled past
  // the cover, or any other route): a floating inset bar with its own
  // rounded border/shadow, not edge-to-edge — reads as a toolbar sitting
  // on top of the page rather than a banner stuck to it.
  return (
    <div className={`sticky top-0 z-50 ${dark ? "" : "px-4 pt-3 sm:px-6"}`}>
      <nav
        className={`mx-auto flex items-center justify-between backdrop-blur transition-all ${
          dark
            ? "w-full max-w-none rounded-none border-b border-white/10 bg-[#061120]/30 px-14 py-3"
            : "w-full max-w-[1180px] rounded-2xl border border-[var(--border)] bg-[#e7f0fb]/95 px-6 py-2.5 shadow-[0_6px_24px_-6px_rgba(11,31,58,0.14)]"
        }`}
      >
        <Link
          href="/"
          className={`serif text-lg font-semibold leading-[1.15] transition-colors ${dark ? "text-white" : "text-[var(--ink)]"}`}
        >
          <span className="block">Valuation</span>
          <span className={`block not-italic transition-colors ${dark ? "text-sky-300" : "text-[var(--accent)]"}`}>Community</span>
        </Link>
        <NavLinks signedIn={signedIn} dark={dark} />
      </nav>
    </div>
  );
}
