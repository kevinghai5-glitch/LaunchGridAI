"use client";

// Lead generator — on the queue page, in the SDR panel's slot while the SDR
// program is paused (sdr-batches.ts SDR_PANEL_ENABLED).
//
// Three independent rows — Call leads, LinkedIn leads, Email batch — each a
// number, the estimate (expected / max) before Generate, a progress bar while
// it runs, the final count and the file. The Outscraper balance sits once at
// the top. Everything runs server-side through /api/leads/*: this component
// holds no key, imports nothing but types from the engine, and never links
// anywhere but this app.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, Loader2 } from "lucide-react";
import type { Estimate, LeadChannel, RunView } from "@/lib/lead-gen";

const ROWS: { channel: LeadChannel; label: string; hint: string; defaultTarget: number }[] = [
  { channel: "calls", label: "Call leads", hint: "Eastern-time roofers, mobiles first", defaultTarget: 70 },
  { channel: "linkedin", label: "LinkedIn leads", hint: "Roofers whose owner has a name", defaultTarget: 20 },
  { channel: "email", label: "Email batch", hint: "Deliverable addresses, each with the page it is on", defaultTarget: 360 },
];
const MAX_TARGET = 2000; // lead-gen.ts MAX_LEAD_TARGET (type-only import keeps the engine out of the bundle)
const POLL_MS = 3000;

const inputStyle: React.CSSProperties = {
  height: 30,
  width: 84,
  padding: "0 9px",
  fontSize: 12,
  background: "var(--bg-deep)",
  border: "1px solid var(--line)",
  borderRadius: 7,
  color: "var(--text)",
  fontFamily: "inherit",
  outline: "none",
};

const pill = (kind: "primary" | "quiet", disabled: boolean): React.CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
  padding: "7px 13px",
  fontSize: 12,
  fontWeight: 600,
  borderRadius: 999,
  letterSpacing: "-0.01em",
  fontFamily: "inherit",
  textDecoration: "none",
  cursor: disabled ? "default" : "pointer",
  opacity: disabled ? 0.55 : 1,
  color: kind === "primary" ? "#fff" : "var(--text-2)",
  background: kind === "primary" ? "var(--accent-grad)" : "var(--surface)",
  border: `1px solid ${kind === "primary" ? "transparent" : "var(--line)"}`,
});

const usd = (n: number): string => `$${n.toFixed(2)}`;
const fmtDay = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric" });

const parseTarget = (raw: string): number | null => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= MAX_TARGET ? n : null;
};

