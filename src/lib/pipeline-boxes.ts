// How Broker keeps track. LinkedIn and email each have their own steps, ticked
// one by one: in the stage menu, or with the small box beside it. Each has a
// first message and two follow-ups, on its own days. A reply stops both
// (owner rulings, 2026-12-24).
//
// Where a company stands is worked out from its history, oldest first, every
// time. So unticking a step is only setting that tick aside and working it out
// again. A note is only a note: it is never read, and it changes nothing.
//
// PURE, like pipeline.ts: no database and no network. scripts/verify-pipeline.ts
// proves it offline.

import { CHANNELS, FOLLOW_UP, NONE, REPLY, addDays, dayLabel, dayOf, daysBetween, isDay, stageOf, type Via } from "@/lib/pipeline";

export const BOXES: readonly Via[] = ["linkedin", "email"];
export const BOX_NAME: Readonly<Record<Via, string>> = { linkedin: "LinkedIn", email: "Email" };

export interface Step {
  id: string;
  /** In the menu, under LinkedIn or Email. */
  label: string;
  /** On its own, in the last touch. */
  says: string;
  /** Days after the first message. */
  day?: number;
}

export const STEPS: Readonly<Record<Via, readonly Step[]>> = {
  linkedin: [
    { id: "request", label: "Request sent", says: "LinkedIn request" },
    { id: "connected", label: "Connected", says: "Connected" },
    { id: "message", label: "Message sent", says: "LinkedIn message" },
    { id: "follow1", label: "Follow-up 1", says: "LinkedIn follow-up 1", day: 3 },
    { id: "follow2", label: "Follow-up 2", says: "LinkedIn follow-up 2", day: 7 },
  ],
  email: [
    { id: "message", label: "Email sent", says: "Email sent" },
    { id: "follow1", label: "Follow-up 1", says: "Email follow-up 1", day: 3 },
    { id: "follow2", label: "Follow-up 2", says: "Email follow-up 2", day: 7 },
  ],
};
/** Where the first message is among a channel's steps. */
const MESSAGE: Readonly<Record<Via, number>> = { linkedin: 2, email: 0 };

/** The stages picked by hand. The ones before them come from the steps. */
export const OUTCOMES: readonly string[] = ["replied", "booked", "applied", "closed", "dead"];

/** The steps as the menu names them. Once they have written, my next message
 *  is an answer. */
export const stepsOf = (via: Via, wrote: boolean): readonly Step[] => (wrote ? STEPS[via].map((s, i) => (i === MESSAGE[via] ? { ...s, label: "Answer sent", says: `${BOX_NAME[via]} answer` } : s)) : STEPS[via]);

/** One saved event, as far as this file cares. `kind` is a step's id, "again"
 *  (one more message once the steps have run out), "stage", "date" or "note". */
export interface PastAction {
  id: string;
  kind: string;
  /** The day, for a "date". The address, for an email that was sent. */
  text: string;
  newStage: string;
  /** Which channel: for a step, and for a "date" that moves its follow-up. */
  via: string | null;
  createdAt: Date;
}

interface Tick {
  at: Date;
  /** The event that ticked it. */
  id: string;
}

export interface Worked {
  /** The steps ticked, in order. Their reply unticks my messages here, so the
   *  count starts over. */
  ticks: Record<Via, Tick[]>;
  /** Reached this way at all, before their reply or after it. */
  used: Record<Via, boolean>;
  /** The day each next follow-up is for. */
  due: Record<Via, string | null>;
  /** One of OUTCOMES, or null while it is still only my side. */
  outcome: string | null;
  /** They have written at some point. */
  wrote: boolean;
  /** …and are waiting for my answer. */
  owes: boolean;
  /** A day set by hand for a step that has none of its own. */
  day: string | null;
  /** "Leave them until then": the last day set by hand for a follow-up. An
   *  answer sent after it doesn't bring them back sooner. */
  until: string | null;
  /** The address I emailed. */
  to: string | null;
  /** How I last wrote to them. */
  last: Via | null;
  /** When each was first used. For today's goals. */
  first: Record<Via, Date | null>;
  /** The last thing that happened with them. A note or a new day isn't one. */
  touch: { says: string; at: Date } | null;
}

export const FRESH: Worked = {
  ticks: { linkedin: [], email: [] },
  used: { linkedin: false, email: false },
  due: { linkedin: null, email: null },
  outcome: null,
  wrote: false,
  owes: false,
  day: null,
  until: null,
  to: null,
  last: null,
  first: { linkedin: null, email: null },
  touch: null,
};

const channelOf = (via: string | null): Via => (via === "email" ? "email" : "linkedin");
/** Past Replied nothing is chased any more: a call booked, closed, and so on. */
const isOver = (s: Worked): boolean => s.outcome !== null && s.outcome !== "replied";

