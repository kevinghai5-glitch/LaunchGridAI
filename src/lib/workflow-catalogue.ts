/**
 * ============================================================================
 * THE BUILD, AS DATA — the 15 GoHighLevel workflows, the one CRM pipeline,
 * and the calculator that decides which of them a prospect hears about
 * ============================================================================
 *
 * WHY THIS FILE EXISTS
 * The build Kevin sells is fifteen named workflows and a seven-stage pipeline.
 * Until now that build lived as prose, retyped into a different generation
 * prompt every time it was needed — so the proposal, the Blueprint and the
 * roadmap could each describe a slightly different build, and nothing could
 * check them against each other. This file is the one place the build is
 * written down. Deliverables render from it, the operator's toggles resolve
 * against it, and the validator checks against it.
 *
 * EVERY STRING IN HERE IS ONE EDIT AWAY FROM A CLIENT'S EYES. It is held to the
 * same bar as generated copy: no lead-generation language (no ads, no search
 * ranking, no "more leads" — we fix conversion of demand that already exists),
 * no promises to build or rebuild a website (site findings are advisory; the
 * booking page inside GoHighLevel is the only page we build), owner vocabulary
 * (calls, jobs, booked work) rather than marketing vocabulary, and no hype. The
 * pack validator hard-fails all of those, so a sloppy sentence here becomes a
 * failed document later.
 *
 * ── THE RULE THAT SHAPES THE WHOLE TYPE ─────────────────────────────────────
 * A WORKFLOW IS INSTALLED ALWAYS; ITS LEAK IS ONLY SOMETIMES EVIDENCED.
 *
 * Kevin's ruling, on Review Response, applies to all fifteen:
 *
 *   "It's one of the 14 workflows I install in every build. low_review_velocity
 *    is supporting evidence when present, not a precondition — a client with
 *    great reviews still gets the reply workflow, because unanswered reviews
 *    look inattentive regardless of volume."
 *
 * So `justifyingLeaks` is the evidence a document may CITE for a workflow, never
 * the reason it exists. Three things in the type below make that structural
 * rather than a comment somebody can ignore:
 *
 *   1. `gatedOnALeak` is typed as the literal `false`, not `boolean`. "Yes, this
 *      one is gated" cannot be written down.
 *   2. `justifyingLeaks` is typed `SupportingLeakEvidence`. There is deliberately
 *      no `requiredLeaks` counterpart anywhere in this file.
 *   3. `resolveWorkflow()` — the ONLY function that answers "is this workflow in
 *      this client's build?" — takes the intake answers and the operator's
 *      overrides. It has no parameter that can carry a fired leak, so a future
 *      author cannot make installation depend on one without changing the
 *      signature and explaining why.
 *
 * One entry proves the rule on its own: Cancellation Guard has an EMPTY
 * justifyingLeaks list and is still in every build. No leak in the
 * taxonomy fires for it, and it ships anyway, because a reminder for a visit the
 * customer already cancelled makes the whole build look broken.
 *
 * ── STABLE IDS ──────────────────────────────────────────────────────────────
 * `id` is written into Business.workflowToggles the moment an operator flips a
 * switch. Renaming one silently drops that client's decision and the workflow
 * reverts to its default. Ids are append-only: never rename, never reuse.
 * ==========================================================================*/

import type { ClientIntake } from "./leak-taxonomy";
import { LEAKS } from "./leak-taxonomy";

/* ============================================================================
 * SECTION 1 — THE CANONICAL PIPELINE
 * ==========================================================================*/

/**
 * The seven stages of the CRM pipeline we configure inside the client's
 * GoHighLevel sub-account. THIS IS THE CANONICAL DEFINITION.
 *
 * FOUR OTHER STAGE LISTS EXIST IN THE REPO TODAY and none of them is this one.
 * They are written down here so the next person does not have to rediscover
 * them; nothing in this file edits them, and pointing them at this constant is a
 * later job:
 *
 *   · src/lib/asset-generation.ts:1201 — the Blueprint prompt orders EXACTLY 9
 *     pipeline stages (New Lead, Contact Attempted, Qualified, Consultation
 *     Booked, Consultation Completed, Proposal Sent, Won, Lost, Nurture). This is
 *     the one that reaches a client document.
 *   · src/lib/leak-taxonomy.ts:1319 — the no_crm_pipeline fix describes 5 stages
 *     (new → qualified → booked → showed → won). No Lost, so a lead that never
 *     books has nowhere to go.
 *   · src/lib/asset-generation.ts:1192 (+ the count assertion at 1222, and the
 *     validator's stages.length !== 6 check in
 *     src/lib/exporters/validate-pack.ts:386) — a DIFFERENT 6-stage list. That
 *     one is the conversion FUNNEL (Capture, Qualify, Speed-to-Lead, Nurture,
 *     Book, Show-Up), not the pipeline. Same count, different thing: worth
 *     knowing before someone "reconciles" the two and breaks both.
 *   · src/lib/crm.ts:40 — the 9-column board for Kevin's OWN prospects. Not the
 *     client's pipeline at all and correctly separate; listed so it is not
 *     mistaken for a fifth contradiction.
 *
 * Note the last stage. The 60-Day Nurture ends by moving the
 * deal to Lost after 60 days, so a pipeline without Lost has nowhere to put the
 * leads that never booked, and the board slowly fills with dead names.
 *
 * And note Quote Sent. Estimate Follow-Up fires the moment a card lands there —
 * it is the one stage a workflow is triggered FROM rather than moving a lead
 * INTO — so a pipeline without it has an Estimate Follow-Up nothing can start.
 * reclaimedhq.net/what-we-do draws the same seven.
 */
