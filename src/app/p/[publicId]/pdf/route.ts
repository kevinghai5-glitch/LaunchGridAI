// The offer document as a PDF: what "Download" on the offer page fetches.
//
// PUBLIC AND UNAUTHENTICATED, exactly like the page beside it, and it serves
// exactly what that page serves: the same saved assessment, the same offer, and
// nothing when the page would show nothing.

import { prisma } from "@/lib/prisma";
import { buildClientOffer } from "@/lib/client-offer";
import { offerPdf, offerPdfFilename } from "@/lib/offer-pdf";
import { offerShareUrl } from "@/lib/share-link";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const notFound = () => new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: { publicId: string } }) {
  const row = await prisma.leakAssessment.findFirst({
    where: { publicId: params.publicId },
    include: {
      business: {
        select: { name: true, industry: true, city: true, address: true, agreementUrl: true, ownerName: true, workflowToggles: true, deletedAt: true },
      },
    },
  });

  // A soft-deleted business stops serving its document, the same as its page.
  if (!row || row.business.deletedAt) return notFound();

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
  if (!offer) return notFound();

  // The file's "See your answers" link needs a full address: the public host
  // when one is set, else the host this was asked on.
  const page = offerShareUrl(params.publicId) ?? `${new URL(request.url).origin}/p/${params.publicId}`;
  const name = offerPdfFilename(offer.business.name);
  return new Response(new Uint8Array(offerPdf(offer, { answersUrl: `${page}/calculator` })), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name.ascii}"; filename*=UTF-8''${encodeURIComponent(name.full)}`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
