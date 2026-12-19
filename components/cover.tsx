"use client";

import { useEffect, useRef, useState } from "react";

type MacroMetric = { key: string; level: number | null; change: number | null };

function fmtIndexChange(v: number | null): string {
  if (v == null) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function fmtYield(v: number | null): string {
  if (v == null) return "—";
  return `${v.toFixed(2)}%`;
}

export function scrollToValuationWorkspace() {
  const target = Math.max(window.innerHeight * 0.96, 560);
  window.scrollTo({ top: target, behavior: "smooth" });
}

function focusSearchFromCover() {
  scrollToValuationWorkspace();
  window.setTimeout(() => document.getElementById("ticker-input")?.focus(), 520);
}

/** Full-bleed scroll-curtain hero shown only on the homepage ("/") above
 * the Valuation workspace. Purely presentational/scroll-driven chrome —
 * ported from the approved prototype (valucomm_scroll_cover_prototype.html)
 * — except the bottom telemetry, which uses real S&P 500 / US 10Y data
 * from the same /api/macro endpoint MacroPanel already uses (the
 * prototype's numbers there were illustrative placeholders; this site
 * doesn't show invented figures). components/nav.tsx replicates the same
 * scroll-fraction threshold (p > 0.42) to flip from dark to light —
 * kept in sync by comment, not shared state, since Cover and Nav mount
 * in different parts of the tree (Nav is in the root layout). */
export function Cover() {
  const coverRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const [macro, setMacro] = useState<MacroMetric[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/macro")
      .then((res) => (res.ok ? res.json() : []))
      .then((json) => {
        if (!cancelled) setMacro(json);
      })
      .catch(() => {
        if (!cancelled) setMacro([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const cover = coverRef.current;
    const progBar = progressRef.current;
    if (!cover || !progBar) return;

    let ticking = false;
    function update() {
      const vh = window.innerHeight;
      const y = window.scrollY;
      const p = Math.min(1, Math.max(0, y / (vh * 0.92)));

      if (p < 0.999) {
        cover!.style.pointerEvents = p > 0.65 ? "none" : "auto";
        cover!.style.visibility = "visible";
        const ty = -p * 105;
        const sc = 1 - p * 0.05;
        const rad = p * 28;
        cover!.style.transform = `translate3d(0, ${ty}vh, 0) scale(${sc})`;
        cover!.style.borderRadius = `0 0 ${rad}px ${rad}px`;
        cover!.style.opacity = `${Math.max(0, 1 - Math.pow(p, 2.1))}`;
      } else {
        cover!.style.visibility = "hidden";
        cover!.style.pointerEvents = "none";
      }

      const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
      progBar!.style.width = `${(y / maxScroll) * 100}%`;
      ticking = false;
    }

    function onScroll() {
      if (!ticking) {
        requestAnimationFrame(update);
        ticking = true;
      }
    }
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", update);
    };
  }, []);

  const find = (key: string) => macro?.find((m) => m.key === key) ?? null;
  const sp500 = find("sp500");
  const nasdaq = find("nasdaq");
  const dowjones = find("dowjones");
  const us10y = find("us10y");
  const dxy = find("dxy");
  const vix = find("vix");

  return (
    <>
      <div className="fixed top-0 left-0 right-0 h-[2px] z-[60] pointer-events-none">
        <div ref={progressRef} className="h-full bg-[#38bdf8]" style={{ width: "0%" }} />
      </div>

      <div id="top" className="relative" style={{ height: "100vh" }}>
        <section
          ref={coverRef}
          className="fixed inset-0 z-30 flex flex-col justify-between overflow-hidden"
          style={{
            background: "radial-gradient(ellipse 90% 70% at 50% 35%, #102a4c 0%, #091a31 52%, #050f1d 100%)",
            boxShadow: "0 28px 80px rgba(4, 12, 24, 0.45)",
          }}
        >
          <div
            aria-hidden
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(148,179,219,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,179,219,0.07) 1px, transparent 1px)",
              backgroundSize: "56px 56px",
              maskImage: "radial-gradient(ellipse 85% 75% at 50% 45%, #000 35%, transparent 100%)",
              WebkitMaskImage: "radial-gradient(ellipse 85% 75% at 50% 45%, #000 35%, transparent 100%)",
            }}
          />

          <div
            aria-hidden
            className="ambient-orb absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 w-[780px] h-[420px] rounded-full pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(56,130,210,0.20) 0%, rgba(15,118,110,0.08) 42%, transparent 72%)" }}
          />

          <svg
            className="absolute inset-x-0 bottom-[6%] w-full h-[54%] pointer-events-none opacity-65"
            viewBox="0 0 1440 460"
            preserveAspectRatio="none"
            fill="none"
            aria-hidden="true"
          >
            <g className="wave-drift">
              <path
                d="M-80 350 C 180 280, 340 365, 560 250 C 780 135, 980 220, 1200 115 C 1330 55, 1440 90, 1540 60"
                stroke="url(#coverLineGrad1)"
                strokeWidth="1.5"
              />
              <path
                d="M-80 350 C 180 280, 340 365, 560 250 C 780 135, 980 220, 1200 115 C 1330 55, 1440 90, 1540 60 L 1540 480 L -80 480 Z"
                fill="url(#coverAreaGrad1)"
              />
            </g>
            <g className="wave-drift-slow" opacity="0.65">
              <path
                d="M-60 390 C 200 320, 390 290, 620 265 C 860 240, 1020 145, 1250 185 C 1380 208, 1460 150, 1540 130"
                stroke="url(#coverLineGrad2)"
                strokeWidth="1.15"
                strokeDasharray="5 7"
              />
            </g>
            <defs>
              <linearGradient id="coverLineGrad1" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="rgba(148,163,184,0)" />
                <stop offset="28%" stopColor="rgba(125,211,252,0.42)" />
                <stop offset="70%" stopColor="rgba(94,234,212,0.38)" />
                <stop offset="100%" stopColor="rgba(148,163,184,0)" />
              </linearGradient>
              <linearGradient id="coverAreaGrad1" x1="0" y1="90" x2="0" y2="460" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="rgba(56,189,248,0.10)" />
                <stop offset="100%" stopColor="rgba(6,17,32,0)" />
              </linearGradient>
              <linearGradient id="coverLineGrad2" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="rgba(255,255,255,0)" />
                <stop offset="50%" stopColor="rgba(203,213,225,0.32)" />
                <stop offset="100%" stopColor="rgba(255,255,255,0)" />
              </linearGradient>
            </defs>
          </svg>

          <div className="h-16 shrink-0" />

          <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-6 -mt-6">
            <p className="enter-1 text-[11px] sm:text-xs font-medium tracking-[0.22em] uppercase text-sky-200/75 mb-5">
              US Equity Valuation Workspace
            </p>

            <h1
              className="serif enter-2 text-slate-50 font-normal tracking-[-0.02em] leading-[1.08] max-w-3xl"
              style={{ fontSize: "clamp(2.4rem, 5.4vw, 4.5rem)" }}
            >
              One Workspace.
              <br />
              <span className="text-slate-200/95">Every Sector.</span>
            </h1>

            <p className="enter-3 mt-5 max-w-xl text-sm sm:text-[16px] leading-relaxed text-slate-300/85">
              Search any US-listed company or start from a sector median — standardized 10-year financials, real comps,
              and valuation multiples, built the way a research desk actually works.
            </p>

            <div className="enter-4 mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={focusSearchFromCover}
                className="group flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm text-slate-200/90 border border-white/20 bg-white/[0.07] hover:bg-white/[0.13] hover:border-white/35 backdrop-blur-md transition cursor-pointer"
              >
                <svg className="w-4 h-4 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
                </svg>
                <span>Search ticker or press</span>
                <kbd className="px-1.5 py-0.5 text-[11px] font-mono rounded bg-white/10 text-slate-200 border border-white/15">/</kbd>
              </button>

              <button
                type="button"
                onClick={scrollToValuationWorkspace}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium bg-slate-50 text-[#0b1f3a] hover:bg-white shadow-lg shadow-black/25 transition cursor-pointer"
              >
                Enter Workspace
                <span className="text-base leading-none">↓</span>
              </button>
            </div>
          </div>

          <div className="relative z-10 border-t border-white/10 bg-[#050e1b]/35 backdrop-blur-sm">
            <div className="max-w-7xl mx-auto px-5 sm:px-8 py-4 grid grid-cols-1 sm:grid-cols-3 items-center gap-3">
              <div className="hidden sm:flex items-center gap-4 text-[11.5px] font-mono tabular-nums text-slate-300/80">
                {[
                  { label: "S&P 500", m: sp500 },
                  { label: "Nasdaq", m: nasdaq },
                  { label: "Dow Jones", m: dowjones },
                ].map(({ label, m }) => (
                  <span key={label} className="whitespace-nowrap">
                    {label}{" "}
                    <strong className="text-white font-medium ml-1">{m?.level != null ? m.level.toFixed(2) : "—"}</strong>{" "}
                    <em className={`not-italic ${m?.change != null && m.change >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                      {fmtIndexChange(m?.change ?? null)}
                    </em>
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={scrollToValuationWorkspace}
                className="mx-auto flex flex-col items-center gap-1.5 group cursor-pointer bg-transparent border-0 p-0"
              >
                <div className="w-5 h-8 rounded-full border border-slate-200/55 flex justify-center pt-1.5 group-hover:border-white transition">
                  <div className="wheel-dot w-1 h-1.5 rounded-full bg-white" />
                </div>
                <div className="flex items-center gap-1 text-[10px] font-medium tracking-[0.2em] uppercase text-slate-300/85 group-hover:text-white transition">
                  <span>Scroll to explore</span>
                  <span className="chevron-bob text-[11px] leading-none">⌄</span>
                </div>
              </button>

              <div className="hidden sm:flex items-center justify-end gap-4 text-[11.5px] font-mono tabular-nums text-slate-300/75">
                <span className="whitespace-nowrap">
                  US 10Y <strong className="text-white font-medium ml-1">{fmtYield(us10y?.level ?? null)}</strong>
                </span>
                <span className="whitespace-nowrap">
                  DXY <strong className="text-white font-medium ml-1">{dxy?.level != null ? dxy.level.toFixed(2) : "—"}</strong>
                </span>
                <span className="whitespace-nowrap">
                  VIX <strong className="text-white font-medium ml-1">{vix?.level != null ? vix.level.toFixed(2) : "—"}</strong>
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
