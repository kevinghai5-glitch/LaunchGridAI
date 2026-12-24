// The client-facing offer, at a shareable URL.
//
// This replaced the generated proposal. It reads the SAVED calculator — the
// assessment the client watched being filled in on the call — plus the build
// decisions from intake, and assembles the page. Nothing is generated, so the
// link a client opens on Thursday says exactly what the screen said on Tuesday.
//
// PUBLIC AND UNAUTHENTICATED. Anyone holding the id sees this page, which is why
// the id is a cuid and why nothing on it is anything the client was not already
// shown. No operator notes, no internal scores, no other client's data.

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { buildClientOffer } from "@/lib/client-offer";
import { ClientOffer } from "@/components/client/ClientOffer";
import { OfferTools } from "@/components/client/OfferTools";

export const dynamic = "force-dynamic";

interface PageProps {
  params: { publicId: string };
}

async function load(publicId: string) {
  return prisma.leakAssessment.findFirst({
    where: { publicId },
    include: {
      business: {
        select: { name: true, industry: true, city: true, address: true, agreementUrl: true, ownerName: true, workflowToggles: true, deletedAt: true },
      },
    },
  });
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const row = await load(params.publicId);
  if (!row || row.business.deletedAt) return { title: "Not found" };
  // The tab says whose document it is and nothing else (owner, 2026-12-23:
  // "no added text for this page. just business name").
  const title = row.business.name;
  // No price in the metadata, in either mode: a link preview is read by
  // whoever the link is forwarded to.
  const description = "Your estimate, and how to start.";
  return {
    title,
    description,
    // The preview a phone shows when the link is texted. Left unset, it would
    // be the one the whole site shares, which is written for our own app and
    // not for a client: so it is set here, to the same two lines, and the
    // site's keywords are dropped.
    keywords: null,
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary", title, description },
  };
}

export default async function ClientOfferPage({ params }: PageProps) {
  const row = await load(params.publicId);

  // A soft-deleted business must stop serving its link. The row stays in the
  // database (nothing here is ever hard-deleted); the page simply goes.
  if (!row || row.business.deletedAt) notFound();

  const offer = buildClientOffer({
    business: {
      name: row.business.name,
      industry: row.business.industry,
      city: row.business.city,
      address: row.business.address,
      agreementUrl: row.business.agreementUrl,
      ownerName: row.business.ownerName,
    },
    computed: row.computed,
    workflowToggles: row.business.workflowToggles,
  });

  // No readable computation on the row. A page of zeroes and a page with no
  // figures look identical to a client and mean opposite things, so this shows
  // nothing rather than something wrong.
  //
  // An assessment WITHOUT their two numbers is readable, and renders: the rows
  // carry what they said and what it costs them in plain words, and no figure
  // anywhere — the offer never builds a number on one nobody gave us.
  if (!offer) notFound();

  // The offer is the whole page: a sheet of paper on a tinted ground, as tall
  // as the screen, with Copy link and Download over it, and one small button to
  // the saved calculator (./calculator). Nothing else.
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#F1F1EF" }}>
      <ClientOffer
        offer={offer}
        tools={<OfferTools pdfHref={`/p/${params.publicId}/pdf`} />}
        answersHref={`/p/${params.publicId}/calculator`}
      />
    </div>
  );
}
