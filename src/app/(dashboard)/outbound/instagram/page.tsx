import { getServerSession } from "next-auth";
import { TopBar } from "@/components/dashboard/TopBar";
import { PipelinePreview } from "@/components/pipeline/PipelinePreview";
import { authOptions } from "@/lib/auth";
import { latestPartnerRun } from "@/lib/partner-io";
import { pipelineView } from "@/lib/pipeline-io";
import { OutboundTabs } from "../outbound-tabs";
import { PartnerGenerator } from "./partner-generator";

export const dynamic = "force-dynamic";

// The Instagram page of the Outbound tab: accounts that can send roofers. This
// page finds them, ./partners keeps every list, and ./pipeline is what happened
// with each and what to do next. Followed and DMed by hand; nothing here does
// either. LinkedIn is the other page, /outbound.
export default async function OutboundInstagramPage() {
  const session = await getServerSession(authOptions);
  const [latest, pipeline] = session
    ? await Promise.all([latestPartnerRun(session.user.id), pipelineView(session.user.id, "instagram", { limit: 5 })])
    : [null, null];
  return (
    <>
      <TopBar title="Outbound" subtitle="Instagram partners" />
      <div className="rise" style={{ width: "100%", padding: "40px 40px 80px", maxWidth: 960, margin: "0 auto" }}>
        <OutboundTabs current="instagram" />
        <PartnerGenerator latest={latest} />
        {pipeline && <PipelinePreview view={pipeline} href="/outbound/instagram/pipeline" empty="No accounts yet. Find some above." />}
      </div>
    </>
  );
}
