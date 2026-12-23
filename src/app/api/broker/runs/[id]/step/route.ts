/** POST → { run, waitMs?, failed? } — one step of a Broker run: up to three
 *  companies filled in, or one search for more. The Broker page calls it until
 *  the run is done. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { stepBrokerRun } from "@/lib/broker-io";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const outcome = await stepBrokerRun(session.user.id, params.id);
  return outcome ? NextResponse.json(outcome) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
