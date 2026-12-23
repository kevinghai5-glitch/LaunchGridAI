/** POST { niche, target } → { run } — start finding LinkedIn leads, or get back
 *  the run already going. Nothing is searched here; the step route does that. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { linkedinReady, startLinkedinRun } from "@/lib/linkedin-io";
import { MAX_TARGET, nicheOf } from "@/lib/linkedin-leads";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  niche: z.string().refine((n) => Boolean(nicheOf(n))),
  target: z.number().int().min(1).max(MAX_TARGET),
});

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: `Pick an industry and a number from 1 to ${MAX_TARGET}.` }, { status: 400 });
  if (!linkedinReady()) return NextResponse.json({ error: "No search key is set up. Add SERPAPI_API_KEY or SERPER_API_KEY." }, { status: 503 });
  return NextResponse.json({ run: await startLinkedinRun(session.user.id, parsed.data.niche, parsed.data.target) });
}