export const PIPELINE_STAGES = [
  "New Lead",
  "Qualified",
  "Quote Sent",
  "Booked",
  "Showed",
  "Won",
  "Lost",
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export interface PipelineStageDef {
  stage: PipelineStage;
  /** What this column means, in one sentence an owner reads without help. */
  whatItMeans: string;
  /** What puts a lead in this column. */
  howALeadArrives: string;
  /** What takes a lead out of it. */
  howALeadLeaves: string;
}

/** The same seven stages with the wording a deliverable renders. The three prose
 *  fields take the same [job] token the workflows do — "The job is yours" told a
 *  clinic about its own pipeline in trade words — and the composer resolves it. */
export const PIPELINE: readonly PipelineStageDef[] = [
  {
    stage: "New Lead",
    whatItMeans: "Someone new has come in and nobody has spoken to them yet.",
    howALeadArrives:
      "Any first contact at all — a form, a call, a chat on the site, a message on Facebook or Instagram, a text to your number.",
    howALeadLeaves:
      "Somebody works out what they want and moves them on, or the follow-up sequence runs its course without them booking.",
  },
  {
    stage: "Qualified",
    whatItMeans:
      "You know what they want, roughly what it is worth, and that it is work you actually do.",
    howALeadArrives:
      "The qualifying questions come back with an answer worth your time, or you talk to them and decide it is worth pursuing.",
    howALeadLeaves:
      "You send them a quote, they take a time on the calendar, or they go quiet and drop into follow-up.",
  },
  {
    stage: "Quote Sent",
    whatItMeans: "A quote is with them and the decision is theirs.",
    howALeadArrives:
      "You send the quote and move the card here — which is what starts the estimate follow-up.",
    howALeadLeaves:
      "They book the [job], or the follow-up runs its sixteen days and hands them to the 60-day nurture, which ends in Lost if they never come back.",
  },
  {
    stage: "Booked",
    whatItMeans: "There is a time on the calendar with their name against it.",
    howALeadArrives:
      "An appointment is confirmed — booked by them online, or put in by you or your team.",
    howALeadLeaves: "The appointment happens, or it does not.",
  },
  {
    stage: "Showed",
    whatItMeans: "They turned up, and the conversation about the [job] has happened.",
    howALeadArrives: "The appointment is marked as attended.",
    howALeadLeaves: "They go ahead, or they decide against it.",
  },
  {
    stage: "Won",
    whatItMeans: "The [job] is yours.",
    howALeadArrives: "They say yes — or a deposit lands, which says yes for them.",
    howALeadLeaves:
      "It does not. This is the end of the line, and reaching it is what asks the customer for a review.",
  },
  {
    stage: "Lost",
    whatItMeans: "It is not happening this time.",
    howALeadArrives:
      "They say no, they go elsewhere, or the 60-day follow-up sequence finishes without a booking and closes them out.",
    howALeadLeaves:
      "They come back in as a New Lead the day they get in touch again — nothing is deleted, the history stays with them.",
  },
];

/* ============================================================================
 * SECTION 2 — LEAK EVIDENCE (SUPPORTING, NEVER REQUIRED)
 * ==========================================================================*/

/**
 * Every in-scope leak id in src/lib/leak-taxonomy.ts, written out so the compiler
 * catches a typo in a `justifyingLeaks` list instead of a document shipping with
 * a citation that points at nothing.
 *
 * Out-of-scope leak ids are deliberately NOT here. A workflow can only ever
 * support something ReclaimedHQ actually fixes; citing a site-speed finding as
 * the justification for a workflow would be selling work we do not do.
 *
 * `verifyWorkflowCatalogue()` checks this list against the real taxonomy, so a
 * leak renamed or removed over there surfaces as a failed check rather than as a
 * dangling reference nobody notices.
 *
 * SOME IN-SCOPE LEAKS ARE DELIBERATELY CITED BY NO WORKFLOW, because what fixes
 * them is not a workflow. Do not add a fifteenth workflow to close the gap:
 *   · no_crm_pipeline — the pipeline itself, exported above as PIPELINE.
 *   · no_call_tracking — the tracked number and the monthly report. The taxonomy
 *     says so in as many words: "NOT ONE OF THE 14 SOLD WORKFLOWS."
 *   · weak_landing_cta — the GoHighLevel booking page we build, plus written
 *     recommendations for their own site. We do not touch their website.
 *   · no_online_booking — the calendar and the booking page. Workflow 4 rides on
 *     it and cites it, but the calendar is not itself a workflow.
 */
export type TaxonomyLeakId =
  | "slow_speed_to_lead"
  | "missed_calls_no_recovery"
  | "no_after_hours_coverage"
  | "no_online_booking"
  | "no_webchat"
  | "no_lead_qualification"
  | "weak_landing_cta"
  | "no_follow_up_sequence"
  | "no_show_exposure"
  | "no_crm_pipeline"
  | "no_database_reactivation"
  | "no_long_cycle_nurture"
  | "low_review_velocity"
  | "no_review_replies"
  | "social_dm_unmanaged"
  | "no_call_tracking"
  | "payment_booking_friction";

/**
 * Leaks a document may CITE when it explains why a workflow is in the build.
 *
 * The name is the point. This list is evidence, and evidence is optional: an
 * empty list means "no leak in the taxonomy speaks to this one", which is a
 * perfectly ordinary state for a workflow that ships in every build regardless.
 * There is no `RequiredLeaks` type in this file and there must never be one — the
 * moment a workflow's existence depends on a detector firing, a client whose scan
 * came back thin silently loses part of the build they paid for.
 */
export type SupportingLeakEvidence = readonly TaxonomyLeakId[];

/* ============================================================================
 * SECTION 3 — APPLICABILITY
 * ==========================================================================*/

/**
 * How it is decided whether this workflow is in a particular client's build.
 *
 * Note what is NOT in this union: any variant that reads a fired leak. That is
 * the point of the whole file. The three legitimate reasons a workflow is left
 * out are all facts about the client's business or the operator's judgement —
 * never "the detector didn't fire".
 */
export type WorkflowApplicability =
  | {
      /** In every build. Ten of the fifteen are this. */
      kind: "every_build";
      /**
       * The one legitimate reason an operator switches this off by hand at
       * install time, where such a reason exists. This is NOT a rule — nothing
       * evaluates it — it is the note that stops the operator wondering whether
       * he is allowed to.
       */
      operatorOffReason?: string;
    }
  | {
      /** Decided by an answer on the intake form we actually store. */
      kind: "intake_rule";
      /** Typed as a key of ClientIntake, so a renamed column breaks the build
       *  here instead of quietly making the rule un-evaluable. */
      field: keyof ClientIntake;
      /** The question, verbatim from the shipped intake form. The operator has
       *  to be able to read this and ask it word for word. */
      question: string;
      /** The answer that takes the workflow out, in plain words. */
      offWhen: string;
      /** The same rule, executable. Takes the intake answers and NOTHING else —
       *  no leaks, no scrape data, no scores. */
      isOff: (intake: ClientIntake) => boolean;
    }
  | {
      /**
       * The software must not decide this one. Only the operator can switch it
       * off — either because no column on the form carries the fact, or because
       * the form DOES ask and the answer deliberately must not flip the state.
       */
      kind: "operator_only";
      /** The fact that takes the workflow out, in plain words. */
      offWhen: string;
      /**
       * Ready to paste onto the intake form — present only while the question is
       * genuinely missing.
       *
       * ABSENT IS NOW A SECOND, DIFFERENT STATE, so it is spelled out: the form
       * asks the question, and the answer STILL does not flip the workflow. That is
       * not an oversight and it is not a rule half-written; it is a decision, and
       * the workflow carries an `offSuggestion` instead. Review Response is the
       * case — "I write my own replies" is a real answer that makes removal
       * reasonable, and it is the operator's call to make with the client, not the
       * software's to make on his behalf.
       */
      missingIntakeQuestion?: string;
    };

/* ============================================================================
 * SECTION 3b — TWO SIGNALS THAT ARE NOT APPLICABILITY
 * ==========================================================================
 * Both of these read intake answers, and NEITHER may ever change whether a
 * workflow is in the build. That is the whole reason they are separate types with
 * separate functions rather than extra branches of the union above: the union is
 * the on/off decision, and anything that lands in it decides what a client gets.
 * `resolveWorkflow` does not look at either of them.
 * ==========================================================================*/

/**
 * HOW HARD THIS ONE MATTERS FOR THIS CLIENT — ordering and emphasis, never
 * inclusion.
 *
 * It exists because of one specific pair of answers. A business that takes
 * deposits and has NO online way to collect them is the single best Deposit by Text
 * candidate there is: they are chasing e-transfers and cheques by hand today. But
 * "no online payment mechanism" (hasOnlinePayment) must never touch the on/off
 * rule — run it through applicability and that exact client, the one it helps
 * most, LOSES the workflow. So the signal is carried here instead, where the worst
 * it can do is move a line up a page.
 *
 * ONLY UPWARDS. `level` is the literal "high", not a scale: a rule that LOWERED
 * priority would be a rule that quietly de-emphasises work the client paid for,
 * and there is no client fact that justifies that.
 */
export type WorkflowPriority = "standard" | "high";

export interface WorkflowPriorityRule {
  /** The only level a rule may set. See ONLY UPWARDS above. */
  level: "high";
  /** Operator-facing wording naming the two answers that raised it. */
  because: string;
  /** Executable. Takes the intake answers and NOTHING else — no leaks, no scores,
   *  and nothing it returns can reach `resolveWorkflow`. */
  when: (intake: ClientIntake) => boolean;
}

/**
 * A REASON TO CONSIDER REMOVING THIS ONE BY HAND — a hint on the panel, never a
 * state change.
 *
 * The distinction is the point, and it is worth stating plainly because the
 * shortcut is so tempting: an `intake_rule` says "this answer takes the workflow
 * out" and the software acts on it. A suggestion says "this answer is worth a
 * conversation" and the software does nothing at all. Review Response is why the
 * type exists: an owner who writes his own review replies is the only client for
 * whom removing it is reasonable — and he still benefits from a draft waiting for
 * him the same day, so the software has no business deciding that for him. Faking
 * it with a rule would silently strip a workflow from the build of every proud
 * owner who answered honestly.
 */
export interface WorkflowOffSuggestion {
  /** The intake answer that raises the hint. Typed as a key of ClientIntake, so a
   *  renamed column breaks the build here instead of leaving a dead hint. */
  field: keyof ClientIntake;
  /** The question, verbatim from the shipped intake form. */
  question: string;
  /** Operator-facing wording: what the client said, what it would mean to act on
   *  it, and — because a hint with no counter-argument is just a nudge to delete
   *  things — what he still gets if it stays in. */
  hint: string;
  /** Executable. Reads intake and nothing else, and its result reaches the screen
   *  only as text: no caller may use it to switch a workflow off. */
  when: (intake: ClientIntake) => boolean;
}

/* ============================================================================
 * SECTION 4 — THE WORKFLOW DEFINITION
 * ==========================================================================*/

/**
 * THE SQUARE-BRACKET TOKENS, AND THE ONE FIELD THEY ARE ALLOWED IN.
 *
 * `whatTheClientSees` is rendered ONLY by the deliverable composer, which
 * resolves every token before the string reaches a page:
 *
 *   [job] [jobs]   the unit of work in this vertical, from INDUSTRY_NOUNS below
 *   [thanks]       "Thanks for coming in" / "Thanks for having us out",
 *                  decided by customerComesToUs
 *   [Business]     the business name
 *   [name] [time] [booking link] [review link]
 *                  per-recipient values — they become merge-field chips
 *
 * NOT IN `blurb` OR ANYWHERE IN `demo`. Those are rendered raw by the client
 * offer page and the operator's toggles screen, neither of which resolves
 * anything, so a token in them ships as literal "[job]" to a client.
 *
 * Both halves of that are checked by verifyWorkflowCatalogue() below, so the
 * list has to stay in step with resolveBracketTokens() in exporters/deliverables.ts
 * — adding a token there without adding it here fails the catalogue check, which
 * is the cheaper of the two ways to find out.
 */
const BRACKET_TOKEN = /\[[^\]]+\]/g;
const RESOLVED_TOKENS = new Set([
  "[job]",
  "[jobs]",
  "[thanks]",
  "[Business]",
  "[name]",
  "[time]",
  "[booking link]",
  "[review link]",
]);

/**
 * The demo a workflow opens into on the client offer — the same click-to-expand
 * scene reclaimedhq.net/what-we-do runs, driven by the same data. Ported from the
 * site verbatim (only the workflow ids are this catalogue's), so a prospect who
 * tapped through the site on Monday sees the identical scene in the offer on
 * Thursday — and so does the partner who was not on the call, which is who the
 * demo is really for: the document has to sell without anyone there to explain it.
 *
 * Every workflow carries one, installed in this client's build or not, because
 * any of them can be.
 */
export interface WorkflowDemo {
  /**
   * Completes "Starts when …". THE ONE TRIGGER: the Build Plan's "Fires when" row
   * and the asset-pack brief read it too, so what fires a workflow is written
   * down exactly once.
   */
  trigger: string;
  /** Left: what the customer (or the owner) did. Middle: how long until the
   *  system answered. Right: the phone it answered on. */
  scene: {
    left: {
      label: string;
      caption: string;
      title: string;
      fields: readonly string[];
      /** The button in the mock-up, when there is one. */
      action?: string;
      stamp: string;
    };
    elapsed: { value: string; label: string };
    right: {
      label: string;
      header: string;
      bubbles: readonly { from: "business" | "her"; text: string }[];
      /** Shown when the point is that nothing was sent (Cancellation Guard). */
      empty?: string;
      stamp: string;
    };
  };
  /** What happens next, in order. `**bold**` names a stage or a workflow. */
  steps: readonly { at: string; text: string }[];
  /** The one sentence the demo exists to land. */
  outcome: string;
  /** Workflows this one hands the customer to — the chips under the outcome. */
  handsOffTo: readonly string[];
  /** A shorter name for those chips, where the full one will not fit. */
  short?: string;
}

export interface WorkflowDefinition {
  /**
   * Stable slug. Written into Business.workflowToggles when the operator makes a
   * decision, so renaming one throws that decision away. Append-only.
   *
   * NOT the site's slugs. Four workflows were renamed to match the site — Arrival
   * Confirmation + Reminders, Cancellation Guard, Missed Visit Recovery, Deposit
   * by Text — and so were Owner Hot-Lead Alert and 60-Day Nurture; their ids did
   * not move, because every saved decision is keyed on them.
   */
  id: string;

  /** The name Kevin, the client and reclaimedhq.net all use for it. */
  name: string;

  /** One sentence, verbatim from reclaimedhq.net/what-we-do. It is what the offer
   *  card, the Build Plan and the toggles screen print under the name — the site
   *  copy is written for the trades we sell to, where the old copy was generic.
   *  NO BRACKET TOKENS — see above. */
  blurb: string;

  /** The click-to-expand demo. See WorkflowDemo. */
  demo: WorkflowDemo;

  /**
   * The visible artifact: the message that goes out, the notification that
   * arrives, the calendar invite that lands. This is the field that makes the
   * build feel like a real thing in a document rather than a list of features,
   * so it is written as what a person actually receives.
   */
  whatTheClientSees: string;

  /**
   * Leak ids this workflow answers, for a document that wants to point at the
   * evidence. SUPPORTING, NEVER REQUIRED — see SupportingLeakEvidence. An empty
   * list is a normal, correct value.
   */
  justifyingLeaks: SupportingLeakEvidence;

  /**
   * Typed as the literal `false`, not `boolean`, on purpose. A workflow is never
   * gated on a leak firing, so "yes it is" is not a state the type system will
   * let anyone write. If a future author genuinely needs leak-gated behaviour,
   * they have to widen this type and answer for it — which is exactly the
   * conversation that should happen before a client loses a workflow because a
   * cold scan came back thin.
   */
  readonly gatedOnALeak: false;

  /** How inclusion is decided for a given client. */
  applicability: WorkflowApplicability;

  /**
   * Raises this workflow to HIGH priority for a client whose answers say it is
   * unusually valuable to them. Ordering and emphasis only — see
   * WorkflowPriorityRule. Absent on fourteen of the fifteen, which is the normal
   * state: everything in the build matters, and marking everything urgent marks
   * nothing urgent.
   */
  priorityRule?: WorkflowPriorityRule;

  /**
   * An answer worth surfacing as "you may want to take this one out by hand".
   * A HINT, NEVER A RULE — nothing evaluates it into an on/off decision. See
   * WorkflowOffSuggestion.
   */
  offSuggestion?: WorkflowOffSuggestion;

  /**
   * Is this workflow in the build with nothing checked at all?
   *
   *   true  — the ten that are simply part of every build, unconditionally.
   *   false — the five that are CONDITIONAL: a fact about the client decides.
   *
   * READ THIS BEFORE USING THE FLAG. `false` does not mean "left out". Every
   * conditional rule is an OFF-SWITCH: the answer that removes the workflow is
   * named in `applicability.offWhen`, and every other answer — including "we
   * never asked" — leaves it in. `false` means "do not treat this one as
   * automatic; the rule decides." `resolveWorkflow()` is the answer, always;
   * this flag exists so the toggles screen can show which five carry a rule at
   * all, and it is deliberately not the thing a deliverable reads.
   */
  defaultOn: boolean;
}

