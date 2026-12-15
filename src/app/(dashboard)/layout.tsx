import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { computeCrmRollup } from "@/lib/crm-rollup";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { MotivationPopup } from "@/components/dashboard/MotivationPopup";
import { ThemeShell } from "@/components/dashboard/ThemeShell";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/login");
  }

  // The Opportunities page only ever shows ONE niche's un-triaged batch — the
  // most recently generated one (see api/opportunities/daily GET). The sidebar
  // badge must mirror exactly that, or it inflates with stale SUGGESTED leads
  // from older niche generations the page never displays. So scope the count to
  // the latest niche's batch, not every SUGGESTED+DAILY row ever generated.
  const latestSuggested = await prisma.business.findFirst({
    where: { userId: session.user.id, status: "SUGGESTED", source: "DAILY", deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: { industry: true },
  });

  // MRR / pipeline / clients come from the CANONICAL source (Business.status),
  // not the never-populated Deal table that rendered $0.
  const [rollup, opportunityCount] = await Promise.all([
    computeCrmRollup(session.user.id),
    // Un-triaged batch for the latest niche only — matches what Opportunities
    // shows. 0 when there's no current batch (e.g. everything's been triaged
    // or cleared), so the badge disappears instead of showing stale leftovers.
    latestSuggested?.industry
      ? prisma.business.count({
          where: {
            userId: session.user.id,
            status: "SUGGESTED",
            source: "DAILY",
            industry: latestSuggested.industry,
            deletedAt: null,
          },
        })
      : Promise.resolve(0),
  ]);
  const totalMRR = rollup.totalMRR;
  const pipelineMRR = rollup.pipelineMRR;
  const activeClients = rollup.activeClients;
  const pipelineCount = rollup.pipelineCount;

  // ── THE THEME FENCE ────────────────────────────────────────────────────────
  // ThemeShell renders `.lg-app`, the one element the operator theme hangs off.
  // It is here and not in the root layout because the root layout is shared with
  // the pages a prospect opens.
  //
  // `lg-dashboard` carries min-width: 1320px, which the operator's tables need.
  // It is a SEPARATE class from lg-app on purpose: /login is inside the fence too
  // and has to fit a phone.
  return (
    <ThemeShell
      className="lg-dashboard flex"
      initialTheme={parseTheme(cookies().get(THEME_COOKIE)?.value)}
    >
      <Sidebar
        totalMRR={totalMRR}
        pipelineMRR={pipelineMRR}
        activeClients={activeClients}
        opportunityCount={opportunityCount}
        pipelineCount={pipelineCount}
        userName={session.user.name ?? "Account"}
        userPlan={session.user.plan === "pro" ? "Operator" : "Free"}
      />
      <main className="flex-1 min-w-0 flex flex-col">{children}</main>
      <MotivationPopup />
    </ThemeShell>
  );
}
