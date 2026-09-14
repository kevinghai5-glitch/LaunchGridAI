/** The setter roster — who dials which niche in which regions, how many a week.
 *
 *  GET → { assignments, saved }  the stored roster, or the default five with
 *                                 saved=false when nothing has been stored yet
 *                                 (or what was stored no longer parses)
 *  PUT { assignments } → { assignments }  replace the roster wholesale
 *
 *  Stored as one JSON list on the User row and validated against the same zod
 *  schema in both directions, so nothing shaped wrong can reach the batch
 *  builder. See src/lib/sdr-batches.ts for the schema and the split it drives.
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_SDR_ASSIGNMENTS,
  parseAssignments,
  sdrAssignmentsSchema,
} from "@/lib/sdr-batches";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { sdrAssignments: true },
  });
  const stored = parseAssignments(user?.sdrAssignments);
  return NextResponse.json({
    assignments: stored ?? DEFAULT_SDR_ASSIGNMENTS,
    saved: stored !== null,
  });
}

export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { assignments?: unknown } | null;
  const parsed = sdrAssignmentsSchema.safeParse(body?.assignments);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `Roster line ${Number(issue?.path[0] ?? 0) + 1}: ${issue?.message ?? "invalid"}` },
      { status: 400 }
    );
  }

  await prisma.user.update({
    where: { id: session.user.id },
    data: { sdrAssignments: parsed.data },
  });
  return NextResponse.json({ assignments: parsed.data, saved: true });
}
