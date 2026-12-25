"use client";

// Pick a lane, say how many, press Find. The companies land in the pipeline,
// which is shown in small right under this card. There is no separate leads
// page any more (owner ruling, 2026-12-23: the pipeline does that job). Same
// three steps as the LinkedIn leads.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Handshake, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { BAND, DEFAULT_TARGET, LANES, MAX_TARGET, clampTarget, laneOf, type LaneId } from "@/lib/broker";
import type { BrokerRunView, StepOutcome } from "@/lib/broker-io";

const companies = (n: number): string => `${n} ${n === 1 ? "company" : "companies"}`;

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="flex" style={{ gap: 16 }}>
      <span
        aria-hidden
        className="lg-mono"
        style={{
          flex: "none",
          width: 28,
          height: 28,
          display: "grid",
          placeItems: "center",
          borderRadius: "50%",
          background: "var(--surface-2)",
          fontSize: 13,
          fontWeight: 500,
          color: "var(--text-2)",
        }}
      >
        {n}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, lineHeight: "28px", fontWeight: 500, color: "var(--text)", marginBottom: 10 }}>{title}</div>
        {children}
      </div>
    </div>
  );
}

/** The pages this browser has already shown, by when they were made. Its Back
 *  button brings an old one back, from before the search, so it is read again. */
const SHOWN = new Set<number>();

export function BrokerGenerator({ latest, stamp }: { latest: BrokerRunView | null; stamp: number }) {
  const router = useRouter();
  const [lane, setLane] = useState<LaneId>(laneOf(latest?.lane ?? "")?.id ?? LANES[0].id);
  const [count, setCount] = useState(String(DEFAULT_TARGET));
  const [run, setRun] = useState(latest);
  const [starting, setStarting] = useState(false);
  // A search spends credits, so one only goes on when it is asked to: a run
  // that is unfinished when the page opens is paused.
  const [paused, setPaused] = useState<"stopped" | "stuck" | null>("stopped");

  // The page read again: take what it says, unless a search is going here.
  const going = useRef(false);
  going.current = starting || Boolean(run?.running && !paused);
  useEffect(() => {
    if (SHOWN.has(stamp)) router.refresh();
    SHOWN.add(stamp);
    if (!going.current) setRun(latest);
  }, [latest, stamp, router]);

  // Walk the run forward one step at a time until it is done.
  const runningId = run?.running && !paused ? run.id : null;
  useEffect(() => {
    if (!runningId) return;
    let live = true;
    (async () => {
      let misses = 0;
      while (live) {
        const step: StepOutcome | null = await fetch(`/api/broker/runs/${runningId}/step`, { method: "POST" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
        if (!live) return;
        if (step) setRun(step.run);
        // Done: the pipeline under this card is read again, so the new
        // companies are in it without a reload.
        if (step && !step.run.running) {
          if (step.run.found > 0) toast.success(`${companies(step.run.found)} in the pipeline`);
          return router.refresh();
        }
        misses = !step || step.failed ? misses + 1 : 0;
        if (misses === 3) {
          router.refresh();
          return setPaused("stuck");
        }
        await new Promise((r) => setTimeout(r, misses ? 2000 : (step?.waitMs ?? 0)));
      }
    })();
    return () => {
      live = false;
    };
  }, [runningId, router]);

  const busy = starting || runningId !== null;
  const target = clampTarget(count);

  const generate = async () => {
    if (busy) return;
    setCount(String(target));
    setStarting(true);
    const res = await fetch("/api/broker/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lane, target }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setStarting(false);
    if (!res?.ok || !body?.run) return void toast.error(body?.error ?? "Couldn't start. Try again.");
    setPaused(null);
    setRun(body.run);
  };

  return (
    <section className="surface" aria-labelledby="broker-find" style={{ padding: 32 }}>
      <div className="flex items-center" style={{ gap: 16, marginBottom: 32 }}>
        <span
          aria-hidden
          style={{ flex: "none", width: 48, height: 48, display: "grid", placeItems: "center", borderRadius: "var(--radius)", background: "var(--surface-2)", color: "var(--text-2)" }}
        >
          <Handshake size={24} strokeWidth={1.6} />
        </span>
        <div>
          <h1 id="broker-find" className="lg-display" style={{ margin: 0, fontSize: 24, lineHeight: "30px", fontWeight: 500, color: "var(--text)" }}>
            Broker
          </h1>
          <div style={{ fontSize: 14, color: "var(--text-3)" }}>Companies of {BAND} people to refer to micro1, and who to talk to</div>
        </div>
      </div>

      <div className="rise flex flex-col" style={{ gap: 28 }}>
        <Step n={1} title="Pick a lane">
          <div className="flex flex-wrap" role="group" aria-label="Lane" style={{ gap: 8 }}>
            {LANES.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={l.id === lane}
                disabled={busy}
                onClick={() => setLane(l.id)}
                className={`lg-btn lg-btn-sm ${l.id === lane ? "lg-btn-primary" : "lg-btn-chip"}`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </Step>

        <Step n={2} title="How many companies?">
          <input
            className="lg-field"
            inputMode="numeric"
            aria-label={`How many companies, 1 to ${MAX_TARGET}`}
            value={count}
            disabled={busy}
            onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 3))}
            onBlur={() => setCount(String(target))}
            onKeyDown={(e) => e.key === "Enter" && generate()}
            style={{ width: 88, height: 40, fontSize: 18, textAlign: "center" }}
          />
          <span style={{ marginLeft: 12, fontSize: 13, color: "var(--text-4)" }}>Up to {MAX_TARGET}</span>
        </Step>

        <Step n={3} title="Get them">
          <button type="button" className="lg-btn lg-btn-primary" onClick={generate} disabled={busy} style={{ height: 40, padding: "0 20px", fontSize: 15 }}>
            {busy ? "Finding companies…" : `Find ${companies(target)}`}
          </button>
        </Step>
      </div>

      {run && (run.running || run.note || run.found > 0 || run.drops.length > 0) && (
        <div role="status" className="flex items-center" style={{ gap: 14, marginTop: 32, paddingTop: 24, borderTop: "1px solid var(--line-strong)" }}>
          {runningId && <Loader2 size={18} className="animate-spin" style={{ color: "var(--text-3)", flex: "none" }} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* How far it got, while it runs and after. The companies are in
                the pipeline under this card. */}
            <div style={{ fontSize: 15, fontWeight: 500, color: "var(--text)" }}>
              {laneOf(run.lane)?.label ?? run.lane}: found {run.found} of {run.target}
            </div>
            {run.running ? (
              <div style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2 }}>
                {paused === "stuck" ? "The search stopped answering. What it found is saved." : paused ? "Stopped. What it found is saved." : "Keep this page open."}
              </div>
            ) : (
              run.note && <div style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2 }}>{run.note}</div>
            )}
            {run.drops.length > 0 && (
              <div style={{ fontSize: 13, color: "var(--text-4)", marginTop: 2 }}>Left out: {run.drops.map((d) => `${d.count} ${d.why}`).join(" · ")}</div>
            )}
            <div className="tnum" style={{ fontSize: 13, color: "var(--text-4)", marginTop: 2 }}>
              Searches used: {run.searches} of {run.cap}
            </div>
          </div>
          {run.running && (
            <button
              type="button"
              className="lg-btn lg-btn-secondary"
              disabled={starting}
              onClick={() => {
                setPaused(paused ? null : "stopped");
                // What it found so far is in the pipeline under this card.
                if (!paused) router.refresh();
              }}
            >
              {paused ? "Keep looking" : "Stop"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
