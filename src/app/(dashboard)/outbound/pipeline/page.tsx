import { getServerSession } from "next-auth";
import { TopBar } from "@/components/dashboard/TopBar";
import { PipelineSheet } from "@/components/pipeline/PipelineSheet";
import { authOptions } from "@/lib/auth";
import { dayFromUrl, dayOf } from "@/lib/pipeline";
import { pipelineView } from "@/lib/pipeline-io";
import { LinkedinMark } from "../linkedin-mark";

export const dynamic = "force-dynamic";

// The LinkedIn pipeline: every lead a run has handed over, what happened with
// each, and what to do next. All leads (../leads) is a different page.
export default async function LinkedinPipeline({ searchParams }: { searchParams: { day?: string; tab?: string } }) {
  const session = await getServerSession(authOptions);
  // It opens on today's leads. Another day, or every date, is picked at the top.
  const now = new Date();
  const view = session ? await pipelineView(session.user.id, "linkedin", { day: dayFromUrl(searchParams.day, dayOf(now)), tab: searchParams.tab }, now) : null;
  if (!view) return null;
  return (
    <>
      <TopBar title="Outbound" subtitle="Pipeline" />
      <PipelineSheet initial={view} path="/outbound/pipeline" back="/outbound" mark={<LinkedinMark size={30} />} />
    </>
  );
}
