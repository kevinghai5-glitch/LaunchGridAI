/** POST { day, from } → { left, found, next, later?, busy? } — one step of
 *  "Find emails" on the Broker pipeline: up to three companies whose address a
 *  free source could still find or confirm. `day` is the day the pipeline is
 *  showing (null: every date), `from` is the last step's `next`. The button
 *  calls it until `next` is null. It spends no search. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { stepBrokerEmails } from "@/lib/broker-io";
import { isDay } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({ day: z.string().refine(isDay).nullable(), from: z.string().max(140).nullable() });

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await stepBrokerEmails(session.user.id, parsed.data.day, parsed.data.from));
}
