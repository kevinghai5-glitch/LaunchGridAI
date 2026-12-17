import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ASSET_PACKS_ENABLED } from "@/lib/constants";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/dashboard/TopBar";
import { DashboardBody } from "./DashboardBody";
import { computeCrmRollup } from "@/lib/crm-rollup";
import { compareProspects, gapsFor, isCallableProspect, reviewBand } from "@/lib/crm";

export const dynamic = "force-dynamic";

function relTime(d: Date): string {
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const days = Math.floor(h / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

// Build a cumulative time series from dated values for a sparkline.
// Returns [] when there is too little history to be meaningful.
function cumulativeSeries(points: { at: Date; value: number }[]): number[] {
  if (points.length < 2) return [];
  const sorted = [...points].sort((a, b) => a.at.getTime() - b.at.getTime());
  let running = 0;
  return sorted.map((p) => (running += p.value));
}

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const userId = session.user.id;

  const [
    businessCount,
    rollup,
    recentBusinesses,
    recentGenerations,
    recentSavedBiz,
    opportunityPool,
  ] = await Promise.all([
    prisma.business.count({ where: { userId, deletedAt: null } }),
    computeCrmRollup(userId),
    prisma.business.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
    prisma.generatedSystem.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        type: true,
        createdAt: true,
        businessId: true,
        business: { select: { name: true } },
      },
    }),
    prisma.business.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { name: true, city: true, address: true, createdAt: true },
    }),
    prisma.business.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: {
        id: true,
        name: true,
        city: true,
        address: true,
        website: true,
        rating: true,
        reviewCount: true,
      },
    }),
  ]);

  const totalMRR = rollup.totalMRR;
  const pipelineMRR = rollup.pipelineMRR;
  const wonCount = rollup.activeClients;
  const firstName = session.user.name?.split(" ")[0] ?? "there";

  const stageCounts = rollup.stageCounts;

  // ---- Real sparklines (cumulative MRR / pipeline over deal history) ----
  const sparkMRR = cumulativeSeries(
    rollup.won.map((w) => ({ at: w.at, value: w.monthlyValue }))
  );
  const sparkPipe = cumulativeSeries(rollup.pipelinePoints);

  // ---- Real unified activity feed ----
  type Activity = {
    kind: "signed" | "generated" | "saved";
    tone: "money" | "accent" | "neutral";
    actor: string;
    what: string;
    at: number;
    when: string;
    highlight?: boolean;
  };
  const events: Activity[] = [];

  for (const d of rollup.won) {
    events.push({
      kind: "signed",
      tone: "money",
      actor: d.name,
      what: `signed · $${d.monthlyValue.toLocaleString()}/mo`,
      at: d.at.getTime(),
      when: relTime(d.at),
      highlight: true,
    });
  }
  for (const g of recentGenerations) {
    if (g.type === "ASSETS" && !ASSET_PACKS_ENABLED) continue;
    const label = g.type === "ASSETS" ? "Growth Infrastructure Pack" : g.type === "LEAD" ? "Lead system" : "Content system";
    events.push({
      kind: "generated",
      tone: "accent",
      actor: "Studio",
      what: `shipped ${label} for ${g.business?.name ?? "a business"}`,
      at: g.createdAt.getTime(),
      when: relTime(g.createdAt),
    });
  }
  for (const b of recentSavedBiz) {
    events.push({
      kind: "saved",
      tone: "neutral",
      actor: "Radar",
      what: `saved ${b.name}${b.city ? ` · ${b.city}` : ""}`,
      at: b.createdAt.getTime(),
      when: relTime(b.createdAt),
    });
  }

  const activity = events
    .sort((a, b) => b.at - a.at)
    .slice(0, 6)
    .map(({ at, ...rest }) => rest);

  // ---- Top opportunities: callable leads, established businesses first ----
  // The same floor and order the generator and the queue use (crm.ts).
  const opportunities = opportunityPool
    .filter((b) => isCallableProspect(b.reviewCount))
    .sort((a, b) =>
      compareProspects({ reviews: a.reviewCount, rating: a.rating }, { reviews: b.reviewCount, rating: b.rating })
    )
    .slice(0, 3)
    .map((b) => ({
      band: reviewBand(b.reviewCount)!,
      name: b.name,
      city: b.city ?? b.address ?? "—",
      weakness: gapsFor(b.rating ?? 0, Boolean(b.website)).join(", "),
    }));

  // ---- Real recent generations list ----
  const wonBizIds = rollup.wonBizIds;
  const generations = recentGenerations.slice(0, 4).map((g) => {
    const label = g.type === "ASSETS" ? "Growth Infrastructure Pack" : g.type === "LEAD" ? "Lead system" : "Content system";
    return {
      title: label,
      sub: g.business?.name ?? "—",
      time: relTime(g.createdAt),
      closed: g.businessId ? wonBizIds.has(g.businessId) : false,
    };
  });

  return (
    <>
      <TopBar title="Home" />
      <DashboardBody
        firstName={firstName}
        totalMRR={totalMRR}
        pipelineMRR={pipelineMRR}
        wonCount={wonCount}
        businessCount={businessCount}
        stageCounts={stageCounts}
        sparkMRR={sparkMRR}
        sparkPipe={sparkPipe}
        activity={activity}
        opportunities={opportunities}
        generations={generations}
        recentBusinesses={recentBusinesses.map((b) => ({
          id: b.id,
          name: b.name,
          industry: b.industry ?? "—",
          city: b.city ?? b.address ?? "—",
          rating: b.rating ?? 0,
          status: "saved",
        }))}
      />
    </>
  );
}
