import { getServerSession } from "next-auth";
import { TopBar } from "@/components/dashboard/TopBar";
import { authOptions } from "@/lib/auth";
import { LEAD_LISTS_ENABLED } from "@/lib/constants";
import { latestLinkedinRun } from "@/lib/linkedin-io";
import { LeadGeneratorCard } from "./lead-generator-card";
import { LinkedinGenerator } from "./linkedin-generator";

export const dynamic = "force-dynamic";

// Two sections. ReclaimedHQ finds LinkedIn leads and nothing else; the second
// is empty on purpose until there is something to put in it.
export default async function OutboundPage() {
  const session = await getServerSession(authOptions);
  const latest = session ? await latestLinkedinRun(session.user.id) : null;
  return (
    <>
      <TopBar title="Outbound" subtitle="LinkedIn leads" />
      <div className="rise" style={{ width: "100%", padding: "40px 40px 80px", maxWidth: 960, margin: "0 auto" }}>
        <LinkedinGenerator latest={latest} />
        <section
          aria-label="Empty section"
          style={{
            marginTop: 24,
            height: 160,
            display: "grid",
            placeItems: "center",
            border: "1px dashed var(--line-bright)",
            borderRadius: "var(--radius)",
            fontSize: 14,
            color: "var(--text-4)",
          }}
        >
          Empty for now
        </section>
        {LEAD_LISTS_ENABLED && <LeadGeneratorCard />}
      </div>
    </>
  );
}