/* ============================================================================
 * SECTION 5 — THE FIFTEEN
 * ==========================================================================
 * In the site's order: the ten that are always installed, then the five that
 * are decided on the call. The offer lists them in this order, so a prospect
 * reads them in the order the site showed them.
 * ==========================================================================*/

export const WORKFLOWS: readonly WorkflowDefinition[] = [
  // 1 ──────────────────────────────────────────────────────────────────────────
  // INSTALLED ALWAYS, EVIDENCED SOMETIMES. slow_speed_to_lead is suppressed when
  // the client answers "under 5 minutes" — and the workflow still ships. A person
  // replying in five minutes is a person who is free; the same person on a roof,
  // in a chair or in court is not. The workflow is what makes the five minutes
  // survive a busy Tuesday.
  {
    id: "instant-lead-response",
    name: "Instant Lead Response",
    blurb: "Someone fills in your form, they get a text and an email in under a minute.",
    demo: {
      trigger: "a contact form is submitted on your website.",
      scene: {
        left: {
          label: "Her, on your website",
          caption: "apexroofing.ca",
          title: "Get a Free Estimate",
          fields: ["Sarah Mitchell", "(905) 555-0114", "Shingles off after the storm"],
          action: "Send",
          stamp: "8:12 PM · sent",
        },
        elapsed: { value: "11s", label: "Later" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [
            {
              from: "business",
              text: "Thanks Sarah — we got your request and we’ll call you shortly. Want to skip the wait? Book here: apexroofing.ca/book",
            },
          ],
          stamp: "8:12 PM",
        },
      },
      steps: [
        { at: "0:04", text: "Contact created in your CRM." },
        { at: "0:11", text: "A card opens in **New Lead**." },
        { at: "0:19", text: "The same message by email." },
      ],
      outcome: "She was answered in eleven seconds, at eight at night, without you touching your phone.",
      handsOffTo: ["owner-hot-lead-notification", "booking-confirmation-reminders"],
    },
    whatTheClientSees:
      "A text and a matching email within about a minute: \"Thanks for getting in touch with [Business] — we have your details and someone is on it. Want to lock in a time now? [booking link]\". The enquiry appears in your pipeline at New Lead with the time it arrived.",
    justifyingLeaks: ["slow_speed_to_lead"],
    gatedOnALeak: false,
    applicability: { kind: "every_build" },
    defaultOn: true,
  },

  // 2 ──────────────────────────────────────────────────────────────────────────
  // INSTALLED ALWAYS, EVIDENCED SOMETIMES. missed_calls_no_recovery is suppressed
  // when the client says missed callers already get an instant text back. The
  // workflow still ships, because the build moves every call onto one tracked
  // number and the text-back has to exist on THAT number — otherwise the recovery
  // they already had stops working the day we go live.
  {
    id: "missed-call-text-back",
    name: "Missed Call Text-Back",
    blurb: "A call is missed, they get a text before they dial the next result.",
    demo: {
      trigger: "a call to your business rings out unanswered.",
      scene: {
        left: {
          label: "Her, calling you",
          caption: "6:47 PM",
          title: "Apex Roofing",
          fields: ["(905) 555-0198", "Calling…", "No answer"],
          stamp: "6:47 PM · rang out",
        },
        elapsed: { value: "8s", label: "Later" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [
            { from: "business", text: "Sorry we missed you — this is Apex Roofing. What’s going on?" },
            { from: "her", text: "Shingles came off in the storm last night." },
          ],
          stamp: "6:47 PM",
        },
      },
      steps: [
        { at: "0:08", text: "The text lands before she dials the next result." },
        { at: "0:47", text: "She replies, and says what she needs." },
        { at: "0:52", text: "Conversation open. A card opens in **New Lead**." },
      ],
      outcome: "A missed call became a conversation instead of a lost one.",
      handsOffTo: ["owner-hot-lead-notification"],
    },
    whatTheClientSees:
      "The caller gets: \"Sorry we missed you — this is [Business]. Tell us what you need and we will sort it, or grab a time here: [booking link]\". You get a note of who called with their number, and they land in your pipeline at New Lead.",
    justifyingLeaks: ["missed_calls_no_recovery"],
    gatedOnALeak: false,
    applicability: { kind: "every_build" },
    defaultOn: true,
  },

  // 3 ──────────────────────────────────────────────────────────────────────────
  // INSTALLED ALWAYS, EVIDENCED SOMETIMES. no_after_hours_coverage is suppressed
  // when they already send an automated reply after hours. The workflow still
  // ships: the build owns the number, the calendar and the inbox, so the
  // after-hours reply has to be wired into the system that now answers the phone.
  {
    id: "after-hours-auto-reply",
    name: "After-Hours Auto-Reply",
    blurb: "Evenings and weekends answered. Emergencies get a call back, not a closed sign.",
    demo: {
      trigger: "anyone contacts you outside your business hours.",
      scene: {
        left: {
          label: "Her, at 9:40 PM",
          caption: "apexroofing.ca",
          title: "Get a Free Estimate",
          fields: ["Sarah Mitchell", "(905) 555-0114", "Quote for a new roof — no rush"],
          action: "Send",
          stamp: "9:40 PM · sent · you closed at six",
        },
        elapsed: { value: "<1m", label: "Later" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [
            {
              from: "business",
              text: "Thanks for reaching out — we’re closed until 8:00 AM. Grab a slot here and we’ll confirm first thing: apexroofing.ca/book",
            },
          ],
          stamp: "9:40 PM",
        },
      },
      steps: [
        {
          at: "9:40 PM",
          text: "A card opens in **New Lead**, flagged after-hours. An emergency would ring your phone instead.",
        },
        { at: "7:15 AM", text: "She books Thursday morning from the link." },
        { at: "7:15 AM", text: "Confirmation goes out the moment the booking lands — nobody’s awake yet." },
      ],
      outcome: "Booked overnight, with nobody awake.",
      handsOffTo: ["booking-confirmation-reminders"],
    },
    whatTheClientSees:
      "\"Thanks for reaching [Business] — we are closed right now and open again at [time]. Leave us the details and we will call first thing, or book yourself in here: [booking link]\". Anything that reads as urgent is flagged to you rather than held until morning.",
    justifyingLeaks: ["no_after_hours_coverage"],
    gatedOnALeak: false,
    applicability: { kind: "every_build" },
    defaultOn: true,
  },

  // 4 ──────────────────────────────────────────────────────────────────────────
  // INSTALLED ALWAYS, EVIDENCED SOMETIMES. no_lead_qualification is a LeadGate
  // leak and does not fire for every client, but the alert is what makes the
  // qualifying worth anything: a score nobody sees at the moment it is
  // calculated is a report, not a system. It ships whether or not the leak fired.
  {
    id: "owner-hot-lead-notification",
    name: "Owner Hot-Lead Alert",
    blurb: "Strong buying signal, your phone buzzes, you call while they're still holding theirs.",
    demo: {
      trigger: "a card reaches Qualified — or someone replies to an estimate chase.",
      scene: {
        left: {
          label: "Her card, on the board",
          caption: "Your pipeline",
          title: "Sarah Mitchell",
          fields: ["Moved to Qualified", "Shingles off after the storm", "(905) 555-0114"],
          stamp: "8:14 PM",
        },
        elapsed: { value: "3s", label: "Later" },
        right: {
          label: "Your phone",
          header: "Apex Roofing · Alert",
          bubbles: [
            {
              from: "business",
              text: "Hot lead: Sarah Mitchell, (905) 555-0114 — “Shingles off after the storm.” Call her now.",
            },
          ],
          stamp: "8:14 PM",
        },
      },
      steps: [
        { at: "0:03", text: "The same by email, in case you’re at a desk." },
        { at: "0:40", text: "You call her while she’s still holding her phone." },
        { at: "Also", text: "A reply to any **Estimate Follow-Up** chase fires this too — the second way in." },
      ],
      outcome: "The promise that a hot lead gets a human in minutes stops depending on you having the app open.",
      handsOffTo: [],
      short: "Owner Hot-Lead",
    },
    whatTheClientSees:
      "A text and a phone notification: who it is, what they asked for, why it scored hot, and their number ready to tap and call. The lead sits at the top of your pipeline until somebody touches it.",
    justifyingLeaks: ["no_lead_qualification"],
    gatedOnALeak: false,
    applicability: { kind: "every_build" },
    defaultOn: true,
  },

  // 5 ──────────────────────────────────────────────────────────────────────────
  // INSTALLED ALWAYS, EVIDENCED SOMETIMES. no_show_exposure is suppressed when
  // they say they already have reminders. The workflow still ships, and this is
  // the clearest case of the pattern in the whole build: the booking calendar we
  // stand up is a NEW calendar, and a booking made on it that sends no
  // confirmation is worse than no online booking at all.
  {
    id: "booking-confirmation-reminders",
    name: "Arrival Confirmation + Reminders",
    blurb: "Confirmation, then reminders 24 hours and 2 hours before you're due out.",
    demo: {
      trigger: "a visit is booked, by you or by them.",
      scene: {
        left: {
          label: "Her booking",
          caption: "apexroofing.ca/book",
          title: "Book a visit",
          fields: ["Sarah Mitchell", "Thursday, 9:00 AM", "Shingles off after the storm"],
          action: "Confirm",
          stamp: "Tuesday, 4:12 PM · booked",
        },
        elapsed: { value: "0s", label: "Right away" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [
            {
              from: "business",
              text: "You’re booked for Thursday at 9:00 AM. We’ll remind you the day before. Reply C to cancel.",
            },
          ],
          stamp: "Tuesday, 4:12 PM",
        },
      },
      steps: [
        { at: "−24 hrs", text: "“You’re booked for tomorrow at 9:00 AM.”" },
        { at: "−2 hrs", text: "“See you in a couple of hours.”" },
        { at: "9:00 AM", text: "The crew arrives. She’s expecting you." },
      ],
      outcome: "Far fewer people forget you were coming.",
      handsOffTo: ["appointment-cancelled-stop-reminders", "no-show-recovery"],
      short: "Arrival Confirmation",
    },
    whatTheClientSees:
      "A confirmation text and email with the date, time and address plus a calendar invite, then a reminder a day out and another two hours out. Each one carries a link to move the appointment, so a clash becomes a reschedule instead of an empty slot.",
    justifyingLeaks: ["no_show_exposure", "no_online_booking"],
    gatedOnALeak: false,
    applicability: { kind: "every_build" },
    defaultOn: true,
  },

  // 6 ──────────────────────────────────────────────────────────────────────────
  // THE PROOF OF THE RULE. justifyingLeaks is EMPTY: no leak in the taxonomy
  // fires for it, no detector can see it, no client ever asks for it by name —
  // and it is in every build, because it is what stops the reminder system
  // embarrassing the client. A reminder for a visit the customer cancelled two
  // days ago undoes the trust the rest of the build just earned. If installation
  // were gated on evidence, this one would never ship at all.
  {
    id: "appointment-cancelled-stop-reminders",
    name: "Cancellation Guard",
    blurb: "A cancelled job stops its own reminders. Nobody gets a text about a visit that isn't happening.",
    demo: {
      trigger: "a booked visit is cancelled.",
      scene: {
        left: {
          label: "Her, on Wednesday",
          caption: "apexroofing.ca/book",
          title: "Your booking",
          fields: ["Sarah Mitchell", "Thursday, 9:00 AM"],
          action: "Cancel",
          stamp: "Wednesday, 6:03 PM · cancelled",
        },
        elapsed: { value: "2s", label: "Later" },
        right: {
          label: "Her phone, Thursday",
          header: "Apex Roofing",
          bubbles: [],
          empty:
            "No “see you in a couple of hours” at 7:00 AM. The reminders were cancelled with the visit — nothing sent.",
          stamp: "7:00 AM",
        },
      },
      steps: [
        { at: "0:02", text: "Pending reminders cancelled before they send." },
        { at: "7:00 AM", text: "Nothing goes out about a visit that isn’t happening." },
        { at: "9:00 AM", text: "No wasted trip — the slot was freed on Wednesday." },
      ],
      outcome: "No 7 AM reminder for a job that isn’t happening.",
      handsOffTo: [],
    },
    whatTheClientSees:
      "Silence about the old slot — that is the whole point. What they do get is one short note confirming the cancellation with a link to pick a new time, and if they rebook, the reminders start again against the new appointment.",
    justifyingLeaks: [],
    gatedOnALeak: false,
    applicability: { kind: "every_build" },
    defaultOn: true,
  },

  // 7 ──────────────────────────────────────────────────────────────────────────
  // INSTALLED ALWAYS, EVIDENCED SOMETIMES. Shares no_show_exposure with the
  // reminders, so a client who already runs reminders suppresses that leak and
  // still gets this one — reminders stop some missed visits, nothing recovers
  // the rest.
  {
    id: "no-show-recovery",
    name: "Missed Visit Recovery",
    blurb: "Your crew turns up and nobody's home. It rebooks them instead of writing off the trip.",
    demo: {
      trigger: "your crew arrives and nobody’s home.",
      scene: {
        left: {
          label: "Your crew, on the driveway",
          caption: "Thursday",
          title: "9:00 AM visit",
          fields: ["Sarah Mitchell", "Knocked twice", "Nobody home"],
          stamp: "9:06 AM · marked missed",
        },
        elapsed: { value: "1h", label: "Later" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [
            {
              from: "business",
              text: "Sorry we missed you this morning — want to grab another time? apexroofing.ca/book",
            },
            { from: "her", text: "So sorry — Monday?" },
          ],
          stamp: "10:06 AM",
        },
      },
      steps: [
        { at: "+1 hr", text: "The text goes out. Nobody on the crew had to chase it." },
        { at: "+3 hrs", text: "She rebooks for Monday." },
        { at: "Monday", text: "Same crew, same job. No write-off." },
      ],
      outcome: "A wasted slot gets a second chance without anyone chasing it.",
      handsOffTo: ["booking-confirmation-reminders"],
    },
    whatTheClientSees:
      "\"We had you down for [time] today and missed you — no problem at all. Pick a new time here: [booking link]\". One more nudge follows the next day if nothing comes back, and then they move into the follow-up sequence rather than being dropped.",
    justifyingLeaks: ["no_show_exposure"],
    gatedOnALeak: false,
    applicability: { kind: "every_build" },
    defaultOn: true,
  },

  // 8 ──────────────────────────────────────────────────────────────────────────
  // THE ONE THE COLD CALL PROMISES AT THE ASK, and until now the one the build
  // never had: a quote that goes quiet was left to whoever remembered. It fires
  // from the Quote Sent stage — which is why the pipeline has one — chases four
  // times over sixteen days, and hands anyone still quiet to the 60-Day Nurture
  // rather than stopping dead. A reply at any point stops it and fires the
  // Owner Hot-Lead Alert instead.
  {
    id: "estimate-follow-up",
    name: "Estimate Follow-Up",
    blurb: "Quote sent and gone quiet: four follow-ups over sixteen days, then it hands off.",
    demo: {
      trigger: "you move the card into the Quote Sent stage.",
      scene: {
        left: {
          label: "You, on the board",
          caption: "Your pipeline",
          title: "Sarah Mitchell",
          fields: ["Quote sent — Day 0", "Moved to Quote Sent", "Follow-ups armed"],
          stamp: "Day 0",
        },
        elapsed: { value: "2d", label: "Later" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [{ from: "business", text: "Hi Sarah — any questions on the estimate we sent Tuesday?" }],
          stamp: "Day 2, 10:00 AM",
        },
      },
      steps: [
        { at: "Day 5", text: "Email, with the quote attached again." },
        { at: "Day 9", text: "“Still happy to walk you through it.”" },
        { at: "Day 16", text: "Final email, then it hands her to the **60-Day Nurture**." },
      ],
      outcome:
        "Four chases you didn’t have to remember. If she replies at any point, it stops and your phone rings instead.",
      handsOffTo: ["owner-hot-lead-notification", "lead-nurture-no-booking"],
    },
    whatTheClientSees:
      "A text two days after the quote goes out asking if they have any questions, an email on day five with the quote attached again, a text on day nine offering to walk them through it, and a final email on day sixteen. A reply at any point stops the sequence and rings your phone instead; if nothing comes back, they move into the 60-day nurture.",
    justifyingLeaks: ["no_follow_up_sequence"],
    gatedOnALeak: false,
    applicability: { kind: "every_build" },
    defaultOn: true,
  },

  // 9 ──────────────────────────────────────────────────────────────────────────
  // INSTALLED ALWAYS, EVIDENCED SOMETIMES. no_follow_up_sequence is suppressed
  // when the client ticks "automated follow-up" on the intake checklist. The
  // workflow still ships: the leads it chases are the ones the new build captured,
  // and a sequence that lives in their old tool cannot see them. It is also the
  // only workflow that CLOSES leads — it ends by moving the deal to Lost, which is
  // what keeps the pipeline honest instead of full of names nobody will call.
  {
    id: "lead-nurture-no-booking",
    name: "60-Day Nurture",
    blurb: "Quoted in spring, closes in the fall. It keeps the conversation alive that long.",
    demo: {
      trigger: "she was interested but never booked — or Estimate Follow-Up handed her over on day 16.",
      scene: {
        left: {
          label: "Her card, month two",
          caption: "Your pipeline",
          title: "Sarah Mitchell",
          fields: ["Quoted in April", "Quiet since the last chase", "Nurture running"],
          stamp: "Day 0 of 60 · handed over",
        },
        elapsed: { value: "1d", label: "Later" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [
            {
              from: "business",
              text: "Hi Sarah — no pressure on the quote. If you want a second look before the fall rain, we’re around.",
            },
          ],
          stamp: "Day 1 of 60",
        },
      },
      steps: [
        { at: "Day 14 of 60", text: "Still there, still no pressure." },
        { at: "Day 38 of 60", text: "A reason to come back." },
        { at: "Day 60 of 60", text: "Last one. Her card moves to **Lost**." },
      ],
      outcome: "Roof and restoration cycles are long. This is the only thing still talking to her in month two.",
      handsOffTo: [],
    },
    whatTheClientSees:
      "A short run of texts and emails over 60 days — a nudge, a reminder of what you do, a straight \"are you still thinking about it?\" — each with a booking link, each stopping the moment they reply or book.",
    justifyingLeaks: ["no_follow_up_sequence", "no_long_cycle_nurture"],
    gatedOnALeak: false,
    applicability: { kind: "every_build" },
    defaultOn: true,
  },

  // 10 ─────────────────────────────────────────────────────────────────────────
  // INSTALLED ALWAYS, EVIDENCED SOMETIMES — the sibling of Kevin's own ruling on
  // Review Response. low_review_velocity only fires when their review count sits
  // behind the local competitor median. A client already ahead of that median
  // still gets the ask after every job: staying ahead is why they are ahead.
  {
    id: "review-request",
    name: "Review Request",
    blurb: "Job finished, review asked for, automatically, while they still like you.",
    demo: {
      trigger: "a job is marked Won.",
      scene: {
        left: {
          label: "You, on the board",
          caption: "Your pipeline",
          title: "Sarah Mitchell",
          fields: ["Roof repair — done", "Moved to Won", "Review request queued"],
          stamp: "Friday, 3:40 PM",
        },
        elapsed: { value: "1d", label: "Later" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [
            {
              from: "business",
              text: "Thanks for having us out, Sarah — mind leaving a quick review? apexroofing.ca/review",
            },
          ],
          stamp: "Saturday, 10:00 AM",
        },
      },
      steps: [
        { at: "+1 day", text: "The ask goes out while the job is still fresh." },
        { at: "+3 days", text: "She leaves five stars." },
        { at: "Then", text: "**Review Response** picks it up and replies in your voice." },
      ],
      outcome: "Reviews without anyone having to remember to ask.",
      handsOffTo: ["review-response"],
    },
    // [thanks] is the customerComesToUs branch: a clinic never went out to
    // anybody, and this was the line that thanked its patients for having it out.
    whatTheClientSees:
      "\"[thanks], [name]. If we did right by you, a quick review helps us more than you would think: [review link]\". One polite reminder follows if nothing happens, and then it stops asking.",
    justifyingLeaks: ["low_review_velocity"],
    gatedOnALeak: false,
    applicability: { kind: "every_build" },
    defaultOn: true,
  },

  // 11 ─────────────────────────────────────────────────────────────────────────
  // THE ONE THAT IS GENUINELY UNDECIDED WHEN THE DOCUMENTS GO OUT. no_webchat is
  // suppressed when a chat widget is already on the site — and this one still
  // ships, because a chat that ends in somebody else's inbox does not create a
  // contact, does not text them back, and does not enter the pipeline.
  //
  // OPERATOR_ONLY, NOT EVERY_BUILD. Whether the chat box can be placed is
  // discovered during the build, days after the Build Plan is sent — no question
  // on the intake form could have told us, and no rule the software can evaluate
  // decides it. It used to sit in `every_build` with an operatorOffReason, which
  // made it look settled on a screen where it is not. It is one of the five real
  // decisions now, and the Build Plan says PENDING for it rather than claiming
  // either way.
  {
    id: "webchat-capture",
    name: "Webchat Capture",
    blurb: "A visitor's question on your site becomes a text conversation.",
    demo: {
      trigger: "someone types into the chat box on your website.",
      scene: {
        left: {
          label: "Her, on your website",
          caption: "apexroofing.ca",
          title: "Chat with Apex Roofing",
          fields: ["Do you do emergency tarping?", "We do — where are you? Can we text you?", "Sarah, (905) 555-0114"],
          stamp: "10:20 PM · sent",
        },
        elapsed: { value: "3s", label: "Later" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [
            {
              from: "business",
              text: "Hi Sarah — Apex Roofing, picking up from the chat. We can be out first thing. Book here, or reply and we’ll call: apexroofing.ca/book",
            },
          ],
          stamp: "10:21 PM",
        },
      },
      steps: [
        { at: "0:03", text: "Answered, and asked for a number." },
        { at: "0:31", text: "She gives it." },
        { at: "0:33", text: "Same chain as everything else. A card opens in **New Lead**." },
      ],
      outcome: "The person who’d rather type than phone stops being invisible.",
      handsOffTo: ["owner-hot-lead-notification"],
    },
    whatTheClientSees:
      "The visitor gets an answer in the chat straight away and then a text on their phone continuing the same conversation. You see one thread, not two, and they enter your pipeline at New Lead.",
    // weak_landing_cta is NOT cited here even though a chat box gives a dead page
    // something to do. That leak's fix is the booking page plus written advice on
    // their own site, and citing it against a workflow would invite a document to
    // read as though we are fixing their website. We are not.
    justifyingLeaks: ["no_webchat"],
    gatedOnALeak: false,
    applicability: {
      kind: "operator_only",
      offWhen:
        "The chat box cannot be placed on the site — no access to it, or a platform that will not take the snippet. That is found at install time, not on the intake form, so it is the operator's call rather than a rule the software can evaluate.",
      // No `missingIntakeQuestion`: the question is not missing, it is
      // unanswerable at intake. Nobody knows until the snippet is attempted.
    },
    // CONDITIONAL, NOT LEFT OUT — see the note on the flag. Webchat installs in
    // every build; `false` only marks that a decision hangs on it, which is what
    // lets the Build Plan print it as PENDING instead of claiming either way.
    defaultOn: false,
  },

  // 12 ─────────────────────────────────────────────────────────────────────────
  // CONDITIONAL, AND THE ONLY ANSWER THAT SWITCHES IT OFF IS "no accounts".
  // "No, not really" does NOT switch it off. The accounts exist, so we connect
  // them and the workflow sits quiet until a message arrives — dropping it would
  // leave that channel uncovered the first time one does. The leak and the build
  // read this same answer differently and always have; see the socialEnquiries
  // note in leak-taxonomy.ts.
  {
    id: "social-dm-capture",
    name: "Social DM Capture",
    blurb: "Instagram and Facebook messages answered like any other enquiry.",
    demo: {
      trigger: "a message arrives on your Instagram or Facebook.",
      scene: {
        left: {
          label: "Her, on Instagram",
          caption: "instagram.com/apexroofing",
          title: "Direct message",
          fields: ["Saw the roof you posted last week.", "Do you do estimates in Oakville?"],
          stamp: "7:52 PM · sent",
        },
        elapsed: { value: "6s", label: "Later" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [
            {
              from: "business",
              text: "We do — and this week’s open. Pick a time here and we’ll confirm: apexroofing.ca/book",
            },
            { from: "her", text: "Booked Thursday. Thanks!" },
          ],
          stamp: "7:52 PM",
        },
      },
      steps: [
        {
          at: "0:06",
          text: "Answered, booking link sent. A card opens in **New Lead** — the same chain as the website.",
        },
        { at: "0:44", text: "She books." },
        { at: "0:45", text: "Her card moves to **Booked**, and the confirmation goes out." },
      ],
      outcome: "DMs stop being a second inbox nobody checks.",
      handsOffTo: ["booking-confirmation-reminders"],
    },
    whatTheClientSees:
      "The sender gets a reply in the app within a minute with a link to book, and you see their message alongside your texts and emails instead of in a separate phone app nobody opens between [jobs].",
    justifyingLeaks: ["social_dm_unmanaged"],
    gatedOnALeak: false,
    applicability: {
      kind: "intake_rule",
      field: "socialEnquiries",
      question: "Do enquiries come in through Instagram or Facebook messages?",
      offWhen:
        "They told us they have no social accounts. There is nothing to connect, so the workflow is left out of the build.",
      // Strict equality against the one answer that means "no accounts". "NO"
      // means the accounts exist and are quiet — the workflow still installs.
      // An unanswered question leaves it in as well: never drop a paid-for
      // workflow because a question was skipped.
      isOff: (intake) => intake.socialEnquiries === "NO_ACCOUNTS",
    },
    defaultOn: false,
  },

  // 13 ─────────────────────────────────────────────────────────────────────────
  // CONDITIONAL, AND THE COLUMN NOW EXISTS. This used to be operator_only because
  // no question on the form carried the fact the rule needs — "is there ever a
  // moment in their day for a payment link to sit in?" — and the nearest column,
  // hasOnlinePayment, answers something else entirely. The form now asks it
  // directly ("Do you take a deposit or payment before the work is done?"), so the
  // rule is real and executable below.
  //
  // THE TRAP, AND IT IS THE REASON THIS COMMENT IS LONG. takesDeposits and
  // hasOnlinePayment read like the same question and run in OPPOSITE directions.
  // Somebody will eventually notice two payment-shaped columns and "tidy them up".
  //
  //   · takesDeposits  → is there a moment for the link? APPLICABILITY. NEVER
  //     ("we're paid at the time of service") is the ONLY answer that takes this
  //     workflow out of a build.
  //   · hasOnlinePayment → do they already have a mechanism? It has exactly ONE
  //     job — suppressing the payment_booking_friction LEAK — and it must never
  //     reach the on/off rule below.
  //
  // Merge them and the inversion is silent: a business that takes deposits with no
  // online way to collect them is chasing e-transfers and cheques by hand, which
  // makes it the BEST Deposit by Text candidate in the book, not the worst. That
  // client would lose the workflow that helps him most. hasOnlinePayment is
  // therefore read ONLY by the priorityRule underneath, where the worst it can do
  // is move this workflow up the operator's list.
  {
    id: "text-to-pay",
    name: "Deposit by Text",
    blurb: "A payment link by text the moment the work is agreed.",
    demo: {
      trigger: "you mark a deposit as due.",
      scene: {
        left: {
          label: "You, on the board",
          caption: "Your pipeline",
          title: "Sarah Mitchell",
          fields: ["Roof repair — agreed", "Moved to Won", "Deposit due"],
          stamp: "Tuesday, 11:30 AM",
        },
        elapsed: { value: "4s", label: "Later" },
        right: {
          label: "Her phone",
          header: "Apex Roofing",
          bubbles: [
            { from: "business", text: "Here’s your deposit link for Thursday’s job: apexroofing.ca/pay" },
            { from: "her", text: "Paid — see you Thursday." },
          ],
          stamp: "Tuesday, 11:39 AM",
        },
      },
      steps: [
        { at: "+9 min", text: "She pays from her phone." },
        { at: "+9 min", text: "Her card shows the deposit as received." },
        { at: "Thursday", text: "The crew rolls up to a job that’s already committed." },
      ],
      outcome: "No chasing, no cheque, no “I’ll sort it when you’re here.”",
      handsOffTo: [],
    },
    whatTheClientSees:
      "A text with the amount and a link — card details on their phone, done in under a minute, receipt straight after. The deal moves to Won in your pipeline once the payment clears.",
    justifyingLeaks: ["payment_booking_friction"],
    gatedOnALeak: false,
    applicability: {
      kind: "intake_rule",
      field: "takesDeposits",
      question: "Do you take a deposit or payment before the work is done?",
      offWhen:
        "They told us they are paid at the time of service and never take a deposit. There is no moment in their day for a payment link to sit in, so the workflow is left out of the build.",
      // Strict equality against the ONE answer that means "never". "Sometimes" is
      // an install — an occasional deposit is still a deposit, and the link has to
      // exist on the day they want one. Undefined is an install too: an unasked
      // question must never remove a workflow the client is paying for.
      //
      // NOTE WHAT IS NOT IN THIS FUNCTION: hasOnlinePayment. It cannot appear here.
      // See the trap above.
      isOff: (intake) => intake.takesDeposits === "NEVER",
    },
    // PRIORITY IS NOT INCLUSION. This is where hasOnlinePayment is allowed to be
    // read, and the only thing it can do from here is push this workflow up the
    // operator's list for a client who is currently collecting deposits by hand.
    priorityRule: {
      level: "high",
      because:
        "They take deposits and have no online way to collect one — so today that money is chased by e-transfer, cheque or a phone call. This is the workflow with the most to give this client, and it is worth wiring first.",
      when: (intake) =>
        (intake.takesDeposits === "ALWAYS" || intake.takesDeposits === "SOMETIMES") &&
        intake.hasOnlinePayment === false,
    },
    defaultOn: false,
  },

  // 14 ─────────────────────────────────────────────────────────────────────────
  // CONDITIONAL ON THE LIST EXISTING, which is a different question from whether
  // the list has gone cold. hasPastCustomerDatabase answers "is there a list?" —
  // the applicability fact, and the one this rule reads. pastCustomerContact
  // answers "is it dormant?" — the leak. Both questions are on the form and both
  // are kept; see the note on pastCustomerContact in leak-taxonomy.ts.
  {
    id: "database-reactivation",
    name: "Database Reactivation",
    blurb: "Everyone you quoted last spring who never called back, worked with three touches.",
    demo: {
      trigger: "a list of people you already quoted is loaded, once.",
      scene: {
        left: {
          label: "Your list, loaded once",
          caption: "Your pipeline",
          title: "Spring quotes, never booked",
          fields: ["340 contacts", "Three touches over seven days", "Replies land in New Lead"],
          stamp: "Day 0",
        },
        elapsed: { value: "3×", label: "Over 7 days" },
        right: {
          label: "Their phones",
          header: "Apex Roofing",
          bubbles: [
            {
              from: "business",
              text: "Hi Sarah — Apex Roofing here. We quoted your roof in the spring. If it’s still on the list, we’ve got room this month: apexroofing.ca/book",
            },
          ],
          stamp: "Day 0",
        },
      },
      steps: [
        { at: "Day 3", text: "Touch two." },
        { at: "Day 7", text: "Touch three." },
        { at: "Day 7", text: "Eleven replies. Four book. Each one lands in **New Lead**." },
      ],
      outcome: "Work from people who already know you, without a call being made.",
      handsOffTo: [],
    },
    whatTheClientSees:
      "\"Hi [name], it is [Business]. It has been a while since we [job] for you. If you are about due, here is a time: [booking link]\", with a one-tap way to hear nothing further. Anyone who replies lands in your pipeline as a new lead.",
    justifyingLeaks: ["no_database_reactivation"],
    gatedOnALeak: false,
    applicability: {
      kind: "intake_rule",
      field: "hasPastCustomerDatabase",
      question: "Systems they already have — Past-customer list",
      offWhen:
        "They told us there is no past-customer list. There is nobody to send to, so the campaign is left out of the build.",
      // Strict === false, not a falsy check. Undefined means the question was
      // never asked, and an unasked question must never remove a workflow the
      // client is paying for — only an explicit "no, there is no list" does.
      isOff: (intake) => intake.hasPastCustomerDatabase === false,
    },
    defaultOn: false,
  },

  // 15 ─────────────────────────────────────────────────────────────────────────
  // KEVIN'S OWN RULING, AND THE ONE THIS WHOLE FILE IS SHAPED AROUND:
  //   "It's one of the 14 workflows I install in every build. low_review_velocity
  //    is supporting evidence when present, not a precondition — a client with
  //    great reviews still gets the reply workflow, because unanswered reviews
  //    look inattentive regardless of volume."
  // The leak is cited when it fired and simply not mentioned when it did not.
  //
  // THE FORM NOW ASKS THE QUESTION, AND IT STILL IS NOT A RULE. "Who replies to
  // your Google reviews right now?" is on the intake form, and "I do" is the only
  // answer that makes removing this workflow reasonable. It does NOT remove it. An
  // owner who writes his own replies still benefits from a draft sitting ready the
  // same day — the work is the writing, not the posting — so the answer is
  // surfaced to the operator as a SUGGESTION (`offSuggestion` below) and he takes
  // it out by hand if the client actually wants it out. Turning it into an
  // intake_rule would strip the workflow from the build of every proud owner who
  // answered the question honestly, which is the opposite of what the answer means.
  {
    id: "review-response",
    name: "Review Response",
    blurb: "Reviews get replied to. Negative ones get drafted for you, never posted.",
    demo: {
      trigger: "a new review lands on your Google listing.",
      scene: {
        left: {
          label: "Two reviews, on Google",
          caption: "google.com/maps",
          title: "Apex Roofing — reviews",
          fields: ["★★★★★ “Quick, tidy, fair.”", "★☆☆☆☆ “Nobody called me back.”"],
          stamp: "9:05 AM · two new",
        },
        elapsed: { value: "5s", label: "Later" },
        right: {
          label: "Your phone",
          header: "Apex Roofing · Alert",
          bubbles: [
            { from: "business", text: "5★ from Sarah M. — replied in your voice, already posted." },
            { from: "business", text: "1★ — draft ready. Nothing posts until you say so. Reply YES to post it." },
          ],
          stamp: "9:05 AM",
        },
      },
      steps: [
        { at: "0:05", text: "The five-star gets a reply, in your voice." },
        { at: "0:05", text: "The one-star gets a draft, sent to you." },
        { at: "Later", text: "You reply YES from the truck, or edit it first. Then it posts." },
      ],
      outcome: "Your listing looks tended, and nothing angry goes out unread.",
      handsOffTo: [],
    },
    whatTheClientSees:
      "A reply under each new review, usually the same day — warm and specific on a good one, calm and straight on a complaint — posted in your business name, with anything awkward run past you first.",
    // TWO LEAKS, TWO DIFFERENT CLAIMS, and both are evidence rather than a
    // precondition. low_review_velocity is about review VOLUME (measured against
    // the local competitor median). no_review_replies is about RESPONSIVENESS
    // (whether anybody answers), which nothing we fetch can see — it fires only
    // when the client has told us nobody does. A client can carry either, both, or
    // neither and still gets the workflow.
    justifyingLeaks: ["low_review_velocity", "no_review_replies"],
    gatedOnALeak: false,
    applicability: {
      kind: "operator_only",
      offWhen:
        "The owner writes their own review replies and wants to keep doing it. Nothing else takes this workflow out — a strong review profile is a reason to keep replying, not a reason to stop.",
      // No `missingIntakeQuestion`: the question is not missing any more. It is on
      // the form, and the answer is deliberately a suggestion rather than a rule.
    },
    offSuggestion: {
      field: "reviewReplyOwner",
      question: "Who replies to your Google reviews right now?",
      hint:
        "They told us the owner writes the replies himself. That is the one answer that makes taking this out reasonable — so it is your call, not the software's. Worth asking before you do: the workflow drafts each reply in his voice within the day and holds anything awkward for him to approve, so what he gives up is the writing, not the say-so. If he wants it out, switch it off here.",
      when: (intake) => intake.reviewReplyOwner === "OWNER",
    },
    defaultOn: false,
  },
];

