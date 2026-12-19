"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

function NavLink({ href, dark, children }: { href: string; dark?: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
  const ref = useRef<HTMLAnchorElement>(null);

  // After a client-side nav, the just-clicked link stays the focused DOM
  // node, and some browsers keep showing :focus-visible on it even though
  // the interaction was a mouse click — stacking the custom focus ring on
  // top of the underline this link already shows for being the active
  // route. Blurring once it becomes active clears the stray ring.
  useEffect(() => {
    if (active) ref.current?.blur();
  }, [active]);

  const inactiveColor = dark ? "rgba(203,213,225,0.85)" : "var(--muted)";
  const activeColor = dark ? "#ffffff" : "var(--ink)";
  const activeBorder = dark ? "#ffffff" : "var(--accent)";

  return (
    <Link
      ref={ref}
      href={href}
      className="pb-1 transition-colors"
      style={{
        color: active ? activeColor : inactiveColor,
        fontWeight: active ? 700 : undefined,
        borderBottom: active ? `2px solid ${activeBorder}` : "2px solid transparent",
      }}
    >
      {children}
    </Link>
  );
}

export function NavLinks({ signedIn, dark }: { signedIn: boolean; dark?: boolean }) {
  return (
    <div className="flex items-center gap-9 text-xs font-semibold uppercase tracking-wider">
      <NavLink href="/" dark={dark}>Valuation</NavLink>
      <NavLink href="/lab" dark={dark}>Portfolio Lab</NavLink>
      <NavLink href="/community" dark={dark}>Community</NavLink>
      {signedIn ? (
        <NavLink href="/profile" dark={dark}>Profile</NavLink>
      ) : (
        <>
          <NavLink href="/login" dark={dark}>Log in</NavLink>
          <Link
            href="/signup"
            className="rounded px-4 py-2 normal-case tracking-normal transition-colors hover:opacity-90"
            style={
              dark
                ? { background: "rgba(255,255,255,0.12)", color: "#ffffff", border: "1px solid rgba(255,255,255,0.28)" }
                : { background: "var(--accent)", color: "var(--background)" }
            }
          >
            Sign up
          </Link>
        </>
      )}
    </div>
  );
}
