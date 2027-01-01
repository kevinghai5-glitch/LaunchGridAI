import { getServerSession } from "next-auth";
import { Handshake } from "lucide-react";
import { TopBar } from "@/components/dashboard/TopBar";
import { PipelineSheet } from "@/components/pipeline/PipelineSheet";
import { authOptions } from "@/lib/auth";
import { openEmailCount } from "@/lib/broker-io";
import { dayFromUrl } from "@/lib/pipeline";
import { pipelineView } from "@/lib/pipeline-io";
import { FindEmails } from "./find-emails";

export const dynamic = "force-dynamic";

// The Broker pipeline: every company a list has handed over. The same person
// gets both, a LinkedIn request first and then an email, and each is ticked
// beside the stage once it is sent. The stage is the company's one status.
export default async function BrokerPipeline({ searchParams }: { searchParams: { day?: string; tab?: string } }) {
  const session = await getServerSession(authOptions);
  // It opens on every date. One day is picked at the top. All of them are
  // loaded: when somebody accepts, the browser's own search has to find them.
  const view = session ? await pipelineView(session.user.id, "broker", { day: dayFromUrl(searchParams.day), tab: searchParams.tab, limit: 5000 }) : null;
  if (!session || !view) return null;
  const emails = await openEmailCount(session.user.id, view.day);
  return (
    <>
      <TopBar title="Broker" subtitle="Pipeline" />
      <PipelineSheet initial={view} path="/broker/pipeline" back="/broker" mark={<Handshake size={26} strokeWidth={1.5} aria-hidden style={{ flex: "none", color: "var(--text-2)" }} />} tools={<FindEmails count={emails} day={view.day} />} />
    </>
  );
}
