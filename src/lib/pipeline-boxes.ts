// How Broker keeps track. LinkedIn and email each have their own steps, ticked
// one by one: in the stage menu, or with the small box beside it. A reply stops
// both (owner rulings, 2026-12-24).
//
// Since 2027-01-01 (owner rulings):
// - LinkedIn has one follow-up, 7 days after the message. Broker is weekend
//   work, so that day, and the first message once they accept, is a weekend.
//   The follow-up on day 3 is gone. A company that had it ticked keeps it.
// - The two email follow-ups go out by themselves, from something outside this
//   app: on day 3, and on day 7 or 8. So the second one's day here is day 8.
//   They are shown with their day and are never his
//   to do. Once the day has passed they are ticked here, unless they replied or
//   are past that. After a reply nothing goes out by itself: following up on an
//   answer of his is his, as it was.
// - Freight is email only.
//
// Where a company stands is worked out from its history, oldest first, every
// time. So unticking a step is only setting that tick aside and working it out
// again. A note is only a note: it is never read, and it changes nothing.
//
// PURE, like pipeline.ts: no database and no network. scripts/verify-pipeline.ts
// proves it offline.

import type { Does } from "@/lib/broker-messages";
import { BY_ITSELF, CHANNELS, FOLLOW_UP, NONE, REPLY, addDays, dayLabel, dayOf, daysBetween, isDay, stageOf, weekdayOf, type Via } from "@/lib/pipeline";

export const BOXES: readonly Via[] = ["linkedin", "email"];
export const BOX_NAME: Readonly<Record<Via, string>> = { linkedin: "LinkedIn", email: "Email" };

export interface Step {
  id: string;
  /** In the menu, under LinkedIn or Email. */
  label: string;
  /** On its own, in the last touch. */
  says: string;
  /** What the last touch says instead, when it is something they did. */
  theirs?: string;
  /** When it is for, in the menu. */
  when?: string;
  /** Gone. Only a company that has it ticked still shows it. */
  old?: true;
}

export const STEPS: Readonly<Record<Via, readonly Step[]>> = {
  linkedin: [
    { id: "request", label: "Request sent", says: "LinkedIn request" },
    { id: "connected", label: "Connected", says: "Connected", theirs: "They accepted" },
    { id: "message", label: "Message sent", says: "LinkedIn message" },
    { id: "follow1", label: "Follow-up 1", says: "LinkedIn follow-up 1", when: "day 3", old: true },
    { id: "follow2", label: "Follow-up", says: "LinkedIn follow-up", when: "day 7" },
  ],
  email: [
    { id: "message", label: "Email sent", says: "Email sent" },
    { id: "follow1", label: "Follow-up 1", says: "Email follow-up 1", when: "day 3" },
    { id: "follow2", label: "Follow-up 2", says: "Email follow-up 2", when: "day 7 or 8" },
  ],
};
/** Where the first message is among a channel's steps. */
const MESSAGE: Readonly<Record<Via, number>> = { linkedin: 2, email: 0 };
/** Days from a message to the next one. */
const GAP: Readonly<Record<Via, Readonly<Record<string, number>>>> = { linkedin: { message: 7, follow1: 4 }, email: { message: 3, follow1: 4 } };
/** From the first email that goes out by itself to the last day of the second. */
const LAST_BY_ITSELF = 5;

/** The stages picked by hand. The ones before them come from the steps. */
export const OUTCOMES: readonly string[] = ["replied", "booked", "applied", "closed", "dead"];

/** One company's steps, as the menu names them. Once they have written, my next
 *  message is an answer. */
export const stepsOf = (via: Via, s: Pick<Worked, "wrote" | "day3">): readonly Step[] =>
  STEPS[via]
    .filter((x) => !x.old || s.day3)
    .map((x, i) => {
      if (s.wrote && i === MESSAGE[via]) return { ...x, label: "Answer sent", says: `${BOX_NAME[via]} answer` };
      if (s.wrote && via === "email" && x.id === "follow2") return { ...x, when: "day 7" };
      return s.day3 && via === "linkedin" && x.id === "follow2" ? { ...x, label: "Follow-up 2", says: "LinkedIn follow-up 2" } : x;
    });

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
  /** The event that ticked it. Empty for an email that went out by itself. */
  id: string;
}

