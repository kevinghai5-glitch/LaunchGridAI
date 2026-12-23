/** GET ?run=&lane=&status= → the rows with a published email, as a CSV for
 *  the email tool. A guessed address is never in it. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isStatus, laneOf } from "@/lib/broker";
import { brokerCsv } from "@/lib/broker-io";
import { torontoDateKey } from "@/lib/lead-csv";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const lane = laneOf(q.get("lane") ?? "")?.id;
  const status = q.get("status");
  const csv = await brokerCsv(session.user.id, { runId: q.get("run") || undefined, lane, status: isStatus(status) ? status : undefined });
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="broker-${lane ?? "all"}-${torontoDateKey(new Date())}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
