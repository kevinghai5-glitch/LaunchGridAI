import { getServerSession } from "next-auth";
import { Handshake } from "lucide-react";
import { TopBar } from "@/components/dashboard/TopBar";
import { PipelineSheet } from "@/components/pipeline/PipelineSheet";
import { authOptions } from "@/lib/auth";
import { dayFromUrl, dayOf } from "@/lib/pipeline";
import { pipelineView } from "@/lib/pipeline-io";

export const dynamic = "force-dynamic";

// The Broker pipeline: every company a list has handed over. The same person
// gets both: a LinkedIn request first, then an email. The stage here is the
// company's one status; the board at ../leads reads and writes it too.
export default async function BrokerPipeline({ searchParams }: { searchParams: { day?: string; tab?: string } }) {
  const session = await getServerSession(authOptions);
  // It opens on today's companies. Another day, or every date, is picked at the top.
  const now = new Date();
  const view = session ? await pipelineView(session.user.id, "broker", { day: dayFromUrl(searchParams.day, dayOf(now)), tab: searchParams.tab }, now) : null;
  if (!view) return null;
  return (
    <>
      <TopBar title="Broker" subtitle="Pipeline" />
      <PipelineSheet initial={view} path="/broker/pipeline" back="/broker" mark={<Handshake size={26} strokeWidth={1.5} aria-hidden style={{ flex: "none", color: "var(--text-2)" }} />} />
    </>
  );
}
