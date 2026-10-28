/** POST → { run } — ONE bounded step of a Lead generator run (lead-gen.ts
 *  stepRun): read each pending Outscraper task once and store what finished,
 *  then submit what comes next, or finish. It never waits on Outscraper — the
 *  card calls it every few seconds until the run is done.
 *
 *  A step holds the run's lease (LeadRun.lockedUntil) while it works, so a
 *  second tab polling the same run gets the run back untouched instead of
 *  submitting the same task twice. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LEAD_CHANNELS, runView, stepRun, type LeadChannel } from "@/lib/lead-gen";
import { acquireRun, commitStep, prismaLeadIO, releaseRun } from "@/lib/lead-io";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const viewSelect = {
  id: true, channel: true, target: true, status: true, state: true, rowCount: true, fileName: true, createdAt: true, finishedAt: true,
} as const;

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const run = await acquireRun(userId, params.id);
  if (run && (LEAD_CHANNELS as readonly string[]).includes(run.channel)) {
    try {
      const result = await stepRun({ channel: run.channel as LeadChannel, target: run.target, state: run.parsed }, prismaLeadIO(userId));
      await commitStep(userId, run, result);
    } catch (e) {
      await releaseRun(userId, run.id);
      return NextResponse.json({ error: e instanceof Error ? e.message : "Step failed" }, { status: 500 });
    }
  } else if (run) {
    await releaseRun(userId, run.id);
  }

  const now = await prisma.leadRun.findFirst({ where: { id: params.id, userId }, select: viewSelect });
  if (!now) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ run: runView(now) });
}
