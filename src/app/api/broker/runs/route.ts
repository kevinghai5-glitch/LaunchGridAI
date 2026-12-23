/** POST { lane, target } → { run } — start a Broker run, or get back the one
 *  already going. Nothing is searched here; the step route does that. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { MAX_TARGET, laneOf } from "@/lib/broker";
import { brokerReady, startBrokerRun } from "@/lib/broker-io";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  lane: z.string().refine((l) => Boolean(laneOf(l))),
  target: z.number().int().min(1).max(MAX_TARGET),
});

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: `Pick a lane and a number from 1 to ${MAX_TARGET}.` }, { status: 400 });
  if (!brokerReady()) return NextResponse.json({ error: "No search key is set up. Add SERPAPI_API_KEY or SERPER_API_KEY." }, { status: 503 });
  return NextResponse.json({ run: await startBrokerRun(session.user.id, parsed.data.lane, parsed.data.target) });
}
