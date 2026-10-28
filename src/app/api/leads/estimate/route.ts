/** POST { channel, target } → { estimate } — what a run of N would cost,
 *  expected and at most, net of what the cache already holds. Reads the
 *  database only; nothing is billed. The maximum is the run's hard cap. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { estimateRun, leadRequestSchema, tallyCache } from "@/lib/lead-gen";
import { prismaLeadIO } from "@/lib/lead-io";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = leadRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "channel and a whole-number target are required" }, { status: 400 });
  const { channel, target } = parsed.data;
  const tally = await tallyCache(channel, target, prismaLeadIO(session.user.id));
  return NextResponse.json({ estimate: estimateRun(channel, target, tally) });
}
