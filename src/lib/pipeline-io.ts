// The pipeline, the part that touches the database — SERVER ONLY.
// pipeline.ts reads a note and orders the sheet; this file finds each
// channel's leads, joins them to what has been written, and saves.
//
// Every read and write is for one user and one channel. Nothing is deleted:
// each save adds an event, and the entry is the lead's latest state.
//
// Broker is kept with boxes (pipeline-boxes.ts): where a company stands is
// worked out from its events, and unticking sets an event aside.

import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { emailStanding, emailWords, findOwnerUrl, inCanada, linkedinSearchUrl } from "@/lib/broker";
import { inboxesOf, type Recipient } from "@/lib/broker-messages";
import { brokerMessages } from "@/lib/broker-messages-io";
import { partnerTemplates } from "@/lib/partner-io";
import { fillTemplate, typeName } from "@/lib/partner-leads";
import { BOX_NAME, OUTCOMES, STEPS, boxesOf, clickMeans, dayMoves, firstsOn, followUpName, lastOf, mineOf, nextDoes, nextOf, oneMore, replay, stageNow, stepsOf, touchLine, unticked, type PastAction } from "@/lib/pipeline-boxes";
import { prisma } from "@/lib/prisma";
import {
  BY_ITSELF,
  CHANNELS,
  FOLLOW_UP,
  NONE,
  NO_EMAIL,
  PAGE_SIZE,
  actionFor,
  arrange,
  businessOf,
  dayLabel,
  dayOf,
  entriesOf,
  filterLabel,
  firstsToday,
  goalOn,
  groupOf,
  isDay,
  isStage,
  networkRank,
  newState,
  offLimits,
  pickStage,
  readNote,
  stageCounts,
  stageOf,
  stepLabel,
  storedState,
  summaryLine,
  touchLabel,
  type ChannelId,
  type LeadState,
  type Mail,
  type PastEvent,
  type PipelineRow,
  type PipelineView,
  type Reach,
  type Reading,
  type Via,
} from "@/lib/pipeline";

/** One lead as its own channel knows it. */
interface Source {
  id: string;
  cells: [string | null, string | null, string | null];
  /** When the run that handed it over was started. */
  generatedAt: Date;
  /** Best first within a batch. See Sortable.rank. */
  rank?: number;
  reach: Reach;
  /** Broker: the address, and where it came from. */
  mail?: Mail;
  /** Broker: where to look for the owner, when none was found. */
  find?: string | null;
  /** Broker: what is known about the person a message is for. */
  who?: Pick<Recipient, "owner" | "founded" | "freight"> & { canada: boolean };
}

/** A channel's leads: everyone a run has handed over and that hasn't been
 *  cleared, plus anyone already worked, cleared or not. */
type Finder = (userId: string, worked: readonly string[], only?: string) => Promise<Source[]>;

const linkedin: Finder = async (userId, worked, only) => {
  const rows = await prisma.linkedinLead.findMany({
    where: {
      userId,
      runId: { not: null },
      ...(only ? { id: only } : {}),
      OR: [{ deletedAt: null, run: { deletedAt: null } }, { id: { in: [...worked] } }],
    },
    select: { id: true, name: true, role: true, location: true, url: true, connections: true, followers: true, createdAt: true, run: { select: { createdAt: true } } },
  });
  return rows.map((l) => ({
    id: l.id,
    cells: [l.name, businessOf(l.role), l.location],
    generatedAt: l.run?.createdAt ?? l.createdAt,
    // Best connected first, then most followed: the order the leads page had.
    rank: networkRank(l.connections, l.followers),
    reach: { href: l.url, email: null, dm: null, followUpDm: null },
  }));
};

const instagram: Finder = async (userId, worked, only) => {
  const [rows, dms] = await Promise.all([
    prisma.partnerLead.findMany({
      where: {
        userId,
        runId: { not: null },
        ...(only ? { id: only } : {}),
        OR: [{ deletedAt: null, run: { deletedAt: null } }, { id: { in: [...worked] } }],
      },
      select: { id: true, handle: true, name: true, bio: true, type: true, url: true, followers: true, createdAt: true, run: { select: { createdAt: true } } },
    }),
    partnerTemplates(userId),
  ]);
  return rows.map((l) => ({
    id: l.id,
    cells: [l.name ?? `@${l.handle}`, `@${l.handle}`, typeName(l.type)],
    generatedAt: l.run?.createdAt ?? l.createdAt,
    // Biggest following first: the order the partners page had.
    rank: networkRank(null, l.followers),
    reach: { href: l.url, email: null, dm: fillTemplate(dms.first, l), followUpDm: fillTemplate(dms.followUp, l) },
  }));
};

