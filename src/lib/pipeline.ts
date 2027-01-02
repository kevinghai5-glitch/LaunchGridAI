// The pipeline: what happened with each lead, and what to do next.
//
// Three pipelines, LinkedIn, Instagram and Broker. They never mix: every entry
// and event carries its channel, and a channel only ever reads its own.
//
// PURE: the stages, the keyword rules that read a note, the follow-up dates,
// the three groups and their order. No database, no network and no AI call, so
// scripts/verify-pipeline.ts proves all of it offline. pipeline-io.ts is the
// part that touches the database.

import type { Inbox, Does, Messages, Recipient } from "@/lib/broker-messages";
import type { Box } from "@/lib/pipeline-boxes";

export const CHANNEL_IDS = ["linkedin", "instagram", "broker"] as const;
export type ChannelId = (typeof CHANNEL_IDS)[number];
export const isChannel = (c: unknown): c is ChannelId => CHANNEL_IDS.some((x) => x === c);

// ---------------------------------------------------------------------------
// Days. Every "today" is a calendar day in Toronto, written "2026-12-23".
// ---------------------------------------------------------------------------

export const ZONE = "America/Toronto";

const DAY_PARTS = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** The Toronto calendar day a moment falls on. 04:30 UTC is still yesterday. */
export function dayOf(at: Date): string {
  const parts = DAY_PARTS.formatToParts(at);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** The date filter as a pipeline page's address carries it: a real day is that
 *  day, and anything else, or nothing, is EVERY date (owner ruling, 2026-12-28;
 *  it was today before). The answer is what pipelineView takes. */
export const dayFromUrl = (raw: unknown): string | null => (isDay(raw) ? raw : null);

const utc = (day: string): Date => new Date(`${day}T00:00:00Z`);
const iso = (d: Date): string => d.toISOString().slice(0, 10);

export function addDays(day: string, n: number): string {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

/** 0 is Sunday, 6 is Saturday. */
export const weekdayOf = (day: string): number => utc(day).getUTCDay();

/** Saturday and Sunday move to the Monday after. */
export function offWeekend(day: string): string {
  const w = weekdayOf(day);
  return w === 6 ? addDays(day, 2) : w === 0 ? addDays(day, 1) : day;
}

export const daysBetween = (from: string, to: string): number => Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Dec 22" */
export const dayLabel = (day: string): string => `${MONTHS[utc(day).getUTCMonth()]} ${utc(day).getUTCDate()}`;

/** For the date filter: "Today, Dec 23", "Yesterday, Dec 22", "Mon, Dec 21". */
export function filterLabel(day: string, today: string): string {
  const name = day === today ? "Today" : day === addDays(today, -1) ? "Yesterday" : WEEKDAYS[weekdayOf(day)];
  return `${name}, ${dayLabel(day)}`;
}

/** How long since the last touch. Rows waiting on an answer count the hours;
 *  everything else is fine with the day. */
export function touchLabel(lastTouchAt: Date | null, now: Date, precise: boolean): string {
  if (!lastTouchAt) return "Not yet";
  const minutes = Math.floor((now.getTime() - lastTouchAt.getTime()) / 60_000);
  if (minutes < 2) return "Just now";
  if (precise && minutes < 60) return `${minutes} minutes ago`;
  if (precise && minutes < 24 * 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  }
  const days = daysBetween(dayOf(lastTouchAt), dayOf(now));
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
}

// ---------------------------------------------------------------------------
// The channels
// ---------------------------------------------------------------------------

export interface Stage {
  id: string;
  label: string;
  /** The next step this stage gets when it is picked by hand. */
  next: string;
}

/** A daily goal shown at the top: how many leads first got there today. */
export interface Bar {
  label: string;
  /** The same every day, or one for each weekday that has one (Sunday is 0). */
  goal: number | Readonly<Partial<Record<number, number>>>;
  /** Count leads that first reached this stage today… */
  stage?: string;
  /** …or whose box was first ticked today (pipeline-boxes.ts). */
  box?: Via;
}

/** The goal on a day. Null on a day without one: only the count is shown. */
export const goalOn = ({ goal }: Bar, day: string): number | null => (typeof goal === "number" ? goal : (goal[weekdayOf(day)] ?? null));

export type Via = "linkedin" | "email";

export interface Channel {
  id: ChannelId;
  name: string;
  /** In order. A note only ever moves a lead forward through these. */
  stages: readonly Stage[];
  /** What each next step is called here. */
  steps: Readonly<Record<string, string>>;
  /** The three columns that say who the lead is. */
  columns: readonly [string, string, string];
  quickPicks: readonly string[];
  bars: readonly Bar[];
  /** LinkedIn and Instagram are weekday work. Broker is weekend work. */
  weekendToMonday: boolean;
  /** The rules that read a note, in order. The first that fits wins. */
  rules: readonly Kind[];
  /** Kept with steps to tick, on LinkedIn and by email, and notes that are only
   *  notes (pipeline-boxes.ts). Without it, what is written moves the lead. */
  boxes?: true;
}

/** What the column of notes is called. */
export const noteColumn = (c: Channel): string => (c.boxes ? "Notes" : "What happened");

export const NONE = "none";
export const FOLLOW_UP = "follow_up";
export const REPLY = "reply";
/** Broker: an email follow-up that goes out by itself. It has a day, and is
 *  never his to do. */
export const BY_ITSELF = "by_itself";
/** Instagram's stage after DMed. Not "followed": that was the Follow stage, gone
 *  since 2026-12-29, and old rows and events still carry its name. */
export const FOLLOWED_UP = "followed_up";

const LINKEDIN: Channel = {
  id: "linkedin",
  name: "LinkedIn",
  stages: [
    { id: "new", label: "New", next: "connect" },
    { id: "request", label: "Request sent", next: "check" },
    { id: "connected", label: "Connected", next: "message" },
    { id: "messaged", label: "Messaged", next: FOLLOW_UP },
    { id: "replied", label: "Replied", next: REPLY },
    { id: "booked", label: "Demo booked", next: "prep" },
  ],
  steps: { connect: "Connect", check: "Check if accepted", message: "Message", follow_up: "Follow up", reply: "Reply", prep: "Prep the demo", none: "None" },
  columns: ["Owner", "Business", "City"],
  quickPicks: ["Sent a request", "They accepted", "Sent a message", "They replied", "Booked a demo", "Not interested"],
  bars: [{ label: "Connects today", goal: 12, stage: "request" }],
  weekendToMonday: true,
  rules: ["booked", "dead", "silent", "later", "answered", "reply", "message", "accepted", "request"],
};

const INSTAGRAM: Channel = {
  id: "instagram",
  name: "Instagram",
  stages: [
    { id: "new", label: "New", next: "dm" },
    { id: "messaged", label: "DMed", next: FOLLOW_UP },
    { id: FOLLOWED_UP, label: "Followed up", next: FOLLOW_UP },
    { id: "replied", label: "Replied", next: REPLY },
    { id: "booked", label: "Call booked", next: "prep" },
    { id: "signed", label: "Signed", next: "intro" },
  ],
  steps: { dm: "DM", follow_up: "Follow up", reply: "Reply", prep: "Prep the call", intro: "Ask for an intro", none: "None" },
  columns: ["Name", "Handle", "Type"],
  quickPicks: ["Sent a DM", "Followed up", "They replied", "Booked a call", "Signed", "Not interested"],
  bars: [{ label: "DMs today", goal: 10, stage: "messaged" }],
  weekendToMonday: true,
  rules: ["signed", "booked", "dead", "silent", "later", "answered", "reply", "message"],
};

const BROKER: Channel = {
  id: "broker",
  name: "Broker",
  stages: [
    { id: "new", label: "New", next: "connect" },
    { id: "request", label: "Request sent", next: "check" },
    { id: "connected", label: "Connected", next: "message" },
    { id: "messaged", label: "Messaged", next: FOLLOW_UP },
    { id: "replied", label: "Replied", next: REPLY },
    { id: "booked", label: "Call booked", next: "prep" },
    { id: "applied", label: "Applied", next: "deal" },
    { id: "closed", label: "Closed", next: NONE },
    { id: "dead", label: "Not interested", next: NONE },
  ],
  steps: {
    connect: "Connect",
    check: "Check if accepted",
    email: "Email",
    message: "Message",
    follow_up: "Follow up",
    by_itself: "Follow-up",
    reply: "Reply",
    prep: "Prep the call",
    deal: "Check on the deal",
    none: "None",
  },
  columns: ["Company", "Contact", "Email"],
  quickPicks: [],
  bars: [
    { label: "Connects today", goal: { 6: 30, 0: 10 }, box: "linkedin" },
    { label: "Emails today", goal: { 6: 40, 0: 40 }, box: "email" },
  ],
  weekendToMonday: false,
  boxes: true,
  rules: [],
};

export const CHANNELS: Readonly<Record<ChannelId, Channel>> = { linkedin: LINKEDIN, instagram: INSTAGRAM, broker: BROKER };

export const stageRank = (c: Channel, id: string): number => Math.max(0, c.stages.findIndex((s) => s.id === id));
export const stageOf = (c: Channel, id: string): Stage => c.stages[stageRank(c, id)];
export const isStage = (c: Channel, id: unknown): id is string => c.stages.some((s) => s.id === id);
const has = (c: Channel, id: string): boolean => c.stages.some((s) => s.id === id);

// ---------------------------------------------------------------------------
// Reading a note: plain keyword rules, the first that fits wins
// ---------------------------------------------------------------------------

export type Kind =
  | "signed" | "booked"
  | "dead" | "silent" | "later" | "answered" | "reply"
  | "message" | "accepted" | "request"
  /** Nothing fitted: the note is kept and nothing else changes. */
  | "note"
  /** The stage was picked by hand. */
  | "stage";

const DEAD = /\b(not|isn't|aren't|wasn't) (really |that )?interested\b|\bno thanks\b|\bno thank you\b|\bnot a fit\b|\bwrong person\b/;
const WORDS: Record<Exclude<Kind, "later" | "note" | "stage">, RegExp> = {
  signed: /\bsigned\b/,
  booked: /\bbooked\b|\bscheduled\b|\b(demo|call|meeting) (is )?set\b/,
  dead: DEAD,
  silent: /\bno (reply|answer|response)\b|\bnothing back\b|\b(didn't|did not|hasn't|has not|haven't|never) (reply|replied|answer|answered|respond|responded)\b|\bstill nothing\b/,
  answered: /\b(i|we) (just )?(replied|answered|responded)\b|\bsent (a|my|the) (reply|answer|response)\b|\b(replied|responded) to (him|her|them)\b/,
  reply: /\b(replied|asked|said|says|wants|interested|responded|answered|wrote back)\b|\?/,
  message: /\b(messaged|dmed|dm'd|emailed|e-mailed|followed up)\b|\bsent\b.{0,24}\b(message|dm|inmail|email|e-mail|follow-?up)\b/,
  accepted: /\b(accepted|connected)\b/,
  request: /\bsent\b.{0,16}\brequest\b|\binvited\b/,
};

/** Lowercase, straight quotes, single spaces: what the rules are run on. */
const tidy = (text: string): string => text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

const MONTH_WORD = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.? (\d{1,2})(st|nd|rd|th)?\b/;
const WEEKDAY_WORD = /\b(sunday|monday|tuesday|tues|wednesday|thursday|thurs|friday|saturday)\b/;

/** The day a note points at, or null. "After New Year" is the first weekday
 *  after Jan 1; "later" with no date is 14 days on. The weekend rule is the
 *  caller's. */
export function dateIn(text: string, today: string): string | null {
  const t = tidy(text);
  const year = Number(today.slice(0, 4));
  if (/\b(after|in) (the )?new years?\b|\bafter (the )?holidays\b/.test(t)) {
    const jan1 = `${today.slice(5) === "01-01" ? year : year + 1}-01-01`;
    return offWeekend(addDays(jan1, 1));
  }
  if (/\btomorrow\b/.test(t)) return addDays(today, 1);
  const span = /\bin (\d{1,2}|a|one|two|three|four) (day|week|month)s?\b/.exec(t);
  if (span) {
    const n = ({ a: 1, one: 1, two: 2, three: 3, four: 4 } as Record<string, number>)[span[1]] ?? Number(span[1]);
    return addDays(today, n * (span[2] === "day" ? 1 : span[2] === "week" ? 7 : 30));
  }
  if (/\bnext week\b/.test(t)) return addDays(today, ((8 - weekdayOf(today)) % 7) || 7);
  if (/\bnext month\b/.test(t)) {
    const d = utc(today);
    return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)));
  }
  const month = MONTH_WORD.exec(t);
  if (month) {
    const m = MONTHS.findIndex((x) => x.toLowerCase() === month[1].slice(0, 3));
    const at = (y: number): string | null => {
      const d = new Date(Date.UTC(y, m, Number(month[2])));
      return d.getUTCMonth() === m ? iso(d) : null;
    };
    const thisYear = at(year);
    if (thisYear && thisYear >= today) return thisYear;
    // "Jan 8" said in December is next January. "Dec 20" said on Dec 23 is a
    // day that has already gone, not a plan.
    const nextYear = at(year + 1);
    if (nextYear && daysBetween(today, nextYear) <= 300) return nextYear;
  }
  const weekday = WEEKDAY_WORD.exec(t);
  if (weekday) {
    const want = ["su", "mo", "tu", "we", "th", "fr", "sa"].indexOf(weekday[1].slice(0, 2));
    return addDays(today, ((want - weekdayOf(today) + 7) % 7) || 7);
  }
  if (/\blater\b/.test(t)) return addDays(today, 14);
  return null;
}

/** Which rule a note fits, for this channel. */
export function kindOf(channel: Channel, text: string, today: string): Kind {
  const t = tidy(text);
  if (!t) return "note";
  for (const kind of channel.rules) {
    if (kind === "later") {
      if (dateIn(t, today)) return kind;
    } else if (kind !== "note" && kind !== "stage" && WORDS[kind].test(t)) return kind;
  }
  return "note";
}

/** Where a lead stands before a note is read. */
export interface LeadState {
  stage: string;
  next: string;
  dueOn: string | null;
  /** My messages in a row since they last wrote, before this note. */
  sent: number;
}

export const newState = (c: Channel): LeadState => ({ stage: c.stages[0].id, next: c.stages[0].next, dueOn: null, sent: 0 });

export interface Reading {
  kind: Kind;
  stage: string;
  next: string;
  dueOn: string | null;
}

/** 3 days after the first message, 4 days after the first follow-up, and
 *  nothing after the second. `sent` counts this message. */
export function followUp(c: Channel, sent: number, today: string): { next: string; dueOn: string | null } {
  if (sent >= 3) return { next: NONE, dueOn: null };
  const due = addDays(today, sent <= 1 ? 3 : 4);
  return { next: FOLLOW_UP, dueOn: c.weekendToMonday ? offWeekend(due) : due };
}

/** Read a note. It sets the stage and the next step from what was written,
 *  and never moves a lead backwards. */
export function readNote(channel: Channel, text: string, state: LeadState, today: string): Reading {
  const kind = kindOf(channel, text, today);
  const at = stageRank(channel, state.stage);
  const rank = (id: string): number => stageRank(channel, id);
  const keep: Reading = { kind, stage: state.stage, next: state.next, dueOn: state.dueOn };
  /** Move forward to a stage and take its next step. Already past it: the note
   *  is kept and nothing else changes. */
  const reach = (id: string, next = stageOf(channel, id).next): Reading =>
    at > rank(id) ? keep : { ...keep, stage: id, next, dueOn: null };
  const shift = (day: string): string => (channel.weekendToMonday ? offWeekend(day) : day);

  switch (kind) {
    case "signed":
    case "booked":
    case "request":
      return has(channel, kind) ? reach(kind) : keep;
    case "accepted":
      // Accepting after a message leaves the stage at Messaged, and the next
      // thing to do is to write to them.
      return at <= rank("messaged") ? { ...keep, stage: at < rank("connected") ? "connected" : state.stage, next: "message", dueOn: null } : keep;
    case "dead":
      return { ...keep, next: NONE, dueOn: null };
    case "silent":
      return { ...keep, next: FOLLOW_UP, dueOn: shift(dateIn(text, today) ?? today) };
    case "later":
      return { ...keep, stage: at < rank("replied") ? "replied" : state.stage, next: FOLLOW_UP, dueOn: shift(dateIn(text, today) ?? today) };
    case "reply":
      return at <= rank("replied") ? { ...keep, stage: "replied", next: REPLY, dueOn: null } : keep;
    case "answered": {
      if (at > rank("replied")) return keep;
      // Answering someone who wasn't at Replied yet means they wrote first.
      const sent = at < rank("replied") ? 1 : state.sent + 1;
      return { ...keep, stage: "replied", ...followUp(channel, sent, today) };
    }
    case "message": {
      if (at > rank("replied")) return keep;
      if (at < rank("messaged")) return { ...keep, stage: "messaged", ...followUp(channel, 1, today) };
      const already = state.stage === FOLLOWED_UP ? 2 : state.stage === "messaged" ? 1 : 0;
      const stage = state.stage === "messaged" && has(channel, FOLLOWED_UP) ? FOLLOWED_UP : state.stage;
      return { ...keep, stage, ...followUp(channel, Math.max(state.sent, already) + 1, today) };
    }
    default:
      return keep;
  }
}

/** The stage dropdown: the one way to move a lead backwards. */
export function pickStage(channel: Channel, stageId: string, today: string): Reading {
  const stage = stageOf(channel, stageId);
  const next = stage.next === FOLLOW_UP ? followUp(channel, stage.id === FOLLOWED_UP ? 2 : 1, today) : { next: stage.next, dueOn: null };
  return { kind: "stage", stage: stage.id, ...next };
}

/** What a lead's history says about its messages. Events are oldest first. */
export interface PastEvent {
  kind: string;
  oldStage: string;
  newStage: string;
}

/** My messages in a row since they last wrote. A reply from them, or a stage
 *  picked by hand, starts the count again. */
export function sentInARow(events: readonly PastEvent[]): number {
  let sent = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    const mine = e.kind === "message" || e.kind === "answered";
    if (e.kind === "reply" || e.kind === "later") return sent;
    if (e.kind === "stage") return sent + (e.newStage === FOLLOWED_UP ? 2 : e.newStage === "messaged" ? 1 : 0);
    if (mine) sent++;
    // The first message is the one that moved them. Moving to Followed up is
    // the second, so keep looking back for the first.
    if (mine && e.oldStage !== e.newStage && e.newStage !== FOLLOWED_UP) return sent;
  }
  return sent;
}

/** Where a stored lead stands. A stage or step that no longer exists (Followed
 *  and Follow, gone 2026-12-29) becomes the first stage, or its stage's own
 *  next step. */
export function storedState(c: Channel, entry: Pick<StoredEntry, "stage" | "nextStep" | "dueOn">, events: readonly PastEvent[]): LeadState {
  const stage = isStage(c, entry.stage) ? entry.stage : c.stages[0].id;
  return { stage, next: entry.nextStep in c.steps ? entry.nextStep : stageOf(c, stage).next, dueOn: entry.dueOn, sent: sentInARow(events) };
}

// ---------------------------------------------------------------------------
// What the sheet shows
// ---------------------------------------------------------------------------

export type Group = "answer" | "today" | "rest" | "wait" | "bottom";
export const GROUPS: readonly { id: Exclude<Group, "bottom">; label: string }[] = [
  { id: "answer", label: "Answer now" },
  { id: "today", label: "Follow up today" },
  { id: "rest", label: "Everyone else" },
  { id: "wait", label: "Nothing to do now" },
];
/** With boxes, a company that only waits has its own place under the ones with
 *  a step to do, so a list being worked is done when "Next up" is (2027-01-01). */
export const groupLabel = (c: Channel, g: (typeof GROUPS)[number]): string => (c.boxes && g.id === "rest" ? "Next up" : g.label);
const onlyWaits = (c: Channel, next: string, dueOn: string | null, today: string): boolean =>
  Boolean(c.boxes) && (next === BY_ITSELF || (next === "check" && !dueOn) || (["connect", "email", "check", "message", FOLLOW_UP].includes(next) && dueOn !== null && dueOn > today));

export function groupOf(next: string, dueOn: string | null, today: string): Group {
  if (next === NONE) return "bottom";
  if (next === REPLY) return "answer";
  if (next === BY_ITSELF) return "rest";
  if (dueOn ? dueOn <= today : next === FOLLOW_UP) return "today";
  return "rest";
}

/** "Follow up Dec 28" while the day is still ahead, "Follow up" once it's due. */
export function stepLabel(channel: Channel, next: string, dueOn: string | null, today: string): string {
  const label = channel.steps[next] ?? next;
  return dueOn && dueOn > today && next !== NONE ? `${label} ${dayLabel(dueOn)}` : label;
}

/** What the line under a note being written says. */
export function readingLine(channel: Channel, r: Reading, today: string): string {
  return `Stage: ${stageOf(channel, r.stage).label}. Next step: ${stepLabel(channel, r.next, r.dueOn, today)}.`;
}

/** One lead as the sheet sorts it. */
export interface Sortable {
  id: string;
  stage: string;
  next: string;
  dueOn: string | null;
  lastTouchAt: Date | null;
  generatedAt: Date;
  /** How good the lead is within its own batch, higher first: the size of a
   *  LinkedIn owner's network, an Instagram account's following. The lead
   *  pages used to carry this order; the sheet does now that they are gone. */
  rank?: number;
}

const time = (d: Date | null): number => (d ? d.getTime() : 0);

/** One number for "connections first, then followers", unknown last. */
export const networkRank = (connections: number | null, followers: number | null): number =>
  ((connections ?? -1) + 1) * 1_000_000_000 + Math.min((followers ?? -1) + 1, 999_999_999);

/** The order of the sheet. Answer now: longest wait first. Follow up today:
 *  most overdue first. Everyone else: furthest stage first, then newest, and
 *  within one batch the best lead first. With boxes, the ones that only wait
 *  are under those, soonest first. Rows with nothing left to do go to the very
 *  bottom. */
export function arrange<T extends Sortable>(channel: Channel, rows: readonly T[], today: string): (T & { group: Group })[] {
  const order: Group[] = ["answer", "today", "rest", "wait", "bottom"];
  return rows
    .map((r) => ({ ...r, group: onlyWaits(channel, r.next, r.dueOn, today) ? ("wait" as const) : groupOf(r.next, r.dueOn, today) }))
    .sort((a, b) => {
      if (a.group !== b.group) return order.indexOf(a.group) - order.indexOf(b.group);
      if (a.group === "answer") return time(a.lastTouchAt) - time(b.lastTouchAt) || a.id.localeCompare(b.id);
      if (a.group === "today") return (a.dueOn ?? today).localeCompare(b.dueOn ?? today) || time(a.lastTouchAt) - time(b.lastTouchAt) || a.id.localeCompare(b.id);
      if (a.group === "wait" && a.dueOn !== b.dueOn) return (a.dueOn ?? "9").localeCompare(b.dueOn ?? "9");
      return (
        (a.group === "rest" ? stageRank(channel, b.stage) - stageRank(channel, a.stage) : 0) ||
        time(b.lastTouchAt) - time(a.lastTouchAt) ||
        time(b.generatedAt) - time(a.generatedAt) ||
        (b.rank ?? 0) - (a.rank ?? 0) ||
        a.id.localeCompare(b.id)
      );
    });
}

/** How many leads sit at each stage, in stage order, with the total first. */
export function stageCounts(channel: Channel, rows: readonly { stage: string }[]): { id: string; label: string; count: number }[] {
  return [
    { id: "all", label: "All", count: rows.length },
    ...channel.stages.map((s) => ({ id: s.id, label: s.label, count: rows.filter((r) => r.stage === s.id).length })),
  ];
}

/** "2 to answer, 3 to follow up today" */
export function summaryLine(rows: readonly { group: Group }[]): string {
  const answer = rows.filter((r) => r.group === "answer").length;
  const today = rows.filter((r) => r.group === "today").length;
  const parts = [answer ? `${answer} to answer` : "", today ? `${today} to follow up today` : ""].filter(Boolean);
  return parts.length ? parts.join(", ") : "Nothing to answer or follow up today";
}

/** An entry as stored. `channel` is what keeps the three pipelines apart. */
export interface StoredEntry {
  channel: string;
  leadId: string;
  stage: string;
  note: string;
  nextStep: string;
  dueOn: string | null;
  lastTouchAt: Date;
  via: string | null;
}

/** This channel's entries by lead. Another channel's entry for the same lead
 *  id is never picked up. */
export function entriesOf<T extends { channel: string; leadId: string }>(channel: Channel, entries: readonly T[]): Map<string, T> {
  return new Map(entries.filter((e) => e.channel === channel.id).map((e) => [e.leadId, e] as const));
}

/** How many leads first reached a stage today. Events are oldest first. A lead
 *  put back behind the stage by hand (a click undone) is not counted, and if
 *  that was the same day it never got there: the next time is its first. */
export function firstsToday(c: Channel, bar: Bar, events: readonly { leadId: string; oldStage: string; newStage: string; createdAt: Date }[], today: string): number {
  const stage = bar.stage;
  if (!stage) return 0;
  const first = new Map<string, Date | null>();
  const now = new Map<string, string>();
  for (const e of events) {
    const since = first.get(e.leadId);
    if (!since && e.newStage === stage && e.oldStage !== stage) first.set(e.leadId, e.createdAt);
    if (since && stageRank(c, e.newStage) < stageRank(c, stage) && dayOf(since) === dayOf(e.createdAt)) first.set(e.leadId, null);
    now.set(e.leadId, e.newStage);
  }
  return Array.from(first.entries()).filter(([leadId, at]) => at && dayOf(at) === today && stageRank(c, now.get(leadId) ?? "") >= stageRank(c, stage)).length;
}

// ---------------------------------------------------------------------------
// LinkedIn: the company part of a role
// ---------------------------------------------------------------------------

const TITLE_WORD = /^(co-?)?(owner|founder|ceo|coo|cfo|cto|president|principal|partner|proprietor|operator|director|manager|chief|executive|operating|officer|managing|general|business|vice|vp|sole|member|chairman|chair|head|and|the|&|\/)$/i;
const isTitle = (s: string): boolean => {
  const words = s.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.length <= 6 && words.every((w) => TITLE_WORD.test(w.replace(/[.,]/g, "")));
};

/** "Owner at Tri-S Pest Control" → "Tri-S Pest Control". Null when the role
 *  names no company, so the sheet shows a dash and not a wrong name. */
export function businessOf(role: string): string | null {
  const m = /^(.+?)(?: at | @ | of |, | - | \| )(.+)$/i.exec(role.trim());
  if (!m || !isTitle(m[1])) return null;
  const rest = m[2].trim();
  if (isTitle(rest.split(/ at | @ | of |, | - | \| /i)[0])) return businessOf(rest);
  const name = rest.split(" | ")[0].trim();
  return name || null;
}

// ---------------------------------------------------------------------------
// Clicking the next step
// ---------------------------------------------------------------------------

/** How a lead can be reached. The server never opens any of these. */
export interface Reach {
  /** Their profile. It opens in a new tab, in the browser only. */
  href: string | null;
  /** Broker: a found address. Never a guess. */
  email: string | null;
  /** Broker: the likely address, when none was found. It is never offered as
   *  a step. It is only copied again once he has emailed it himself. */
  guess?: string | null;
  /** Instagram: the two DM templates, already filled in for this account. */
  dm: string | null;
  followUpDm: string | null;
}

export interface Action {
  href: string | null;
  copy: string | null;
  /** What to say once it has been copied. */
  copied: string | null;
}

export function actionFor(channel: Channel, step: string, reach: Reach, via: Via | null): Action {
  if (step === NONE || step === BY_ITSELF) return { href: null, copy: null, copied: null };
  if (channel.id === "instagram") {
    const text = step === "dm" ? reach.dm : step === FOLLOW_UP ? reach.followUpDm : null;
    return { href: reach.href, copy: text, copied: text ? "DM copied" : null };
  }
  if (channel.id === "broker") {
    const again = (step === FOLLOW_UP || step === REPLY) && via === "email";
    if (reach.email && (step === "email" || again)) return { href: null, copy: reach.email, copied: "Address copied" };
    if (reach.guess && again) return { href: null, copy: reach.guess, copied: "Guessed address copied" };
  }
  return { href: reach.href, copy: null, copied: null };
}

// ---------------------------------------------------------------------------
// What the page is sent
// ---------------------------------------------------------------------------

/** Broker: the address, and the two lines the "i" beside it says. */
export interface Mail {
  email: string | null;
  as: "found" | "guess" | "none" | "canada";
  says: [string, string] | null;
}

/** What is shown in place of anything that would email a company in Canada. */
export const NO_EMAIL = "Canada, don't email";
/** Broker: a company in Canada is never emailed first (owner ruling,
 *  2027-01-01). Its address stays on file, and isn't shown or used. Once they
 *  have written, they can be answered like anyone. */
export const offLimits = <T extends { reach: Reach; mail?: Mail; who?: { canada?: boolean } }>(lead: T, wrote: boolean): T =>
  lead.who?.canada && !wrote ? { ...lead, reach: { ...lead.reach, email: null, guess: null }, mail: { email: null, as: "canada", says: null } } : lead;

export interface PipelineRow {
  id: string;
  cells: [string, string, string];
  /** "Dec 22" */
  generated: string;
  stage: string;
  /** "2 hours ago", "Not yet" */
  touch: string;
  note: string;
  stepLabel: string;
  /** False once there is nothing left to do. */
  open: boolean;
  group: Group;
  action: Action;
  /** For the line that shows what a note will do, while it is being written. */
  state: LeadState;
  /** Only on a pipeline kept with boxes. */
  kept?: Kept;
}

/** What a row has besides, on a pipeline kept with boxes. */
export interface Kept {
  /** No LinkedIn for freight. No email without an address. */
  boxes: { linkedin: Box | null; email: Box | null };
  mail: Mail;
  /** Where to look for the owner on LinkedIn, when none was found. */
  find: string | null;
  /** They have written, so my first message to them is an answer. */
  wrote: boolean;
  /** …and are waiting for one. */
  owes: boolean;
  /** They still have the LinkedIn follow-up of day 3 ticked. */
  day3: boolean;
  /** The inbox my email to them went from, when it is known. */
  from: string | null;
  /** Who a message is for. */
  to: Recipient;
  /** What a click on the next step does. Null: it is only a link. */
  does: Does | null;
  /** The next step, with its day apart so the day can be clicked. The day is
   *  null once it has come. */
  step: string;
  due: string | null;
  /** Where the next step happens. */
  via: Via | null;
  /** The next step is an email that goes out by itself. */
  byItself: boolean;
}

export interface PipelineView {
  channel: ChannelId;
  /** When the reading of it began, in milliseconds. Of two, the later is right. */
  at: number;
  today: string;
  rows: PipelineRow[];
  /** Rows on this day and tab, loaded or not. */
  total: number;
  counts: { id: string; label: string; count: number }[];
  bars: { label: string; goal: number | null; count: number }[];
  /** Recent days that have leads, newest first. */
  days: { day: string; label: string }[];
  day: string | null;
  tab: string;
  summary: string;
  /** False when the channel has no leads at all. */
  any: boolean;
  /** Broker: his saved texts, and the inboxes an email can go from. */
  writing?: { messages: Messages; inboxes: Inbox[] };
  /** The lead that was just changed, whatever day or tab is showing. */
  changed?: PipelineRow;
}

export const PAGE_SIZE = 100;
export const MAX_NOTE = 500;
