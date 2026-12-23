"use client";

// Pick an industry, say how many, press Generate. The leads land in the
// pipeline, which is shown in small right under this card. There is no
// separate leads page any more (owner ruling, 2026-12-23: the pipeline does
// that job).

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { LinkedinRunView, StepOutcome } from "@/lib/linkedin-io";
import { DEFAULT_TARGET, MAX_TARGET, NICHE_LABELS, clampTarget } from "@/lib/linkedin-leads";
import { LinkedinMark } from "./linkedin-mark";

const people = (n: number): string => `${n} ${n === 1 ? "lead" : "leads"}`;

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

export function LinkedinGenerator({ latest }: { latest: LinkedinRunView | null }) {
  const router = useRouter();
  const [niche, setNiche] = useState(latest?.niche ?? NICHE_LABELS[0]);
  const [count, setCount] = useState(String(DEFAULT_TARGET));
  const [run, setRun] = useState(latest);
  const [starting, setStarting] = useState(false);
  const [stuck, setStuck] = useState(false);

  // Walk the run forward one search at a time until it is done. Leaving the
  // page pauses it; coming back carries on.
  const runningId = run?.running && !stuck ? run.id : null;
  useEffect(() => {
    if (!runningId) return;
    let live = true;
    (async () => {
      let misses = 0;
      while (live) {
        const step: StepOutcome | null = await fetch(`/api/linkedin-leads/${runningId}/step`, { method: "POST" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
        if (!live) return;
        if (step) setRun(step.run);
        // Done: the pipeline under this card is read again, so the new leads
        // are in it without a reload.
        if (step && !step.run.running) {
          if (step.run.found > 0) toast.success(`${people(step.run.found)} in the pipeline`);
          return router.refresh();
        }
        misses = !step || step.failed ? misses + 1 : 0;
        if (misses === 3) {
          router.refresh();
          return setStuck(true);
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
    const res = await fetch("/api/linkedin-leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ niche, target }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setStarting(false);
    if (!res?.ok || !body?.run) return void toast.error(body?.error ?? "Couldn't start. Try again.");
    setStuck(false);
    setRun(body.run);
  };

  return (
    <section className="surface" aria-labelledby="reclaimedhq-leads" style={{ padding: 32 }}>
      <div className="flex items-center" style={{ gap: 16, marginBottom: 32 }}>
        <LinkedinMark size={48} />
        <div>
          <h1 id="reclaimedhq-leads" className="lg-display" style={{ margin: 0, fontSize: 24, lineHeight: "30px", fontWeight: 500, color: "var(--text)" }}>
            ReclaimedHQ
          </h1>
          <div style={{ fontSize: 14, color: "var(--text-3)" }}>Business owners who actually use LinkedIn</div>
        </div>
      </div>

      <div className="rise flex flex-col" style={{ gap: 28 }}>
        <Step n={1} title="Pick an industry">
          <div className="flex flex-wrap" role="group" aria-label="Industry" style={{ gap: 8 }}>
            {NICHE_LABELS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === niche}
                disabled={busy}
                onClick={() => setNiche(n)}
                className={`lg-btn lg-btn-sm ${n === niche ? "lg-btn-primary" : "lg-btn-chip"}`}
              >
                {n}
              </button>
            ))}
          </div>
        </Step>

        <Step n={2} title="How many leads?">
          <input
            className="lg-field"
            inputMode="numeric"
            aria-label={`How many leads, 1 to ${MAX_TARGET}`}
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
            {busy ? "Finding leads…" : `Generate ${people(target)}`}
          </button>
        </Step>
      </div>

      {run && (run.running || run.note) && (
        <div role="status" className="flex items-center" style={{ gap: 14, marginTop: 32, paddingTop: 24, borderTop: "1px solid var(--line-strong)" }}>
          {run.running && !stuck && <Loader2 size={18} className="animate-spin" style={{ color: "var(--text-3)", flex: "none" }} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* Progress while it runs. Once it's done, the leads are in the
                pipeline under this card. */}
            {run.running && (
              <div style={{ fontSize: 15, fontWeight: 500, color: "var(--text)" }}>
                {run.niche}: found {run.found} of {run.target}
              </div>
            )}
            {stuck ? (
              <div style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2 }}>The search stopped answering. What it found is saved.</div>
            ) : run.running ? (
              <div style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2 }}>Keep this page open.</div>
            ) : (
              run.note && <div style={{ fontSize: 13, color: "var(--text-3)" }}>{run.note}</div>
            )}
          </div>
          {stuck && (
            <button type="button" className="lg-btn lg-btn-secondary" onClick={() => setStuck(false)}>
              Keep looking
            </button>
          )}
        </div>
      )}
    </section>
  );
}
