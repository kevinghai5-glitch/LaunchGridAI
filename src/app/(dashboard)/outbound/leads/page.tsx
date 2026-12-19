import { MIN_NETWORK } from "@/lib/linkedin-leads";
import Link from "next/link";
import { getServerSession } from "next-auth";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { TopBar } from "@/components/dashboard/TopBar";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LinkedinMark } from "../linkedin-mark";

export const dynamic = "force-dynamic";

const when = (d: Date): string =>
  d.toLocaleString("en-US", { timeZone: "America/Toronto", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// Why they're worth messaging: the size of their network, as LinkedIn puts it.
const network = (l: { connections: number | null; followers: number | null }): string | null =>
  l.connections !== null && l.connections >= Math.min(l.followers ?? 0, MIN_NETWORK)
    ? `${l.connections >= 500 ? "500+" : l.connections} connections`
    : l.followers !== null
      ? `${l.followers.toLocaleString("en-US")} followers`
      : null;

// The board: one tab per press of Generate, newest first, and that run's
// people underneath, best connected first. A name turns green once opened.
export default async function LinkedinBoard({ searchParams }: { searchParams: { run?: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return null;
  const runs = await prisma.linkedinRun.findMany({
    where: { userId: session.user.id, deletedAt: null, leads: { some: { deletedAt: null } } },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { leads: { where: { deletedAt: null } } } } },
  });
  const open = runs.find((r) => r.id === searchParams.run) ?? runs[0];
  const leads = open
    ? await prisma.linkedinLead.findMany({
        where: { runId: open.id, deletedAt: null },
        orderBy: [{ connections: { sort: "desc", nulls: "last" } }, { followers: { sort: "desc", nulls: "last" } }, { id: "asc" }],
      })
    : [];

  return (
    <>
      <TopBar title="Outbound" subtitle="All leads" />
      <div key={open?.id} className="rise" style={{ width: "100%", padding: "40px 40px 80px", maxWidth: 960, margin: "0 auto" }}>
        <Link className="lg-btn lg-btn-secondary" href="/outbound" style={{ marginBottom: 24 }}>
          <ArrowLeft size={14} strokeWidth={1.8} /> Back
        </Link>
        {!open ? (
          <div className="surface flex flex-col items-center" style={{ padding: "64px 24px", gap: 16, textAlign: "center" }}>
            <LinkedinMark size={40} />
            <div style={{ fontSize: 15, color: "var(--text-2)" }}>No leads yet.</div>
            <Link className="lg-btn lg-btn-primary" href="/outbound">
              Generate some
            </Link>
          </div>
        ) : (
          <>
            <nav aria-label="Generations" className="flex" style={{ gap: 8, marginBottom: 24, paddingBottom: 8, overflowX: "auto" }}>
              {runs.map((r) => (
                <Link
                  key={r.id}
                  href={`/outbound/leads?run=${r.id}`}
                  aria-current={r.id === open.id ? "page" : undefined}
                  className={`lg-btn ${r.id === open.id ? "lg-btn-primary" : "lg-btn-chip"}`}
                  style={{ flex: "none", height: "auto", padding: "8px 14px", display: "block", textAlign: "left", whiteSpace: "nowrap" }}
                >
                  <span style={{ display: "block", fontSize: 14, lineHeight: "20px" }}>{r.niche}</span>
                  <span style={{ display: "block", fontSize: 12, lineHeight: "16px", opacity: 0.7 }}>
                    {r._count.leads} · {when(r.createdAt)}
                  </span>
                </Link>
              ))}
            </nav>
            <ol className="surface" aria-label={`${open.niche} leads`} style={{ margin: 0, padding: 0, listStyle: "none", overflow: "hidden" }}>
              {leads.map((l, i) => (
                <li key={l.id} style={{ borderTop: i ? "1px solid var(--line)" : undefined }}>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="lg-lead row-hover flex items-center" style={{ gap: 16, padding: "14px 20px" }}>
                    <LinkedinMark size={24} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 15, lineHeight: "22px", fontWeight: 500 }}>{l.name}</span>
                      <span style={{ display: "block", fontSize: 13, lineHeight: "18px", color: "var(--text-3)" }}>
                        {l.role}
                        {l.location && ` · ${l.location}`}
                      </span>
                    </span>
                    <span className="tnum" style={{ flex: "none", fontSize: 13, color: "var(--text-3)" }}>
                      {network(l)}
                    </span>
                    <span className="flex items-center" style={{ flex: "none", gap: 4, fontSize: 13, fontWeight: 500, color: "var(--text-3)" }}>
                      Open <ArrowUpRight size={14} strokeWidth={1.8} />
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </>
  );
}
