import Link from "next/link";
import { getCurrentUser } from "@/lib/supabase/get-user";
import { NavLinks } from "@/components/nav-links";

export async function Nav() {
  const user = await getCurrentUser();

  return (
    <nav className="sticky top-0 z-50 border-b border-[var(--border)] bg-[var(--background)]/90 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between px-14 py-5">
        <Link href="/" className="serif text-lg font-semibold text-[var(--ink)]">
          Valuation <em className="text-[var(--accent)] not-italic">Community</em>
        </Link>
        <NavLinks signedIn={!!user} />
      </div>
    </nav>
  );
}
