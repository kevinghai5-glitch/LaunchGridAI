/** The Lead generator's runs.
 *
 *  GET → { runs } — the latest runs per channel, newest first: a running one
 *        resumes polling when the card mounts, a finished one re-downloads.
 *  POST { channel, target } → { run } — start a run. REFUSES (402) when the
 *        live Outscraper balance is below the run's maximum, and (409) while a
 *        run of the same channel is still going. Nothing is billed here: the
 *        first step submits the first task.
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LEAD_CHANNELS, estimateRun, initialRunState, leadRequestSchema, runView, startDecision, tallyCache } from "@/lib/lead-gen";
import { prismaLeadIO } from "@/lib/lead-io";
import { fetchBalance, outscraperConfigured } from "@/lib/outscraper";

export const dynamic = "force-dynamic";

const RUNS_PER_CHANNEL = 5;
const viewSelect = {
  id: true, channel: true, target: true, status: true, state: true, rowCount: true, fileName: true, createdAt: true, finishedAt: true,
} as const;

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const lists = await Promise.all(
    LEAD_CHANNELS.map((channel) =>
      prisma.leadRun.findMany({
        where: { userId: session.user.id, channel },
        orderBy: { createdAt: "desc" },
        take: RUNS_PER_CHANNEL,
        select: viewSelect,
      })
    )
  );
  return NextResponse.json({ runs: lists.flat().map(runView) });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = leadRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "channel and a whole-number target are required" }, { status: 400 });
  if (!outscraperConfigured()) return NextResponse.json({ error: "OUTSCRAPER_API_KEY not configured" }, { status: 503 });
  const { channel, target } = parsed.data;
  const userId = session.user.id;

  const running = await prisma.leadRun.findFirst({ where: { userId, channel, status: "running" }, select: { id: true } });
  if (running) return NextResponse.json({ error: `A ${channel} run is already in progress.` }, { status: 409 });

  const estimate = estimateRun(channel, target, await tallyCache(channel, target, prismaLeadIO(userId)));
  const balance = await fetchBalance().catch(() => null);
  const gate = startDecision(balance, estimate);
  if (!gate.ok) return NextResponse.json({ error: gate.reason, balance, estimate }, { status: 402 });

  const run = await prisma.leadRun.create({
    data: { userId, channel, target, status: "running", state: initialRunState(estimate) },
    select: viewSelect,
  });
  return NextResponse.json({ run: runView(run), balance, estimate });
}