/* ============================================================================
 * SECTION 5b — THE CALCULATOR: TWO NUMBERS, THEN SIX QUESTIONS
 * ==========================================================================
 * The calculator lives in this file because every one of its questions is a
 * claim about which of the workflows above closes the gap it finds. Writing
 * the two side by side is what lets `mapsToWorkflows` be checked, and what lets
 * the calculator's "what we install" reveal, the Diagnosis's "what closes it"
 * line and the Zoom runner's "we deploy" column print the workflows' own names
 * instead of three paraphrases of them.
 *
 * The arithmetic is in src/lib/leak-calculator.ts. Everything a prospect reads
 * is here.
 *
 * EVERY QUESTION ASKS WHAT HAPPENS, NEVER WHETHER THEY HAVE SOMETHING. "Do you
 * have follow-up?" gets a defensive yes. "You send a quote and they go quiet —
 * does anything chase them?" gets the truth, because the owner is describing a
 * Tuesday rather than grading himself.
 * ==========================================================================*/

/** The two numbers every figure is built from. Asked outright, BEFORE the six —
 *  and if either is missing, nothing anywhere is priced. A made-up job value
 *  turns the whole offer into a template with their name on it. */
export interface SizingDef {
  id: "monthlyEnquiries" | "avgJobValue";
  /** The short name for a field label. */
  label: string;
  /** Asked word for word. */
  prompt: string;
  placeholder: string;
}