export interface Worked {
  /** The steps ticked, in order. Their reply unticks my messages here, so the
   *  count starts over. */
  ticks: Record<Via, Tick[]>;
  /** Reached this way at all, before their reply or after it. */
  used: Record<Via, boolean>;
  /** The day each next follow-up of mine is for. */
  due: Record<Via, string | null>;
  /** The day the next email goes out by itself. */
  auto: string | null;
  /** They have the old LinkedIn follow-up of day 3 ticked. */
  day3: boolean;
  /** One of OUTCOMES, or null while it is still only my side. */
  outcome: string | null;
  /** They have written at some point. */
  wrote: boolean;
  /** …and are waiting for my answer. */
  owes: boolean;
  /** A day set by hand for a step that has none of its own. */
  day: string | null;
  /** The channel that step is on. Null: the step of a stage, like a call. */
  dayFor: Via | null;
  /** One more message was logged here after the steps ran out. */
  more: Record<Via, boolean>;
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
  auto: null,
  day3: false,
  outcome: null,
  wrote: false,
  owes: false,
  day: null,
  dayFor: null,
  more: { linkedin: false, email: false },
  until: null,
  to: null,
  last: null,
  first: { linkedin: null, email: null },
  touch: null,
};

/** The Saturday after a weekday. A Saturday or a Sunday stays as it is. */
const toWeekend = (day: string): string => addDays(day, [0, 5, 4, 3, 2, 1, 0][weekdayOf(day)]);
/** The one follow-up of mine that isn't for a weekend: the first by email. */
const anyDay = (via: Via, sent: number): boolean => via === "email" && sent === MESSAGE.email + 1;

const channelOf = (via: string | null): Via => (via === "email" ? "email" : "linkedin");
/** Past Replied nothing is chased any more: a call booked, closed, and so on. */
const isOver = (s: Worked): boolean => s.outcome !== null && s.outcome !== "replied";
/** Until they reply, the email follow-ups aren't mine. */
const goesByItself = (s: Worked, via: Via): boolean => via === "email" && !s.wrote;
/** How many of a channel's steps are mine to tick. */
export const mineOf = (s: Worked, via: Via): number => (goesByItself(s, via) ? MESSAGE.email + 1 : stepsOf(via, s).length);
/** The channels a company is worked on. */
const channelsFor = (freight: boolean): readonly Via[] => (freight ? ["email"] : BOXES);

function ticked(before: Worked, via: Via, e: PastAction): Worked {
  const s = via === "linkedin" && e.kind === "follow1" ? { ...before, day3: true } : before;
  const steps = stepsOf(via, s);
  const step = steps.findIndex((x) => x.id === e.kind);
  const had = s.ticks[via];
  if (step < 0 || had.length > step) return before;
  const at = e.createdAt;
  const { says, theirs } = steps[step];
  const gap = e.kind === "follow1" && goesByItself(s, via) ? LAST_BY_ITSELF : GAP[via][e.kind];
  const on = gap && !isOver(s) ? addDays(dayOf(at), gap) : null;
  // A step can't have happened without the ones before it.
  const ticks = { ...s.ticks, [via]: [...had, ...Array.from({ length: step + 1 - had.length }, () => ({ at, id: e.id }))] };
  // One that went out by itself is only ticked: nothing I set or did changes.
  if (!e.id) return { ...s, ticks, auto: on, touch: s.touch && s.touch.at > at ? s.touch : { says, at } };
  const mine = step >= MESSAGE[via];
  const byItself = goesByItself(s, via);
  const then = on && !anyDay(via, step + 1) ? toWeekend(on) : on;
  // The day of a call stays, whatever is sent before or after it. So does a day
  // for LinkedIn when it is an email that was sent.
  const keeps = isOver(s) || (via === "email" && s.dayFor === "linkedin");
  const wait = then && step === MESSAGE[via] && s.until && s.until > then ? s.until : then;
  return {
    ...s,
    ticks,
    used: { ...s.used, [via]: true },
    due: mine ? { ...s.due, [via]: byItself ? null : wait } : s.due,
    auto: byItself ? on : s.auto,
    owes: s.owes && !mine,
    day: keeps ? s.day : null,
    dayFor: keeps ? s.dayFor : null,
    more: { ...s.more, [via]: false },
    to: via === "email" && e.text.includes("@") ? e.text : s.to,
    last: mine ? via : s.last,
    first: { ...s.first, [via]: s.first[via] ?? at },
    touch: { says: theirs ?? says, at },
  };
}

