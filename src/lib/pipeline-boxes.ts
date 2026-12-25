// How Broker keeps track: two small boxes beside the stage, LinkedIn and
// email, ticked by hand (owner ruling, 2026-12-24). A note there is only a
// note. It is never read, and it changes nothing.
//
// Where a company stands is worked out from its history, oldest first, every
// time: the ticks, the stages picked by hand and the follow-up days set. So
// unticking a box is only setting that tick aside and working it out again.
//
// PURE, like pipeline.ts: no database and no network. scripts/verify-pipeline.ts
// proves it offline.

import { FOLLOW_UP, NONE, REPLY, dayOf, followUp, isDay, newState, readNote, stageOf, stageRank, type Channel, type LeadState, type Via } from "@/lib/pipeline";

export const BOXES: readonly Via[] = ["linkedin", "email"];
export const NOT_INTERESTED = "dead";

/** One saved event, as far as this file cares. */
export interface PastAction {
  id: string;
  kind: string;
  /** The day, for a "date". What was written, for a note. */
  text: string;
  newStage: string;
  via: string | null;
  createdAt: Date;
}

/** Where a company stands. `sent` is my messages since they last wrote, on
 *  LinkedIn and email together. */
export interface Worked extends LeadState {
  done: Record<Via, boolean>;
  /** When each was first used. For today's goals. */
  first: Record<Via, Date | null>;
  /** The last thing that happened with them. A note or a new date isn't one. */
  touchedAt: Date | null;
}

export function startFrom(channel: Channel, start: LeadState | null | undefined): Worked {
  const s = start ?? newState(channel);
  return { ...s, done: { linkedin: false, email: s.via === "email" }, first: { linkedin: null, email: null }, touchedAt: null };
}

/** A stage picked from the menu. */
function picked(channel: Channel, s: Worked, stageId: string, at: Date): Worked {
  const stage = stageOf(channel, stageId);
  const moved: Worked = { ...s, stage: stage.id, next: stage.next, dueOn: null, touchedAt: at };
  switch (stage.id) {
    case "new":
      // Back to the start: nothing has been sent.
      return startFrom(channel, null);
    case "request":
      return { ...moved, done: { ...s.done, linkedin: true }, first: { ...s.first, linkedin: s.first.linkedin ?? at } };
    case "messaged":
      return { ...moved, sent: 1, ...followUp(channel, 1, dayOf(at)) };
    case "replied":
      return { ...moved, sent: 0 };
    default:
      return moved;
  }
}

function after(channel: Channel, s: Worked, e: PastAction): Worked {
  const at = e.createdAt;
  const rank = stageRank(channel, s.stage);
  const before = (stage: string): boolean => rank < stageRank(channel, stage);
  switch (e.kind) {
    case "memo":
    case "note":
      return s;
    case "date":
      // "Try me after Feb 1". A reply that is owed, or nothing left to do,
      // becomes a follow-up on that day. Any other step just gets the day.
      return isDay(e.text) ? { ...s, next: s.next === REPLY || s.next === NONE ? FOLLOW_UP : s.next, dueOn: e.text } : s;
    case "stage":
      return picked(channel, s, e.newStage, at);
    case "request":
      return {
        ...s,
        touchedAt: at,
        done: { ...s.done, linkedin: true },
        first: { ...s.first, linkedin: s.first.linkedin ?? at },
        ...(before("request") ? { stage: "request", next: "check", dueOn: null } : {}),
      };
    case "message": {
      const via: Via = e.via === "email" ? "email" : "linkedin";
      const told: Worked = { ...s, touchedAt: at, via, done: { ...s.done, [via]: true }, first: via === "email" ? { ...s.first, email: s.first.email ?? at } : s.first };
      // Past Replied (a call booked, applied, closed, not interested), a
      // message moves nothing. It only answers a follow-up day set by hand.
      if (rank > stageRank(channel, "replied")) return s.next === FOLLOW_UP ? { ...told, next: stageOf(channel, s.stage).next, dueOn: null } : told;
      const sent = s.sent + 1;
      return { ...told, sent, stage: before("messaged") ? "messaged" : s.stage, ...followUp(channel, sent, dayOf(at)) };
    }
    default: {
      // Written before the boxes existed, when notes were still read.
      const r = readNote(channel, e.text, s, dayOf(at));
      return { ...s, touchedAt: at, stage: r.kind === "dead" ? NOT_INTERESTED : r.stage, next: r.next, dueOn: r.dueOn, via: r.via, sent: r.kind === "reply" || r.kind === "later" ? 0 : s.sent };
    }
  }
}

/** Where a company stands now. `events` are oldest first. */
export const replay = (channel: Channel, start: LeadState | null | undefined, events: readonly PastAction[]): Worked =>
  events.reduce((s, e) => after(channel, s, e), startFrom(channel, start));

/** The boxes something is waiting on. A first LinkedIn message once they've
 *  accepted; an answer, on whichever they were reached; or a follow-up that is
 *  due, on the one used last. */
export function owedOn(s: Worked, today: string): Via[] {
  if (s.next === "message") return ["linkedin"];
  if (s.next === REPLY) {
    const used = BOXES.filter((b) => s.done[b]);
    return used.length ? used : ["linkedin"];
  }
  if (s.next === FOLLOW_UP && (!s.dueOn || s.dueOn <= today)) return [s.via ?? (s.done.email && !s.done.linkedin ? "email" : "linkedin")];
  return [];
}

export interface Box {
  done: boolean;
  due: boolean;
}
export type Boxes = { linkedin: Box; email: Box | null };

/** What the two boxes show. No email box without an address to send to. */
export function boxesOf(s: Worked, today: string, hasAddress: boolean): Boxes {
  const owed = owedOn(s, today);
  const box = (b: Via): Box => ({ done: s.done[b], due: owed.includes(b) });
  return { linkedin: box("linkedin"), email: hasAddress || s.done.email ? box("email") : null };
}

/** What clicking a box means where the company stands. The first LinkedIn tick
 *  is the connection request; a box that is waiting on something is one more
 *  message; one that is only done is unticked. */
export function clickMeans(s: Worked, box: Via, today: string): "request" | "message" | "untick" {
  if (owedOn(s, today).includes(box)) return "message";
  if (s.done[box]) return "untick";
  return box === "linkedin" && s.next !== REPLY ? "request" : "message";
}

const ticks = (e: PastAction, box: Via): boolean =>
  e.kind === "message" ? (e.via === "email" ? "email" : "linkedin") === box : box === "linkedin" && (e.kind === "request" || (e.kind === "stage" && e.newStage === "request"));

/** The ticks to set aside so the box is no longer simply done: the last one,
 *  and earlier ones only while nothing has changed on it. */
export function unticked(channel: Channel, start: LeadState | null | undefined, events: readonly PastAction[], box: Via, today: string): string[] {
  const aside: string[] = [];
  for (let i = events.length - 1; i >= 0; i--) {
    if (!ticks(events[i], box)) continue;
    aside.push(events[i].id);
    const s = replay(channel, start, events.filter((e) => !aside.includes(e.id)));
    if (!s.done[box] || owedOn(s, today).includes(box)) break;
  }
  return aside;
}

/** How many companies were first reached this way today. A box unticked again
 *  is not counted. */
export const firstsOn = (box: Via, all: readonly Worked[], today: string): number =>
  all.filter((s) => {
    const at = s.first[box];
    return at !== null && dayOf(at) === today;
  }).length;
