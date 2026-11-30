import Link from "next/link";
import { getCurrentUser } from "@/lib/supabase/get-user";

export async function Nav() {
  const user = await getCurrentUser();

  return (
    <nav className="sticky top-0 z-50 border-b border-[var(--border)] bg-[var(--background)]/90 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between px-8 py-5">
        <Link href="/" className="serif text-lg font-semibold text-[var(--ink)]">
          Valuation <em className="text-[var(--accent)] not-italic">Community</em>
        </Link>
        <div className="flex items-center gap-9 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          <Link href="/" className="hover:text-[var(--ink)]">
            Home
          </Link>
          <Link href="/community" className="hover:text-[var(--ink)]">
            Community
          </Link>
          <Link href="/lab" className="hover:text-[var(--ink)]">
            Lab
          </Link>
          <Link href="/valuation" className="hover:text-[var(--ink)]">
            Valuation
          </Link>
          {user ? (
            <Link href="/profile" className="hover:text-[var(--ink)]">
              Profile
            </Link>
          ) : (
            <>
              <Link href="/login" className="hover:text-[var(--ink)]">
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded bg-[var(--accent)] px-4 py-2 text-[var(--background)] normal-case tracking-normal hover:opacity-90"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
