"use client";

// The cells only a pipeline kept with boxes has (Broker): the company with its
// date, the address with its "i", the stage with its menu of steps, the two
// boxes, and the next step with a day that can be changed.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CalendarDays, Check, ChevronDown, Info, Linkedin, Mail as MailIcon } from "lucide-react";
import { CHANNELS, NO_EMAIL, dayLabel, stageOf, type Kept, type PipelineRow, type Via } from "@/lib/pipeline";
import { PER_INBOX, hintFor, type Inbox } from "@/lib/broker-messages";
import { BOXES, BOX_NAME, OUTCOMES, stepsOf, type Box } from "@/lib/pipeline-boxes";

const BARE: CSSProperties = { font: "inherit", background: "transparent", border: 0 };

/** Scrolling moves the row away from under anything drawn over the page, and
 *  so does a new window size, so it closes. */
function useClose(open: boolean, close: () => void) {
  const last = useRef(close);
  last.current = close;
  useEffect(() => {
    if (!open) return;
    const now = () => last.current();
    window.addEventListener("scroll", now, true);
    window.addEventListener("resize", now);
    return () => {
      window.removeEventListener("scroll", now, true);
      window.removeEventListener("resize", now);
    };
  }, [open]);
}

/** A few short lines beside whatever is pointed at, at once. They are placed on
 *  the page and not in the sheet, which would cut them off. */
function useTip(lines: readonly string[]): { show: (el: HTMLElement) => void; hide: () => void; shown: boolean; tip: ReactNode } {
  const [at, setAt] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const hide = () => setAt(null);
  useClose(at !== null, hide);
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const up = r.bottom + 100 > window.innerHeight;
    setAt({ x: Math.max(12, Math.min(r.left, window.innerWidth - 392)), y: up ? r.top - 4 : r.bottom + 4, up });
  };
  const tip = at && lines.length > 0 && (
    <span
      role="tooltip"
      className="lg-menu"
      style={{ position: "fixed", left: at.x, top: at.y, transform: at.up ? "translateY(-100%)" : undefined, zIndex: 40, maxWidth: 380, padding: "8px 12px", fontSize: 13, lineHeight: "19px", whiteSpace: "normal", background: "var(--surface-2)", borderColor: "var(--line-bright)", pointerEvents: "none" }}
    >
      {lines.map((line, i) => (
        <span key={line} style={{ display: "block", color: i ? "var(--text-3)" : "var(--text)" }}>
          {line}
        </span>
      ))}
    </span>
  );
  return { show, hide, shown: at !== null, tip };
}

/** The company. Pointing at it says its full name, where it is, and the day it
 *  was generated. */
export function CompanyCell({ row, style }: { row: PipelineRow; style: CSSProperties }) {
  const [name, , city] = row.cells;
  const { show, hide, tip } = useTip([name, ...(city === "—" ? [] : [city]), `Generated ${row.generated}`]);
  return (
    <td onMouseEnter={(e) => show(e.currentTarget)} onMouseLeave={hide} style={style}>
      {name}
      {tip}
    </td>
  );
}

/** The address, and a small "i" that says where it came from. A guess is grey
 *  and called one, so it is never taken for the real thing. Clicking it copies
 *  all of it: a long one is cut short here, and so would a selection be. */
