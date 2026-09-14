"use client";

// SDR batches — the weekly per-setter split, on the queue page.
//
// Three things, top to bottom: the roster (who dials which niche where, how
// many a week), the pool (how much supply each niche has left, and the button
// that pulls it from Places), and the batches (one ZIP of five CSVs, plus the
// ones already generated so a failed download can be pulled again). Everything
// it shows comes from three read routes; everything it changes goes through
// three write routes. See src/lib/sdr-batches.ts for the split itself.

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Download, Loader2, Plus, X } from "lucide-react";
import { REGIONS, REGION_LABEL, type Region } from "@/lib/call-timing";
import {
  DEFAULT_SDR_BATCH_SIZE,
  MAX_SDR_ASSIGNMENTS,
  SDR_NICHES,
  type SdrAssignment,
} from "@/lib/sdr-batches";

interface PoolNiche {
  available: number;
  claimed: number;
  byRegion: Record<Region, number>;
  metrosPulled: number;
  metrosTotal: number;
  remainingCostUsd: number;
}
interface BatchFile {
  sdr: string;
  niche: string;
  file?: string;
  rows: number;
  available?: number;
}
interface PastBatch {
  at: string;
  files: BatchFile[];
}

const inputStyle: React.CSSProperties = {
  height: 30,
  padding: "0 9px",
  fontSize: 12,
  background: "var(--bg-deep)",
  border: "1px solid var(--line)",
  borderRadius: 7,
  color: "var(--text)",
  fontFamily: "inherit",
  outline: "none",
};

const pillButton = (kind: "primary" | "quiet", disabled: boolean): React.CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
  padding: "7px 13px",
  fontSize: 12,
  fontWeight: 600,
  borderRadius: 999,
  letterSpacing: "-0.01em",
  fontFamily: "inherit",
  cursor: disabled ? "default" : "pointer",
  opacity: disabled ? 0.55 : 1,
  color: kind === "primary" ? "#fff" : "var(--text-2)",
  background: kind === "primary" ? "var(--accent-grad)" : "var(--surface)",
  border: `1px solid ${kind === "primary" ? "transparent" : "var(--line)"}`,
  transition: "opacity var(--t), color var(--t), border-color var(--t)",
});

/** Save a fetch Response as a file; the server names it via Content-Disposition. */
async function saveResponse(res: Response, fallback: string): Promise<string> {
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallback;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}

function fmtAt(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }) +
    " " + d.toLocaleTimeString("en-CA", { hour: "2-digit", minute: "2-digit" });
}