function after(s: Worked, e: PastAction): Worked {
  const via = channelOf(e.via);
  switch (e.kind) {
    case "note":
      return s;
    case "stage": {
      if (!OUTCOMES.includes(e.newStage)) return s;
      const moved: Worked = { ...s, outcome: e.newStage, owes: false, due: FRESH.due, auto: null, day: null, dayFor: null, more: FRESH.more, until: null, touch: { says: stageOf(CHANNELS.broker, e.newStage).label, at: e.createdAt } };
      if (e.newStage !== "replied") return moved;
      const mine = (b: Via): Tick[] => s.ticks[b].slice(0, MESSAGE[b]);
      return { ...moved, wrote: true, owes: true, day3: false, ticks: { linkedin: mine("linkedin"), email: mine("email") }, touch: { says: "They replied", at: e.createdAt } };
    }
    case "date": {
      if (!isDay(e.text)) return s;
      if (!e.via) return { ...s, day: e.text, dayFor: null };
      // With no message sent there yet, it is the day of that channel's next
      // step. Left until then, the other channel doesn't come up sooner.
      if (!s.outcome && s.ticks[via].length <= MESSAGE[via]) {
        const mine = s.due.linkedin;
        return { ...s, day: e.text, dayFor: via, due: via === "email" && mine && mine < e.text ? { ...s.due, linkedin: toWeekend(e.text) } : s.due };
      }
      // "Leave them until then": the other channel doesn't come up sooner.
      const other = via === "email" ? "linkedin" : "email";
      const theirs = s.due[other];
      const due = { ...s.due, [via]: e.text, [other]: theirs && theirs < e.text ? e.text : theirs };
      return { ...s, owes: false, day: null, dayFor: null, until: e.text, due };
    }
    case "again":
      return { ...s, owes: false, due: { ...s.due, [via]: null }, more: { ...s.more, [via]: true }, last: via, touch: { says: `${BOX_NAME[via]} follow-up`, at: e.createdAt } };
    default:
      return ticked(s, via, e);
  }
}

/** The emails that went out by themselves before this day. One he ticked by
 *  hand, from before they did, is that one and not this. */
function caughtUp(s: Worked, day: string, later: readonly PastAction[] = []): Worked {
  const next = STEPS.email[s.ticks.email.length];
  if (!s.auto || s.auto >= day || later.some((e) => e.via === "email" && e.kind === next.id)) return s;
  return caughtUp(ticked(s, "email", { id: "", kind: next.id, text: "", newStage: "", via: "email", createdAt: new Date(`${s.auto}T17:00:00Z`) }), day, later);
}

/** Where a company stands on a day. `events` are oldest first. Without a day it
 *  is how they stood after the last of them. */
export function replay(events: readonly PastAction[], today?: string): Worked {
  const s = events.reduce((was, e, i) => after(was.auto ? caughtUp(was, dayOf(e.createdAt), events.slice(i)) : was, e), FRESH);
  return today ? caughtUp(s, today) : s;
}

/** The stage: the one picked by hand, or how far the steps have got. */
export function stageNow(s: Worked): string {
  if (s.outcome) return s.outcome;
  const { linkedin, email } = s.ticks;
  if (email.length || linkedin.length > MESSAGE.linkedin) return "messaged";
  return ["new", "request", "connected"][linkedin.length];
}

/** Accepted on LinkedIn, and not written to there yet. */
const messageOwed = (s: Worked): boolean => !s.outcome && s.ticks.linkedin.length === MESSAGE.linkedin;

/** The day that first message is for: this weekend, or the day he set. A day he
 *  put the email off to only holds it back, and never makes it a weekday. */
function messageOn(s: Worked, today: string): string {
  const weekend = toWeekend(today);
  return !s.day || (s.dayFor === "email" && s.day < weekend) ? weekend : s.day;
}

/** The day a channel's next follow-up is for. One that wasn't sent on its
 *  weekend waits for the next one. A day set by hand is that day. */
function dueOf(s: Worked, via: Via, today: string): string | null {
  const day = s.due[via];
  return day === null || day >= today || day === s.until || anyDay(via, s.ticks[via].length) ? day : toWeekend(today);
}

export interface Next {
  next: string;
  dueOn: string | null;
  /** Where the next step happens. */
  via: Via | null;
}

/** The one next step to show: mine first, and an email that goes out by itself
 *  when there is nothing for me. `found` is whether there is a found address: a
 *  guess never becomes a step. */
