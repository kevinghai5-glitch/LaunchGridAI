/** POST → { run, waitMs?, failed? } — one step of a partner run: at most one
 *  search. The Outbound page calls it until the run is done. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { stepPartnerRun } from "@/lib/partner-io";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const outcome = await stepPartnerRun(session.user.id, params.id);
  return outcome ? NextResponse.json(outcome) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