function ticked(s: Worked, via: Via, step: number, e: PastAction): Worked {
  const had = s.ticks[via];
  if (had.length > step) return s;
  const at = e.createdAt;
  const mine = step >= MESSAGE[via];
  // 3 days after the first message, 4 after the first follow-up, then stop.
  const gap = [3, 4][step - MESSAGE[via]];
  const then = gap && !isOver(s) ? addDays(dayOf(at), gap) : null;
  const wait = then && step === MESSAGE[via] && s.until && s.until > then ? s.until : then;
  return {
    ...s,
    // A step can't have happened without the ones before it.
    ticks: { ...s.ticks, [via]: [...had, ...Array.from({ length: step + 1 - had.length }, () => ({ at, id: e.id }))] },
    used: { ...s.used, [via]: true },
    due: mine ? { ...s.due, [via]: wait } : s.due,
    owes: s.owes && !mine,
    // The day of a call stays, whatever is sent before or after it.
    day: isOver(s) ? s.day : null,
    to: via === "email" && e.text.includes("@") ? e.text : s.to,
    last: mine ? via : s.last,
    first: { ...s.first, [via]: s.first[via] ?? at },
    touch: { says: stepsOf(via, s.wrote)[step].says, at },
  };
}

function after(s: Worked, e: PastAction): Worked {
  const via = channelOf(e.via);
  switch (e.kind) {
    case "note":
      return s;
    case "stage": {
      if (!OUTCOMES.includes(e.newStage)) return s;
      const moved: Worked = { ...s, outcome: e.newStage, owes: false, due: FRESH.due, day: null, until: null, touch: { says: stageOf(CHANNELS.broker, e.newStage).label, at: e.createdAt } };
      if (e.newStage !== "replied") return moved;
      const mine = (b: Via): Tick[] => s.ticks[b].slice(0, MESSAGE[b]);
      return { ...moved, wrote: true, owes: true, ticks: { linkedin: mine("linkedin"), email: mine("email") }, touch: { says: "They replied", at: e.createdAt } };
    }
    case "date": {
      if (!isDay(e.text)) return s;
      if (!e.via) return { ...s, day: e.text };
      // "Leave them until then": the other channel doesn't come up sooner.
      const other = via === "email" ? "linkedin" : "email";
      const theirs = s.due[other];
      const due = { ...s.due, [via]: e.text, [other]: theirs && theirs < e.text ? e.text : theirs };
      return { ...s, owes: false, day: null, until: e.text, due };
    }
    case "again":
      return { ...s, owes: false, due: { ...s.due, [via]: null }, last: via, touch: { says: `${BOX_NAME[via]} follow-up`, at: e.createdAt } };
    default: {
      const step = STEPS[via].findIndex((x) => x.id === e.kind);
      return step < 0 ? s : ticked(s, via, step, e);
    }
  }
}

/** Where a company stands now. `events` are oldest first. */
export const replay = (events: readonly PastAction[]): Worked => events.reduce(after, FRESH);

/** The stage: the one picked by hand, or how far the steps have got. */
export function stageNow(s: Worked): string {
  if (s.outcome) return s.outcome;
  const { linkedin, email } = s.ticks;
  if (email.length || linkedin.length > MESSAGE.linkedin) return "messaged";
  return ["new", "request", "connected"][linkedin.length];
}

/** Accepted on LinkedIn, and not written to there yet. */
const messageOwed = (s: Worked): boolean => !s.outcome && s.ticks.linkedin.length === MESSAGE.linkedin;

export interface Next {
  next: string;
  dueOn: string | null;
  /** Where the next step happens. */
  via: Via | null;
}

/** The one next step to show. `found` is whether there is a found address: a
 *  guess never becomes a step. */
export function nextOf(s: Worked, today: string, found: boolean): Next {
  const step = (next: string, via: Via | null = s.last, dueOn = s.day): Next => ({ next, dueOn, via });
  if (s.owes) return step(REPLY, s.last, null);
  const [soonest] = BOXES.filter((b) => s.due[b]).sort((a, b) => (s.due[a] ?? "").localeCompare(s.due[b] ?? ""));
  const followUp = soonest ? step(FOLLOW_UP, soonest, s.due[soonest]) : null;
  if (s.outcome) return followUp ?? (isOver(s) ? step(stageOf(CHANNELS.broker, s.outcome).next) : step(NONE));
  if (followUp?.dueOn && followUp.dueOn <= today) return followUp;
  // Waiting since the day they accepted, so it stays on today's sheet.
  if (messageOwed(s)) return step("message", "linkedin", s.day ?? dayOf(s.ticks.linkedin[1].at));
  if (followUp) return followUp;
  // One of the two hasn't been tried, or both have run out.
  if (!s.used.linkedin) return step("connect", "linkedin");
  if (!s.used.email && found) return step("email", "email");
  if (!s.used.email && s.ticks.linkedin.length === 1) return step("check", "linkedin");
  return step(NONE);
}

