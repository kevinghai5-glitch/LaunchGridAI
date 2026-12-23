import { getServerSession } from "next-auth";
import { TopBar } from "@/components/dashboard/TopBar";
import { PipelineSheet } from "@/components/pipeline/PipelineSheet";
import { authOptions } from "@/lib/auth";
import { pipelineView } from "@/lib/pipeline-io";
import { LinkedinMark } from "../linkedin-mark";

export const dynamic = "force-dynamic";

// The LinkedIn pipeline: every lead a run has handed over, what happened with
// each, and what to do next. All leads (../leads) is a different page.
export default async function LinkedinPipeline({ searchParams }: { searchParams: { day?: string; tab?: string } }) {
  const session = await getServerSession(authOptions);
  const view = session ? await pipelineView(session.user.id, "linkedin", { day: searchParams.day, tab: searchParams.tab }) : null;
  if (!view) return null;
  return (
    <>
      <TopBar title="Outbound" subtitle="Pipeline" />
      <PipelineSheet initial={view} path="/outbound/pipeline" back="/outbound" mark={<LinkedinMark size={30} />} />
    </>
  );
}
