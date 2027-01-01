/** PUT { itSubject, itEmail, … } → { messages } — save this user's Broker texts. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { checkMessages } from "@/lib/broker-messages";
import { saveBrokerMessages } from "@/lib/broker-messages-io";

export const dynamic = "force-dynamic";

const text = z.string().max(5000);
const bodySchema = z.object({
  itSubject: text,
  itEmail: text,
  itAccepted: text,
  itDay7: text,
  freightSubject: text,
  freightEmail: text,
  footer: text,
  inboxA: text,
  inboxB: text,
});

export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  const messages = parsed.success ? checkMessages(parsed.data) : "Every box needs some text.";
  if (typeof messages === "string") return NextResponse.json({ error: messages }, { status: 400 });
  return NextResponse.json({ messages: await saveBrokerMessages(session.user.id, messages) });
}
