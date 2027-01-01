// The pipeline in small: the top five rows in the same order as the full page,
// with the stage counts along the bottom. Read-only. The whole card is one
// link to the full page.

import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowUpRight } from "lucide-react";
import { CHANNELS, noteColumn, stageOf, type PipelineView } from "@/lib/pipeline";

const ROW = 34;
const cell: CSSProperties = {
  height: ROW,
  padding: "0 12px",
  border: "1px solid var(--line)",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  textAlign: "left",
};
const NOTE_INK = { answer: "var(--money)", today: "var(--warn)", rest: "var(--text-2)", wait: "var(--text-2)", bottom: "var(--text-4)" } as const;

export function PipelinePreview({ view, href, empty }: { view: PipelineView; href: string; empty: string }) {
  const channel = CHANNELS[view.channel];
  const columns = [channel.columns[0], channel.columns[1], "Stage", noteColumn(channel), "Next step"];
  return (
    <Link href={href} className="surface" aria-label="Open the pipeline" style={{ display: "block", marginTop: 24, overflow: "hidden", textDecoration: "none" }}>
      <div className="flex items-center" style={{ gap: 16, padding: "24px 32px" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 className="lg-display" style={{ margin: 0, fontSize: 18, lineHeight: "26px", fontWeight: 500, color: "var(--text)" }}>
            Pipeline
          </h2>
          <div style={{ fontSize: 14, color: "var(--text-3)" }}>{view.any ? view.summary : empty}</div>
        </div>
        <span className="lg-btn lg-btn-primary">
          Open pipeline <ArrowUpRight size={14} strokeWidth={1.8} />
        </span>
      </div>
      {view.any && (
        <>
          <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: 13, lineHeight: "18px" }}>
            <colgroup>
              <col style={{ width: 40 }} />
              <col style={{ width: 168 }} />
              <col style={{ width: 194 }} />
              <col style={{ width: 124 }} />
              <col />
              <col style={{ width: 150 }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ ...cell, borderLeft: 0 }} aria-label="Row" />
                {columns.map((c, i) => (
                  <th key={c} scope="col" style={{ ...cell, fontWeight: 500, color: "var(--text-3)", ...(i === columns.length - 1 ? { borderRight: 0 } : {}) }}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.rows.map((r, i) => (
                <tr key={r.id}>
                  <td className="tnum" style={{ ...cell, padding: 0, borderLeft: 0, textAlign: "center", fontSize: 12, color: "var(--text-4)" }}>
                    {i + 1}
                  </td>
                  <td style={{ ...cell, color: r.open ? "var(--text)" : "var(--text-4)" }}>{r.cells[0]}</td>
                  <td style={{ ...cell, color: r.open ? "var(--text)" : "var(--text-4)" }}>{r.cells[1]}</td>
                  <td style={{ ...cell, color: r.open ? "var(--text)" : "var(--text-4)" }}>{stageOf(channel, r.stage).label}</td>
                  <td style={{ ...cell, color: r.note ? (channel.boxes && r.open ? "var(--text-2)" : NOTE_INK[r.group]) : "var(--text-4)" }}>{r.note || (channel.boxes ? "No note" : "Nothing written yet")}</td>
                  <td style={{ ...cell, borderRight: 0, color: r.open ? "var(--text)" : "var(--text-4)" }}>{r.stepLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center" style={{ height: 36, paddingLeft: 40, fontSize: 13, overflow: "hidden" }}>
            {view.counts.map((c, i) => (
              <span
                key={c.id}
                className="flex items-center"
                style={{
                  flex: "none",
                  height: "100%",
                  gap: 8,
                  padding: "0 14px",
                  whiteSpace: "nowrap",
                  color: i === 0 ? "var(--text)" : "var(--text-3)",
                  background: i === 0 ? "var(--surface-2)" : "transparent",
                  borderLeft: "1px solid var(--line)",
                }}
              >
                {c.label}
                <span className="tnum" style={{ color: "var(--text-3)" }}>
                  {c.count}
                </span>
              </span>
            ))}
            <span style={{ alignSelf: "stretch", borderLeft: "1px solid var(--line)" }} />
          </div>
        </>
      )}
    </Link>
  );
}
