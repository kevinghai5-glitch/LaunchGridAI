// Library API — returns the operator's saved businesses, most-recent first, each
// with its full work history: generated asset pack (→ 4 deliverables)
// and proposals. Powers the /library control centre.

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DELIVERABLE_STATUSES } from "@/lib/crm";
import {
  observedFactsFor,
  peekObservedFacts,
  unknownObservedFacts,
} from "@/lib/observed-facts";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const businesses = await prisma.business.findMany({
    // A business enters the Library ONLY once it's been logged as Zoom Booked
    // (or moved beyond it — no-show, on the zoom, proposal, won, closed). That
    // BOOKED_ZOOM disposition is the single gate: cold prospects, called-but-
    // -not-booked leads, and anything with stray generated work stay OUT until
    // a Zoom is actually on the calendar. DELIVERABLE_STATUSES == "Zoom booked
    // or beyond".
    where: {
      userId: session.user.id,
      deletedAt: null,
      status: { in: DELIVERABLE_STATUSES },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      name: true,
      city: true,
      industry: true,
      category: true,
      website: true,
      photoUrl: true,
      createdAt: true,
      // Observed-facts cache key fields (see peekObservedFacts). DELIBERATELY
      // NOT the snapshot JSON columns themselves — those are megabytes per row,
      // and this list pulls up to 200 rows on every Library open. The blobs are
      // fetched below, once per process per input-change, only for cache misses.
      rating: true,
      reviewCount: true,
      psiSnapshotAt: true,
      researchSnapshotAt: true,
      // Part of the observed-facts cache key: a manual measure must bust it, or
      // the row keeps serving pre-measure values until the process restarts.
      measuredFactsAt: true,
      // Intake fields — surfaced inline in the Library so the operator can set
      // the confirmed-vs-benchmark framing + copy emphasis right where they
      // regenerate the D1–D4 deliverables (these are the only inputs that change
      // what the deliverables say).
      avgClientValueCad: true,
      monthlyLeadVolume: true,
      hasCrm: true,
      hasFollowUpSequence: true,
      hasReminderSystem: true,
      hasPastCustomerDatabase: true,
      // The five Phase 0.6 fields. They MUST be selected here: the Library and the
      // business-detail page now render the same IntakeForm, and a field the feed
      // doesn't fetch shows as permanently blank on this screen only — which
      // reintroduces the exact defect the shared component removed, where which
      // screen the operator used changed what the deliverables said.
      hasCallTracking: true,
      hasOnlinePayment: true,
      afterHoursHandling: true,
      missedCallHandling: true,
      responseSpeed: true,
      // The two answers that closed the last structural evidence gaps — the social
      // channel and how cold the past-customer list has gone. Same rule as above:
      // selected AND returned below, or the Library shows them permanently blank
      // and the operator's answers depend on which screen he happened to open.
      socialEnquiries: true,
      pastCustomerContact: true,
      // The two applicability answers — the ones that decide what gets BUILT
      // rather than what a document says. Same rule as every field above, and it
      // bites harder here: an answer already on file that renders blank invites
      // the operator to answer it a second time, and one of the two questions
      // (deposits) reads almost identically to the one beside it.
      takesDeposits: true,
      reviewReplyOwner: true,
      servicesFocus: true,
      bookingMethod: true,
      bookingToolName: true,
      gbpManagement: true,
      buildPriorities: true,
      // The client's own agreement link — the Library's pre-send check is per client.
      agreementUrl: true,
      // Whose first name the offer page opens with; edited beside the offer link.
      ownerName: true,
      generatedSystems: {
        // ASSETS only. COLD_AUDIT rows still exist (soft-deleted, content kept) but
        // the surface that displayed them is gone — matching them here would only
        // resurrect UI state nothing renders.
        where: { type: "ASSETS", deletedAt: null },
        orderBy: { createdAt: "desc" },
        select: { id: true, type: true, publicId: true, createdAt: true },
      },
      // The saved calculator. Only its share id ships — the assessment itself is
      // read by the offer page, and the Library only needs to know whether there
      // is a link to hand out.
      leakAssessment: { select: { publicId: true } },
    },
  });

  // ── Observed facts, computed SERVER-SIDE per business ───────────────────────
  // The four pre-dial values (mobile speed, reviews vs local median, booking
  // link, click-to-call) are derived from the persisted research/PSI snapshots.
  // Those snapshots are huge JSON and must never reach the client — so the row
  // is computed here and only the small ObservedFacts object ships. Two-phase
  // read: the list query above fetched only the cheap cache-key columns; the
  // snapshot blobs are pulled once, for cache misses only, then memoized until
  // an input changes (a refresh-research bumps the timestamps and busts the key).
  const misses = businesses.filter((b) => !peekObservedFacts(b));
  if (misses.length > 0) {
    const hosts = await prisma.business.findMany({
      // Session-scoped like the list itself — the blobs belong to the caller.
      where: {
        id: { in: misses.map((m) => m.id) },
        userId: session.user.id,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        industry: true,
        category: true,
        city: true,
        phone: true,
        address: true,
        website: true,
        rating: true,
        reviewCount: true,
        ownerName: true,
        psiSnapshot: true,
        psiSnapshotAt: true,
        researchSnapshot: true,
        researchSnapshotAt: true,
        measuredFacts: true,
        measuredFactsAt: true,
      },
    });
    for (const host of hosts) observedFactsFor(host);
  }

  const items = businesses.map((b) => {
    const packs = b.generatedSystems.filter((g) => g.type === "ASSETS");
    const latestPack = packs[0];

    // The most-recent activity timestamp across all artifacts for this business.
    const stamps = [
      b.createdAt,
      ...b.generatedSystems.map((g) => g.createdAt),
    ];
    const lastActivity = stamps.reduce((a, c) => (c > a ? c : a), b.createdAt);

    return {
      id: b.id,
      businessId: b.id,
      hasPack: Boolean(latestPack),
      packDate: latestPack?.createdAt.toISOString() ?? null,
      lastActivity: lastActivity.toISOString(),
      createdAt: b.createdAt.toISOString(),
      // The four pre-dial values, small and prose-free. The all-unknown shape
      // only appears if the row vanished between the two queries above — and
      // all-unknown honestly reads as "nothing seen", never as "nothing wrong".
      observedFacts: peekObservedFacts(b) ?? unknownObservedFacts(),
      business: {
        id: b.id,
        name: b.name,
        city: b.city,
        industry: b.industry,
        category: b.category,
        website: b.website,
        photoUrl: b.photoUrl,
        avgClientValueCad: b.avgClientValueCad,
        monthlyLeadVolume: b.monthlyLeadVolume,
        hasCrm: b.hasCrm,
        hasFollowUpSequence: b.hasFollowUpSequence,
        hasReminderSystem: b.hasReminderSystem,
        hasPastCustomerDatabase: b.hasPastCustomerDatabase,
        // SELECTING A COLUMN IS ONLY HALF THE JOB — it also has to be returned.
        // These seven were fetched above but dropped here, so the Library rendered
        // them blank forever while the business-detail page (which reads the whole
        // row) showed the real answers: the same "which screen I used changed the
        // deliverables" defect the shared intake form was built to remove, just
        // moved one layer down into the feed.
        hasCallTracking: b.hasCallTracking,
        hasOnlinePayment: b.hasOnlinePayment,
        afterHoursHandling: b.afterHoursHandling,
        missedCallHandling: b.missedCallHandling,
        responseSpeed: b.responseSpeed,
        socialEnquiries: b.socialEnquiries,
        pastCustomerContact: b.pastCustomerContact,
        // Selected above AND returned here — the second half of the job, which is
        // the half that has now been forgotten twice. A column fetched but not
        // returned renders blank on this screen only, which is the "which screen I
        // used changed the deliverables" defect all over again.
        takesDeposits: b.takesDeposits,
        reviewReplyOwner: b.reviewReplyOwner,
        servicesFocus: b.servicesFocus,
        bookingMethod: b.bookingMethod,
        bookingToolName: b.bookingToolName,
        gbpManagement: b.gbpManagement,
        buildPriorities: b.buildPriorities,
        agreementUrl: b.agreementUrl,
        ownerName: b.ownerName,
      },
      offerPublicId: b.leakAssessment?.publicId ?? null,
    };
  });

  return NextResponse.json({ items });
}
