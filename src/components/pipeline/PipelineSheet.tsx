"use client";

// One channel's pipeline as a sheet: row numbers, columns and grid lines.
// Clicking "What happened" turns the cell into a text field; saving sets the
// stage, the last touch and the next step from what was written. The rules
// that read a note are in lib/pipeline.ts, so the line under the field shows
// exactly what Save will do.
//
// Broker is kept with boxes instead (lib/pipeline-boxes.ts): the steps on
// LinkedIn and by email are ticked in the stage menu or with the small boxes
// beside it, and a note is only a note. There a row stays where it is while it
// is being worked, so the next one is never under the pointer by surprise. It
// is sorted again when the page is next opened.
//
// There one click does a whole step (lib/broker-messages.ts): it copies the
// message that is written for them, opens Gmail or LinkedIn in a new tab, and
// ticks the step. He presses Send there himself.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, ChevronLeft, ListFilter, Linkedin, Mail as MailIcon, X } from "lucide-react";
import { toast } from "sonner";
import { BoxCell, CompanyCell, InboxMenu, MailCell, StageCell, StepCell } from "@/components/pipeline/BoxCells";
import { clickFor, type Does } from "@/lib/broker-messages";
import { BOXES, stepsOf } from "@/lib/pipeline-boxes";
import { CHANNELS, GROUPS, MAX_NOTE, PAGE_SIZE, dayLabel, dayOf, filterLabel, groupLabel, isDay, noteColumn, readNote, readingLine, stageOf, type ChannelId, type Group, type PipelineRow, type PipelineView, type Via } from "@/lib/pipeline";

const ROW = 36;
const cell: CSSProperties = {
  height: ROW,
  padding: "0 12px",
  border: "1px solid var(--line)",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  textAlign: "left",
};
const GROUP_INK = { answer: "var(--money)", today: "var(--warn)", rest: "var(--text)", wait: "var(--text-3)" } as const;
const NOTE_INK = { answer: "var(--money)", today: "var(--warn)", rest: "var(--text-2)", wait: "var(--text-2)", bottom: "var(--text-4)" } as const;
/** The three lead columns, sized for what each channel puts in them. */
const LEAD_WIDTHS: Record<Exclude<ChannelId, "broker">, [number, number, number]> = {
  linkedin: [152, 204, 150],
  instagram: [200, 196, 110],
};
/** Broker has two boxes and a longer last touch, and shows the day a company
 *  was generated when it is pointed at. The three widest columns give way on a
 *  smaller screen, so the notes keep some room. */
const BROKER_WIDTHS = [40, "clamp(148px, 10.4vw, 184px)", "clamp(154px, 11vw, 196px)", "clamp(210px, 15.8vw, 290px)", 136, 36, 36, 192, undefined, 160, 36];
/** What an empty sheet says, and what its link back to the finder is called. */
const EMPTY: Record<ChannelId, [string, string]> = {
  linkedin: ["No leads yet.", "Generate some"],
  instagram: ["No accounts yet.", "Find some"],
  broker: ["No companies yet.", "Find some"],
};
/** Row number, the three lead columns, Generated, Stage, Last touch, What
 *  happened (takes what is left), Next step, and the X. */
const widthsOf = (channel: ChannelId): (number | string | undefined)[] => (channel === "broker" ? BROKER_WIDTHS : [44, ...LEAD_WIDTHS[channel], 96, 142, 104, undefined, 168, 36]);

const SHEET_FACE = 'var(--font-sheet), "Helvetica Neue", Arial, sans-serif';

/** The sheets this browser has already shown. Its Back button brings an old one
 *  back as it was, before what was done since, so that one is read again. */
const SHOWN = new WeakSet<PipelineView>();

/** A row, the group it was in when the page was opened, and when it was read, if
 *  that was after a change made here. */
type HeldRow = PipelineRow & { home?: Group; at?: number };
type HeldView = Omit<PipelineView, "rows"> & {
  rows: HeldRow[];
  /** When `writing` was read, if that was after the page itself. */
  heard?: number;
};
/** The same page read again: every row stays where it is, with what is now
 *  known about it, and any new ones go after them. */
function inPlace(v: HeldView, next: PipelineView): HeldView {
  const fresh = new Map(next.rows.map((r) => [r.id, r] as const));
  const here = new Set(v.rows.map((r) => r.id));
  const rows = v.rows.map((r): HeldRow => {
    const now = fresh.get(r.id);
    // A row saved here after the page was read is newer than the page.
    return now && (r.at ?? 0) <= next.at ? { ...now, home: r.home ?? r.group } : r;
  });
  const all = [...rows, ...next.rows.filter((r) => !here.has(r.id))];
  // So are the texts and the counts of an email saved here since.
  const texts = (v.heard ?? 0) > next.at ? { writing: v.writing, heard: v.heard } : {};
  return { ...next, ...texts, rows: all, total: Math.max(next.total, all.length) };
}

/** The first day a list could have been made. */
const FIRST_DAY = "2025-01-01";

/** What can be done to a company on a pipeline kept with boxes. */
type Change = { note: string } | { stage: string; on: boolean } | { box: Via; on: boolean; step?: number; to?: string; from?: string } | { date: string } | { events: string[]; aside: boolean };

/** Copied at once, inside the click: the new tab takes the page's place, and a
 *  page that isn't in front can't copy any more. */
