import { getServerSession } from "next-auth";
import { TopBar } from "@/components/dashboard/TopBar";
import { authOptions } from "@/lib/auth";
import { latestBrokerRun } from "@/lib/broker-io";
import { BrokerGenerator } from "./broker-generator";

export const dynamic = "force-dynamic";

// The weekend side business: companies to refer to micro1 and the person to
// talk to at each. This page finds them; ./leads keeps every list.
export default async function BrokerPage() {
  const session = await getServerSession(authOptions);
  const latest = session ? await latestBrokerRun(session.user.id) : null;
  return (
    <>
      <TopBar title="Broker" subtitle="micro1 referrals" />
      <div className="rise" style={{ width: "100%", padding: "40px 40px 80px", maxWidth: 960, margin: "0 auto" }}>
        <BrokerGenerator latest={latest} />
      </div>
    </>
  );
}
