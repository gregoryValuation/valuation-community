import { redirect } from "next/navigation";

// Valuation is the homepage now — redirect anyone with an old /valuation
// link or bookmark straight to /.
export default function ValuationPage() {
  redirect("/");
}