function copyNow(text: string): void {
  let done = false;
  const put = (e: ClipboardEvent) => {
    e.clipboardData?.setData("text/plain", text);
    e.preventDefault();
    done = true;
  };
  document.addEventListener("copy", put, true);
  document.execCommand("copy");
  document.removeEventListener("copy", put, true);
  if (!done) navigator.clipboard.writeText(text).catch(() => toast.error("Couldn't copy the message. Try again."));
}

/** Also inside the click, or the browser blocks it. False when it did. */
function openTab(url: string): boolean {
  const tab = window.open(url, "_blank");
  if (tab) tab.opener = null;
  return tab !== null;
}

/** The last one of these, so the next can take its place: one at a time, never a
 *  pile in the corner over the rows he is working on. */
let lastSeen: string | number | undefined;
/** A short message that is still there when he is back from the tab it opened.
 *  Its time only runs out while this page is in front. One that says something
 *  went wrong isn't replaced by the next. */
function toastTillSeen(said: string, { undo, wrong = false }: { undo?: () => void; wrong?: boolean } = {}): void {
  if (!wrong && lastSeen !== undefined) toast.dismiss(lastSeen);
  const id = (wrong ? toast.error : toast)(said, { duration: Infinity, ...(undo ? { action: { label: "Undo", onClick: undo } } : {}) });
  if (!wrong) lastSeen = id;
  const fade = (): void => {
    if (document.hidden) document.addEventListener("visibilitychange", fade, { once: true });
    else setTimeout(() => (document.hidden ? fade() : toast.dismiss(id)), wrong ? 10_000 : 6000);
  };
  fade();
}

