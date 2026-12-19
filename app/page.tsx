import { Cover } from "@/components/cover";
import { ValuationExplorer } from "@/app/valuation/valuation-explorer";

// Valuation is the homepage now — there's no separate marketing page.
// Cover is the dark scroll-curtain hero; ValuationExplorer is the exact
// same workspace that used to live at /valuation (now redirected here).
export default function Home() {
  return (
    <div>
      <Cover />
      <div id="workspace" className="mx-auto max-w-[1280px] px-14 py-10">
        <ValuationExplorer />
      </div>
    </div>
  );
}
