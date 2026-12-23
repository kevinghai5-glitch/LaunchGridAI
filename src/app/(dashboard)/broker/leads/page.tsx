import Link from "next/link";
import { getServerSession } from "next-auth";
import { ArrowLeft, Handshake } from "lucide-react";
import { TopBar } from "@/components/dashboard/TopBar";
import { authOptions } from "@/lib/auth";
import { laneOf } from "@/lib/broker";
import { brokerLists, brokerRows } from "@/lib/broker-io";
import { BrokerList } from "./broker-list";

export const dynamic = "force-dynamic";

const when = (d: Date): string =>
  d.toLocaleString("en-US", { timeZone: "America/Toronto", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// The board: one tab per press of Find, newest first, and that list's
// companies underneath as a table. Same tabs as the LinkedIn leads board.
export default async function BrokerLeads({ searchParams }: { searchParams: { run?: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return null;
  const lists = await brokerLists(session.user.id);
  const open = lists.find((l) => l.id === searchParams.run) ?? lists[0];
  const rows = open ? await brokerRows(session.user.id, open.id) : [];
  const label = (lane: string): string => laneOf(lane)?.label ?? lane;

  return (
    <>
      <TopBar title="Broker" subtitle="All leads" />
      <div key={open?.id} className="rise" style={{ width: "100%", padding: "40px 40px 80px", maxWidth: 1640, margin: "0 auto" }}>
        <Link className="lg-btn lg-btn-secondary" href="/broker" style={{ marginBottom: 24 }}>
          <ArrowLeft size={14} strokeWidth={1.8} /> Back
        </Link>
        {!open ? (
          <div className="surface flex flex-col items-center" style={{ padding: "64px 24px", gap: 16, textAlign: "center" }}>
            <Handshake size={40} strokeWidth={1.4} style={{ color: "var(--text-3)" }} />
            <div style={{ fontSize: 15, color: "var(--text-2)" }}>No companies yet.</div>
            <Link className="lg-btn lg-btn-primary" href="/broker">
              Find some
            </Link>
          </div>
        ) : (
          <>
            <nav aria-label="Lists" className="flex" style={{ gap: 8, marginBottom: 24, paddingBottom: 8, overflowX: "auto" }}>
              {lists.map((l) => (
                <Link
                  key={l.id}
                  href={`/broker/leads?run=${l.id}`}
                  aria-current={l.id === open.id ? "page" : undefined}
                  className={`lg-btn ${l.id === open.id ? "lg-btn-primary" : "lg-btn-chip"}`}
                  style={{ flex: "none", height: "auto", padding: "8px 14px", display: "block", textAlign: "left", whiteSpace: "nowrap" }}
                >
                  <span style={{ display: "block", fontSize: 14, lineHeight: "20px" }}>{label(l.lane)}</span>
                  <span style={{ display: "block", fontSize: 12, lineHeight: "16px", opacity: 0.7 }}>
                    {l.count} · {when(l.createdAt)}
                  </span>
                </Link>
              ))}
            </nav>
            <BrokerList runId={open.id} lane={open.lane} rows={rows} />
          </>
        )}
      </div>
    </>
  );
}