export function PipelineSheet({ initial, path, back, mark, tools }: { initial: PipelineView; path: string; back: string; mark: ReactNode; tools?: ReactNode }) {
  const router = useRouter();
  const channel = CHANNELS[initial.channel];
  const [view, setView] = useState<HeldView>(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  /** With boxes: the rows being saved, once for each change still on its way.
   *  The others can still be worked. */
  const [saving, setSaving] = useState<readonly string[]>([]);
  const queue = useRef(new Map<string, Promise<unknown>>());
  const sends = useRef(0);
  /** The step just clicked. */
  const inHand = useRef({ id: "", at: 0 });
  /** Broker: the email that was clicked, until he has picked its inbox. */
  /** The inboxes of emails that are still being ticked, so the count is right at
   *  once. */
  const [going, setGoing] = useState<readonly string[]>([]);
  /** The inbox picked for each company. An email ticked by hand after all, when
   *  saving it had failed, still counts for that one. */
  const picked = useRef(new Map<string, string>());
  const [asking, setAsking] = useState<{ row: PipelineRow; anchor: HTMLElement } | null>(null);
  /** Rows taken off with the X. They go at once, and a page that was read
   *  before that can't bring them back. */
  const [gone, setGone] = useState<readonly string[]>([]);
  /** The day and stage showing right now, for an Undo clicked later. */
  const looking = useRef({ day: initial.day, tab: initial.tab });
  const [menuOpen, setMenuOpen] = useState<"dates" | "stages" | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const picking = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(picking.current), []);

  /** The note being written, as it is right now. */
  const writing = useRef<{ row: HeldRow; text: string } | null>(null);
  /** With boxes: notes on their way to being saved, and any that couldn't be,
   *  so what was typed is still there when its row is opened again. */
  const unsaved = useRef(new Map<string, { text: string; going: boolean }>());
  /** Saves what was typed when the note is left any other way than Escape or
   *  the X. */
  const leave = useRef<() => void>(() => undefined);
  useEffect(() => () => leave.current(), []);

  // A new day or tab arrives as new props, and is shown as it comes. So does
  // the same page read again while "Find emails" runs: then every row keeps its
  // place, so the next click is never on another company.
  const shown = useRef<PipelineView | null>(null);
  useEffect(() => {
    const was = shown.current;
    const same = channel.boxes && was !== null && was !== initial && was.day === initial.day && was.tab === initial.tab && was.today === initial.today;
    const old = SHOWN.has(initial);
    if (old) router.refresh();
    SHOWN.add(initial);
    // One the Back button brought back gives way to the page read after it.
    shown.current = old ? null : initial;
    sends.current++;
    if (same) {
      setView((v) => inPlace(v, initial));
      return;
    }
    const note = writing.current;
    if (note && !initial.rows.some((r) => r.id === note.row.id)) {
      leave.current();
      setEditing(null);
    }
    setView(initial);
  }, [initial, router, channel.boxes]);

  // A sheet left open overnight still shows the day it was opened on, without
  // the follow-ups that have come due since. Coming back to it reads it again.
  useEffect(() => {
    if (!channel.boxes) return;
    const back = () => {
      if (document.visibilityState === "visible" && dayOf(new Date()) !== initial.today) router.refresh();
    };
    // The texts were changed on the Broker page, in another tab.
    const texts = (e: StorageEvent) => e.key === "broker-messages" && router.refresh();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    window.addEventListener("storage", texts);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      window.removeEventListener("storage", texts);
    };
  }, [initial.today, router, channel.boxes]);

  useEffect(() => {
    if (!menuOpen) return;
    const away = (e: MouseEvent) => !menu.current?.contains(e.target as Node) && setMenuOpen(null);
    // Only the menu closes, not the note being written as well.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setMenuOpen(null);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [menuOpen]);

  // A row being written closes on Escape from anywhere on the page, not only
  // while the cursor is in the box. The X at the end of the row does the same.
  const drop = useCallback(() => {
    if (editing) unsaved.current.delete(editing);
    setEditing(null);
  }, [editing]);
  useEffect(() => {
    if (!editing) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && drop();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [editing, drop]);
  // The row it opens under may be at the edge of the screen. Only when it
  // opens: the page must not move while other rows are being ticked.
  const box = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    // In braces: Chrome's scrollIntoView gives something back, and an effect
    // must not.
    box.current?.scrollIntoView({ block: "nearest" });
  }, [editing]);

  const written = editing ? view.rows.find((r) => r.id === editing) : undefined;
  useEffect(() => {
    writing.current = written ? { row: written, text: draft.trim() } : null;
    leave.current = keep;
    looking.current = { day: view.day, tab: view.tab };
  });

  const api = `/api/pipeline/${view.channel}`;
  const loaded = Math.max(PAGE_SIZE, Math.ceil(view.rows.length / PAGE_SIZE) * PAGE_SIZE);
  // The sheet opens on every date, so that is the address with no day in it.
  const href = (day: string | null, tab: string): string => {
    const q = new URLSearchParams();
    if (day) q.set("day", day);
    if (tab !== "all") q.set("tab", tab);
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  };

  const take = async (res: Response | null): Promise<boolean> => {
    const body = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok || !body?.view) {
      toast.error(body?.error ?? "Couldn't save. Try again.");
      return false;
    }
    setView((v) => (channel.boxes ? inPlace(v, body.view) : body.view));
    return true;
  };
  const post = (change: { leadId: string; note?: string; stage?: string }): Promise<boolean> => {
    setBusy(true);
    return fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...change, day: view.day, tab: view.tab, limit: loaded }),
    })
      .catch(() => null)
      .then(take);
  };
  const more = (): Promise<boolean> => {
    setBusy(true);
    const q = new URLSearchParams({ limit: String(loaded + PAGE_SIZE), ...(view.day ? { day: view.day } : {}), ...(view.tab !== "all" ? { tab: view.tab } : {}) });
    return fetch(`${api}?${q}`)
      .catch(() => null)
      .then(take);
  };

  const send = async (row: PipelineRow, change: Change, said?: string, opened = false): Promise<boolean> => {
    const turn = ++sends.current;
    const res = await fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId: row.id, ...change, day: view.day, tab: view.tab, limit: loaded }),
    }).catch(() => null);
    const body: { view?: PipelineView; undo?: { events: string[]; aside: boolean } | null; error?: string } | null = await res?.json().catch(() => null);
    const now = body?.view?.changed;
    if (!res?.ok || !body?.view || !now) {
      if (opened) toastTillSeen(`${row.cells[0]}: the tick didn't save. Once it's sent, tick it in the stage menu.`, { wrong: true });
      else toast.error(`${row.cells[0]}: ${body?.error ?? "Couldn't save. Try again."}`);
      return false;
    }
    const { counts, bars, today, day, tab, at, writing: texts } = body.view;
    setView((v) => ({
      ...v,
      // Two rows saved at once: the last one sent has the totals. They are for
      // the day and stage it was sent from.
      ...(turn === sends.current && day === v.day && tab === v.tab ? { counts, bars, today } : {}),
      ...(texts && at >= (v.heard ?? 0) ? { writing: texts, heard: at } : {}),
      rows: v.rows.map((r) => (r.id === now.id ? { ...now, home: r.home ?? r.group, at } : r)),
    }));
    const undo = body.undo;
    if (said && undo && opened) toastTillSeen(said, { undo: () => void act(now, undo) });
    else if (said && undo) toast(said, { action: { label: "Undo", onClick: () => void act(now, undo) } });
    else if (opened) toastTillSeen(`${row.cells[0]}: this was already ticked. Check before you send it again`, { wrong: true });
    return true;
  };

  /** With boxes: do one thing to one company. Only its row changes, in place.
   *  Two quick clicks on the same company are saved one after the other. */
  const act = async (row: PipelineRow, change: Change, said?: string, opened = false): Promise<boolean> => {
    setSaving((ids) => [...ids, row.id]);
    const mine = (queue.current.get(row.id) ?? Promise.resolve()).then(() => send(row, change, said, opened));
    queue.current.set(row.id, mine);
    const ok = await mine;
    setSaving((ids) => ids.filter((_, i) => i !== ids.indexOf(row.id)));
    return ok;
  };

  /** A click on a step with a text written for it. An email first asks which
   *  inbox it goes from, unless there is a reason it can't be opened. */
  const doStep = (row: PipelineRow, via: Via, does: Does, step: number, anchor: HTMLElement): void => {
    if (!row.kept || !view.writing) return;
    const { messages } = view.writing;
    if (does === "email" && !clickFor(does, row.kept.to, messages, messages.inboxA).stop) return setAsking({ row, anchor });
    openStep(row, via, does, step, messages.inboxA);
  };

  /** Copy the text, open the tab, tick the step. Nothing is sent, and nothing is
   *  ticked if the tab was blocked. */
  const openStep = (row: PipelineRow, via: Via, does: Does, step: number, inbox: string): void => {
    // A double click is one click: it never opens a second tab.
    if (!row.kept || !view.writing || (inHand.current.id === row.id && Date.now() - inHand.current.at < 600)) return;
    const name = row.cells[0];
    const click = clickFor(does, row.kept.to, view.writing.messages, inbox);
    if (click.stop) return void toast.error(`${name}: ${click.stop}`);
    if (click.copy) copyNow(click.copy);
    if (click.open && !openTab(click.open)) return void toast.error(`${name}: your browser blocked the new tab. Allow pop-ups for this page and click again.`);
    inHand.current = { id: row.id, at: Date.now() };
    if (!click.tick) return toastTillSeen(`${name}: ${click.said}`);
    const { from } = click;
    if (from) {
      picked.current.set(row.id, from);
      setGoing((all) => [...all, from]);
    }
    void act(row, { box: via, step, on: true, ...sentTo(via, true, row) }, `${name}: ${click.said}`, true).then((ok) => {
      if (!from) return;
      setGoing((all) => all.filter((_, i) => i !== all.indexOf(from)));
      if (ok) picked.current.set(row.id, "");
    });
  };

  /** He picked an inbox. The company is read again: Find emails may have changed
   *  its address while the question was open. */
  const sendFrom = (inbox: string): void => {
    const row = asking && view.rows.find((r) => r.id === asking.row.id);
    const email = row?.kept?.boxes.email;
    if (!asking || !row) return;
    if (email?.does !== "email" || typeof email.next !== "number" || row.kept?.to.email !== asking.row.kept?.to.email) return void toast.error(`${row.cells[0]}: this company just changed, so nothing was opened. Look at it and click again.`);
    openStep(row, "email", "email", email.next, inbox);
  };

  /** The X. The row goes at once; Undo puts it back where it was. */
  const remove = async (row: HeldRow) => {
    const place = view.rows.findIndex((r) => r.id === row.id);
    if (editing === row.id) drop();
    setGone((ids) => [...ids, row.id]);
    await queue.current.get(row.id);
    const removedAt = await swap(row, { remove: true });
    if (!removedAt) return setGone((ids) => ids.filter((id) => id !== row.id));
    toast(`${row.cells[0]} removed`, {
      action: {
        label: "Undo",
        onClick: async () => {
          setGone((ids) => ids.filter((id) => id !== row.id));
          await swap(row, { restore: removedAt }, place);
        },
      },
    });
  };
  /** Takes a row off, or puts it back at its old place. Gives the moment it was
   *  removed, or null when it couldn't be saved. */
  const swap = async (row: HeldRow, change: { remove: true } | { restore: string }, place = 0): Promise<string | null> => {
    const at = looking.current;
    const res = await fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId: row.id, ...change, ...at, limit: loaded }),
    }).catch(() => null);
    const body: { view?: PipelineView; removedAt?: string | null; error?: string } | null = await res?.json().catch(() => null);
    const next = body?.view;
    if (!res?.ok || !next) {
      toast.error(`${row.cells[0]}: ${body?.error ?? "Couldn't save. Try again."}`);
      return null;
    }
    setView((v) => {
      // Two at once: only the latest reading counts, and only for what is showing.
      if (next.at < v.at || next.day !== v.day || next.tab !== v.tab) return v;
      if (!channel.boxes) return next;
      const rest = v.rows.filter((r) => r.id !== row.id);
      const back = "restore" in change && next.rows.some((r) => r.id === row.id);
      return inPlace({ ...v, rows: back ? [...rest.slice(0, place), row, ...rest.slice(place)] : rest }, next);
    });
    return body.removedAt ?? null;
  };

  const write = async (row: PipelineRow, text: string) => {
    const note = text.trim();
    if (channel.boxes) {
      // Closed once it is saved, unless another note, or more of this one, is
      // being written by then.
      const saved = await saveNote(row, note);
      const now = writing.current;
      if (saved && now?.row.id === row.id && now.text === note) setEditing(null);
      return;
    }
    if (!note || busy) return;
    if (await post({ leadId: row.id, note })) setEditing(null);
  };
  /** With boxes. Nothing is sent when it is saved already, or on its way. */
  const saveNote = async (row: PipelineRow, text: string): Promise<boolean> => {
    const sent = unsaved.current.get(row.id);
    if (sent?.going ? sent.text === text : text === row.note) {
      if (!sent?.going) unsaved.current.delete(row.id);
      return !sent?.going;
    }
    const mine = { text, going: true };
    unsaved.current.set(row.id, mine);
    const ok = await act(row, { note: text });
    mine.going = false;
    if (ok && unsaved.current.get(row.id) === mine) unsaved.current.delete(row.id);
    return ok;
  };
  const keep = () => {
    const note = writing.current;
    if (channel.boxes && note) void saveNote(note.row, note.text);
  };
  const open = (row: PipelineRow) => {
    if (channel.boxes) {
      // Its own cell again: the cursor goes back to what is being written.
      if (editing === row.id) return void box.current?.querySelector("input")?.focus();
      // As in any sheet, clicking another cell keeps what was typed in this
      // one. Escape and the X still close it without saving.
      keep();
    }
    setEditing(row.id);
    setDraft(unsaved.current.get(row.id)?.text ?? row.note);
  };
  const copyText = (text: string | null, copied: string | null) => {
    if (text) navigator.clipboard.writeText(text).then(() => toast.success(copied ?? "Copied"), () => toast.error("Couldn't copy. Try again."));
  };
  const copy = (row: PipelineRow) => copyText(row.action.copy, row.action.copied);
  /** The address on screen is the one the email went to. */
  const sentTo = (via: Via, tick: boolean, row: PipelineRow): { to?: string; from?: string } => {
    if (via !== "email" || !tick || !row.kept?.mail.email) return {};
    const from = picked.current.get(row.id);
    return { to: row.kept.mail.email, ...(from ? { from } : {}) };
  };

  const columns = [...channel.columns, ...(channel.boxes ? ["Stage", "LinkedIn", "Email sent"] : ["Generated", "Stage"]), "Last touch", noteColumn(channel), "Next step"];
  const span = columns.length + 1;
  const listed = view.rows.filter((r) => !gone.includes(r.id));
  const total = view.total - (view.rows.length - listed.length);
  const stage = view.counts.find((c) => c.id === view.tab) ?? view.counts[0];
  const groupIn = (g: Group): Group => (g === "bottom" ? (channel.boxes ? "wait" : "rest") : g);
  /** The latest day before today that has any. */
  const last = view.days.find((d) => d.day < view.today);
  let number = 0;

  return (
    // The sheet keeps the face it was drawn in. The rest of the software is in
    // the calculator's typeface; the pipeline itself is not (owner ruling,
    // 2026-12-23). Its buttons, boxes and menus inherit it from here.
    <div className="flex flex-col" style={{ flex: 1, minWidth: 0, fontFamily: SHEET_FACE }}>
      <div className="flex items-center" style={{ gap: 14, padding: "14px 20px" }}>
        <Link className="lg-btn lg-btn-secondary" href={back} style={{ height: 34, padding: "0 12px" }}>
          <ChevronLeft size={15} strokeWidth={1.8} /> Back
        </Link>
        {mark}
        <h1 className="lg-display" style={{ margin: 0, fontSize: 20, lineHeight: "28px", fontWeight: 500, color: "var(--text)" }}>
          Pipeline
        </h1>
        <span style={{ flex: 1 }} />

        {tools}
        <div ref={menu} className="flex" style={{ position: "relative", gap: 10 }}>
          <button type="button" className="lg-btn lg-btn-secondary" aria-haspopup="menu" aria-expanded={menuOpen === "stages"} onClick={() => setMenuOpen((v) => (v === "stages" ? null : "stages"))} style={{ height: 34, padding: "0 12px", gap: 8 }}>
            <ListFilter size={15} strokeWidth={1.8} />
            {stage.id === "all" ? "Filter" : stage.label}
            <ChevronDown size={14} strokeWidth={1.8} />
          </button>
          {menuOpen === "stages" && (
            <div role="menu" className="lg-menu" style={{ position: "absolute", left: 0, top: 40, zIndex: 20, width: 220, padding: 8 }}>
              <div style={{ padding: "6px 8px", fontSize: 13, color: "var(--text-3)" }}>Stage</div>
              {view.counts.map((c) => (
                <Link
                  key={c.id}
                  role="menuitem"
                  href={href(view.day, c.id)}
                  onClick={() => setMenuOpen(null)}
                  className="lg-menu-item"
                  style={{ textDecoration: "none", ...(c.id === stage.id ? { background: "var(--surface-2)", color: "var(--text)" } : {}) }}
                >
                  <span style={{ flex: 1 }}>{c.id === "all" ? "All stages" : c.label}</span>
                  <span className="tnum" style={{ color: "var(--text-3)" }}>
                    {c.count}
                  </span>
                </Link>
              ))}
            </div>
          )}
          <button type="button" className="lg-btn lg-btn-secondary" aria-haspopup="menu" aria-expanded={menuOpen === "dates"} onClick={() => setMenuOpen((v) => (v === "dates" ? null : "dates"))} style={{ height: 34, padding: "0 12px", gap: 8 }}>
            <CalendarDays size={15} strokeWidth={1.8} />
            {view.day ? filterLabel(view.day, view.today) : "All dates"}
            <ChevronDown size={14} strokeWidth={1.8} />
          </button>
          {menuOpen === "dates" && (
            <div role="menu" className="lg-menu" style={{ position: "absolute", right: 0, top: 40, zIndex: 20, width: 220, padding: 8 }}>
              <div style={{ padding: "6px 8px", fontSize: 13, color: "var(--text-3)" }}>Generated on</div>
              {[{ day: null as string | null, label: "All dates" }, ...view.days].map((d) => (
                <Link
                  key={d.day ?? "all"}
                  role="menuitem"
                  href={href(d.day, view.tab)}
                  onClick={() => setMenuOpen(null)}
                  className="lg-menu-item"
                  style={{ textDecoration: "none", ...(d.day === view.day ? { background: "var(--surface-2)", color: "var(--text)" } : {}) }}
                >
                  {d.label}
                </Link>
              ))}
              <div style={{ height: 1, margin: "8px 0", background: "var(--line)" }} />
              <label style={{ display: "block", padding: "0 8px 8px", fontSize: 13, color: "var(--text-3)" }}>
                <span style={{ display: "block", marginBottom: 8 }}>Or pick any date</span>
                <input
                  type="date"
                  className="lg-field"
                  defaultValue={view.day ?? ""}
                  max={view.today}
                  onChange={(e) => {
                    // While it is typed it passes through years like 0002, and
                    // through other days, so it waits until that is done.
                    const picked = e.target.value;
                    clearTimeout(picking.current);
                    if (!isDay(picked) || picked < FIRST_DAY || picked > view.today) return;
                    picking.current = setTimeout(() => {
                      setMenuOpen(null);
                      router.push(href(picked, view.tab));
                    }, 700);
                  }}
                  style={{ width: "100%" }}
                />
              </label>
            </div>
          )}
        </div>

        {view.bars.map((b) => (
          <div key={b.label} style={{ width: 200, marginLeft: 10 }}>
            <div className="flex items-center justify-between" style={{ fontSize: 13, lineHeight: "18px" }}>
              <span style={{ color: "var(--text-3)" }}>{b.label}</span>
              <span className="tnum" style={{ color: "var(--text)" }}>
                {b.goal === null ? b.count : `${b.count} of ${b.goal}`}
              </span>
            </div>
            {b.goal !== null && (
              <div role="progressbar" aria-label={b.label} aria-valuemin={0} aria-valuemax={b.goal} aria-valuenow={Math.min(b.count, b.goal)} style={{ height: 3, marginTop: 7, background: "var(--tint-3)" }}>
                <div style={{ height: "100%", width: `${Math.min(100, (b.count / b.goal) * 100)}%`, background: "var(--accent)" }} />
              </div>
            )}
          </div>
        ))}
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", minWidth: channel.boxes ? 1200 : 1100, borderCollapse: "collapse", tableLayout: "fixed", background: "var(--surface)", fontSize: 14, lineHeight: "20px" }}>
          <colgroup>
            {widthsOf(view.channel).map((w, i) => (
              <col key={i} style={w ? { width: w } : undefined} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th style={cell} aria-label="Row" />
              {columns.map((c) => (
                <th key={c} scope="col" title={c === "LinkedIn" || c === "Email sent" ? c : undefined} style={{ ...cell, fontSize: 13, fontWeight: 500, color: "var(--text-2)", ...(c === "LinkedIn" || c === "Email sent" ? { padding: 0 } : {}) }}>
                  {c === "LinkedIn" ? (
                    <Linkedin aria-label={c} size={15} strokeWidth={1.7} style={{ margin: "0 auto" }} />
                  ) : c === "Email sent" ? (
                    <MailIcon aria-label={c} size={15} strokeWidth={1.7} style={{ margin: "0 auto" }} />
                  ) : (
                    c
                  )}
                </th>
              ))}
              <th style={cell} aria-label="Remove" />
            </tr>
          </thead>
          <tbody>
            {listed.length === 0 && (
              <tr>
                <td style={cell} />
                <td colSpan={span} style={{ ...cell, height: ROW * 3, color: "var(--text-3)" }}>
                  {!view.any ? (
                    <>
                      {EMPTY[view.channel][0]}{" "}
                      <Link className="lg-dashed-link" href={back}>
                        {EMPTY[view.channel][1]}
                      </Link>
                    </>
                  ) : channel.boxes && view.day === view.today && view.tab === "all" && last ? (
                    <>
                      Nothing to do here today. Your last list is from{" "}
                      <Link className="lg-dashed-link" href={href(last.day, "all")}>
                        {last.label}
                      </Link>
                      .
                    </>
                  ) : view.day === view.today && view.tab === "all" ? (
                    "Nothing generated today. Change the date at the top to see earlier ones."
                  ) : (
                    view.day ? "Nothing here for this day and stage." : "Nothing at this stage."
                  )}
                </td>
              </tr>
            )}
            {GROUPS.map((g) => {
              const rows = listed.filter((r) => groupIn(r.home ?? r.group) === g.id);
              if (!rows.length) return null;
              return [
                <tr key={g.id}>
                  <td style={cell} />
                  <th colSpan={span} scope="colgroup" style={{ ...cell, fontWeight: 500, color: GROUP_INK[g.id], background: "var(--tint-1)" }}>
                    {groupLabel(channel, g)}
                    <span className="tnum" style={{ marginLeft: 10, fontWeight: 500, color: "var(--text-3)" }}>
                      {rows.filter((r) => groupIn(r.group) === g.id).length}
                    </span>
                  </th>
                </tr>,
                ...rows.flatMap((r) => {
                  number++;
                  const on = editing === r.id;
                  const kept = r.kept;
                  const wait = busy || saving.includes(r.id);
                  const dim = !r.open;
                  const quiet = dim ? "var(--text-4)" : "var(--text-3)";
                  // The row under the pointer lights up, so it is clear which
                  // lead the cells on the right belong to.
                  const line = (
                    <tr key={r.id} className="row-hover">
                      <td className="tnum" style={{ ...cell, padding: 0, textAlign: "center", fontSize: 12, color: "var(--text-4)" }}>
                        {number}
                      </td>
                      {kept ? (
                        <CompanyCell row={r} style={{ ...cell, color: dim ? "var(--text-4)" : "var(--text)" }} />
                      ) : (
                        <td style={{ ...cell, color: dim ? "var(--text-4)" : "var(--text)" }}>{r.cells[0]}</td>
                      )}
                      <td title={kept && !kept.find ? r.cells[1] : undefined} style={{ ...cell, color: dim ? "var(--text-4)" : "var(--text)" }}>
                        {/* No owner found is never a dead end: he can look for them himself. */}
                        {kept?.find ? (
                          <a href={kept.find} target="_blank" rel="noopener noreferrer" title="No owner was found. Opens LinkedIn so you can look for them" className="lg-dashed-link" style={{ textDecorationColor: "currentColor" }}>
                            Find on LinkedIn
                          </a>
                        ) : (
                          r.cells[1]
                        )}
                      </td>
                      {kept ? (
                        <>
                          <MailCell mail={kept.mail} dim={dim} onCopy={() => copyText(kept.mail.email, kept.mail.as === "guess" ? "Guessed address copied" : "Address copied")} style={cell} />
                          <StageCell
                            row={r}
                            kept={kept}
                            saving={wait}
                            onStep={(via, step, tick) => act(r, { box: via, step, on: tick, ...sentTo(via, tick, r) }, tick ? undefined : `${r.cells[0]}: ${stepsOf(via, kept)[step].says} unticked`)}
                            onStage={(stage, pick) => act(r, { stage, on: pick }, pick ? `${r.cells[0]}: ${stageOf(channel, stage).label}` : `${r.cells[0]}: no longer ${stageOf(channel, stage).label}`)}
                            style={cell}
                          />
                          {BOXES.map((via) => (
                            <BoxCell
                              key={via}
                              via={via}
                              row={r}
                              kept={kept}
                              busy={wait}
                              onDo={(anchor) => {
                                const box = kept.boxes[via];
                                if (box?.does && typeof box.next === "number") doStep(r, via, box.does, box.next, anchor);
                              }}
                              onClick={(tick) => act(r, { box: via, on: tick, ...sentTo(via, tick, r) }, tick ? `${r.cells[0]}: ${kept.owes ? `marked as answered ${via === "email" ? "by email" : "on LinkedIn"}` : "ticked as sent"}` : `${r.cells[0]}: ${kept.boxes[via]?.offs} unticked`)}
                              style={cell}
                            />
                          ))}
                        </>
                      ) : (
                        <>
                          <td style={{ ...cell, color: quiet }}>{r.cells[2]}</td>
                          <td className="tnum" style={{ ...cell, color: quiet }}>
                            {r.generated}
                          </td>
                          <td style={{ ...cell, padding: 0, position: "relative" }}>
                            <select
                              aria-label={`Stage for ${r.cells[0]}`}
                              value={r.stage}
                              disabled={busy}
                              onChange={(e) => post({ leadId: r.id, stage: e.target.value })}
                              style={{
                                appearance: "none",
                                display: "block",
                                width: "100%",
                                height: ROW - 1,
                                padding: "0 30px 0 12px",
                                font: "inherit",
                                color: dim ? "var(--text-4)" : "var(--text)",
                                background: "transparent",
                                border: "1px solid transparent",
                                borderRadius: 0,
                                cursor: "pointer",
                              }}
                            >
                              {channel.stages.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                            <ChevronDown aria-hidden size={14} strokeWidth={2.4} style={{ position: "absolute", right: 10, top: 11, pointerEvents: "none", color: dim ? "var(--text-4)" : "var(--text)" }} />
                          </td>
                        </>
                      )}
                      <td title={kept ? r.touch : undefined} style={{ ...cell, color: quiet }}>
                        {r.touch}
                      </td>
                      {on && !kept ? (
                        <td style={{ ...cell, padding: 0 }}>
                          <input
                            autoFocus
                            aria-label={`What happened with ${r.cells[0]}`}
                            value={draft}
                            maxLength={MAX_NOTE}
                            placeholder="Write what happened"
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") write(r, draft);
                            }}
                            style={{ display: "block", width: "100%", height: ROW - 1, padding: "0 10px", font: "inherit", color: "var(--text)", background: "var(--bg)", border: "2px solid var(--line-bright)", borderRadius: 0 }}
                          />
                        </td>
                      ) : (
                        <td style={{ ...cell, padding: 0 }}>
                          <button
                            type="button"
                            className="row-hover"
                            onClick={() => open(r)}
                            title={r.note || undefined}
                            style={{
                              display: "block",
                              width: "100%",
                              height: ROW - 1,
                              padding: "0 12px",
                              font: "inherit",
                              textAlign: "left",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              color: !r.note ? "var(--text-4)" : kept && r.open ? "var(--text-2)" : NOTE_INK[r.group],
                              border: 0,
                              cursor: "text",
                            }}
                          >
                            {r.note || (kept ? "Add a note" : "Write what happened")}
                          </button>
                        </td>
                      )}
                      {kept ? (
                        <StepCell row={r} kept={kept} today={view.today} busy={wait} onDo={(anchor) => kept.does && kept.via && doStep(r, kept.via, kept.does, kept.boxes[kept.via]?.ticked ?? 0, anchor)} onCopy={() => copy(r)} onDate={(date) => act(r, { date }, `${r.cells[0]}: ${dayLabel(date)}`)} style={{ ...cell, color: quiet }} />
                      ) : (
                        <td style={{ ...cell, color: quiet }}>
                          {r.action.href ? (
                            <a href={r.action.href} target="_blank" rel="noopener noreferrer" onClick={() => copy(r)} className="lg-dashed-link" style={{ textDecorationColor: "currentColor" }}>
                              {r.stepLabel}
                            </a>
                          ) : r.action.copy ? (
                            <button type="button" onClick={() => copy(r)} className="lg-dashed-link" style={{ padding: 0, font: "inherit", fontWeight: 500, background: "transparent", border: 0, cursor: "pointer", textDecorationColor: "currentColor" }}>
                              {r.stepLabel}
                            </button>
                          ) : (
                            r.stepLabel
                          )}
                        </td>
                      )}
                      <td style={{ ...cell, padding: 0 }}>
                        <button type="button" className="row-remove" aria-label={`Remove ${r.cells[0]}`} title="Remove from the pipeline" onClick={() => void remove(r)}>
                          <X size={15} strokeWidth={1.8} />
                        </button>
                      </td>
                    </tr>
                  );
                  if (!on) return [line];
                  const reading = draft.trim() ? readNote(channel, draft, r.state, view.today) : { kind: "note" as const, ...r.state };
                  return [
                    line,
                    <tr key={`${r.id}-write`} ref={box} style={{ scrollMarginBottom: 48 }}>
                      <td style={cell} />
                      <td colSpan={span} style={{ ...cell, height: 52, overflow: "visible" }}>
                        <div className="flex items-center" style={{ gap: 8 }}>
                          {channel.quickPicks.map((p) => (
                            <button key={p} type="button" className="lg-btn lg-btn-chip" disabled={busy} onClick={() => write(r, p)} style={{ height: 30 }}>
                              {p}
                            </button>
                          ))}
                          {kept ? (
                            // The column is narrow here, so a note is written across the sheet.
                            <input
                              autoFocus
                              className="lg-field"
                              aria-label={`Note on ${r.cells[0]}`}
                              value={draft}
                              maxLength={MAX_NOTE}
                              placeholder={`Note on ${r.cells[0]}, only for you`}
                              onChange={(e) => setDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") write(r, draft);
                              }}
                              style={{ flex: 1, height: 32, font: "inherit" }}
                            />
                          ) : (
                            <>
                              <span style={{ flex: 1 }} />
                              <span aria-live="polite" style={{ fontSize: 13, color: "var(--text-2)" }}>
                                {readingLine(channel, reading, view.today)}
                              </span>
                            </>
                          )}
                          <button type="button" className="lg-btn lg-btn-primary" disabled={wait || (kept ? draft.trim() === r.note : !draft.trim())} onClick={() => write(r, draft)} style={{ height: 30, marginLeft: 8, padding: "0 14px" }}>
                            Save
                          </button>
                          <button type="button" className="lg-btn lg-btn-ghost" aria-label="Close without saving" title="Close" onClick={drop} style={{ flex: "none", width: 30, height: 30, padding: 0 }}>
                            <X size={16} strokeWidth={1.8} />
                          </button>
                        </div>
                      </td>
                    </tr>,
                  ];
                }),
              ];
            })}
          </tbody>
        </table>
      </div>

      {listed.length < total && (
        <div style={{ padding: "12px 20px", background: "var(--surface)", borderBottom: "1px solid var(--line)" }}>
          <button type="button" className="lg-btn lg-btn-secondary" disabled={busy} onClick={more}>
            Show {Math.min(PAGE_SIZE, total - listed.length)} more
          </button>
        </div>
      )}

      <nav aria-label="Stages" className="flex items-center" style={{ position: "sticky", bottom: 0, zIndex: 10, height: 40, paddingLeft: 44, overflowX: "auto", scrollbarWidth: "none", background: "var(--bg)", borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
        {view.counts.map((c) => {
          const current = c.id === view.tab;
          return (
            <Link
              key={c.id}
              href={href(view.day, c.id)}
              aria-current={current ? "page" : undefined}
              className="flex items-center"
              style={{
                flex: "none",
                height: "100%",
                gap: 8,
                padding: "0 16px",
                fontSize: 14,
                whiteSpace: "nowrap",
                textDecoration: "none",
                color: current ? "var(--text)" : "var(--text-3)",
                background: current ? "var(--surface)" : "transparent",
                borderLeft: "1px solid var(--line)",
                boxShadow: current ? "inset 0 -2px 0 var(--accent)" : undefined,
              }}
            >
              {c.label}
              <span className="tnum" style={{ color: "var(--text-3)" }}>
                {c.count}
              </span>
            </Link>
          );
        })}
        <span style={{ alignSelf: "stretch", borderLeft: "1px solid var(--line)" }} />
        <span style={{ flex: 1 }} />
        <span className="tnum" style={{ flex: "none", padding: "0 20px", fontSize: 13, color: "var(--text-3)" }}>
          Showing {listed.length} of {total}
        </span>
      </nav>
      {asking && view.writing && (
        <InboxMenu key={asking.row.id} company={asking.row.cells[0]} anchor={asking.anchor} inboxes={view.writing.inboxes.map((x) => ({ ...x, sent: x.sent + going.filter((from) => from === x.address).length }))} onPick={sendFrom} onClose={() => setAsking(null)} />
      )}
    </div>
  );
}
