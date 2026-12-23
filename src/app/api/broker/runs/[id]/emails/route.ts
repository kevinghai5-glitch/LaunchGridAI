/** POST → { left, moved, busy? } — one step of finishing a list's addresses
 *  from the free sources: up to three rows. The board calls it until nothing
 *  is left or nothing moves. It spends no search. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { stepBrokerEmails } from "@/lib/broker-io";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const outcome = await stepBrokerEmails(session.user.id, params.id);
  return outcome ? NextResponse.json(outcome) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