export const SIZING: readonly SizingDef[] = [
  {
    id: "monthlyEnquiries",
    label: "Enquiries a month",
    prompt: "Roughly how many enquiries a month — calls, forms and DMs together?",
    placeholder: "e.g. 60",
  },
  {
    id: "avgJobValue",
    label: "Average job",
    prompt: "What's an average job worth to you?",
    placeholder: "e.g. 3000",
  },
];

export interface QuestionOption {
  /** The answer, in the owner's words. */
  text: string;
  /** [low, high] share of the exposed enquiries that are lost. [0, 0] = covered. */
  band: readonly [number, number];
  /** After hours only: [low, high] share of the EMERGENCIES lost overnight.
   *  An emergency is priced at EMERGENCY_JOB_MULTIPLIER × a routine job — see
   *  leak-calculator.ts — which is the whole reason it is asked separately. */
  emergencyBand?: readonly [number, number];
  /** A "don't know" answer: priced at its own band, set per question, and labelled assumed. */
  assumed?: boolean;
  /** The plain consequence line shown once this answer is picked. */
  consequence: string;
}

export interface QuestionDef {
  id: string;
  label: string;
  /** Asked word for word. `**bold**` marks the phrase that carries it. */
  prompt: string;
  /** What we install to close it — resolved against WORKFLOWS by id, never
   *  retyped. verifyWorkflowCatalogue() fails on an id that does not resolve. */
  mapsToWorkflows: readonly string[];
  /** The share of monthly enquiries this leak can touch at all. */
  exposure: number;
  /** Replaces the close rate on this row — a missed visit is an already-booked
   *  job, so what matters is the share that would have gone ahead. */
  showFactor?: number;
  /** A missed visit also costs the drive: every one is priced with a wasted
   *  trip (WASTED_TRIP_CAD) on top of the empty slot. */
  wastedTrip?: boolean;
  options: readonly QuestionOption[];
}

