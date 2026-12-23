import { getServerSession } from "next-auth";
import { TopBar } from "@/components/dashboard/TopBar";
import { PipelinePreview } from "@/components/pipeline/PipelinePreview";
import { authOptions } from "@/lib/auth";
import { LEAD_LISTS_ENABLED } from "@/lib/constants";
import { latestLinkedinRun } from "@/lib/linkedin-io";
import { latestPartnerRun } from "@/lib/partner-io";
import { pipelineView } from "@/lib/pipeline-io";
import { LeadGeneratorCard } from "./lead-generator-card";
import { LinkedinGenerator } from "./linkedin-generator";
import { PartnerGenerator } from "./partner-generator";

export const dynamic = "force-dynamic";

// Two sections, each a finder and then its pipeline in small (the five rows to
// deal with first): LinkedIn leads, then Instagram partners. The two pipelines
// never mix.
export default async function OutboundPage() {
  const session = await getServerSession(authOptions);
  const [latest, pipeline, partnerRun, partnerPipeline] = session
    ? await Promise.all([
        latestLinkedinRun(session.user.id),
        pipelineView(session.user.id, "linkedin", { limit: 5 }),
        latestPartnerRun(session.user.id),
        pipelineView(session.user.id, "instagram", { limit: 5 }),
      ])
    : [null, null, null, null];
  return (
    <>
      <TopBar title="Outbound" subtitle="LinkedIn leads and partners" />
      <div className="rise" style={{ width: "100%", padding: "40px 40px 80px", maxWidth: 960, margin: "0 auto" }}>
        <LinkedinGenerator latest={latest} />
        {pipeline && <PipelinePreview view={pipeline} href="/outbound/pipeline" empty="No leads yet. Generate some above." />}
        <PartnerGenerator latest={partnerRun} />
        {partnerPipeline && <PipelinePreview view={partnerPipeline} href="/outbound/partners/pipeline" empty="No accounts yet. Find some above." />}
        {LEAD_LISTS_ENABLED && <LeadGeneratorCard />}
      </div>
    </>
  );
}