export function SdrPanel() {
  const [roster, setRoster] = useState<SdrAssignment[]>([]);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pool, setPool] = useState<Record<string, PoolNiche> | null>(null);
  const [filling, setFilling] = useState<{ niche: string; pulled: number; total: number } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [batches, setBatches] = useState<PastBatch[]>([]);
  const [replaying, setReplaying] = useState<string | null>(null);

  const loadPool = useCallback(async () => {
    const res = await fetch("/api/sdr/pool", { cache: "no-store" });
    if (res.ok) setPool(((await res.json()) as { pool: Record<string, PoolNiche> }).pool);
  }, []);
  const loadBatches = useCallback(async () => {
    const res = await fetch("/api/sdr/batches", { cache: "no-store" });
    if (res.ok) setBatches(((await res.json()) as { batches: PastBatch[] }).batches);
  }, []);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/sdr/assignments", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { assignments: SdrAssignment[]; saved: boolean };
        setRoster(data.assignments);
        setSaved(data.saved);
      }
    })();
    void loadPool();
    void loadBatches();
  }, [loadPool, loadBatches]);

  const edit = (i: number, patch: Partial<SdrAssignment>) => {
    setRoster((r) => r.map((line, k) => (k === i ? { ...line, ...patch } : line)));
    setDirty(true);
  };
  const toggleRegion = (i: number, region: Region) => {
    const has = roster[i].regions.includes(region);
    edit(i, { regions: has ? roster[i].regions.filter((r) => r !== region) : [...roster[i].regions, region] });
  };
  const addLine = () => {
    if (roster.length >= MAX_SDR_ASSIGNMENTS) return;
    setRoster((r) => [...r, { sdr: "", niche: SDR_NICHES[0], regions: [...REGIONS], size: DEFAULT_SDR_BATCH_SIZE }]);
    setDirty(true);
  };
  const removeLine = (i: number) => {
    setRoster((r) => r.filter((_, k) => k !== i));
    setDirty(true);
  };

  const saveRoster = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/sdr/assignments", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignments: roster }),
      });
      const data = (await res.json()) as { assignments?: SdrAssignment[]; error?: string };
      if (!res.ok || !data.assignments) {
        toast.error(data.error ?? "Could not save the roster");
        return;
      }
      setRoster(data.assignments);
      setSaved(true);
      setDirty(false);
      toast.success("Roster saved");
    } finally {
      setSaving(false);
    }
  };

  // Pull a niche's pool one wave at a time until the rotation is exhausted.
  const fill = async (niche: string) => {
    if (filling) return;
    const total = pool?.[niche]?.metrosTotal ?? 128;
    let pulled = pool?.[niche]?.metrosPulled ?? 0;
    setFilling({ niche, pulled, total });
    try {
      for (;;) {
        const res = await fetch("/api/sdr/pool", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ niche }),
        });
        const data = (await res.json()) as { pulled?: number; remaining?: number; error?: string };
        if (!res.ok) {
          toast.error(data.error ?? "Pull failed");
          break;
        }
        pulled += data.pulled ?? 0;
        setFilling({ niche, pulled, total });
        await loadPool();
        if (!data.remaining) break;
      }
    } finally {
      setFilling(null);
      await loadPool();
    }
  };

  const generate = async () => {
    if (generating) return;
    if (dirty) {
      toast.error("Save the roster first — the batch is built from the saved one.");
      return;
    }
    setGenerating(true);
    try {
      const res = await fetch("/api/sdr/batches", { method: "POST", cache: "no-store" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(data.error ?? "Batch generation failed");
        return;
      }
      const files = JSON.parse(res.headers.get("X-Batches") ?? "[]") as BatchFile[];
      const name = await saveResponse(res, "sdr-batches.zip");
      const total = files.reduce((n, f) => n + f.rows, 0);
      toast.success(`${name} · ${files.filter((f) => f.rows > 0).length} files · ${total.toLocaleString()} businesses`);
      for (const f of files) {
        if (f.rows === 0) toast.error(`${f.sdr} · ${f.niche}: nothing left in the pool for those regions`);
        else if (f.available !== undefined && f.rows < f.available && f.rows < (roster.find((l) => l.sdr === f.sdr && l.niche === f.niche)?.size ?? 0))
          toast.info(`${f.sdr} · ${f.niche}: ${f.rows} (short — pool is running out)`);
      }
      await Promise.all([loadPool(), loadBatches()]);
    } catch {
      toast.error("Batch generation failed");
    } finally {
      setGenerating(false);
    }
  };

  const replay = async (at: string) => {
    setReplaying(at);
    try {
      const res = await fetch(`/api/sdr/batches?at=${encodeURIComponent(at)}`, { cache: "no-store" });
      if (!res.ok) {
        toast.error("Could not rebuild that batch");
        return;
      }
      const name = await saveResponse(res, "sdr-batches.zip");
      toast.success(`${name} downloaded again`);
    } finally {
      setReplaying(null);
    }
  };

  const availableFor = (line: SdrAssignment): number | null => {
    const p = pool?.[line.niche];
    if (!p) return null;
    return line.regions.reduce((n, r) => n + (p.byRegion[r] ?? 0), 0);
  };

  const rosterValid = roster.every((l) => l.sdr.trim() && l.regions.length > 0 && l.size >= 1);

  return (
    <section
      className="rise"
      style={{
        marginBottom: 22,
        padding: "18px 20px 16px",
        borderRadius: 14,
        background: "var(--surface)",
        border: "1px solid var(--line)",
      }}
    >
      {/* heading + the one action */}
      <div className="flex flex-wrap items-center" style={{ gap: 12, justifyContent: "space-between" }}>
        <div>
          <div className="lg-eyebrow" style={{ marginBottom: 2 }}>SDR batches</div>
          <div style={{ fontSize: 12.5, color: "var(--text-3)" }}>
            One CSV per setter, from the pool below. A business goes into exactly one setter&apos;s file, ever.
          </div>
        </div>
        <button
          type="button"
          onClick={generate}
          disabled={generating || !!filling || !rosterValid || roster.length === 0}
          style={pillButton("primary", generating || !!filling || !rosterValid || roster.length === 0)}
          title={dirty ? "Save the roster first" : "Build every setter's CSV and download them as one ZIP"}
        >
          {generating ? <Loader2 size={13} strokeWidth={2} className="animate-spin" /> : <Download size={13} strokeWidth={2} />}
          {generating ? "Building…" : "Generate SDR batches"}
        </button>
      </div>

      {/* roster */}
      <div style={{ marginTop: 16 }}>
        <div className="flex items-center" style={{ gap: 10, marginBottom: 8 }}>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-4)" }}>
            Roster
          </span>
          {!saved && !dirty && (
            <span style={{ fontSize: 11, color: "var(--text-4)" }}>defaults — not saved yet</span>
          )}
          {dirty && <span style={{ fontSize: 11, color: "var(--warn)" }}>unsaved changes</span>}
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ color: "var(--text-4)", fontSize: 11, textAlign: "left" }}>
                <th style={{ fontWeight: 600, padding: "0 8px 6px 0" }}>Setter</th>
                <th style={{ fontWeight: 600, padding: "0 8px 6px 0" }}>Niche</th>
                <th style={{ fontWeight: 600, padding: "0 8px 6px 0" }}>Regions</th>
                <th style={{ fontWeight: 600, padding: "0 8px 6px 0" }}>Per week</th>
                <th style={{ fontWeight: 600, padding: "0 8px 6px 0" }}>In pool</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {roster.map((line, i) => {
                const avail = availableFor(line);
                return (
                  <tr key={i} style={{ borderTop: "1px solid var(--line)" }}>
                    <td style={{ padding: "6px 8px 6px 0" }}>
                      <input
                        value={line.sdr}
                        onChange={(e) => edit(i, { sdr: e.target.value })}
                        placeholder="Name"
                        aria-label={`Setter ${i + 1} name`}
                        style={{ ...inputStyle, width: 120 }}
                      />
                    </td>
                    <td style={{ padding: "6px 8px 6px 0" }}>
                      <select
                        value={line.niche}
                        onChange={(e) => edit(i, { niche: e.target.value as SdrAssignment["niche"] })}
                        aria-label={`Setter ${i + 1} niche`}
                        style={{ ...inputStyle, paddingRight: 24 }}
                      >
                        {SDR_NICHES.map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                    </td>
                    <td style={{ padding: "6px 8px 6px 0", whiteSpace: "nowrap" }}>
                      {REGIONS.map((r) => {
                        const on = line.regions.includes(r);
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() => toggleRegion(i, r)}
                            aria-pressed={on}
                            style={{
                              marginRight: 4,
                              padding: "3px 9px",
                              fontSize: 11,
                              fontWeight: 600,
                              borderRadius: 999,
                              fontFamily: "inherit",
                              cursor: "pointer",
                              color: on ? "var(--text)" : "var(--text-4)",
                              background: on ? "var(--surface-hi)" : "transparent",
                              border: `1px solid ${on ? "var(--line-strong)" : "var(--line)"}`,
                            }}
                          >
                            {REGION_LABEL[r]}
                          </button>
                        );
                      })}
                    </td>
                    <td style={{ padding: "6px 8px 6px 0" }}>
                      <input
                        type="number"
                        min={1}
                        value={line.size}
                        onChange={(e) => edit(i, { size: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                        aria-label={`Setter ${i + 1} weekly size`}
                        style={{ ...inputStyle, width: 74 }}
                      />
                    </td>
                    <td style={{ padding: "6px 8px 6px 0", color: avail === 0 ? "var(--danger)" : "var(--text-2)", whiteSpace: "nowrap" }}>
                      {avail === null ? "…" : avail.toLocaleString()}
                      {avail !== null && avail > 0 && line.size > 0 && (
                        <span style={{ color: "var(--text-4)" }}> · {Math.floor(avail / line.size)} wk</span>
                      )}
                    </td>
                    <td style={{ padding: "6px 0" }}>
                      <button
                        type="button"
                        onClick={() => removeLine(i)}
                        className="lg-icon-btn"
                        aria-label={`Remove setter ${i + 1}`}
                        title="Remove"
                      >
                        <X size={13} strokeWidth={2} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex items-center" style={{ gap: 8, marginTop: 10 }}>
          <button type="button" onClick={addLine} disabled={roster.length >= MAX_SDR_ASSIGNMENTS} style={pillButton("quiet", roster.length >= MAX_SDR_ASSIGNMENTS)}>
            <Plus size={13} strokeWidth={2} /> Add setter
          </button>
          <button type="button" onClick={saveRoster} disabled={saving || !dirty || !rosterValid} style={pillButton("quiet", saving || !dirty || !rosterValid)}>
            {saving ? <Loader2 size={13} strokeWidth={2} className="animate-spin" /> : null}
            Save roster
          </button>
        </div>
      </div>

      {/* pool */}
      <div style={{ marginTop: 18 }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-4)", marginBottom: 8 }}>
          Pool
        </div>
        <div style={{ display: "grid", gap: 6 }}>
          {SDR_NICHES.map((niche) => {
            const p = pool?.[niche];
            const busy = filling?.niche === niche;
            const complete = !!p && p.metrosPulled >= p.metrosTotal;
            return (
              <div key={niche} className="flex flex-wrap items-center" style={{ gap: 10, fontSize: 12.5 }}>
                <span style={{ width: 190, color: "var(--text)" }}>{niche}</span>
                <span style={{ color: "var(--text-2)", minWidth: 150 }}>
                  {p ? `${p.available.toLocaleString()} available` : "…"}
                  {p && p.claimed > 0 && <span style={{ color: "var(--text-4)" }}> · {p.claimed.toLocaleString()} handed out</span>}
                </span>
                <span style={{ color: "var(--text-4)", minWidth: 150 }}>
                  {busy
                    ? `pulling… ${filling.pulled}/${filling.total} places`
                    : p
                      ? `${p.metrosPulled.toLocaleString()}/${p.metrosTotal.toLocaleString()} places pulled`
                      : ""}
                </span>
                {/* The bill, before the click. Real money on his key. */}
                {p && !complete && (
                  <span style={{ color: "var(--text-3)", minWidth: 90 }}>≈ ${p.remainingCostUsd.toLocaleString()} to finish</span>
                )}
                <button
                  type="button"
                  onClick={() => fill(niche)}
                  disabled={!!filling || generating || !p}
                  style={pillButton("quiet", !!filling || generating || !p)}
                  title={
                    complete
                      ? "Every place has been pulled. Refill only finds businesses that are new on Google since — usually few."
                      : `Pull this niche from Google Places across the ${p?.metrosTotal.toLocaleString() ?? ""}-place rotation. Billed Places requests: about $${p?.remainingCostUsd.toLocaleString() ?? "…"} for what is left, once.`
                  }
                >
                  {busy ? <Loader2 size={13} strokeWidth={2} className="animate-spin" /> : null}
                  {complete ? "Refill" : p && p.metrosPulled > 0 ? "Continue fill" : "Fill pool"}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* past batches */}
      {batches.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-4)", marginBottom: 8 }}>
            Batches
          </div>
          <div style={{ display: "grid", gap: 4 }}>
            {batches.map((b) => {
              const total = b.files.reduce((n, f) => n + f.rows, 0);
              return (
                <div key={b.at} className="flex flex-wrap items-center" style={{ gap: 10, fontSize: 12.5 }}>
                  <span style={{ color: "var(--text)", minWidth: 120 }}>{fmtAt(b.at)}</span>
                  <span style={{ color: "var(--text-2)" }}>
                    {b.files.length} file{b.files.length === 1 ? "" : "s"} · {total.toLocaleString()} businesses ·{" "}
                    <span style={{ color: "var(--text-4)" }}>{b.files.map((f) => `${f.sdr} ${f.rows}`).join(", ")}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => replay(b.at)}
                    disabled={replaying !== null}
                    className="lg-dashed-link"
                    style={{ fontSize: 12, fontFamily: "inherit", background: "none", border: 0, cursor: "pointer", color: "var(--text-2)" }}
                  >
                    {replaying === b.at ? "rebuilding…" : "download again"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