// The ids that survive from the old six ("missed", "speed", "noshow") kept their
// answers in the same order, so a saved assessment reopened in the calculator
// shows the answer it was saved with. The three that changed shape got new ids,
// because an old answer index pointing into a new list would silently show an
// answer nobody gave.
export const QUESTIONS: readonly QuestionDef[] = [
  {
    id: "missed",
    label: "Phone coverage",
    prompt: "When a call comes in and **nobody gets to it**, what happens?",
    mapsToWorkflows: ["missed-call-text-back", "instant-lead-response", "owner-hot-lead-notification"],
    exposure: 0.15,
    options: [
      { text: "They instantly get a text back", band: [0, 0], consequence: "Covered — missed callers get caught automatically." },
      { text: "We call them back when we can", band: [0.25, 0.4], consequence: "So the caller waits on someone being free. In your trade the first company to call back usually gets the job." },
      { text: "They hit voicemail and we hope they leave a message", band: [0.45, 0.65], consequence: "So a missed call becomes a voicemail nobody leaves. Most of those people just call the next result." },
      { text: "We don't know how many we miss", band: [0.35, 0.55], assumed: true, consequence: "Not tracked — which means the number is unknown to you but not to your competitors." },
    ],
  },
  {
    id: "afterhours",
    label: "After hours & emergencies",
    prompt:
      "Someone calls or fills out your form at **8pm on a Tuesday**. What happens between then and the next morning — and is it any different if it's an emergency?",
    mapsToWorkflows: ["after-hours-auto-reply", "instant-lead-response"],
    exposure: 0.28,
    options: [
      { text: "Something answers within minutes — emergencies included", band: [0, 0], emergencyBand: [0, 0], consequence: "Nothing leaking here — nights, weekends and emergencies are covered." },
      { text: "Voicemail till morning, but emergencies can reach someone", band: [0.15, 0.3], emergencyBand: [0, 0], consequence: "Emergencies get through, which is the expensive half. The routine enquiries wait about twelve hours, and most of them contact someone else before you open." },
      { text: "Voicemail or email till morning — emergencies too", band: [0.15, 0.3], emergencyBand: [0.6, 0.85], consequence: "So an 8pm enquiry waits about twelve hours, and an emergency waits with it. Someone with an emergency calls the next company on the list — they don't wait for morning." },
      { text: "Nothing until someone happens to check", band: [0.3, 0.5], emergencyBand: [0.7, 0.9], consequence: "So an evening enquiry sits untouched until somebody notices, emergencies included. By then they've usually booked a competitor." },
      { text: "Honestly not sure", band: [0.22, 0.4], emergencyBand: [0.5, 0.75], assumed: true, consequence: "Not measured — and unmeasured after-hours enquiries are usually the biggest single gap, emergencies most of all." },
    ],
  },
  {
    id: "speed",
    label: "Response speed",
    prompt: "When an enquiry comes in **during the day**, realistically how long before someone gets back to them?",
    mapsToWorkflows: ["instant-lead-response"],
    exposure: 0.55,
    options: [
      { text: "Under 5 minutes", band: [0, 0], consequence: "Fast enough — this isn't where you're leaking." },
      { text: "Within a few hours", band: [0.04, 0.09], consequence: "A few hours is normal, and normal is the problem: whoever replies in minutes takes the job." },
      { text: "Within a day or two", band: [0.12, 0.25], consequence: "At a day or two, most of these have already hired someone else." },
      { text: "We don't track this", band: [0.1, 0.2], assumed: true, consequence: "Untracked response time — usually slower than the owner thinks." },
    ],
  },
  {
    id: "quotes",
    label: "Quote follow-up",
    prompt:
      "You send a quote and **they go quiet**. Does anything chase them, or is it on whoever remembers? And the ones from last season?",
    mapsToWorkflows: ["estimate-follow-up", "lead-nurture-no-booking"],
    exposure: 0.3,
    options: [
      { text: "Chased automatically — and last season's quotes get worked too", band: [0, 0], consequence: "Handled — quotes get chased properly, old ones included." },
      { text: "Chased for a week or two, then last season's are left alone", band: [0.05, 0.12], consequence: "The first chase happens. But a quote that goes quiet in spring often closes in the fall — and by then nobody is still talking to them." },
      { text: "One follow-up if someone remembers", band: [0.12, 0.22], consequence: "One attempt, if someone remembers. Most deals need five touches; you're stopping at one." },
      { text: "Nothing — once it's sent, it's on them", band: [0.28, 0.45], consequence: "Nothing chases them — and they already told you they were interested enough to ask for a quote." },
    ],
  },
  {
    id: "noshow",
    label: "Missed visits",
    prompt:
      "Someone books and **doesn't turn up** — or you get there and nobody's home. Does anything go out before to remind them, or after to rebook?",
    mapsToWorkflows: ["booking-confirmation-reminders", "appointment-cancelled-stop-reminders", "no-show-recovery"],
    exposure: 0.35,
    showFactor: 0.5,
    wastedTrip: true,
    options: [
      { text: "Automated reminders before, and a recovery text after", band: [0, 0], consequence: "Covered — reminders and recovery are running." },
      { text: "We call them if we notice", band: [0.08, 0.15], consequence: "So it depends on someone noticing — usually after the crew has already made the drive." },
      { text: "Nothing", band: [0.12, 0.2], consequence: "So a missed visit is a paid-for lead, a wasted trip and an empty slot — and they never hear from you again." },
      { text: "We don't track missed visits", band: [0.1, 0.18], assumed: true, consequence: "Untracked — the wasted trips are invisible, which is exactly why they keep happening." },
    ],
  },
  {
    id: "peak",
    label: "Peak-week overflow",
    prompt: "**Your busiest week of the year.** What happens to the enquiries nobody gets to?",
    mapsToWorkflows: ["instant-lead-response", "after-hours-auto-reply", "missed-call-text-back"],
    // The surge a busy season brings, averaged across the year: roughly six weeks
    // at two and a half times normal volume, of which everything above what the
    // team can normally answer is the overflow — about a sixth of a month's
    // enquiries, spread over twelve.
    exposure: 0.17,
    options: [
      { text: "They still get answered the same day", band: [0, 0], consequence: "Covered — even the busiest week gets answered." },
      { text: "Some wait a day or two until things calm down", band: [0.15, 0.3], consequence: "In a busy week, a day or two is long enough for them to book whoever answered first." },
      { text: "A lot of them never get a call back", band: [0.4, 0.6], consequence: "So your best week is also your leakiest — the enquiries you can't get to go to whoever can." },
      { text: "Honestly not sure", band: [0.25, 0.45], assumed: true, consequence: "Not measured — and the busiest week is exactly when nobody has time to count." },
    ],
  },
];