export function nextOf(s: Worked, today: string, found: boolean, freight = false): Next {
  const step = (next: string, via: Via | null = s.last, dueOn = s.day): Next => ({ next, dueOn, via });
  if (s.owes) return step(REPLY, freight ? "email" : s.last, null);
  const [followUp] = channelsFor(freight)
    .filter((b) => s.due[b])
    .map((b) => step(FOLLOW_UP, b, dueOf(s, b, today)))
    .sort((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? ""));
  if (s.outcome) return followUp ?? (isOver(s) ? step(stageOf(CHANNELS.broker, s.outcome).next) : step(NONE));
  // An email he put off to a day. Without an address it is only a reminder.
  if (s.day && s.dayFor === "email" && !s.used.email && (found || freight)) return step(found ? "email" : FOLLOW_UP, "email");
  // They accepted: the first message is for this weekend, or the next. A
  // follow-up before then, or that same day, comes first.
  const message = !freight && messageOwed(s) ? step("message", "linkedin", messageOn(s, today)) : null;
  const first = message?.dueOn && !(followUp?.dueOn && (followUp.dueOn <= today || followUp.dueOn < message.dueOn)) ? message : followUp;
  // While that day is still ahead, an email never sent is something to do now.
  // Not when he said to leave them until then.
  const unsent = !s.used.email && found && !s.day && !s.until;
  if (first && !(unsent && first.dueOn && first.dueOn > today)) return first;
  // One of the two hasn't been tried, or both have run out.
  if (!freight && !s.used.linkedin) return step("connect", "linkedin");
  if (!s.used.email && found) return step("email", "email", s.dayFor === "linkedin" ? null : s.day);
  const looks = !freight && s.ticks.linkedin.length === 1;
  if (looks && s.day && s.dayFor === "linkedin") return step("check", "linkedin");
  if (s.auto) return step(BY_ITSELF, "email", s.auto);
  if (looks && !s.used.email) return step("check", "linkedin");
  return step(NONE);
}

/** The channel a day set by hand is for: where the step that is showing
 *  happens. A reply that is owed, or nothing left to do, becomes a follow-up,
 *  and beside an email that goes out by itself it is a reminder. Null: the step
 *  of a stage only gets the day. */
export function dayMoves({ next, via }: Pick<Next, "next" | "via">, freight = false): Via | null {
  if (["connect", "check", "message"].includes(next)) return "linkedin";
  if (next === "email") return "email";
  if (![FOLLOW_UP, REPLY, NONE, BY_ITSELF].includes(next)) return null;
  return freight ? "email" : (via ?? "linkedin");
}

/** "Follow-up 1", or null when it is a day set by hand outside the steps. */
export function followUpName(s: Worked, { next, via }: Pick<Next, "next" | "via">): string | null {
  if (!via || (next === FOLLOW_UP && goesByItself(s, via))) return null;
  const step = stepsOf(via, s)[s.ticks[via].length];
  return step?.when ? step.label : null;
}

/** What a click on one of my steps does, when there is a text written for it:
 *  only until they have replied or a stage was picked. */
function doesOf(s: Worked, via: Via, step: number, found: boolean): Does | null {
  if (s.outcome !== null) return null;
  const id = stepsOf(via, s)[step]?.id;
  if (via === "email") return id === "message" ? (found ? "email" : "guess") : null;
  return id === "request" ? "request" : id === "message" ? "message" : id === "follow2" ? "day7" : null;
}

/** What a click on the next step does. Null: it is only a link, or only words.
 *  So is a follow-up before its day: looking at the profile again must never
 *  use up the last message. */
export function nextDoes(s: Worked, { next, via, dueOn }: Next, found: boolean, today: string): Does | null {
  if (!via || !["connect", "email", "message", FOLLOW_UP].includes(next) || (next === FOLLOW_UP && dueOn && dueOn > today)) return null;
  const does = doesOf(s, via, s.ticks[via].length, found);
  return does === "guess" ? null : does;
}

/** The boxes something is waiting on: an answer, on whichever they were
 *  reached; a follow-up of mine that is due; or a first LinkedIn message once
 *  they've accepted. */
export function owedOn(s: Worked, today: string, freight = false): Via[] {
  const mine = channelsFor(freight);
  if (s.owes) {
    const used = mine.filter((b) => s.used[b]);
    return used.length ? used : [mine[0]];
  }
  const come = (day: string | null): boolean => day !== null && day <= today;
  const message = messageOwed(s) && come(messageOn(s, today));
  return mine.filter((b) => come(dueOf(s, b, today)) || (b === "linkedin" && message));
}

/** What clicking a box means: tick this step, log one more message when the
 *  steps have run out, or untick the last one. */
