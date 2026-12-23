import Link from "next/link";
import { getServerSession } from "next-auth";
import { ArrowLeft } from "lucide-react";
import { TopBar } from "@/components/dashboard/TopBar";
import { authOptions } from "@/lib/auth";
import { partnerTemplates } from "@/lib/partner-io";
import { typeOf } from "@/lib/partner-leads";
import { prisma } from "@/lib/prisma";
import { InstagramMark } from "../../instagram-mark";
import { PartnerList } from "./partner-list";

export const dynamic = "force-dynamic";

const when = (d: Date): string =>
  d.toLocaleString("en-US", { timeZone: "America/Toronto", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// The board: one tab per press of Find, newest first, and that run's accounts
// underneath, biggest following first. The profile opens in the browser; the
// server never fetches instagram.com.
export default async function PartnerBoard({ searchParams }: { searchParams: { run?: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return null;
  const [runs, templates] = await Promise.all([
    prisma.partnerRun.findMany({
      where: { userId: session.user.id, deletedAt: null, leads: { some: { deletedAt: null } } },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { leads: { where: { deletedAt: null } } } } },
    }),
    partnerTemplates(session.user.id),
  ]);
  const open = runs.find((r) => r.id === searchParams.run) ?? runs[0];
  const rows = open
    ? await prisma.partnerLead.findMany({
        where: { userId: session.user.id, runId: open.id, deletedAt: null },
        orderBy: [{ followers: { sort: "desc", nulls: "last" } }, { id: "asc" }],
        select: { id: true, handle: true, url: true, name: true, type: true, followers: true, bio: true, website: true },
      })
    : [];

  return (
    <>
      <TopBar title="Outbound" subtitle="All partners" />
      <div key={open?.id} className="rise" style={{ width: "100%", padding: "40px 40px 80px", maxWidth: 1320, margin: "0 auto" }}>
        <Link className="lg-btn lg-btn-secondary" href="/outbound/instagram" style={{ marginBottom: 24 }}>
          <ArrowLeft size={14} strokeWidth={1.8} /> Back
        </Link>
        {!open ? (
          <div className="surface flex flex-col items-center" style={{ padding: "64px 24px", gap: 16, textAlign: "center" }}>
            <InstagramMark size={40} />
            <div style={{ fontSize: 15, color: "var(--text-2)" }}>No accounts yet.</div>
            <Link className="lg-btn lg-btn-primary" href="/outbound/instagram">
              Find some
            </Link>
          </div>
        ) : (
          <>
            <nav aria-label="Runs" className="flex" style={{ gap: 8, marginBottom: 24, paddingBottom: 8, overflowX: "auto" }}>
              {runs.map((r) => (
                <Link
                  key={r.id}
                  href={`/outbound/instagram/partners?run=${r.id}`}
                  aria-current={r.id === open.id ? "page" : undefined}
                  className={`lg-btn ${r.id === open.id ? "lg-btn-primary" : "lg-btn-chip"}`}
                  style={{ flex: "none", height: "auto", padding: "8px 14px", display: "block", textAlign: "left", whiteSpace: "nowrap" }}
                >
                  <span style={{ display: "block", fontSize: 14, lineHeight: "20px" }}>{typeOf(r.type)?.label ?? r.type}</span>
                  <span style={{ display: "block", fontSize: 12, lineHeight: "16px", opacity: 0.7 }}>
                    {r._count.leads} · {when(r.createdAt)}
                  </span>
                </Link>
              ))}
            </nav>
            <PartnerList rows={rows} templates={templates} />
          </>
        )}
      </div>
    </>
  );
}
