/** GET → the run's CSV, byte for byte as it was built when the run finished
 *  (stored on the run), so any past file downloads again. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const run = await prisma.leadRun.findFirst({
    where: { id: params.id, userId: session.user.id },
    select: { csv: true, fileName: true },
  });
  if (!run?.csv || !run.fileName) return NextResponse.json({ error: "No file for this run" }, { status: 404 });
  return new NextResponse(run.csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${run.fileName.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
