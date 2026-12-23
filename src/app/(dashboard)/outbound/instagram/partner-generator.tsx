"use client";

// Pick a type, say how many, press Find. The accounts land in the pipeline,
// which is shown in small right under this card. There is no separate partners
// page any more (owner ruling, 2026-12-23: the pipeline does that job).
// Following and DMing is done by hand.

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { PartnerRunView, StepOutcome } from "@/lib/partner-io";
import { DEFAULT_TARGET, MAX_TARGET, PARTNER_TYPES, clampTarget, typeOf } from "@/lib/partner-leads";
import { InstagramMark } from "../instagram-mark";

const accounts = (n: number): string => `${n} ${n === 1 ? "account" : "accounts"}`;
const searches = (n: number): string => `${n} ${n === 1 ? "search" : "searches"}`;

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

export function PartnerGenerator({ latest }: { latest: PartnerRunView | null }) {
  const router = useRouter();
  const [type, setType] = useState(latest?.type ?? PARTNER_TYPES[0].id);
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
        const step: StepOutcome | null = await fetch(`/api/partner-leads/${runningId}/step`, { method: "POST" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
        if (!live) return;
        if (step) setRun(step.run);
        // Done: the pipeline under this card is read again, so the new
        // accounts are in it without a reload.
        if (step && !step.run.running) {
          if (step.run.found > 0) toast.success(`${accounts(step.run.found)} in the pipeline`);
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

  const find = async () => {
    if (busy) return;
    setCount(String(target));
    setStarting(true);
    const res = await fetch("/api/partner-leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, target }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setStarting(false);
    if (!res?.ok || !body?.run) return void toast.error(body?.error ?? "Couldn't start. Try again.");
    setStuck(false);
    setRun(body.run);
  };

  return (
    <section className="surface" aria-labelledby="partner-accounts" style={{ marginTop: 24, padding: 32 }}>
      <div className="flex items-center" style={{ gap: 16, marginBottom: 32 }}>
        <InstagramMark size={48} />
        <div>
          <h2 id="partner-accounts" className="lg-display" style={{ margin: 0, fontSize: 24, lineHeight: "30px", fontWeight: 500, color: "var(--text)" }}>
            Partners
          </h2>
          <div style={{ fontSize: 14, color: "var(--text-3)" }}>Accounts that can send you roofers</div>
        </div>
      </div>

      <div className="rise flex flex-col" style={{ gap: 28 }}>
        <Step n={1} title="Pick a type">
          <div className="flex flex-wrap" role="group" aria-label="Type" style={{ gap: 8 }}>
            {PARTNER_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={t.id === type}
                disabled={busy}
                onClick={() => setType(t.id)}
                className={`lg-btn lg-btn-sm ${t.id === type ? "lg-btn-primary" : "lg-btn-chip"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </Step>

        <Step n={2} title="How many accounts?">
          <input
            className="lg-field"
            inputMode="numeric"
            aria-label={`How many accounts, 1 to ${MAX_TARGET}`}
            value={count}
            disabled={busy}
            onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 2))}
            onBlur={() => setCount(String(target))}
            onKeyDown={(e) => e.key === "Enter" && find()}
            style={{ width: 88, height: 40, fontSize: 18, textAlign: "center" }}
          />
          <span style={{ marginLeft: 12, fontSize: 13, color: "var(--text-4)" }}>Up to {MAX_TARGET}</span>
        </Step>

        <Step n={3} title="Find them">
          <button type="button" className="lg-btn lg-btn-primary" onClick={find} disabled={busy} style={{ height: 40, padding: "0 20px", fontSize: 15 }}>
            {busy ? "Finding accounts…" : `Find ${accounts(target)}`}
          </button>
        </Step>
      </div>

      {run && (
        <div role="status" className="flex items-center" style={{ gap: 14, marginTop: 32, paddingTop: 24, borderTop: "1px solid var(--line-strong)" }}>
          {run.running && !stuck && <Loader2 size={18} className="animate-spin" style={{ color: "var(--text-3)", flex: "none" }} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* Progress while it runs. Once it's done, the accounts are in the
                pipeline under this card. */}
            {run.running && (
              <div style={{ fontSize: 15, fontWeight: 500, color: "var(--text)" }}>
                {typeOf(run.type)?.label ?? run.type}: found {run.found} of {run.target}
              </div>
            )}
            {stuck ? (
              <div style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2 }}>The search stopped answering. What it found is saved.</div>
            ) : run.running ? (
              <div style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2 }}>Keep this page open.</div>
            ) : (
              run.note && <div style={{ fontSize: 13, color: "var(--text-3)" }}>{run.note}</div>
            )}
            <div className="tnum" style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2 }}>
              {searches(run.searches)} this run, {run.monthSearches} this month
            </div>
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
