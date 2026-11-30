// Hand-rolled SVG donut — 4 segments doesn't need a charting library.
// Colors validated via the dataviz skill's palette checker (all-pairs,
// light surface #f5f6f8): all CVD/normal-vision checks pass; two segments
// sit under the 3:1 contrast floor, which the skill's "relief rule"
// requires mitigating with visible direct labels — provided below via the
// legend list rather than color alone.
const SEGMENT_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#4a3aa7"];

type Segment = { label: string; value: number; pctOfRevenue: number };

export function CostStructureDonut({ segments }: { segments: Segment[] }) {
  const total = segments.reduce((s, seg) => s + seg.value, 0);
  const radius = 70;
  const strokeWidth = 28;
  const circumference = 2 * Math.PI * radius;

  const dashes = segments.map((seg) => (total > 0 ? (seg.value / total) * circumference : 0));
  const offsets = dashes.reduce<number[]>((acc, dash, i) => {
    acc.push(i === 0 ? 0 : acc[i - 1] + dashes[i - 1]);
    return acc;
  }, []);
  const arcs = segments.map((seg, i) => (
    <circle
      key={seg.label}
      cx="90"
      cy="90"
      r={radius}
      fill="none"
      stroke={SEGMENT_COLORS[i % SEGMENT_COLORS.length]}
      strokeWidth={strokeWidth}
      strokeDasharray={`${dashes[i]} ${circumference - dashes[i]}`}
      strokeDashoffset={-offsets[i]}
      transform="rotate(-90 90 90)"
    />
  ));

  return (
    <div className="flex flex-wrap items-center gap-8">
      <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label="Cost structure breakdown">
        {arcs}
      </svg>
      <ul className="flex flex-col gap-2">
        {segments.map((seg, i) => (
          <li key={seg.label} className="flex items-center gap-2 text-sm">
            <span
              aria-hidden
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }}
            />
            <span className="text-[var(--ink)]">{seg.label}</span>
            <span className="mono text-[var(--muted)]">{(seg.pctOfRevenue * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
