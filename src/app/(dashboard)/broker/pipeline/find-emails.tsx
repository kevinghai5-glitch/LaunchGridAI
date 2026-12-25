"use client";

// "Find emails": one more try, with the free lookups, at the companies on this
// page whose address isn't found or isn't confirmed. It is only here while
// there are some. It uses no search credits.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MailSearch } from "lucide-react";
import { toast } from "sonner";
import type { EmailStep } from "@/lib/broker-io";

/** Another tab, or a run still going, can hold a list for up to a minute. */
const BUSY_TRIES = 25;

export function FindEmails({ count, day }: { count: number; day: string | null }) {
  const router = useRouter();
  const [left, setLeft] = useState<number | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const find = async () => {
    if (left !== null) return;
    setLeft(count);
    let from: string | null = null;
    let found = 0;
    let again = 0;
    let misses = 0;
    let finished = false;
    let out: string[] = [];
    while (here.current) {
      const step: EmailStep | null = await fetch("/api/broker/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day, from }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (!here.current) return;
      if (!step || step.busy) {
        if (++misses >= (step ? BUSY_TRIES : 3)) break;
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }
      misses = 0;
      found += step.found;
      out = Array.from(new Set([...out, ...(step.out ?? [])]));
      // The sheet shows each address as it is found, and drops a dead one at
      // once, so nobody is written to at an address just ruled out.
      if (step.changed && step.next !== null) router.refresh();
      // Out of time part-way through these: the same ones again, a few times.
      if (step.later && ++again < 4) continue;
      again = 0;
      setLeft(step.left);
      from = step.next;
      if (from === null) {
        finished = true;
        break;
      }
    }
    if (!here.current) return;
    const what = `${found} ${found === 1 ? "email" : "emails"} found`;
    if (!finished) toast.error(`Stopped early. ${found ? `${what} so far, and saved.` : "Try again in a minute."}`);
    else {
      // Pressing again can't help while a service is out, so it says which.
      const why = out.length ? ` ${out.join(". ")}.` : "";
      if (found) toast.success(why ? `${what}.${why}` : what);
      else toast(why ? `No new emails.${why}` : "No new emails this time");
    }
    setLeft(null);
    router.refresh();
  };

  if (!count && left === null) return null;
  return (
    <button type="button" className="lg-btn lg-btn-secondary" disabled={left !== null} onClick={find} style={{ height: 34, padding: "0 12px", gap: 8 }}>
      {left === null ? <MailSearch size={15} strokeWidth={1.8} /> : <Loader2 size={15} className="animate-spin" />}
      {left === null ? "Find emails" : "Finding emails"}
      <span className="tnum" style={{ color: "var(--text-3)" }}>
        {left ?? count}
      </span>
    </button>
  );
}
