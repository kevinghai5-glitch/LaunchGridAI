/** PUT { first, followUp } → { templates } — save this user's two DMs. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { savePartnerTemplates } from "@/lib/partner-io";
import { MAX_TEMPLATE } from "@/lib/partner-leads";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  first: z.string().trim().min(1).max(MAX_TEMPLATE),
  followUp: z.string().trim().min(1).max(MAX_TEMPLATE),
});

export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: `Both DMs need some text, up to ${MAX_TEMPLATE} characters.` }, { status: 400 });
  return NextResponse.json({ templates: await savePartnerTemplates(session.user.id, parsed.data) });
}
