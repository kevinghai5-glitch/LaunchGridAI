/** POST { type, target } → { run } — start finding Instagram partners, or get
 *  back the run already going. Nothing is searched here; the step route does. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { partnersReady, startPartnerRun } from "@/lib/partner-io";
import { MAX_TARGET, typeOf } from "@/lib/partner-leads";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  type: z.string().refine((t) => Boolean(typeOf(t))),
  target: z.number().int().min(1).max(MAX_TARGET),
});

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: `Pick a type and a number from 1 to ${MAX_TARGET}.` }, { status: 400 });
  if (!partnersReady()) return NextResponse.json({ error: "No search key is set up. Add SERPAPI_API_KEY or SERPER_API_KEY." }, { status: 503 });
  return NextResponse.json({ run: await startPartnerRun(session.user.id, parsed.data.type, parsed.data.target) });
}
