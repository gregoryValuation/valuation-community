import Link from "next/link";
import { getCurrentUser } from "@/lib/supabase/get-user";
import { NavLinks } from "@/components/nav-links";

export async function Nav() {
  const user = await getCurrentUser();

  return (
    <nav className="sticky top-0 z-50 border-b border-[var(--border)] bg-[#e7f0fb]/90 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between px-14 py-3">
        <Link href="/" className="serif text-lg font-semibold leading-[1.15] text-[var(--ink)]">
          <span className="block">Valuation</span>
          <span className="block not-italic text-[var(--accent)]">Community</span>
        </Link>
        <NavLinks signedIn={!!user} />
      </div>
    </nav>
  );
}
