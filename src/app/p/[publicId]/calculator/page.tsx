// The saved calculator as a document: what "See your answers" on the offer
// opens. The questions the client was asked on the call and what they answered,
// for the partner the offer is forwarded to.
//
// PUBLIC AND UNAUTHENTICATED, exactly like the offer beside it, and it serves
// only what the client was shown on the call: their two numbers, their answers
// and the figures. It goes when the offer goes.

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { buildCalculatorSheet } from "@/lib/calculator-sheet";
import { ClientCalculator } from "@/components/client/ClientCalculator";

export const dynamic = "force-dynamic";

interface PageProps {
  params: { publicId: string };
}

async function load(publicId: string) {
  return prisma.leakAssessment.findFirst({
    where: { publicId },
    select: {
      monthlyEnquiries: true,
      avgJobValue: true,
      computed: true,
      business: { select: { name: true, city: true, address: true, deletedAt: true } },
    },
  });
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const row = await load(params.publicId);
  if (!row || row.business.deletedAt) return { title: "Not found" };
  // No figure in the metadata: a link preview is read by whoever it is sent to.
  return { title: `${row.business.name} — your answers`, description: "The questions we asked, and what you told us." };
}

export default async function ClientCalculatorPage({ params }: PageProps) {
  const row = await load(params.publicId);

  // A soft-deleted business stops serving this, the same as its offer.
  if (!row || row.business.deletedAt) notFound();

  const sheet = buildCalculatorSheet({
    business: { name: row.business.name, city: row.business.city, address: row.business.address },
    monthlyEnquiries: row.monthlyEnquiries,
    avgJobValue: row.avgJobValue,
    computed: row.computed,
  });
  if (!sheet) notFound();

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#F1F1EF" }}>
      <ClientCalculator
        sheet={sheet}
        tools={
          <a className="lgp-tool is-back" href={`/p/${params.publicId}`}>
            Back to the offer
          </a>
        }
      />
    </div>
  );
}