export function MailCell({ mail, dim, onCopy, style }: { mail: Kept["mail"]; dim: boolean; onCopy: () => void; style: CSSProperties }) {
  const { show, hide, shown, tip } = useTip(mail.says ?? []);
  return (
    <td style={style}>
      <span className="flex items-center" style={{ gap: 8 }}>
        {mail.email ? (
          <button
            type="button"
            title={`${mail.email}. Click to copy it`}
            onClick={onCopy}
            style={{ ...BARE, minWidth: 0, padding: 0, overflow: "hidden", textOverflow: "ellipsis", textAlign: "left", cursor: "pointer", color: mail.as === "found" && !dim ? "var(--text)" : "var(--text-4)" }}
          >
            {mail.email}
          </button>
        ) : (
          <span style={{ color: "var(--text-4)" }}>{mail.as === "canada" ? NO_EMAIL : "No email found"}</span>
        )}
        {mail.as === "guess" && <span style={{ flex: "none", fontSize: 12, color: "var(--text-3)" }}>guess</span>}
        {mail.says && (
          <button
            type="button"
            aria-label={mail.says.join(". ")}
            onMouseEnter={(e) => show(e.currentTarget)}
            onMouseLeave={hide}
            onFocus={(e) => show(e.currentTarget)}
            onBlur={hide}
            className="flex"
            style={{ ...BARE, flex: "none", padding: 2, color: shown ? "var(--text)" : "var(--text-4)", cursor: "default" }}
          >
            <Info size={14} strokeWidth={1.8} />
          </button>
        )}
      </span>
      {tip}
    </td>
  );
}

/** Empty: not done. Filled: done. Yellow: waiting on me. */
function Square({ done, due, faint }: { done: boolean; due: boolean; faint?: boolean }) {
  const ink = due ? "var(--warn)" : done ? "var(--text)" : "var(--text-4)";
  return (
    <span
      className="flex items-center justify-center"
      style={{ flex: "none", width: 16, height: 16, border: `1px solid ${ink}`, borderRadius: 4, background: done && !due ? ink : "transparent", color: due ? ink : "var(--bg)", opacity: faint && done && !due ? 0.4 : 1 }}
    >
      {done && <Check size={12} strokeWidth={3} />}
    </span>
  );
}

const MENU = { width: 554, height: 216 };
/** One channel's column. Freight has no LinkedIn steps, so it has one less. */
const COLUMN = 200;
const ITEM: CSSProperties = { ...BARE, display: "flex", alignItems: "center", gap: 10, width: "100%", height: 32, padding: "0 12px", borderRadius: 4, textAlign: "left", cursor: "pointer" };

/** The stage, and the menu under it: the steps on LinkedIn, the steps by email,
 *  and the stages picked by hand. It stays open while steps are ticked. Steps
 *  before the last one ticked are done, and only shown: to go back, the last
 *  one is clicked. So are the emails that go out by themselves. Ticking here
 *  only ticks: nothing is opened or copied. */
