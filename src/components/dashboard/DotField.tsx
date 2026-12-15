// A dotted wave in cobalt with a few signal-red points. Decoration only: it is
// computed once at module load, drawn as two SVG paths, and never animates.

const W = 640;
const H = 240;
const ROWS = 24;
const COLS = 92;

function build() {
  let cobalt = "";
  let signal = "";
  for (let r = 0; r < ROWS; r++) {
    const depth = r / (ROWS - 1); // 0 far, 1 near
    for (let c = 0; c < COLS; c++) {
      const u = c / (COLS - 1);
      const spread = 0.72 + 0.5 * depth;
      const x = W / 2 + (u - 0.5) * W * spread;
      const wave =
        Math.sin(u * 7.2 + depth * 3.1) * (10 + 16 * depth) +
        Math.sin(u * 3.1 - depth * 5.2) * (6 + 14 * depth);
      const y = 46 + Math.pow(depth, 1.45) * 150 + wave;
      // thin out toward every edge so the field has no hard outline
      const edge = Math.min(1, Math.min(x / W, 1 - x / W) * 5, depth * 5, (1 - depth) * 4 + 0.25);
      const crest = 0.55 + 0.45 * Math.sin(u * 7.2 + depth * 3.1 + 1.2);
      const size = (0.7 + 1.5 * depth) * edge * crest;
      if (size < 0.3 || x < 0 || x > W || y < 0 || y > H) continue;
      const s = size.toFixed(2);
      const dot = `M${x.toFixed(1)} ${y.toFixed(1)}h${s}v${s}h-${s}z`;
      if ((r * 37 + c * 11) % 97 === 0 && size > 0.9) signal += dot;
      else cobalt += dot;
    }
  }
  return { cobalt, signal };
}

const FIELD = build();

export function DotField({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${W} ${H}`}
      className={className}
      style={{ display: "block", pointerEvents: "none", ...style }}
    >
      <path d={FIELD.cobalt} fill="var(--cobalt)" />
      <path d={FIELD.signal} fill="var(--signal)" stroke="var(--signal)" strokeWidth="1" />
    </svg>
  );
}
