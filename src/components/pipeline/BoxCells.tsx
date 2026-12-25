"use client";

// The cells only a pipeline kept with boxes has (Broker): the address with its
// "i", the two boxes, and the next step with a day that can be changed.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CalendarDays, Check, Info } from "lucide-react";
import { dayLabel, type Mail, type PipelineRow } from "@/lib/pipeline";

/** The address, and a small "i" that says where it came from. A guess is grey
 *  and called one, so it is never taken for the real thing. */
export function MailCell({ mail, dim, style }: { mail: Mail; dim: boolean; style: CSSProperties }) {
  const [tip, setTip] = useState<{ x: number; y: number; up: boolean } | null>(null);
  // It is placed on the page and not in the sheet, which would cut it off.
  // Scrolling moves the row away from under it, so it closes.
  useEffect(() => {
    if (!tip) return;
    const close = () => setTip(null);
    window.addEventListener("scroll", close, true);
    return () => window.removeEventListener("scroll", close, true);
  }, [tip]);
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const up = r.bottom + 80 > window.innerHeight;
    setTip({ x: Math.min(r.left - 12, window.innerWidth - 380), y: up ? r.top - 6 : r.bottom + 6, up });
  };
  return (
    <td style={style}>
      <span className="flex items-center" style={{ gap: 8 }}>
        <span title={mail.email ?? undefined} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", color: mail.as === "found" && !dim ? "var(--text)" : "var(--text-4)" }}>
          {mail.email ?? "No email found"}
        </span>
        {mail.as === "guess" && <span style={{ flex: "none", fontSize: 12, color: "var(--text-3)" }}>guess</span>}
        {mail.says && (
          <button
            type="button"
            aria-label={mail.says.join(". ")}
            onMouseEnter={(e) => show(e.currentTarget)}
            onMouseLeave={() => setTip(null)}
            onFocus={(e) => show(e.currentTarget)}
            onBlur={() => setTip(null)}
            className="flex"
            style={{ flex: "none", padding: 2, color: tip ? "var(--text)" : "var(--text-4)", background: "transparent", border: 0, cursor: "default" }}
          >
            <Info size={14} strokeWidth={1.8} />
          </button>
        )}
      </span>
      {tip && mail.says && (
        <span
          role="tooltip"
          className="lg-menu"
          style={{ position: "fixed", left: tip.x, top: tip.y, transform: tip.up ? "translateY(-100%)" : undefined, zIndex: 40, padding: "8px 12px", fontSize: 13, lineHeight: "19px", background: "var(--surface-2)", borderColor: "var(--line-bright)", pointerEvents: "none" }}
        >
          <span style={{ display: "block", color: "var(--text)" }}>{mail.says[0]}</span>
          <span style={{ display: "block", color: "var(--text-3)" }}>{mail.says[1]}</span>
        </span>
      )}
    </td>
  );
}

/** Empty: not reached there. Filled: done. Yellow: something is waiting there,
 *  a message, an answer or a follow-up; clicking it says it has been sent. */
export function BoxCell({ name, who, box, dim, busy, onClick, style }: { name: string; who: string; box: { done: boolean; due: boolean } | null; dim: boolean; busy: boolean; onClick: (on: boolean) => void; style: CSSProperties }) {
  if (!box) return <td style={style} title="No email for this company" />;
  const { done, due } = box;
  const says = due ? "waiting on you. Click once it's sent" : done ? "done. Click to untick" : "not sent yet. Click once it is";
  const ink = due ? "var(--warn)" : done ? "var(--text)" : "var(--text-4)";
  return (
    <td style={{ ...style, padding: 0 }}>
      <button
        type="button"
        role="checkbox"
        aria-checked={due ? "mixed" : done}
        aria-label={`${name}, ${who}: ${says}`}
        title={`${name}: ${says}`}
        disabled={busy}
        onClick={() => onClick(due || !done)}
        className="flex items-center justify-center"
        style={{ width: "100%", height: 35, background: "transparent", border: 0, cursor: busy ? "default" : "pointer", opacity: busy ? 0.4 : 1 }}
      >
        <span
          className="flex items-center justify-center"
          style={{ width: 16, height: 16, border: `1px solid ${ink}`, borderRadius: 4, background: done && !due ? ink : "transparent", color: due ? ink : "var(--bg)", opacity: dim && done && !due ? 0.4 : 1 }}
        >
          {done && <Check size={12} strokeWidth={3} />}
        </span>
      </button>
    </td>
  );
}

/** The next step, and the day it waits for. The day opens a calendar. */
export function StepCell({ row, today, busy, onCopy, onDate, style }: { row: PipelineRow; today: string; busy: boolean; onCopy: () => void; onDate: (day: string) => void; style: CSSProperties }) {
  const field = useRef<HTMLInputElement>(null);
  const wait = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(wait.current), []);
  const step = row.step ?? row.stepLabel;
  const link: CSSProperties = { textDecorationColor: "currentColor" };
  const plain: CSSProperties = { padding: 0, font: "inherit", fontWeight: 500, background: "transparent", border: 0, cursor: "pointer", ...link };
  return (
    <td style={{ ...style, position: "relative" }}>
      <span className="flex items-center" style={{ gap: 6 }}>
        {row.action.href ? (
          <a href={row.action.href} target="_blank" rel="noopener noreferrer" onClick={onCopy} className="lg-dashed-link" style={link}>
            {step}
          </a>
        ) : row.action.copy ? (
          <button type="button" onClick={onCopy} className="lg-dashed-link" style={plain}>
            {step}
          </button>
        ) : (
          step
        )}
        {!row.due && <span style={{ flex: 1 }} />}
        <button
          type="button"
          disabled={busy}
          aria-label={row.due ? `Change the day, now ${dayLabel(row.due)}` : "Set a day to follow up"}
          title={row.due ? "Change the day" : "Set a day to follow up"}
          onClick={() => {
            const f = field.current;
            try {
              f?.showPicker();
            } catch {
              f?.focus();
            }
          }}
          className={row.due ? "lg-dashed-link" : "flex"}
          style={row.due ? plain : { padding: 2, color: "var(--text-4)", background: "transparent", border: 0, cursor: "pointer" }}
        >
          {row.due ? dayLabel(row.due) : <CalendarDays size={14} strokeWidth={1.8} />}
        </button>
      </span>
      {/* Only here for the calendar it opens. */}
      <input
        key={row.due ?? "none"}
        ref={field}
        type="date"
        tabIndex={-1}
        aria-hidden
        min={today}
        defaultValue={row.due ?? ""}
        onChange={(e) => {
          const day = e.target.value;
          clearTimeout(wait.current);
          if (day && day >= today && day !== row.due) wait.current = setTimeout(() => onDate(day), 300);
        }}
        style={{ position: "absolute", right: 8, bottom: 0, width: 1, height: 1, padding: 0, border: 0, opacity: 0, pointerEvents: "none" }}
      />
    </td>
  );
}