const isProfile = (url: string | null): url is string => {
  try {
    const u = new URL(url ?? "");
    return /(^|\.)linkedin\.com$/i.test(u.hostname) && u.pathname.startsWith("/in/");
  } catch {
    return false;
  }
};

/** Broker: the same person gets both. The link is the decision maker's
 *  LinkedIn profile when a search showed it, otherwise the LinkedIn search for
 *  them, or for whoever runs the company when nobody was found: a row always
 *  has a way to the person. Only a found address becomes a step. A guess is shown, and is always
 *  called one. */
const broker: Finder = async (userId, worked, only) => {
  const rows = await prisma.brokerCompany.findMany({
    where: {
      userId,
      runId: { not: null },
      ...(only ? { id: only } : {}),
      OR: [{ deletedAt: null, run: { deletedAt: null } }, { id: { in: [...worked] } }],
    },
    select: {
      id: true,
      name: true,
      lane: true,
      founded: true,
      city: true,
      state: true,
      country: true,
      domain: true,
      leaderName: true,
      leaderTitle: true,
      leaderSource: true,
      linkedinUrl: true,
      email: true,
      emailSource: true,
      emailKind: true,
      emailCheck: true,
      emailCheckBy: true,
      emailGuess: true,
      emailGuessWhy: true,
      createdAt: true,
      run: { select: { createdAt: true } },
    },
  });
  return rows.map((c) => {
    const mail = emailStanding(c);
    const found = mail.as === "theirs" ? mail.email : null;
    const find = c.leaderName ? null : findOwnerUrl(c);
    return {
      id: c.id,
      cells: [c.name, [c.leaderName, c.leaderTitle].filter(Boolean).join(", ") || "Owner not found", [c.city, c.state].filter(Boolean).join(", ") || null],
      mail: { email: mail.email, as: mail.as === "theirs" ? "found" : mail.as, says: emailWords(c) },
      find,
      who: { owner: c.leaderName, founded: c.founded, freight: c.lane === "freight", canada: inCanada(c) },
      generatedAt: c.run?.createdAt ?? c.createdAt,
      reach: { href: find ?? (isProfile(c.leaderSource) ? c.leaderSource : linkedinSearchUrl(c.leaderName ?? "", c.name)), email: found, guess: mail.as === "guess" ? mail.email : null, dm: null, followUpDm: null },
    };
  });
};

const FINDERS: Partial<Record<ChannelId, Finder>> = { linkedin, instagram, broker };

export const pipelineReady = (channel: ChannelId): boolean => Boolean(FINDERS[channel]);

const EVENT_FIELDS = { id: true, leadId: true, kind: true, text: true, oldStage: true, newStage: true, via: true, sentFrom: true, createdAt: true } as const;

export interface ViewOptions {
  /** Only leads generated on this Toronto day. */
  day?: string | null;
  /** "all" or a stage. */
  tab?: string | null;
  limit?: number;
  /** Also send this lead's row, wherever it now stands. */
  changed?: string;
}

