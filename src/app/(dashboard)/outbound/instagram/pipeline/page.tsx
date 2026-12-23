import { getServerSession } from "next-auth";
import { TopBar } from "@/components/dashboard/TopBar";
import { PipelineSheet } from "@/components/pipeline/PipelineSheet";
import { authOptions } from "@/lib/auth";
import { dayFromUrl, dayOf } from "@/lib/pipeline";
import { pipelineView } from "@/lib/pipeline-io";
import { InstagramMark } from "../../instagram-mark";

export const dynamic = "force-dynamic";

// The Instagram pipeline: every account a run has handed over. Nothing here
// follows, likes or DMs anyone; the next step opens the profile and, for a DM
// or a follow-up, copies the template.
export default async function PartnerPipeline({ searchParams }: { searchParams: { day?: string; tab?: string } }) {
  const session = await getServerSession(authOptions);
  // It opens on today's accounts. Another day, or every date, is picked at the top.
  const now = new Date();
  const view = session ? await pipelineView(session.user.id, "instagram", { day: dayFromUrl(searchParams.day, dayOf(now)), tab: searchParams.tab }, now) : null;
  if (!view) return null;
  return (
    <>
      <TopBar title="Outbound" subtitle="Partner pipeline" />
      <PipelineSheet initial={view} path="/outbound/instagram/pipeline" back="/outbound/instagram" mark={<InstagramMark size={30} />} />
    </>
  );
}
