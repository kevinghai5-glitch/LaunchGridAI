// Shared Call Queue selection — fetch → filter → sort → cap.
//
// This exists so the CSV export and the on-screen queue are the SAME list by
// construction. They were briefly two copies of this logic, which is a bug
// waiting to happen: the operator exports a file for the power dialer, dials it
// all day, and never finds out it held a different set of leads than the screen
// he approved from. One function, two callers, no drift.

import { prisma } from "@/lib/prisma";
import { compareQueue, isInQueue, QUEUE_LIMIT, type QueueLeadCore } from "@/lib/call-queue";
import { compareProspects, isCallableProspect } from "@/lib/crm";

// Which slice of the queue to return:
//   today    — due now (the callable list): default.
//   upcoming — future scheduled (callbacks/Zooms/follow-ups not yet due).
//   past     — already-called leads, most-recent first (the activity log).
export type QueueView = "today" | "upcoming" | "past";

export interface QueueQuery {
  view: QueueView;
  dayStart: Date | null;
  dayEnd: Date | null;
  /** The YYYY-MM-DD the caller asked for, or today's when unscoped. */
  dateKey: string;
}

/** Local-time YYYY-MM-DD. Never toISOString() — that would shift the day in any
 *  timezone behind UTC, so an evening export would be filed under tomorrow. */
export function dateKeyOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Resolve ?view and ?date into a concrete query. An explicit ?view wins;
 * otherwise a ?date derives it from the day's relation to today; default is
 * today's live queue.
 */
export function parseQueueParams(
  params: URLSearchParams,
  now: Date = new Date()
): QueueQuery {
  const viewParam = params.get("view");
  const dateParam = params.get("date");

  let dayStart: Date | null = null;
  let dayEnd: Date | null = null;
  if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    const [y, m, d] = dateParam.split("-").map(Number);
    dayStart = new Date(y, m - 1, d, 0, 0, 0, 0);
    dayEnd = new Date(y, m - 1, d, 23, 59, 59, 999);
  }

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  let view: QueueView;
  if (viewParam === "upcoming" || viewParam === "past" || viewParam === "today") {
    view = viewParam;
  } else if (dayStart) {
    if (dayStart.getTime() < startOfToday.getTime()) view = "past";
    else if (dayStart.getTime() > startOfToday.getTime()) view = "upcoming";
    else view = "today";
  } else {
    view = "today";
  }

  return { view, dayStart, dayEnd, dateKey: dayStart ? dateKeyOf(dayStart) : dateKeyOf(now) };
}

type TodayLead = QueueLeadCore & { id: string; reviewCount: number | null; rating: number | null };

/**
 * Today's order. Due and overdue callbacks and follow-ups first (compareQueue):
 * a promised call outranks a bigger business. Then the cold calls, most reviews
 * first (compareProspects), id last so the list and its CSV are stable.
 *
 * A QUEUED lead is a cold call with no promise behind it: its nextActionAt only
 * records when it was approved or sent back to the queue. So it gets no due time
 * here, and every cold call lands in compareQueue's "queued" bucket together.
 * Membership (isInQueue) still reads the real dates, so a skip still defers.
 */
export function compareTodayLeads(a: TodayLead, b: TodayLead, now: Date): number {
  return (
    compareQueue(todayCore(a), todayCore(b), now) ||
    compareProspects({ reviews: a.reviewCount, rating: a.rating }, { reviews: b.reviewCount, rating: b.rating }) ||
    a.id.localeCompare(b.id)
  );
}

/** A lead as today's list ranks AND colours it: a cold call (QUEUED) has no due
 *  time, so it is never shown "overdue" just because it was approved yesterday. */
export function todayCore(l: QueueLeadCore): QueueLeadCore {
  return l.status === "QUEUED"
    ? { status: l.status, nextActionAt: null, followUpUntil: null }
    : { status: l.status, nextActionAt: l.nextActionAt, followUpUntil: l.followUpUntil };
}

/**
 * The operator's leads for this query, filtered/sorted/capped. Mirrors
 * /api/assets/library: the DB read is scoped to the user and the shaping is done
 * in JS, because queue membership depends on comparing several nullable dates
 * against "now" and reads far clearer here than as SQL.
 */
export async function selectQueueLeads(
  userId: string,
  q: QueueQuery,
  now: Date = new Date()
) {
  const businesses = await prisma.business.findMany({
    where: { userId, deletedAt: null },
    include: {
      callLogs: {
        where: { deletedAt: null },
        orderBy: { calledAt: "desc" },
        take: q.dayStart && q.view === "past" ? 20 : 1,
        select: { id: true, disposition: true, note: true, calledAt: true },
      },
    },
  });

  const inDay = (d: Date | null | undefined): boolean =>
    !!d &&
    !!q.dayStart &&
    !!q.dayEnd &&
    d.getTime() >= q.dayStart.getTime() &&
    d.getTime() <= q.dayEnd.getTime();

  const filtered = businesses.filter((b) => {
    // Under the review floor (crm.ts MIN_REVIEWS) is not a call at all — out of
    // today and upcoming, and so out of the CSV. Past is history: unchanged.
    if (q.view !== "past" && !isCallableProspect(b.reviewCount)) return false;
    const core = {
      status: b.status,
      nextActionAt: b.nextActionAt,
      followUpUntil: b.followUpUntil,
    };
    if (q.view === "upcoming") {
      // Scheduled ahead but not yet due, and not terminal.
      if (q.dayStart) {
        // Day-scoped: items whose next touch lands on that specific day.
        return inDay(b.nextActionAt) || inDay(b.followUpUntil);
      }
      if (isInQueue(core, now)) return false;
      const due = b.nextActionAt ?? b.followUpUntil;
      return Boolean(due && due.getTime() > now.getTime());
    }
    if (q.view === "past") {
      // Day-scoped: called on that specific day. Otherwise: ever called.
      if (q.dayStart) return b.callLogs.some((c) => inDay(c.calledAt));
      return b.callLogs.length > 0;
    }
    return isInQueue(core, now);
  });

  const sorted =
    q.view === "past"
      ? filtered.sort(
          (a, b) =>
            (b.callLogs[0]?.calledAt.getTime() ?? 0) -
            (a.callLogs[0]?.calledAt.getTime() ?? 0)
        )
      : q.view === "upcoming"
        ? filtered.sort((a, b) => {
            const da = (a.nextActionAt ?? a.followUpUntil)?.getTime() ?? Infinity;
            const db = (b.nextActionAt ?? b.followUpUntil)?.getTime() ?? Infinity;
            return da - db;
          })
        : filtered.sort((a, b) => compareTodayLeads(a, b, now));

  return sorted.slice(0, QUEUE_LIMIT);
}
