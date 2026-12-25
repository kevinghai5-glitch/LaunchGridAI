/** PATCH { cleared } → { ok } — clear a company, or bring it back. Clearing
 *  keeps the row, so the company is never found again. Its stage is changed in
 *  the pipeline, and only there (api/pipeline/broker). */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { clearBrokerCompany } from "@/lib/broker-io";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ cleared: z.boolean() });

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  const ok = await clearBrokerCompany(session.user.id, params.id, parsed.data.cleared);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
