// The pipeline, the part that touches the database — SERVER ONLY.
// pipeline.ts reads a note and orders the sheet; this file finds each
// channel's leads, joins them to what has been written, and saves.
//
// Every read and write is for one user and one channel. Nothing is deleted:
// each save adds an event, and the entry is the lead's latest state.

import type { Prisma } from "@prisma/client";
import { emailStanding, linkedinSearchUrl } from "@/lib/broker";
import { partnerTemplates } from "@/lib/partner-io";
import { fillTemplate, typeName } from "@/lib/partner-leads";
import { prisma } from "@/lib/prisma";
import {
  CHANNELS,
  PAGE_SIZE,
  actionFor,
  arrange,
  businessOf,
  carriedOver,
  dayLabel,
  dayOf,
  entriesOf,
  filterLabel,
  firstsToday,
  isDay,
  isStage,
  networkRank,
  newState,
  pickStage,
  readNote,
  sentInARow,
  stageCounts,
  stepLabel,
  stepShown,
  summaryLine,
  touchLabel,
  type ChannelId,
  type LeadState,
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
  /** Broker: there is a found address that hasn't been used yet. */
  emailReady: boolean;
  /** Where the lead stands before anything is written here. Broker only: the
   *  status its own board used to keep. */
  start?: LeadState | null;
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
    emailReady: false,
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
      select: { id: true, handle: true, name: true, type: true, url: true, followers: true, createdAt: true, run: { select: { createdAt: true } } },
    }),
    partnerTemplates(userId),
  ]);
  return rows.map((l) => ({
    id: l.id,
    cells: [l.name ?? `@${l.handle}`, `@${l.handle}`, typeName(l.type)],
    generatedAt: l.run?.createdAt ?? l.createdAt,
    // Biggest following first: the order the partners page had.
    rank: networkRank(null, l.followers),
    reach: { href: l.url, email: null, dm: fillTemplate(dms.first, l.name, l.handle), followUpDm: fillTemplate(dms.followUp, l.name, l.handle) },
    emailReady: false,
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
 *  them. The address is only ever a found one: a guess never gets in. */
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
      city: true,
      state: true,
      leaderName: true,
      leaderTitle: true,
      leaderSource: true,
      email: true,
      emailSource: true,
      emailKind: true,
      emailCheck: true,
      emailCheckBy: true,
      emailGuess: true,
      emailGuessWhy: true,
      status: true,
      createdAt: true,
      run: { select: { createdAt: true } },
    },
  });
  return rows.map((c) => {
    const mail = emailStanding(c);
    const found = mail.as === "theirs" ? mail.email : null;
    return {
      id: c.id,
      cells: [c.name, [c.leaderName, c.leaderTitle].filter(Boolean).join(", ") || null, [c.city, c.state].filter(Boolean).join(", ") || null],
      generatedAt: c.run?.createdAt ?? c.createdAt,
      reach: { href: isProfile(c.leaderSource) ? c.leaderSource : linkedinSearchUrl(c.leaderName ?? "CEO", c.name), email: found, dm: null, followUpDm: null },
      emailReady: Boolean(found),
      start: carriedOver(CHANNELS.broker, c.status),
    };
  });
};

const FINDERS: Partial<Record<ChannelId, Finder>> = { linkedin, instagram, broker };

export const pipelineReady = (channel: ChannelId): boolean => Boolean(FINDERS[channel]);

const via = (v: string | null): Via | null => (v === "email" || v === "linkedin" ? v : null);

const EVENT_FIELDS = { leadId: true, kind: true, oldStage: true, newStage: true, via: true, createdAt: true } as const;

export interface ViewOptions {
  /** Only leads generated on this Toronto day. */
  day?: string | null;
  /** "all" or a stage. */
  tab?: string | null;
  limit?: number;
}

