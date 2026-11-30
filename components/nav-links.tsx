"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
  return (
    <Link
      href={href}
      className="pb-1"
      style={{
        color: active ? "var(--ink)" : "var(--muted)",
        fontWeight: active ? 700 : undefined,
        borderBottom: active ? "2px solid var(--accent)" : "2px solid transparent",
      }}
    >
      {children}
    </Link>
  );
}

export function NavLinks({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="flex items-center gap-9 text-xs font-semibold uppercase tracking-wider">
      <NavLink href="/">Home</NavLink>
      <NavLink href="/community">Community</NavLink>
      <NavLink href="/lab">Lab</NavLink>
      <NavLink href="/valuation">Valuation</NavLink>
      {signedIn ? (
        <NavLink href="/profile">Profile</NavLink>
      ) : (
        <>
          <NavLink href="/login">Log in</NavLink>
          <Link
            href="/signup"
            className="rounded bg-[var(--accent)] px-4 py-2 text-[var(--background)] normal-case tracking-normal hover:opacity-90"
          >
            Sign up
          </Link>
        </>
      )}
    </div>
  );
}
