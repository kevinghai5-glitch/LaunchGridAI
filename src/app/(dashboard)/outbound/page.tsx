import { getServerSession } from "next-auth";
import { TopBar } from "@/components/dashboard/TopBar";
import { PipelinePreview } from "@/components/pipeline/PipelinePreview";
import { authOptions } from "@/lib/auth";
import { LEAD_LISTS_ENABLED } from "@/lib/constants";
import { latestLinkedinRun } from "@/lib/linkedin-io";
import { pipelineView } from "@/lib/pipeline-io";
import { LeadGeneratorCard } from "./lead-generator-card";
import { LinkedinGenerator } from "./linkedin-generator";
import { OutboundTabs } from "./outbound-tabs";

export const dynamic = "force-dynamic";

// The LinkedIn page of the Outbound tab: the finder, then its pipeline in small
// (the five rows to deal with first). Instagram partners are the other page,
// ./instagram; the switch between the two is at the top.
export default async function OutboundPage() {
  const session = await getServerSession(authOptions);
  const [latest, pipeline] = session
    ? await Promise.all([latestLinkedinRun(session.user.id), pipelineView(session.user.id, "linkedin", { limit: 5 })])
    : [null, null];
  return (
    <>
      <TopBar title="Outbound" subtitle="LinkedIn leads" />
      <div className="rise" style={{ width: "100%", padding: "40px 40px 80px", maxWidth: 960, margin: "0 auto" }}>
        <OutboundTabs current="linkedin" />
        <LinkedinGenerator latest={latest} />
        {pipeline && <PipelinePreview view={pipeline} href="/outbound/pipeline" empty="No leads yet. Generate some above." />}
        {LEAD_LISTS_ENABLED && <LeadGeneratorCard />}
      </div>
    </>
  );
}