/** The sheet for one channel: its leads in order, the counts and today's bars. */
export async function pipelineView(userId: string, channelId: ChannelId, options: ViewOptions = {}, now = new Date()): Promise<PipelineView | null> {
  const channel = CHANNELS[channelId];
  const find = FINDERS[channelId];
  if (!find) return null;
  const today = dayOf(now);
  const [stored, events] = await Promise.all([
    prisma.pipelineEntry.findMany({ where: { userId, channel: channelId, deletedAt: null } }),
    prisma.pipelineEvent.findMany({ where: { userId, channel: channelId, deletedAt: null }, orderBy: { createdAt: "asc" }, select: EVENT_FIELDS }),
  ]);
  const entries = entriesOf(channel, stored);
  const sources = await find(userId, Array.from(entries.keys()));

  const history = new Map<string, PastEvent[]>();
  const emailed = new Set<string>();
  for (const e of events) {
    history.set(e.leadId, [...(history.get(e.leadId) ?? []), e]);
    if (e.via === "email") emailed.add(e.leadId);
  }

  const all = sources.map((s) => {
    const entry = entries.get(s.id);
    const state: LeadState = entry
      ? { stage: isStage(channel, entry.stage) ? entry.stage : channel.stages[0].id, next: entry.nextStep, dueOn: entry.dueOn, sent: sentInARow(history.get(s.id) ?? []), via: via(entry.via) }
      : (s.start ?? newState(channel));
    return { ...s, ...state, state, note: entry?.note ?? "", lastTouchAt: entry?.lastTouchAt ?? null, emailReady: s.emailReady && !emailed.has(s.id) };
  });

  const day = isDay(options.day) ? options.day : null;
  const onDay = day ? all.filter((r) => dayOf(r.generatedAt) === day) : all;
  const tab = isStage(channel, options.tab) ? options.tab : "all";
  const shown = arrange(channel, tab === "all" ? onDay : onDay.filter((r) => r.stage === tab), today);
  const limit = Math.max(1, Math.min(options.limit ?? PAGE_SIZE, 5000));

  const rows: PipelineRow[] = shown.slice(0, limit).map((r) => {
    const step = stepShown(channel, r.next, r.emailReady);
    return {
      id: r.id,
      cells: [r.cells[0] ?? "—", r.cells[1] ?? "—", r.cells[2] ?? "—"],
      generated: dayLabel(dayOf(r.generatedAt)),
      stage: r.stage,
      touch: touchLabel(r.lastTouchAt, now, r.group === "answer"),
      note: r.note,
      stepLabel: stepLabel(channel, step, r.dueOn, today),
      open: r.group !== "bottom",
      group: r.group,
      action: actionFor(channel, step, r.reach, r.via),
      state: r.state,
      emailReady: r.emailReady,
    };
  });

  // Today is always in the list, with leads or without: it is where the sheet
  // opens, so there has to be a way back to it.
  const days = Array.from(new Set([today, ...all.map((r) => dayOf(r.generatedAt))])).sort().reverse();
  return {
    channel: channelId,
    today,
    rows,
    total: shown.length,
    counts: stageCounts(channel, onDay),
    bars: channel.bars.map((b) => ({ label: b.label, goal: b.goal, count: firstsToday(channel, b, events, today) })),
    days: days.slice(0, 7).map((d) => ({ day: d, label: filterLabel(d, today) })),
    day,
    tab,
    summary: summaryLine(arrange(channel, all, today)),
    any: all.length > 0,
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
  if (!entry) return { state: lead.start ?? newState(channel), note: "" };
  const events = await prisma.pipelineEvent.findMany({
    where: { userId, channel: channelId, leadId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: EVENT_FIELDS,
  });
  return {
    state: { stage: isStage(channel, entry.stage) ? entry.stage : channel.stages[0].id, next: entry.nextStep, dueOn: entry.dueOn, sent: sentInARow(events), via: via(entry.via) },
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
    via: r.via,
    deletedAt: null,
  };
  await prisma.$transaction([
    prisma.pipelineEntry.upsert({
      where: { channel_leadId: { channel, leadId } },
      create: { userId, channel, leadId, ...data },
      update: data,
    }),
    prisma.pipelineEvent.create({
      data: { userId, channel, leadId, text, kind: r.kind, oldStage: before.stage, newStage: r.stage, via: r.kind === "message" ? r.via : null, createdAt: now },
    }),
  ]);
}

/** Write what happened. Sets the last touch to now, and the stage and next
 *  step from what was written. False when the lead isn't in this pipeline. */
export async function writeNote(userId: string, channelId: ChannelId, leadId: string, text: string, now = new Date()): Promise<boolean> {
  const at = await standing(userId, channelId, leadId);
  if (!at) return false;
  const note = text.trim();
  await save(userId, channelId, leadId, at.state, readNote(CHANNELS[channelId], note, at.state, dayOf(now)), note, note, now);
  return true;
}

/** Pick the stage by hand: the one way to move a lead backwards. */
export async function setStage(userId: string, channelId: ChannelId, leadId: string, stage: string, now = new Date()): Promise<boolean> {
  const channel = CHANNELS[channelId];
  const at = await standing(userId, channelId, leadId);
  if (!at || !isStage(channel, stage)) return false;
  const r = pickStage(channel, stage, at.state, dayOf(now));
  await save(userId, channelId, leadId, at.state, r, `Stage set to ${channel.stages.find((s) => s.id === stage)?.label ?? stage}`, at.note, now);
  return true;
}

/** The stage each Broker company is at: what the pipeline says, or the old
 *  board status carried over when nothing has been written yet. The board and
 *  the CSV read this, so a company has one status. */
export async function brokerStages(userId: string, rows: readonly { id: string; status: string }[]): Promise<Map<string, string>> {
  const channel = CHANNELS.broker;
  const entries = await prisma.pipelineEntry.findMany({
    where: { userId, channel: "broker", deletedAt: null, leadId: { in: rows.map((r) => r.id) } },
    select: { leadId: true, stage: true },
  });
  const at = new Map(entries.map((e) => [e.leadId, e.stage] as const));
  return new Map(
    rows.map((r) => {
      const stage = at.get(r.id) ?? carriedOver(channel, r.status)?.stage;
      return [r.id, stage && isStage(channel, stage) ? stage : channel.stages[0].id] as const;
    })
  );
}