/* ============================================================================
 * SECTION 6 — LOOKUP + RESOLUTION
 * ==========================================================================*/

const WORKFLOW_BY_ID = new Map<string, WorkflowDefinition>(WORKFLOWS.map((w) => [w.id, w]));

/** One workflow by its stable id, or undefined if the id is unknown (a toggle
 *  saved against a workflow that has since been removed). */
export function workflowById(id: string): WorkflowDefinition | undefined {
  return WORKFLOW_BY_ID.get(id);
}

/** The operator's explicit decisions, exactly as stored in
 *  Business.workflowToggles: { [workflowId]: boolean }. An absent key means "no
 *  opinion, use the rule", which is the state almost every workflow stays in. */
export type WorkflowToggles = Record<string, boolean>;

export interface WorkflowResolution {
  workflow: WorkflowDefinition;
  /** Is it in this client's build? */
  on: boolean;
  /** Why, in one line an operator can read off the screen. */
  because: string;
  /** True when the operator overrode the rule, so a screen can show it as a
   *  deliberate decision rather than a default. */
  overridden: boolean;
}

/**
 * Is this workflow in this client's build?
 *
 * LOOK AT WHAT THIS FUNCTION CANNOT SEE. There is no parameter for fired leaks,
 * no scrape data, no scores. That is deliberate and it is the enforcement of the
 * rule at the top of this file: installation cannot depend on a leak, because
 * nothing here knows about leaks.
 *
 * The order is: the operator's decision wins, then the applicability rule, and in
 * the absence of both the workflow is IN. Everything ReclaimedHQ sells is in the
 * build unless something specific takes it out — an unanswered intake question
 * never does.
 */
export function resolveWorkflow(
  workflow: WorkflowDefinition,
  intake?: ClientIntake | null,
  toggles?: WorkflowToggles | null
): WorkflowResolution {
  const override = toggles?.[workflow.id];
  if (typeof override === "boolean") {
    return {
      workflow,
      on: override,
      because: override
        ? "You switched this on for this client."
        : "You switched this off for this client.",
      overridden: true,
    };
  }

  const rule = workflow.applicability;

  if (rule.kind === "intake_rule") {
    // The rule is only evaluated against answers we actually have. With no
    // intake at all — a pre-sale document, a client who has not filled the form
    // in yet — the workflow stays in the build, because leaving it out would
    // understate what they are buying.
    if (intake && rule.isOff(intake)) {
      return { workflow, on: false, because: rule.offWhen, overridden: false };
    }
    return {
      workflow,
      on: true,
      because: intake
        ? "Their answer does not take it out, so it is in the build."
        : "Nothing on file takes it out, so it is in the build.",
      overridden: false,
    };
  }

  if (rule.kind === "operator_only") {
    // Nothing on the form can answer this one, so the software does not try. It
    // stays in until the operator says otherwise — the same default as every
    // other workflow, and the reason the missing question is worth adding.
    return {
      workflow,
      on: true,
      because: "In the build. Switch it off by hand if: " + rule.offWhen,
      overridden: false,
    };
  }

  return { workflow, on: true, because: "In every build.", overridden: false };
}

/** Resolve all fifteen for one client, in catalogue order. */
export function resolveWorkflows(
  intake?: ClientIntake | null,
  toggles?: WorkflowToggles | null
): WorkflowResolution[] {
  return WORKFLOWS.map((w) => resolveWorkflow(w, intake, toggles));
}

/**
 * How hard this workflow matters for THIS client. Ordering and emphasis only.
 *
 * SEPARATE FUNCTION, SEPARATE RETURN TYPE, ON PURPOSE. It returns a level and a
 * sentence — never a boolean — so there is nothing here a caller could mistake for
 * an answer to "is it in the build?". `resolveWorkflow` above does not call it and
 * must not: the day priority can switch something off, a client silently stops
 * getting a workflow because he answered a question about something else.
 *
 * No rule, or no intake yet → "standard", which is what fourteen of the fifteen
 * are for almost every client. Standard is not "unimportant"; it is the norm.
 */
export function workflowPriority(
  workflow: WorkflowDefinition,
  intake?: ClientIntake | null
): { level: WorkflowPriority; because: string | null } {
  const rule = workflow.priorityRule;
  if (!rule || !intake || !rule.when(intake)) return { level: "standard", because: null };
  return { level: rule.level, because: rule.because };
}

/**
 * The hint for a workflow the client's own answer says is worth a conversation —
 * or null, which is the state of fourteen of the fifteen for every client.
 *
 * IT RETURNS A SENTENCE. That is the entire safety property: a suggestion can be
 * shown to an operator and cannot be acted on by the software. If this ever starts
 * returning something an `if` can branch on, it has become a rule, and the reason
 * it is not one (see WorkflowOffSuggestion) has to be answered again first.
 */
export function workflowOffSuggestion(
  workflow: WorkflowDefinition,
  intake?: ClientIntake | null
): string | null {
  const suggestion = workflow.offSuggestion;
  if (!suggestion || !intake || !suggestion.when(intake)) return null;
  return suggestion.hint;
}

/* ============================================================================
 * SECTION 6b — THE JOURNEY: FIFTEEN WORKFLOWS AS FIVE MOMENTS
 * ==========================================================================*/

export type JourneyStageNumber = 1 | 2 | 3 | 4 | 5;

export interface JourneyStage {
  n: JourneyStageNumber;
  /** The moment, named the way the client would name it. */
  title: string;
  /** One sentence: what happens to a customer here. */
  description: string;
  /** Catalogue-ordered ids. DERIVED — never hand-written. */
  workflowIds: readonly string[];
}

/**
 * Which moment each workflow belongs to. THIS IS THE ONLY PART WRITTEN BY HAND.
 *
 * `workflowIds` below is FILTERED out of WORKFLOWS rather than listed here, so
 * an id in a rendered Build Plan can only ever be an id that exists, in
 * catalogue order. A typo in this map therefore produces a workflow with no
 * moment — which the integrity check reports — instead of a phantom id the
 * composer silently skips.
 *
 * ONE NAME IN THE OWNER'S LIST IS NOT A WORKFLOW. "LeadGate qualifying
 * questions" is the qualifying form the notification reads from, not one of the
 * fifteen, so moment 2 carries the alert alone. Do not invent an id for
 * it: nothing would resolve, and the pack validator would fail on a workflow
 * that is in nobody's build.
 */
const STAGE_OF: Record<string, JourneyStageNumber> = {
  "instant-lead-response": 1,
  "missed-call-text-back": 1,
  "after-hours-auto-reply": 1,
  "social-dm-capture": 1,
  "webchat-capture": 1,

  "owner-hot-lead-notification": 2,

  "booking-confirmation-reminders": 3,
  "appointment-cancelled-stop-reminders": 3,
  "text-to-pay": 3,

  "no-show-recovery": 4,
  "review-request": 4,

  "estimate-follow-up": 5,
  "lead-nurture-no-booking": 5,
  "database-reactivation": 5,
  "review-response": 5,
};

const STAGE_COPY: readonly Omit<JourneyStage, "workflowIds">[] = [
  {
    n: 1,
    title: "They reach out",
    description:
      "Somebody gets in touch — a call, a form, a chat, a message on Facebook or Instagram — and hears back within about a minute, whatever time of day it is.",
  },
  {
    n: 2,
    title: "We qualify",
    description:
      "You find out what they want and how urgent it is, and the ones worth dropping everything for reach you separately from the rest.",
  },
  {
    n: 3,
    title: "They book",
    description:
      "A time goes on the calendar, and everything that keeps it there happens without anyone having to chase it.",
  },
  {
    n: 4,
    title: "They show, or don't",
    description:
      "They turn up and get asked for a review, or they do not and get an easy way back onto the calendar.",
  },
  {
    n: 5,
    title: "They go quiet",
    description:
      "Nothing is dropped for going cold — the quote that went quiet, the lead who never booked, the customer you have not seen in a while, and the review nobody replied to.",
  },
];

/** The five moments, each carrying its workflows in catalogue order. */
export const JOURNEY_STAGES: readonly JourneyStage[] = STAGE_COPY.map((stage) => ({
  ...stage,
  workflowIds: WORKFLOWS.filter((w) => STAGE_OF[w.id] === stage.n).map((w) => w.id),
}));

/* ============================================================================
 * SECTION 6c — WHAT THIS CLIENT CALLS A JOB
 * ==========================================================================*/

/**
 * The copy in this build was written for a trade and it shows the moment it is
 * generated for anybody else: a med spa does not quote, it does not send anyone
 * out, and "Thanks for having us out" is addressed to a customer who drove to
 * the clinic. Four nouns and one fact carry that difference; the rest of a
 * deliverable is already industry-neutral.
 *
 * LOOKED UP, NOT GENERATED. A model asked for "the right word for this industry"
 * reaches for the marketing one.
 */
export interface IndustryNouns {
  /** The unit of work. Replaces "job". */
  job: string;
  jobPlural: string;
  /** The appointment itself. Replaces "visit". */
  visit: string;
  /** Fills "In your ___". */
  tradeWord: string;
  /**
   * Does the customer travel to them? What it actually decides is whether copy
   * may say we came out to them — the review request thanking somebody for
   * "having us out" is the line this flag exists to stop.
   */
  customerComesToUs: boolean;
}

export type IndustryKey = "trades" | "med_spa" | "dental" | "legal";

export const INDUSTRY_NOUNS: Record<IndustryKey, IndustryNouns> = {
  // The default, and the shape every other entry is a departure from.
  trades: { job: "job", jobPlural: "jobs", visit: "visit", tradeWord: "trade", customerComesToUs: false },
  med_spa: {
    job: "treatment",
    jobPlural: "treatments",
    visit: "appointment",
    tradeWord: "field",
    customerComesToUs: true,
  },
  dental: {
    job: "appointment",
    jobPlural: "appointments",
    visit: "appointment",
    tradeWord: "practice",
    customerComesToUs: true,
  },
  // customerComesToUs is TRUE even though a first meeting is as often a call:
  // the flag decides whether copy may claim we came out to them, and a firm
  // never does.
  legal: {
    job: "matter",
    jobPlural: "matters",
    visit: "consultation",
    tradeWord: "practice",
    customerComesToUs: true,
  },
};