export function LeadGeneratorCard() {
  const [balance, setBalance] = useState<number | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [targets, setTargets] = useState<Record<LeadChannel, string>>(
    () => Object.fromEntries(ROWS.map((r) => [r.channel, String(r.defaultTarget)])) as Record<LeadChannel, string>
  );
  const [estimates, setEstimates] = useState<Partial<Record<LeadChannel, Estimate>>>({});
  const [runs, setRuns] = useState<RunView[]>([]);
  const [starting, setStarting] = useState<LeadChannel | null>(null);
  const inflight = useRef(new Set<string>());

  const loadBalance = useCallback(async () => {
    const res = await fetch("/api/leads/balance", { cache: "no-store" });
    const data = (await res.json().catch(() => ({}))) as { balance?: number; error?: string };
    if (res.ok && typeof data.balance === "number") {
      setBalance(data.balance);
      setBalanceError(null);
    } else {
      setBalance(null);
      setBalanceError(data.error ?? "Balance unavailable");
    }
  }, []);
  const loadRuns = useCallback(async () => {
    const res = await fetch("/api/leads/runs", { cache: "no-store" });
    if (res.ok) setRuns(((await res.json()) as { runs: RunView[] }).runs);
  }, []);
  const loadEstimate = useCallback(async (channel: LeadChannel, target: number) => {
    const res = await fetch("/api/leads/estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, target }),
    });
    const data = (await res.json().catch(() => ({}))) as { estimate?: Estimate };
    if (res.ok && data.estimate) setEstimates((e) => ({ ...e, [channel]: data.estimate }));
  }, []);

  useEffect(() => {
    void loadBalance();
    void loadRuns();
  }, [loadBalance, loadRuns]);

  // Each row's estimate follows its own number, a moment after typing stops.
  const asked = useRef<Partial<Record<LeadChannel, string>>>({});
  const targetsRef = useRef(targets);
  targetsRef.current = targets;
  useEffect(() => {
    const timers = ROWS.flatMap((r) => {
      const raw = targets[r.channel];
      const n = parseTarget(raw);
      if (!n || asked.current[r.channel] === raw) return [];
      return [setTimeout(() => {
        asked.current[r.channel] = raw;
        void loadEstimate(r.channel, n);
      }, 400)];
    });
    return () => timers.forEach(clearTimeout);
  }, [targets, loadEstimate]);

  const latest = useMemo(() => {
    const out: Partial<Record<LeadChannel, RunView>> = {};
    for (const r of runs) if (!out[r.channel] || r.createdAt > out[r.channel]!.createdAt) out[r.channel] = r;
    return out;
  }, [runs]);

  const replaceRun = useCallback((run: RunView) => {
    setRuns((rs) => (rs.some((r) => r.id === run.id) ? rs.map((r) => (r.id === run.id ? run : r)) : [run, ...rs]));
  }, []);

  // Poll every running run: one step per run at a time, never overlapping.
  const runningKey = runs.filter((r) => r.status === "running").map((r) => r.id).sort().join(",");
  useEffect(() => {
    if (!runningKey) return;
    let alive = true;
    const ids = runningKey.split(",");
    const tick = () => {
      for (const id of ids) {
        if (inflight.current.has(id)) continue;
        inflight.current.add(id);
        void (async () => {
          try {
            const res = await fetch(`/api/leads/runs/${id}/step`, { method: "POST", cache: "no-store" });
            const data = (await res.json().catch(() => ({}))) as { run?: RunView; error?: string };
            if (!alive || !data.run) return;
            replaceRun(data.run);
            if (data.run.status !== "running") {
              // The cache changed: what the next run of this row costs did too.
              const n = parseTarget(targetsRef.current[data.run.channel]);
              if (n) void loadEstimate(data.run.channel, n);
            }
            if (data.run.status === "done") {
              toast.success(`${ROWS.find((r) => r.channel === data.run!.channel)?.label}: ${data.run.label}`);
              void loadBalance();
              void loadRuns();
            } else if (data.run.status === "failed") {
              toast.error(data.run.error ?? "The run failed");
              void loadBalance();
            }
          } finally {
            inflight.current.delete(id);
          }
        })();
      }
    };
    tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [runningKey, replaceRun, loadBalance, loadRuns, loadEstimate]);

  const start = async (channel: LeadChannel) => {
    const target = parseTarget(targets[channel]);
    if (!target || starting) return;
    setStarting(channel);
    try {
      const res = await fetch("/api/leads/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, target }),
      });
      const data = (await res.json().catch(() => ({}))) as { run?: RunView; error?: string; balance?: number | null };
      if (typeof data.balance === "number") setBalance(data.balance);
      if (!res.ok || !data.run) {
        toast.error(data.error ?? "Could not start the run");
        return;
      }
      replaceRun(data.run);
    } finally {
      setStarting(null);
    }
  };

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
      <div className="flex flex-wrap items-center" style={{ gap: 12, justifyContent: "space-between" }}>
        <div>
          <div className="lg-eyebrow" style={{ marginBottom: 2 }}>Lead generator</div>
          <div style={{ fontSize: 12.5, color: "var(--text-3)" }}>
            Roofing contractors, US and Canada (no Quebec). A business never comes back in the same list twice.
          </div>
        </div>
        <div style={{ fontSize: 12.5, color: balanceError ? "var(--danger)" : "var(--text-2)" }}>
          {balanceError ? balanceError : balance === null ? "Balance …" : <>Outscraper balance <strong>{usd(balance)}</strong></>}
        </div>
      </div>

      <div style={{ display: "grid", gap: 14, marginTop: 16 }}>
        {ROWS.map((row) => {
          const target = parseTarget(targets[row.channel]);
          const est = estimates[row.channel];
          const run = latest[row.channel];
          const running = run?.status === "running";
          const fresh = !!est && est.target === target;
          const tooLow = fresh && balance !== null && balance < est.maxUsd;
          const blocked =
            running ? "Running…"
              : !target ? `Enter 1–${MAX_TARGET.toLocaleString()}`
              : balance === null ? "Balance unavailable"
              : !fresh ? "Estimating…"
              : tooLow ? `Balance ${usd(balance)} is below this run's maximum of ${usd(est.maxUsd)}`
              : null;
          const disabled = blocked !== null || starting !== null;
          const pct = run && run.target > 0 ? Math.min(100, Math.round((run.done / run.target) * 100)) : 0;
          const past = runs.filter((r) => r.channel === row.channel && r.id !== run?.id && r.fileName).slice(0, 3);
          return (
            <div key={row.channel} style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
              <div className="flex flex-wrap items-center" style={{ gap: 10 }}>
                <div style={{ width: 270, maxWidth: "100%" }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)" }}>{row.label}</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-4)" }}>{row.hint}</div>
                </div>
                <input
                  type="number"
                  min={1}
                  max={MAX_TARGET}
                  value={targets[row.channel]}
                  onChange={(e) => setTargets((t) => ({ ...t, [row.channel]: e.target.value }))}
                  aria-label={`${row.label}: how many`}
                  disabled={running}
                  style={inputStyle}
                />
                <span style={{ fontSize: 12, color: tooLow ? "var(--danger)" : "var(--text-3)", minWidth: 150 }}>
                  {fresh ? <>≈ {usd(est.expectedUsd)} · max {usd(est.maxUsd)}</> : target ? "estimating…" : ""}
                </span>
                <button
                  type="button"
                  onClick={() => void start(row.channel)}
                  disabled={disabled}
                  title={blocked ?? `Generate ${target} ${row.label.toLowerCase()} — at most ${fresh ? usd(est.maxUsd) : "…"}`}
                  style={pill("primary", disabled)}
                >
                  {starting === row.channel || running ? <Loader2 size={13} strokeWidth={2} className="animate-spin" /> : null}
                  {running ? "Running…" : "Generate"}
                </button>
                {run?.status === "done" && run.fileName && (
                  <a href={`/api/leads/runs/${run.id}/csv`} download={run.fileName} style={pill("quiet", false)}>
                    <Download size={13} strokeWidth={2} /> {run.fileName}
                  </a>
                )}
              </div>
              {tooLow && !running && (
                <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--danger)" }}>{blocked}</div>
              )}

              {running && run && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ height: 6, borderRadius: 999, background: "var(--bg-deep)", border: "1px solid var(--line)", overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: "var(--accent-grad)", transition: "width 400ms ease" }} />
                  </div>
                  <div style={{ marginTop: 5, fontSize: 11.5, color: "var(--text-3)" }}>
                    {run.label || "Working…"} · {run.done} of {run.target} · spent {usd(run.costUsd)}
                  </div>
                </div>
              )}

              {run && run.status !== "running" && (
                <div style={{ marginTop: 6, fontSize: 11.5, color: run.status === "failed" ? "var(--danger)" : "var(--text-3)" }}>
                  {run.status === "failed"
                    ? `Failed: ${run.error ?? "unknown error"} · spent ${usd(run.costUsd)} (what it found is kept for the next run)`
                    : `${fmtDay(run.createdAt)} · ${run.rowCount ?? 0} of ${run.target}${
                        (run.rowCount ?? 0) < run.target ? ` — ${run.stop === "cap" ? "hit this run's spending cap" : "nothing left to search"}` : ""
                      } · spent ${usd(run.costUsd)}`}
                </div>
              )}

              {past.length > 0 && (
                <div className="flex flex-wrap items-center" style={{ gap: 10, marginTop: 6, fontSize: 11.5, color: "var(--text-4)" }}>
                  Earlier:
                  {past.map((r) => (
                    <a key={r.id} href={`/api/leads/runs/${r.id}/csv`} download={r.fileName ?? undefined} className="lg-dashed-link" style={{ color: "var(--text-2)" }}>
                      {fmtDay(r.createdAt)} · {r.rowCount ?? 0}
                    </a>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