export function clickMeans(s: Worked, box: Via, today: string, freight = false): number | "again" | "untick" {
  const n = s.ticks[box].length;
  // Waiting on a message, now or this weekend, or in a conversation that hasn't
  // had mine here yet.
  if (owedOn(s, today, freight).includes(box) || (box === "linkedin" && messageOwed(s)) || (s.wrote && s.used[box] && n <= MESSAGE[box])) {
    const step = Math.max(n, MESSAGE[box]);
    return step < mineOf(s, box) ? step : "again";
  }
  return n ? "untick" : 0;
}

/** The last step that can be taken off, or -1. The ones before it are done: a
 *  click on "Request sent" must never lose that they connected, or a message.
 *  An email that went out by itself isn't mine to take off: it goes with the
 *  one I sent. */
export const lastOf = (s: Worked, box: Via): number => s.ticks[box].slice(0, mineOf(s, box)).reduce((last, t, i) => (t.id ? i : last), -1);

export interface Box {
  done: boolean;
  due: boolean;
  /** How many of its steps are ticked. */
  ticked: number;
  /** The step a click would tick. Null when it would untick the last one. */
  next: number | "again" | null;
  /** What that click does besides. */
  does: Does | null;
  /** How many of its steps are mine to tick. The rest go out by themselves. */
  mine: number;
  /** The one step that can be taken off, or -1. */
  last: number;
  /** What a click that unticks takes off, in words. */
  offs: string;
  /** The day of each step, for the emails that go out by themselves. */
  days: (string | null)[];
}

/** The day each email goes, or went, out by itself. */
function emailDays(s: Worked): (string | null)[] {
  const sent = s.ticks.email;
  if (!goesByItself(s, "email") || !sent.length) return [];
  const ahead = s.auto ? [s.auto, addDays(s.auto, LAST_BY_ITSELF)] : [];
  return [null, ...sent.slice(1).map((t) => dayOf(t.at)), ...ahead].slice(0, STEPS.email.length);
}

/** What the two boxes show. No email box without an address to send to, and no
 *  LinkedIn box for freight. */
export function boxesOf(s: Worked, today: string, hasAddress: boolean, found = hasAddress, freight = false): { linkedin: Box | null; email: Box | null } {
  const box = (b: Via): Box => {
    const means = clickMeans(s, b, today, freight);
    return {
      done: s.used[b],
      due: owedOn(s, today, freight).includes(b),
      ticked: s.ticks[b].length,
      next: means === "untick" ? null : means,
      does: typeof means === "number" && (b === "linkedin" || hasAddress) ? doesOf(s, b, means, found) : null,
      mine: mineOf(s, b),
      last: lastOf(s, b),
      offs: s.more[b] ? `${BOX_NAME[b]} follow-up` : (stepsOf(b, s)[lastOf(s, b)]?.says ?? ""),
      days: b === "email" ? emailDays(s) : [],
    };
  };
  // Without an address, freight still needs somewhere to tick an answer.
  const email = hasAddress || s.used.email || (freight && (s.wrote || s.due.email !== null));
  return { linkedin: freight ? null : box("linkedin"), email: email ? box("email") : null };
}

/** The one more message a click on the box logged, when that was the last thing
 *  done there. Unticking the box takes only that off, never a step. */
export const oneMore = (events: readonly PastAction[], box: Via): string[] => events.filter((e) => e.kind === "again" && e.via === box).slice(-1).map((e) => e.id);

/** The events to set aside so that this step, and the ones after it, are no
 *  longer ticked. A follow-up day set by hand since then goes with them, but
 *  not one set after a stage was picked: that day is for the stage. */
export function unticked(events: readonly PastAction[], box: Via, step: number): string[] {
  const order = (kind: string | undefined): number => STEPS[box].findIndex((x) => x.id === kind);
  const stepIn = (e: PastAction): number => (channelOf(e.via) === box ? order(e.kind) : -1);
  const s = replay(events);
  const from = order(stepsOf(box, s)[step]?.id);
  const now = s.ticks[box].slice(step).map((t) => t.id);
  // A message is only looked for since they last wrote. A request or an accept
  // is from before that, and takes every message on it along.
  const first = from < 0 ? -1 : events.findIndex((e) => (step < MESSAGE[box] ? stepIn(e) >= from : now.includes(e.id)));
  if (first < 0) return [];
  const since = events.slice(first);
  const staged = since.findIndex((e) => e.kind === "stage");
  return since
    .filter((e, i) => stepIn(e) >= from || (e.kind === "again" && e.via === box) || (e.kind === "date" && (e.via === null || e.via === box) && (staged < 0 || i < staged)))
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
