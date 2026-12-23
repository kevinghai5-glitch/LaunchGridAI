/** PATCH { status } or { cleared } → { ok } — move a company along, or clear
 *  it off the board. Clearing keeps the row, so the company never comes back. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { isStatus } from "@/lib/broker";
import { updateBrokerCompany } from "@/lib/broker-io";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({ status: z.string().refine(isStatus).optional(), cleared: z.boolean().optional() })
  .refine((b) => b.status !== undefined || b.cleared !== undefined);

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  const { status, cleared } = parsed.data;
  const ok = await updateBrokerCompany(session.user.id, params.id, { ...(status && isStatus(status) ? { status } : {}), cleared });
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