/** The sheet for one channel: its leads in order, the counts and today's bars. */
export async function pipelineView(userId: string, channelId: ChannelId, options: ViewOptions = {}, now = new Date()): Promise<PipelineView | null> {
  const channel = CHANNELS[channelId];
  const find = FINDERS[channelId];
  if (!find) return null;
  const at = Date.now();
  const today = dayOf(now);
  const [stored, events, messages] = await Promise.all([
    prisma.pipelineEntry.findMany({ where: { userId, channel: channelId, deletedAt: null } }),
    prisma.pipelineEvent.findMany({ where: { userId, channel: channelId, deletedAt: null }, orderBy: { createdAt: "asc" }, select: EVENT_FIELDS }),
    channel.boxes ? brokerMessages(userId) : null,
  ]);
  const entries = entriesOf(channel, stored);
  const sources = await find(userId, Array.from(entries.keys()));

  const history = new Map<string, (PastEvent & PastAction & { sentFrom: string | null })[]>();
  for (const e of events) {
    const past = history.get(e.leadId);
    if (past) past.push(e);
    else history.set(e.leadId, [e]);
  }

  const all = sources.map((s) => {
    const entry = entries.get(s.id);
    const past = history.get(s.id) ?? [];
    const note = entry?.note ?? "";
    if (channel.boxes) {
      const worked = replay(past, today);
      // The address on the row is the one that was written to, even when Find
      // emails had just changed it.
      if (worked.to && s.mail && worked.to !== s.mail.email) {
        const newer = s.mail.email;
        s = { ...s, reach: { ...s.reach, email: worked.to, guess: null }, mail: { email: worked.to, as: "found", says: ["The address you emailed", newer ? `Find emails has ${newer} now` : "Find emails couldn't confirm it afterwards"] } };
      }
      s = offLimits(s, worked.wrote);
      const found = Boolean(s.reach.email);
      const next = nextOf(worked, today, found, s.who?.freight);
      const state: LeadState = { stage: stageNow(worked), next: next.next, dueOn: next.dueOn, sent: 0 };
      return { ...s, ...state, state, worked, via: next.via, does: nextDoes(worked, next, found, today), note, lastTouchAt: worked.touch?.at ?? null };
    }
    const state = entry ? storedState(channel, entry, past) : newState(channel);
    return { ...s, ...state, state, worked: null, via: null, does: null, note, lastTouchAt: entry?.lastTouchAt ?? null };
  });

  // Today is today's work: the ones generated today and, where there are
  // boxes, everyone who has to be answered or followed up today whatever day
  // they were generated. Without them a follow-up would never be seen, as it
  // is always for a company from an earlier day. One that is done stays till
  // tomorrow. Any other day is only the ones generated then.
  const day = isDay(options.day) ? options.day : null;
  const forToday = (r: (typeof all)[number]): boolean => r.worked !== null && (["answer", "today"].includes(groupOf(r.next, r.dueOn, today)) || (r.worked.touch !== null && dayOf(r.worked.touch.at) === today));
  const onDay = day ? all.filter((r) => dayOf(r.generatedAt) === day || (day === today && forToday(r))) : all;
  const tab = isStage(channel, options.tab) ? options.tab : "all";
  const shown = arrange(channel, tab === "all" ? onDay : onDay.filter((r) => r.stage === tab), today);
  const limit = Math.max(1, Math.min(options.limit ?? PAGE_SIZE, 5000));

  const rowOf = (r: (typeof shown)[number]): PipelineRow => {
    const w = r.worked;
    const byItself = r.next === BY_ITSELF;
    const named = (w && [FOLLOW_UP, BY_ITSELF].includes(r.next) && followUpName(w, r)) || stepLabel(channel, r.next, null, today);
    // An email that goes out by itself always says its day, and that day is not
    // his to change.
    // In Canada, where the email would have been next.
    const off = w !== null && r.mail?.as === "canada" && !w.used.email;
    const step = off && !w.outcome && r.next === NONE ? NO_EMAIL : byItself && r.dueOn ? `${named} ${dayLabel(r.dueOn)}` : named;
    const boxes = w && r.mail ? boxesOf(w, today, Boolean(r.mail.email), Boolean(r.reach.email), r.who?.freight) : null;
    const due = !byItself && r.dueOn && r.dueOn > today && r.next !== NONE ? r.dueOn : null;
    return {
      id: r.id,
      cells: [r.cells[0] ?? "—", r.cells[1] ?? "—", r.cells[2] ?? "—"],
      generated: dayLabel(dayOf(r.generatedAt)),
      stage: r.stage,
      touch: w ? touchLine(w, now) : touchLabel(r.lastTouchAt, now, r.group === "answer"),
      note: r.note,
      stepLabel: due ? `${step} ${dayLabel(due)}` : step,
      open: r.group !== "bottom",
      group: r.group,
      action: actionFor(channel, r.next, r.reach, r.via),
      state: r.state,
      ...(w && r.mail && boxes ? {
            kept: {
              boxes: off ? { ...boxes, email: null } : boxes,
              mail: r.mail,
              find: r.find ?? null,
              wrote: w.wrote,
              owes: w.owes,
              day3: w.day3,
              from: (history.get(r.id) ?? []).reduce<string | null>((last, e) => e.sentFrom ?? last, null),
              to: { owner: r.who?.owner ?? null, founded: r.who?.founded ?? null, freight: r.who?.freight ?? false, email: r.reach.email, href: r.reach.href, emailed: w.used.email },
              does: r.does,
              step,
              due,
              via: r.via,
              byItself,
            },
          } : {}),
    };
  };
  const rows = shown.slice(0, limit).map(rowOf);
  const [changed] = options.changed ? arrange(channel, all.filter((r) => r.id === options.changed), today) : [];

  // Today is always in the list, with leads or without: where there are boxes
  // it is also everyone to answer or follow up today.
  const days = Array.from(new Set([today, ...all.map((r) => dayOf(r.generatedAt))])).sort().reverse();
  return {
    channel: channelId,
    at,
    today,
    rows,
    total: shown.length,
    counts: stageCounts(channel, onDay),
    bars: channel.bars.map((b) => ({ label: b.label, goal: goalOn(b, today), count: b.box ? firstsOn(b.box, Array.from(history.values()).map((past) => replay(past, today)), today) : firstsToday(channel, b, events, today) })),
    days: days.slice(0, 7).map((d) => ({ day: d, label: filterLabel(d, today) })),
    day,
    tab,
    summary: summaryLine(arrange(channel, all, today)),
    any: all.length > 0,
    ...(messages ? { writing: { messages, inboxes: inboxesOf(messages, events.flatMap((e) => (e.sentFrom ? [{ from: e.sentFrom, day: dayOf(e.createdAt) }] : [])), today) } } : {}),
    ...(changed ? { changed: rowOf(changed) } : {}),
  };
}

