import { getServerSession } from "next-auth";
import { TopBar } from "@/components/dashboard/TopBar";
import { PipelinePreview } from "@/components/pipeline/PipelinePreview";
import { authOptions } from "@/lib/auth";
import { latestBrokerRun } from "@/lib/broker-io";
import { brokerMessages } from "@/lib/broker-messages-io";
import { pipelineView } from "@/lib/pipeline-io";
import { BrokerGenerator } from "./broker-generator";
import { BrokerMessages } from "./messages";

export const dynamic = "force-dynamic";

// The weekend side business: companies to refer to micro1 and the person to
// talk to at each. This page finds them, and ./pipeline is every one of them,
// what happened with each and what to do next. What it writes to them is at the
// bottom; nothing here sends anything.
export default async function BrokerPage() {
  const session = await getServerSession(authOptions);
  const [latest, pipeline, messages] = session
    ? await Promise.all([latestBrokerRun(session.user.id), pipelineView(session.user.id, "broker", { limit: 5 }), brokerMessages(session.user.id)])
    : [null, null, null];
  return (
    <>
      <TopBar title="Broker" subtitle="micro1 referrals" />
      <div className="rise" style={{ width: "100%", padding: "40px 40px 80px", maxWidth: 960, margin: "0 auto" }}>
        <BrokerGenerator latest={latest} stamp={Date.now()} />
        {pipeline && <PipelinePreview view={pipeline} href="/broker/pipeline" empty="No companies yet. Find some above." />}
        {messages && <BrokerMessages messages={messages} />}
      </div>
    </>
  );
}