/** "Follow-up 1", or null when it is a day set by hand outside the two. */
export function followUpName(s: Worked, via: Via | null): string | null {
  const step = via ? STEPS[via][s.ticks[via].length] : undefined;
  return step?.day ? step.label : null;
}

/** The boxes something is waiting on: an answer, on whichever they were
 *  reached; a follow-up that is due; or a first LinkedIn message once they've
 *  accepted. */
export function owedOn(s: Worked, today: string): Via[] {
  if (s.owes) {
    const used = BOXES.filter((b) => s.used[b]);
    return used.length ? used : ["linkedin"];
  }
  const come = (day: string | null): boolean => day !== null && day <= today;
  const message = messageOwed(s) && (s.day === null || come(s.day));
  return BOXES.filter((b) => come(s.due[b]) || (b === "linkedin" && message));
}

/** What clicking a box means: tick this step, log one more message when the
 *  steps have run out, or untick the last one. */
export function clickMeans(s: Worked, box: Via, today: string): number | "again" | "untick" {
  const n = s.ticks[box].length;
  // Waiting on a message, or in a conversation that hasn't had mine here yet.
  if (owedOn(s, today).includes(box) || (s.wrote && s.used[box] && n <= MESSAGE[box])) {
    const step = Math.max(n, MESSAGE[box]);
    return step < STEPS[box].length ? step : "again";
  }
  return n ? "untick" : 0;
}

export interface Box {
  done: boolean;
  due: boolean;
  /** How many of its steps are ticked. */
  ticked: number;
  /** The step a click would tick. Null when it would untick the last one. */
  next: number | "again" | null;
}

/** What the two boxes show. No email box without an address to send to. */
export function boxesOf(s: Worked, today: string, hasAddress: boolean): { linkedin: Box; email: Box | null } {
  const box = (b: Via): Box => {
    const means = clickMeans(s, b, today);
    return { done: s.used[b], due: owedOn(s, today).includes(b), ticked: s.ticks[b].length, next: means === "untick" ? null : means };
  };
  return { linkedin: box("linkedin"), email: hasAddress || s.used.email ? box("email") : null };
}

/** Only the last step ticked can be taken off. The ones before it are done: a
 *  click on "Request sent" must never lose that they connected, or a message. */
export const isLast = (ticked: number, step: number): boolean => step === ticked - 1;

/** The events to set aside so that this step, and the ones after it, are no
 *  longer ticked. A follow-up day set by hand since then goes with them, but
 *  not one set after a stage was picked: that day is for the stage. */
export function unticked(events: readonly PastAction[], box: Via, step: number): string[] {
  const stepIn = (e: PastAction): number => (channelOf(e.via) === box ? STEPS[box].findIndex((x) => x.id === e.kind) : -1);
  const now = replay(events).ticks[box].slice(step).map((t) => t.id);
  // A message is only looked for since they last wrote. A request or an accept
  // is from before that, and takes every message on it along.
  const first = events.findIndex((e) => (step < MESSAGE[box] ? stepIn(e) >= step : now.includes(e.id)));
  if (first < 0) return [];
  const since = events.slice(first);
  const staged = since.findIndex((e) => e.kind === "stage");
  return since
    .filter((e, i) => stepIn(e) >= step || (e.kind === "again" && e.via === box) || (e.kind === "date" && (e.via === null || e.via === box) && (staged < 0 || i < staged)))
    .map((e) => e.id);
}

/** How many companies were first reached this way today. A box unticked again
 *  is not counted. */
export const firstsOn = (box: Via, all: readonly Worked[], today: string): number =>
  all.filter((s) => {
    const at = s.first[box];
    return at !== null && dayOf(at) === today;
  }).length;

/** "Email follow-up 1, 4d ago". How long they have been waiting for an answer
 *  is counted in hours on the first day. */
export function touchLine(s: Worked, now: Date): string {
  if (!s.touch) return "Not yet";
  const { says, at } = s.touch;
  const hours = Math.floor((now.getTime() - at.getTime()) / 3_600_000);
  const days = daysBetween(dayOf(at), dayOf(now));
  const ago = s.owes && hours < 24 ? (hours < 1 ? "just now" : `${hours}h ago`) : days <= 0 ? "today" : days < 60 ? `${days}d ago` : dayLabel(dayOf(at));
  return `${says}, ${ago}`;
}