/**
 * Ordered, and the order is load-bearing twice:
 *   · dental sits ahead of med_spa so "Cosmetic Dentistry" resolves to dental —
 *     "cosmetic" is a med spa word and would otherwise win;
 *   · "law" is deliberately not a legal substring. "Lawn Care" contains it, and
 *     telling a lawn crew they have matters instead of jobs is exactly the
 *     failure this map exists to prevent.
 */
const INDUSTRY_MATCHES: readonly { key: IndustryKey; substrings: readonly string[] }[] = [
  { key: "dental", substrings: ["dent", "orthodont"] },
  {
    key: "med_spa",
    substrings: ["med spa", "medspa", "medical spa", "aesthetic", "dermatolog", "botox", "cosmetic", "skin", "plastic surgery"],
  },
  { key: "legal", substrings: ["law firm", "lawyer", "attorney", "legal", "litigation"] },
];

/** The nouns for a resolved industry — trades for anything unrecognised, which
 *  is the same answer a missing industry gets. */
export function nounsFor(industry: string | null): IndustryNouns {
  const hay = (industry ?? "").toLowerCase();
  const match = INDUSTRY_MATCHES.find((m) => m.substrings.some((s) => hay.includes(s)));
  return INDUSTRY_NOUNS[match?.key ?? "trades"];
}

/* ============================================================================
 * SECTION 7 — INTEGRITY CHECK
 * ==========================================================================*/

/**
 * Check the catalogue against the taxonomy and against its own rules.
 *
 * IT RETURNS PROBLEMS, IT DOES NOT THROW. This runs over static data that is
 * either right or wrong at the moment it is written, so the place to catch a
 * problem is a verification script or a test — not at import time in a live app,
 * where a single bad id would take a page down at the worst possible moment.
 *
 * Empty array = the catalogue is sound.
 */
export function verifyWorkflowCatalogue(): string[] {
  const problems: string[] = [];

  const taxonomyIds = new Set(LEAKS.map((l) => l.id));
  const inScopeIds = new Set(LEAKS.filter((l) => l.scope !== "out_of_scope").map((l) => l.id));

  // Every leak id the catalogue can name has to still exist in the taxonomy, and
  // has to still be something ReclaimedHQ fixes.
  const declared: TaxonomyLeakId[] = [
    "slow_speed_to_lead",
    "missed_calls_no_recovery",
    "no_after_hours_coverage",
    "no_online_booking",
    "no_webchat",
    "no_lead_qualification",
    "weak_landing_cta",
    "no_follow_up_sequence",
    "no_show_exposure",
    "no_crm_pipeline",
    "no_database_reactivation",
    "no_long_cycle_nurture",
    "low_review_velocity",
    "no_review_replies",
    "social_dm_unmanaged",
    "no_call_tracking",
    "payment_booking_friction",
  ];
  for (const id of declared) {
    if (!taxonomyIds.has(id))
      problems.push(`TaxonomyLeakId "${id}" is not a leak in leak-taxonomy.ts any more.`);
    else if (!inScopeIds.has(id))
      problems.push(`TaxonomyLeakId "${id}" is now out_of_scope — a workflow may not cite it.`);
  }
  for (const l of LEAKS) {
    if (l.scope === "out_of_scope") continue;
    if (!declared.includes(l.id as TaxonomyLeakId))
      problems.push(`Leak "${l.id}" is in-scope but missing from TaxonomyLeakId.`);
  }

  // Every justifying leak resolves to a real, in-scope leak.
  for (const w of WORKFLOWS) {
    for (const leakId of w.justifyingLeaks) {
      if (!inScopeIds.has(leakId))
        problems.push(`Workflow "${w.id}" cites leak "${leakId}", which is not an in-scope leak.`);
    }
  }

  // Fifteen workflows, unique ids.
  if (WORKFLOWS.length !== 15)
    problems.push(`Expected 15 workflows, found ${WORKFLOWS.length}.`);
  const seen = new Set<string>();
  for (const w of WORKFLOWS) {
    if (seen.has(w.id)) problems.push(`Duplicate workflow id "${w.id}".`);
    seen.add(w.id);
  }

  // Exactly FIVE carry a rule; the other ten are unconditional. If these two ever
  // disagree, a workflow is claiming to be conditional with no rule behind it (or
  // the reverse), and the intake screen would show the wrong thing.
  //
  // It was four until webchat-capture moved out of `every_build`. Whether the chat
  // snippet can be placed is discovered during the build, days after the Build
  // Plan is sent — so presenting it as settled was the one claim in that document
  // nobody could stand behind. It is a decision now, and the fifth switch.
  const conditional = WORKFLOWS.filter((w) => !w.defaultOn);
  if (conditional.length !== 5)
    problems.push(`Expected exactly 5 conditional workflows, found ${conditional.length}.`);
  for (const w of WORKFLOWS) {
    const hasRule = w.applicability.kind !== "every_build";
    if (hasRule === w.defaultOn)
      problems.push(
        `Workflow "${w.id}": defaultOn=${w.defaultOn} disagrees with applicability "${w.applicability.kind}".`
      );
  }

  // A SUGGESTION MUST NEVER BECOME A RULE. The two are one careless edit apart:
  // both read an intake answer, and only one of them may change what the client
  // gets. Two things are checked, both cheap and both real:
  //   · the hint has words in it — a suggestion the operator cannot read is a
  //     switch he will flip on a guess;
  //   · no workflow hints AND rules on the SAME field. That combination is the
  //     shape the mistake takes: somebody adds the rule "while they're in there",
  //     the hint stays, and the panel now explains a decision it did not make.
  // (Nothing else needs checking: resolveWorkflow cannot see offSuggestion at all,
  // so a suggestion has no path to the on/off answer by construction.)
  for (const w of WORKFLOWS) {
    const s = w.offSuggestion;
    if (!s) continue;
    if (!s.hint.trim())
      problems.push(`Workflow "${w.id}" carries an offSuggestion with no wording for the operator to read.`);
    if (w.applicability.kind === "intake_rule" && w.applicability.field === s.field)
      problems.push(
        `Workflow "${w.id}" has BOTH an applicability rule and a suggestion on "${String(s.field)}". One answer cannot both decide the build and merely hint at it — pick which one this field is.`
      );
  }

  // Every workflow lands in exactly ONE journey moment. The Build Plan renders
  // from JOURNEY_STAGES, not from WORKFLOWS, so a workflow nobody assigned is a
  // workflow the client pays for and never sees — and a fifteenth added later
  // vanishes from that document with nothing else in this file noticing. Only
  // this direction needs checking: the ids are filtered out of WORKFLOWS, so a
  // moment cannot name a workflow that does not exist.
  if (JOURNEY_STAGES.length !== 5)
    problems.push(`Expected 5 journey stages, found ${JOURNEY_STAGES.length}.`);
  const staged = new Map<string, number>();
  for (const stage of JOURNEY_STAGES)
    for (const id of stage.workflowIds) staged.set(id, (staged.get(id) ?? 0) + 1);
  for (const w of WORKFLOWS) {
    const n = staged.get(w.id) ?? 0;
    if (n !== 1)
      problems.push(
        n === 0
          ? `Workflow "${w.id}" is in no journey stage, so the Build Plan would not render it.`
          : `Workflow "${w.id}" is in ${n} journey stages.`
      );
  }

  // The bracket vocabulary, both ways round. An unknown token ships to a client
  // as literal "[job]", and a token in the blurb or the demo ships that way even
  // when it is spelled right, because the client offer page renders both raw.
  for (const w of WORKFLOWS) {
    const raw = [
      ["blurb", w.blurb],
      ["demo.trigger", w.demo.trigger],
      ["demo.outcome", w.demo.outcome],
      ...w.demo.steps.map((st) => ["demo.steps", st.text] as const),
    ] as const;
    for (const [field, text] of raw)
      for (const token of text.match(BRACKET_TOKEN) ?? [])
        problems.push(
          `Workflow "${w.id}" has ${token} in ${field}, which is rendered without resolving tokens. Write it so it needs no vertical's noun.`
        );
    for (const token of w.whatTheClientSees.match(BRACKET_TOKEN) ?? [])
      if (!RESOLVED_TOKENS.has(token))
        problems.push(`Workflow "${w.id}" uses ${token} in whatTheClientSees, which nothing resolves.`);
    // A demo's hand-off chip opens another demo, so it has to name a real one.
    for (const next of w.demo.handsOffTo)
      if (!WORKFLOW_BY_ID.has(next))
        problems.push(`Workflow "${w.id}" hands off to "${next}", which is not a workflow.`);
  }
  for (const s of PIPELINE)
    for (const text of [s.whatItMeans, s.howALeadArrives, s.howALeadLeaves])
      for (const token of text.match(BRACKET_TOKEN) ?? [])
        if (!RESOLVED_TOKENS.has(token))
          problems.push(`Pipeline stage "${s.stage}" uses ${token}, which nothing resolves.`);

  // Seven pipeline stages, ending at Lost — the stage the 60-Day Nurture needs
  // somewhere to put a lead that never booked — and carrying Quote Sent, the
  // stage Estimate Follow-Up fires from.
  if (PIPELINE.length !== 7) problems.push(`Expected 7 pipeline stages, found ${PIPELINE.length}.`);
  if (!PIPELINE.some((p) => p.stage === "Quote Sent"))
    problems.push("The pipeline has no Quote Sent stage, so Estimate Follow-Up has nothing to fire from.");
  if (PIPELINE.map((s) => s.stage).join(" → ") !== PIPELINE_STAGES.join(" → "))
    problems.push("PIPELINE and PIPELINE_STAGES describe different pipelines.");

  // THE CALCULATOR. Two numbers, then six questions, and every question names the
  // workflows that close it — by id, so a typo or a renamed workflow fails here
  // instead of printing a "what we install" line that points at nothing.
  if (SIZING.length !== 2) problems.push(`Expected 2 sizing questions, found ${SIZING.length}.`);
  if (QUESTIONS.length !== 6) problems.push(`Expected 6 questions, found ${QUESTIONS.length}.`);
  const questionIds = new Set<string>();
  for (const q of QUESTIONS) {
    if (questionIds.has(q.id)) problems.push(`Duplicate question id "${q.id}".`);
    questionIds.add(q.id);
    if (!q.mapsToWorkflows.length) problems.push(`Question "${q.id}" maps to no workflow.`);
    for (const id of q.mapsToWorkflows)
      if (!WORKFLOW_BY_ID.has(id)) problems.push(`Question "${q.id}" maps to "${id}", which is not a workflow.`);
    // The covered answer comes first and prices nothing — the calculator reads
    // option 0 as "no leak" on the screen.
    const first = q.options[0];
    if (!first || first.band[1] !== 0 || (first.emergencyBand?.[1] ?? 0) !== 0)
      problems.push(`Question "${q.id}": the first answer must be the covered one, priced at nothing.`);
    for (const token of q.prompt.match(BRACKET_TOKEN) ?? [])
      problems.push(`Question "${q.id}" has ${token} in its prompt, which nothing resolves.`);
  }

  return problems;
}
