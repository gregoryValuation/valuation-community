import { getCurrentUser } from "@/lib/supabase/get-user";
import { NavShell } from "@/components/nav-shell";

export async function Nav() {
  const user = await getCurrentUser();
  return <NavShell signedIn={!!user} />;
}