/** Where one lead stands right now, or null when it isn't this user's or
 *  isn't in this pipeline. */
async function standing(userId: string, channelId: ChannelId, leadId: string): Promise<{ state: LeadState; note: string } | null> {
  const find = FINDERS[channelId];
  if (!find) return null;
  const entry = await prisma.pipelineEntry.findFirst({ where: { userId, channel: channelId, leadId, deletedAt: null } });
  const [lead] = await find(userId, entry ? [leadId] : [], leadId);
  if (!lead) return null;
  const channel = CHANNELS[channelId];
  if (!entry) return { state: newState(channel), note: "" };
  const events = await prisma.pipelineEvent.findMany({
    where: { userId, channel: channelId, leadId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: EVENT_FIELDS,
  });
  return {
    state: storedState(channel, entry, events),
    note: entry.note,
  };
}

async function save(userId: string, channel: ChannelId, leadId: string, before: LeadState, r: Reading, text: string, note: string, now: Date): Promise<void> {
  const data: Omit<Prisma.PipelineEntryUncheckedCreateInput, "userId" | "channel" | "leadId"> = {
    stage: r.stage,
    note,
    nextStep: r.next,
    dueOn: r.dueOn,
    lastTouchAt: now,
    deletedAt: null,
  };
  await prisma.$transaction([
    prisma.pipelineEntry.upsert({
      where: { channel_leadId: { channel, leadId } },
      create: { userId, channel, leadId, ...data },
      update: data,
    }),
    prisma.pipelineEvent.create({
      data: { userId, channel, leadId, text, kind: r.kind, oldStage: before.stage, newStage: r.stage, createdAt: now },
    }),
  ]);
}

/** Write what happened. Sets the last touch to now, and the stage and next
 *  step from what was written. False when the lead isn't in this pipeline. */
export async function writeNote(userId: string, channelId: ChannelId, leadId: string, text: string, now = new Date()): Promise<boolean> {
  const note = text.trim();
  const at = await standing(userId, channelId, leadId);
  if (!at) return false;
  await save(userId, channelId, leadId, at.state, readNote(CHANNELS[channelId], note, at.state, dayOf(now)), note, note, now);
  return true;
}

/** Pick the stage by hand: the one way to move a lead backwards. */
export async function setStage(userId: string, channelId: ChannelId, leadId: string, stage: string, now = new Date()): Promise<boolean> {
  const channel = CHANNELS[channelId];
  const at = await standing(userId, channelId, leadId);
  if (!at || !isStage(channel, stage)) return false;
  const r = pickStage(channel, stage, dayOf(now));
  await save(userId, channelId, leadId, at.state, r, `Stage set to ${channel.stages.find((s) => s.id === stage)?.label ?? stage}`, at.note, now);
  return true;
}

// ---------------------------------------------------------------------------
// The X on a row
// ---------------------------------------------------------------------------

/** Moves one lead and its entry from one `deletedAt` to another, together. */
async function setAside(userId: string, channel: ChannelId, leadId: string, from: Date | null, to: Date | null): Promise<boolean> {
  const change = { where: { id: leadId, userId, deletedAt: from }, data: { deletedAt: to } };
  const lead = channel === "linkedin" ? prisma.linkedinLead.updateMany(change) : channel === "instagram" ? prisma.partnerLead.updateMany(change) : prisma.brokerCompany.updateMany(change);
  const entry = prisma.pipelineEntry.updateMany({ where: { userId, channel, leadId, deletedAt: from }, data: { deletedAt: to } });
  const [a, b] = await prisma.$transaction([lead, entry]);
  return a.count + b.count > 0;
}

/** Take a lead off the pipeline. The row and everything written about it stay
 *  in the database, so it never comes back from a later search either. Gives
 *  the moment it was done, which is what puts it back. Null when the lead
 *  isn't in this pipeline. */
export async function removeLead(userId: string, channelId: ChannelId, leadId: string, now = new Date()): Promise<Date | null> {
  if (!(await standing(userId, channelId, leadId))) return null;
  return (await setAside(userId, channelId, leadId, null, now)) ? now : null;
}

/** Undo: only what that one removal set aside comes back. */
export const restoreLead = (userId: string, channelId: ChannelId, leadId: string, removedAt: Date): Promise<boolean> => setAside(userId, channelId, leadId, removedAt, null);

// ---------------------------------------------------------------------------
// Boxes: Broker
// ---------------------------------------------------------------------------

/** Events to set aside, or to bring back. */
export interface Flip {
  events: string[];
  aside: boolean;
}

/** One thing done to a company on a pipeline kept with boxes. `on` is what the
 *  click was for: if the row had already changed, nothing is written, so a page
 *  left open can't tick or untick twice. */
export type Action =
  | { note: string }
  /** One of OUTCOMES, picked or taken off again. */
  | { stage: string; on: boolean }
  /** The small box, or one step of its channel in the menu. For an email, `to`
   *  is the address that was on the row, and `from` the inbox it was opened
   *  in. */
  | { box: Via; on: boolean; step?: number; to?: string; from?: string }
  /** The day to follow up. */
  | { date: string }
  /** Take a change back, or put it back. */
  | Flip;

/** Do one thing to a company. `undo` is what takes it back. Null when it isn't
 *  in this pipeline, or the change makes no sense. */
export async function actOn(userId: string, channelId: ChannelId, leadId: string, action: Action, now = new Date()): Promise<{ undo: Flip | null } | null> {
  const channel = CHANNELS[channelId];
  const find = FINDERS[channelId];
  if (!find || !channel.boxes) return null;
  const [entry, past] = await Promise.all([
    prisma.pipelineEntry.findFirst({ where: { userId, channel: channelId, leadId, deletedAt: null } }),
    // The ones set aside too: a change taken back can be put back.
    prisma.pipelineEvent.findMany({ where: { userId, channel: channelId, leadId }, orderBy: { createdAt: "asc" }, select: { ...EVENT_FIELDS, deletedAt: true } }),
  ]);
  const [lead] = await find(userId, entry ? [leadId] : [], leadId);
  if (!lead) return null;
  const today = dayOf(now);
  const found = Boolean(lead.reach.email) && !lead.who?.canada;
  const freight = lead.who?.freight ?? false;
  const live = past.filter((e) => e.deletedAt === null);
  const before = replay(live, today);

  // Every change either adds events, or flips some that are there.
  const made: PastAction[] = [];
  const add = (kind: string, text: string, how: Via | null = null, newStage = ""): void =>
    // One a millisecond, so they keep their order.
    void made.push({ id: randomUUID(), kind, text, newStage, via: how, createdAt: new Date(now.getTime() + made.length) });
  let flip: Flip | null = null;

  if ("note" in action) {
    add("note", action.note);
  } else if ("stage" in action) {
    const { stage, on } = action;
    if (!OUTCOMES.includes(stage)) return null;
    // Picking Replied once I have answered means they wrote again.
    const there = before.outcome === stage && !(stage === "replied" && !before.owes);
    if (there === on) return { undo: null };
    if (on) add("stage", `Stage set to ${stageOf(channel, stage).label}`, null, stage);
    else flip = { events: live.filter((e) => e.kind === "stage").slice(-1).map((e) => e.id), aside: true };
  } else if ("date" in action) {
    if (!isDay(action.date) || action.date < today) return null;
    add("date", action.date, dayMoves(nextOf(before, today, found, freight), freight));
  } else if ("box" in action) {
    const { box, on } = action;
    // Freight is email only.
    if (freight && box === "linkedin") return { undo: null };
    const n = before.ticks[box].length;
    const steps = stepsOf(box, before);
    const means = action.step === undefined ? clickMeans(before, box, today, freight) : action.step < n ? "untick" : action.step;
    if ((means !== "untick") !== on) return { undo: null };
    if (means === "untick") {
      // A page opened before this rule can still ask for an earlier one.
      const last = lastOf(before, box);
      if (action.step !== undefined && action.step !== last) return { undo: null };
      flip = { events: action.step === undefined && before.more[box] ? oneMore(live, box) : unticked(live, box, last), aside: true };
    } else if (means === "again") {
      add("again", `${BOX_NAME[box]} follow-up`, box);
    } else {
      if (means >= steps.length) return null;
      // An email that goes out by itself is never ticked by hand.
      if (means >= mineOf(before, box)) return { undo: null };
      for (const step of steps.slice(n, means + 1)) add(step.id, box === "email" && action.to ? action.to : step.says, box);
    }
  } else {
    flip = { events: past.filter((e) => action.events.includes(e.id)).map((e) => e.id), aside: action.aside };
  }
  if (flip && !flip.events.length) return { undo: null };

  const { events: ids, aside } = flip ?? { events: [], aside: false };
  const s = replay([...past.filter((e) => (ids.includes(e.id) ? !aside : e.deletedAt === null)), ...made], today);
  const { next, dueOn, via } = nextOf(s, today, found, freight);
  const stage = stageNow(s);
  const data = {
    stage,
    note: "note" in action ? action.note : (entry?.note ?? ""),
    nextStep: next,
    dueOn,
    lastTouchAt: s.touch?.at ?? entry?.lastTouchAt ?? now,
    via,
    deletedAt: null,
  };
  await prisma.$transaction([
    prisma.pipelineEntry.upsert({
      where: { channel_leadId: { channel: channelId, leadId } },
      create: { userId, channel: channelId, leadId, ...data },
      update: data,
    }),
    made.length
      ? prisma.pipelineEvent.createMany({ data: made.map((e) => ({ ...e, userId, channel: channelId, leadId, oldStage: stageNow(before), newStage: stage, sentFrom: "box" in action && action.box === "email" && e.kind === STEPS.email[0].id ? (action.from ?? null) : null })) })
      : prisma.pipelineEvent.updateMany({ where: { id: { in: ids }, userId, channel: channelId, leadId }, data: { deletedAt: aside ? now : null } }),
  ]);
  if (made.length) return { undo: "note" in action ? null : { events: made.map((e) => e.id), aside: true } };
  return { undo: { events: ids, aside: !aside } };
}

/** The Broker companies that have been emailed. Their address is left as it is:
 *  it is the one that was written to. */
export async function brokerEmailed(userId: string): Promise<Set<string>> {
  const sent = await prisma.pipelineEvent.findMany({
    where: { userId, channel: "broker", via: "email", kind: { in: [...STEPS.email.map((s) => s.id), "again"] }, deletedAt: null },
    select: { leadId: true },
  });
  return new Set(sent.map((e) => e.leadId));
}

/** The stage each Broker company is at. The CSV and "Find emails" read this, so
 *  a company has one status: the pipeline's. */
export async function brokerStages(userId: string, rows: readonly { id: string }[]): Promise<Map<string, string>> {
  const channel = CHANNELS.broker;
  const entries = await prisma.pipelineEntry.findMany({
    where: { userId, channel: "broker", deletedAt: null, leadId: { in: rows.map((r) => r.id) } },
    select: { leadId: true, stage: true },
  });
  const at = new Map(entries.map((e) => [e.leadId, e.stage] as const));
  return new Map(
    rows.map((r) => {
      const stage = at.get(r.id);
      return [r.id, isStage(channel, stage) ? stage : channel.stages[0].id] as const;
    })
  );
}