export function StageCell({
  row,
  kept,
  saving,
  onStep,
  onStage,
  style,
}: {
  row: PipelineRow;
  kept: Kept;
  saving: boolean;
  onStep: (via: Via, step: number, on: boolean) => void;
  onStage: (stage: string, on: boolean) => void;
  style: CSSProperties;
}) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  /** Steps just clicked, shown at once while they are being saved. */
  const [ahead, setAhead] = useState<Partial<Record<Via, number>>>({});
  const cell = useRef<HTMLTableCellElement>(null);
  const channels = kept.to.freight ? BOXES.filter((via) => via !== "linkedin") : BOXES;
  const width = kept.to.freight ? MENU.width - COLUMN : MENU.width;
  const close = () => setAt(null);
  useClose(at !== null, close);
  useEffect(() => {
    if (!saving) setAhead({});
  }, [saving]);
  useEffect(() => {
    if (!at) return;
    const away = (e: MouseEvent) => !cell.current?.contains(e.target as Node) && close();
    // Only the menu closes, not the note being written as well.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [at]);
  const open = () => {
    const r = cell.current?.getBoundingClientRect();
    if (!r) return;
    // Above the row when there isn't room for it under the row.
    const under = r.bottom + 4 + MENU.height < window.innerHeight - 44;
    setAt({ left: Math.max(12, Math.min(r.left, window.innerWidth - width - 12)), top: under ? r.bottom + 4 : Math.max(8, r.top - 4 - MENU.height) });
  };
  const ink = row.open ? "var(--text)" : "var(--text-4)";
  const head = (icon: ReactNode, name: string) => (
    <div className="flex items-center" style={{ gap: 8, height: 30, padding: "0 12px", fontSize: 12, color: "var(--text-3)" }}>
      {icon}
      {name}
    </div>
  );
  const column = (i: number): CSSProperties => ({ padding: "0 6px", borderLeft: i ? "1px solid var(--line)" : undefined });

  return (
    <td ref={cell} style={{ ...style, padding: 0 }}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={at !== null}
        aria-label={`Stage for ${row.cells[0]}: ${stageOf(CHANNELS.broker, row.stage).label}`}
        onClick={at ? close : open}
        className="flex items-center"
        style={{ ...BARE, width: "100%", height: 35, padding: "0 10px 0 12px", textAlign: "left", color: ink, cursor: "pointer" }}
      >
        <span style={{ flex: 1 }}>{stageOf(CHANNELS.broker, row.stage).label}</span>
        <ChevronDown aria-hidden size={14} strokeWidth={2.4} />
      </button>
      {at && (
        <div
          role="menu"
          aria-label={`Stage for ${row.cells[0]}`}
          className="lg-menu"
          style={{ position: "fixed", left: at.left, top: at.top, zIndex: 40, display: "grid", gridTemplateColumns: `repeat(${channels.length}, ${COLUMN}px) 152px`, width, minHeight: MENU.height, padding: "6px 0", fontSize: 14, background: "var(--surface-2)", borderColor: "var(--line-bright)" }}
        >
          {channels.map((via, i) => {
            const box = kept.boxes[via];
            const done = ahead[via] ?? box?.ticked ?? 0;
            return (
              <div key={via} role="group" aria-label={BOX_NAME[via]} style={column(i)}>
                {head(via === "linkedin" ? <Linkedin size={13} strokeWidth={1.7} /> : <MailIcon size={13} strokeWidth={1.7} />, BOX_NAME[via])}
                {!box && <div style={{ padding: "6px 12px", color: "var(--text-4)" }}>{kept.mail.as === "canada" ? NO_EMAIL : "No email found"}</div>}
                {box &&
                  stepsOf(via, kept).map((step, n, steps) => {
                    const on = n < done;
                    const last = ahead[via] === undefined ? box.last : Math.min(done, box.mine) - 1;
                    const byItself = n >= box.mine;
                    const past = byItself || (on && n !== last);
                    const day = box.days[n];
                    return (
                      <button
                        key={step.id}
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={on}
                        aria-disabled={past || undefined}
                        title={byItself ? "Goes out by itself, until they reply" : past ? `Done. To go back, click ${steps[last].label}` : undefined}
                        className={past ? undefined : "row-hover"}
                        onClick={() => {
                          if (past) return;
                          setAhead((a) => ({ ...a, [via]: on ? n : n + 1 }));
                          onStep(via, n, !on);
                        }}
                        style={{ ...ITEM, color: past ? "var(--text-4)" : on ? "var(--text)" : "var(--text-2)", cursor: past ? "default" : "pointer" }}
                      >
                        <Square done={on} faint={past} due={!on && box.due && box.next === n && ahead[via] === undefined} />
                        <span style={{ flex: 1 }}>{step.label}</span>
                        {step.when && <span style={{ fontSize: 12, color: "var(--text-3)" }}>{day ? dayLabel(day) : step.when}</span>}
                      </button>
                    );
                  })}
              </div>
            );
          })}
          <div role="group" aria-label="Stage" style={column(channels.length)}>
            {head(null, "Stage")}
            {OUTCOMES.map((id) => {
              // Once they have been answered, they can only write again.
              const again = id === "replied" && row.stage === "replied" && !kept.owes;
              const on = row.stage === id && !again;
              return (
                <button
                  key={id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  className="row-hover"
                  onClick={() => {
                    close();
                    onStage(id, !on);
                  }}
                  style={{ ...ITEM, color: on ? "var(--text)" : "var(--text-2)" }}
                >
                  <span style={{ flex: 1 }}>{again ? "Replied again" : stageOf(CHANNELS.broker, id).label}</span>
                  {on && <Check size={13} strokeWidth={2.6} />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </td>
  );
}

const ASK = { width: 320, height: 114 };

/** Which inbox an email goes from, under the step that was clicked. One that
 *  has sent its emails for the day can't be picked. */
export function InboxMenu({ company, anchor, inboxes, onPick, onClose }: { company: string; anchor: HTMLElement; inboxes: readonly Inbox[]; onPick: (address: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState(false);
  const [at] = useState(() => {
    const r = anchor.getBoundingClientRect();
    // Above the row near the bottom: the message about the last email is there.
    const under = r.bottom + 6 + ASK.height < window.innerHeight - 150;
    return { left: Math.max(12, Math.min(r.left, window.innerWidth - ASK.width - 12)), top: under ? r.bottom + 6 : Math.max(8, r.top - 6 - ASK.height) };
  });
  const close = useRef(onClose);
  close.current = onClose;
  useClose(true, onClose);
  useEffect(() => {
    box.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && close.current();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close.current();
      anchor.focus({ preventScroll: true });
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [anchor]);
  // It stays a moment longer, so a double click never lands on the row under it.
  useEffect(() => {
    if (!picked) return;
    const t = setTimeout(() => close.current(), 300);
    return () => clearTimeout(t);
  }, [picked]);
  return (
    <div ref={box} role="menu" aria-label={`Send from, ${company}`} className="lg-menu" style={{ position: "fixed", left: at.left, top: at.top, zIndex: 40, width: ASK.width, padding: "6px 0", fontSize: 14, background: "var(--surface-2)", borderColor: "var(--line-bright)" }}>
      <div className="flex items-center" style={{ height: 30, padding: "0 12px", fontSize: 12, color: "var(--text-3)" }}>
        Send from
      </div>
      {inboxes.map(({ address, sent }) => {
        const full = sent >= PER_INBOX;
        return (
          <button
            key={address}
            type="button"
            role="menuitem"
            disabled={full || picked}
            title={full ? "Done for today" : undefined}
            className={full ? undefined : "row-hover"}
            onClick={() => {
              setPicked(true);
              onPick(address);
            }}
            style={{ ...ITEM, height: 36, color: full ? "var(--text-4)" : "var(--text)", cursor: full ? "default" : "pointer" }}
          >
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{address}</span>
            <span className="tnum" style={{ flex: "none", fontSize: 12, color: full ? "var(--text-4)" : "var(--text-3)" }}>
              {sent} of {PER_INBOX}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** What a click on a box would do, in words. */
function saysOf(via: Via, { done, due, next, does, offs }: Box, kept: Kept): string {
  return does
    ? `${due || !done ? "" : "they accepted. "}${hintFor(does, kept.to)}`
    : due
      ? "waiting on you. Click once it's sent"
      : next === null
        ? `${offs}. Click to untick it`
        : done
          ? "click if you answered here too"
          : kept.owes
            ? `not used yet. Click once you have answered ${via === "email" ? "by email" : "on LinkedIn"}`
            : `not used yet. Click once the ${via === "email" ? "email" : "request"} is sent`;
}

/** One click for the next step on LinkedIn or by email. `onDo` is for a step
 *  with a text written for it: it opens and ticks at once. Pointing at the box
 *  of an email that was sent says which inbox it went from. */
export function BoxCell({ via, row, kept, busy, onDo, onClick, style }: { via: Via; row: PipelineRow; kept: Kept; busy: boolean; onDo: (at: HTMLElement) => void; onClick: (on: boolean) => void; style: CSSProperties }) {
  const box: Box | null = kept.boxes[via];
  const says = box ? saysOf(via, box, kept) : "";
  const from = via === "email" && box?.done ? kept.from : null;
  const { show, hide, tip } = useTip(from ? [`Sent from ${from}`, says[0].toUpperCase() + says.slice(1)] : []);
  if (!box) return <td style={style} title={via === "linkedin" ? "Freight is email only" : kept.mail.as === "canada" ? NO_EMAIL : "No email for this company"} />;
  const { done, due, next, does } = box;
  return (
    <td onMouseEnter={(e) => show(e.currentTarget)} onMouseLeave={hide} style={{ ...style, padding: 0 }}>
      <button
        type="button"
        role="checkbox"
        aria-checked={due ? "mixed" : done}
        aria-label={`${BOX_NAME[via]}, ${row.cells[0]}: ${from ? `sent from ${from}. ` : ""}${says}`}
        title={from ? undefined : next === null && !due ? says : `${BOX_NAME[via]}: ${says}`}
        disabled={busy}
        onClick={(e) => (does ? onDo(e.currentTarget) : onClick(next !== null))}
        className="flex items-center justify-center"
        style={{ ...BARE, width: "100%", height: 35, cursor: busy ? "default" : "pointer", opacity: busy ? 0.4 : 1 }}
      >
        <Square done={done} due={due} faint={!row.open} />
      </button>
      {tip}
    </td>
  );
}

/** The next step, and the day it waits for. The day opens a calendar. A step
 *  with a text written for it is done with that one click. */
export function StepCell({ row, kept, today, busy, onDo, onCopy, onDate, style }: { row: PipelineRow; kept: Kept; today: string; busy: boolean; onDo: (at: HTMLElement) => void; onCopy: () => void; onDate: (day: string) => void; style: CSSProperties }) {
  const field = useRef<HTMLInputElement>(null);
  const wait = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(wait.current), []);
  const { step, due, via, does } = kept;
  const link: CSSProperties = { textDecorationColor: "currentColor" };
  const plain: CSSProperties = { ...BARE, padding: 0, fontWeight: 500, cursor: "pointer", ...link };
  const where = via ? (via === "email" ? "By email. Click to copy the address" : "On LinkedIn. Click to open it") : undefined;
  return (
    <td style={{ ...style, position: "relative" }}>
      <span className="flex items-center" style={{ gap: 6 }}>
        {does ? (
          <button type="button" disabled={busy} onClick={(e) => onDo(e.currentTarget)} title={hintFor(does, kept.to)} className="lg-dashed-link" style={plain}>
            {step}
          </button>
        ) : row.action.href ? (
          <a href={row.action.href} target="_blank" rel="noopener noreferrer" onClick={onCopy} title={via === "email" ? undefined : where} className="lg-dashed-link" style={link}>
            {step}
          </a>
        ) : row.action.copy ? (
          <button type="button" onClick={onCopy} title={where} className="lg-dashed-link" style={plain}>
            {step}
          </button>
        ) : (
          <span title={kept.byItself ? "Goes out by itself" : undefined} style={kept.byItself ? { color: "var(--text-4)" } : step === NO_EMAIL ? { fontSize: 13 } : undefined}>
            {step}
          </span>
        )}
        {!due && <span style={{ flex: 1 }} />}
        <button
          key={due ? "day" : "calendar"}
          type="button"
          disabled={busy}
          aria-label={due ? `Change the day, now ${dayLabel(due)}` : "Set a day to follow up"}
          title={due ? "Change the day" : "Set a day to follow up"}
          onClick={() => {
            const f = field.current;
            try {
              f?.showPicker();
            } catch {
              f?.focus();
            }
          }}
          className={due ? "lg-dashed-link" : "flex"}
          style={due ? plain : { ...BARE, padding: 2, color: "var(--text-4)", cursor: "pointer" }}
        >
          {due ? dayLabel(due) : <CalendarDays size={14} strokeWidth={1.8} />}
        </button>
      </span>
      {/* Only here for the calendar it opens. */}
      <input
        key={due ?? "none"}
        ref={field}
        type="date"
        tabIndex={-1}
        aria-hidden
        min={today}
        defaultValue={due ?? ""}
        onChange={(e) => {
          const day = e.target.value;
          clearTimeout(wait.current);
          if (day && day >= today && day !== due) wait.current = setTimeout(() => onDate(day), 300);
        }}
        style={{ position: "absolute", right: 8, bottom: 0, width: 1, height: 1, padding: 0, border: 0, opacity: 0, pointerEvents: "none" }}
      />
    </td>
  );
}
