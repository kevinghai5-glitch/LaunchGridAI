// The offer, as the client reads it: a letter on one white sheet, in the look
// the owner picked from the options drawn for him (2026-12-23, option "B3"):
// black, white and gold. Square sheet, everything centred, sections kept apart
// by white space and thin gold lines. In the owner's exact words, in this order:
//
//   1. A black band across the top of the sheet that runs straight into the
//      white (owner ruling, same day: "dont add this gold line inbetween the
//      white and the blackheader. just black to white"). The logo sits on the
//      band's edge in a gold seal, then "ReclaimedHQ", "Welcome, [first name]."
//      and a gold line.
//   2. "Right now, you're losing about", then big, in black, "$X to $Y a
//      month", and "Our estimate, from the numbers you gave us." Left out when
//      the scan priced nothing.
//   3. Inside a black line with a gold line inside it: "We fix it for", the
//      price (the biggest thing on the page), its terms, the two buttons
//      "1. Sign the agreement" and "2. Pay $… CAD", and "After you pay, we
//      email you one page that lists everything we're building for you."
//   4. "You run your business. We take care of the rest." and three plain
//      columns with a gold line between them.
//   5. A gold line, the sign-off, the signature and "Kevin Ghai, Founder ·" his
//      number, which dials when tapped.
//
// THE ONLY GOLD THAT IS FILLED IS THE SIGN BUTTON. The money is black (owner
// ruling, same day: "this version with just gold buttons"). Everywhere else
// gold is line work, the two small labels and the Pay button's outline.
//
// TWO FACES. The words are set in Inter. The welcome, the two figures and the
// headings are set in Cinzel, carved capitals, which is where the look comes
// from: it has no lower case, so "Welcome, Dana." reads as capitals with the
// first letters taller. No italics and no monospace. The one handwritten thing
// is the signature.
//
// It is shown on the call and ideally signed there. When they don't close, it
// is the link they forward to a partner who was never on the call, usually
// opened on a phone. It is the offer, not a record of the call: nothing the
// scan found is listed, and nothing that gets installed. That is the one page
// they are emailed once they have paid.
//
// THE FIRST NAME is Business.ownerName's, through firstNameOf(). It is never
// guessed: with none on file the header says "Welcome." and the sign-off drops
// the name.
//
// ONE RENDERING, TWO PLACES. It is the page behind the share link, and it is
// what the operator presents live in the Zoom runner. There is deliberately no
// second "presentation" version: a client who is shown one thing on the call and
// sent another afterwards notices.
//
// TWO MODES, ONE SWITCH (OFFER_MODE in src/lib/constants.ts). Founding is one
// payment with no monthly fee and the money-back line; standard is the build,
// then the monthly, and no money-back line. Only the terms inside the frame and
// the Pay button differ. In founding mode the standard prices are not rendered
// anywhere.
//
// THE MONEY ON THIS PAGE IS WRITTEN "$1,500", and the currency is said once, on
// the button that takes it: "Pay $1,500 CAD". That is the owner's wording
// (scripts/verify-phase4.ts holds the page to exactly that).
//
// The public page hands in `tools`, the Copy link and Download controls that sit
// over the sheet the way a viewer's toolbar does, and `answersHref`, which puts
// one small button under the estimate: "See your answers". It opens the saved
// calculator as a second document (ClientCalculator.tsx) for the partner who
// was not on the call. The call screen presents the document alone.
//
// ClientSheet below is the sheet both documents are printed on.
//
// SELF-CONTAINED PALETTE. Every rule below is scoped to `.lgp` and every token it
// reads is declared on `.lgp` itself, so the operator's dark theme cannot reach
// inside it — not on the public page, and not when it renders inside the dark
// call cockpit. scripts/verify-theme.ts asserts both.

// Next does not need this import; the offline verifier does. tsconfig sets
// jsx:"preserve", so scripts/verify-phase4.ts renders this component through
// tsx's classic JSX transform, which calls React.createElement by name. Without
// it the checks fail with "React is not defined" — they render the REAL
// component rather than a copy of it, and that is the point of them.
import React from "react";
import { FOUNDER, SIGNATURE_IMAGE_PATH } from "@/lib/constants";
import { money } from "@/lib/leak-calculator";
import type { ClientOffer as Offer, OfferLink } from "@/lib/client-offer";

const CSS = `
.lgp {
  --ground:#F1F1EF; --paper:#FFFFFF; --edge:#11111126; --ink:#111111; --ink-muted:#5C5C5C;
  --accent:#8C6F38; --accent-text:#7E6229; --gold:#C9A961; --gold-soft:#E3D6B4; --good:#2F6B4A;
  --crest:var(--font-crest),'Cinzel','Times New Roman',serif;
  color-scheme:light;
  display:flex; flex-direction:column; flex:1 1 auto;
  background:var(--ground); color:var(--ink); padding:14px 24px 28px; text-align:center;
  font-family:var(--font-sans),'Inter',system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
  font-size:17px; font-weight:500; line-height:1.5; -webkit-font-smoothing:antialiased;
  font-variant-numeric:proportional-nums;
}
.lgp * { box-sizing:border-box; }
.lgp p, .lgp h1, .lgp h2, .lgp h3, .lgp dl, .lgp dd, .lgp ol { margin:0; }
.lgp h1, .lgp h2 { font-weight:600; }
.lgp p, .lgp h1, .lgp h2 { text-wrap:balance; }
.lgp .lgp-fig { white-space:nowrap; }

/* The viewer's controls, over the sheet's right edge. */
.lgp .lgp-bar { width:100%; max-width:860px; margin:0 auto 12px; display:flex; justify-content:flex-end; gap:8px; }
.lgp .lgp-tool.is-back { margin-right:auto; }
.lgp .lgp-tool { appearance:none; -webkit-appearance:none; margin:0; cursor:pointer; text-decoration:none; background:var(--paper); color:var(--ink); border:1px solid var(--edge); padding:7px 13px; font-family:inherit; font-size:13px; line-height:18px; font-weight:600; }

/* The sheet. */
.lgp .lgp-doc { flex:1 1 auto; width:100%; max-width:860px; margin:0 auto; background:var(--paper); border:1px solid var(--edge); padding:0 0 52px; }

/* 1 · The header: a black band straight into the white, the logo in a gold
   seal on the band's edge, the name, the welcome, then a gold line. */
.lgp .lgp-banner { display:flex; flex-direction:column; align-items:center; }
.lgp .lgp-band { align-self:stretch; height:72px; background:var(--ink); }
.lgp .lgp-seal { flex:none; margin-top:-52px; width:104px; height:104px; padding:5px; background:var(--paper); border:1px solid var(--gold); border-radius:50%; }
.lgp .lgp-seal i { display:flex; align-items:center; justify-content:center; width:100%; height:100%; border:1px solid var(--gold); border-radius:50%; }
.lgp .lgp-seal i::before { content:""; width:42px; height:30px; background:var(--ink); -webkit-mask:url(/brand/reclaimedhq.png) center/contain no-repeat; mask:url(/brand/reclaimedhq.png) center/contain no-repeat; }
.lgp .lgp-brand { margin-top:14px; padding-left:.32em; font-size:12px; line-height:16px; font-weight:600; letter-spacing:.32em; text-transform:uppercase; white-space:nowrap; }
.lgp .lgp-welcome { margin-top:10px; padding:0 24px; font-family:var(--crest); font-size:clamp(28px,7vw,42px); line-height:1.12; letter-spacing:.01em; overflow-wrap:anywhere; }
.lgp .lgp-banner::after { content:""; align-self:stretch; margin:24px 60px 0; border-top:1px solid var(--gold); }

/* 2 · What they are losing. The small label has a short gold line each side. */
.lgp .lgp-loss { padding:28px 60px 0; }
.lgp .lgp-lead { display:flex; justify-content:center; align-items:center; gap:14px; font-size:12px; line-height:18px; font-weight:600; letter-spacing:.18em; text-transform:uppercase; color:var(--accent-text); }
.lgp .lgp-lead::before, .lgp .lgp-lead::after { content:""; flex:none; width:44px; border-top:1px solid var(--gold); }
.lgp .lgp-big { margin-top:8px; font-family:var(--crest); font-size:clamp(24px,6.2vw,40px); line-height:1.15; font-weight:600; }
.lgp .lgp-fine { margin-top:8px; font-size:14px; line-height:20px; color:var(--ink-muted); }
.lgp .lgp-more { display:inline-block; margin-top:14px; padding:8px 15px; border:1px solid var(--gold); color:var(--accent-text); text-decoration:none; font-size:13px; line-height:16px; font-weight:600; }

/* 3 · The price, inside a black line with a gold line inside it. */
.lgp .lgp-frame { margin:28px 60px 0; border:2px solid var(--ink); padding:4px; }
.lgp .lgp-price { border:1px solid var(--gold); padding:28px 44px 30px; }
.lgp .lgp-amount { margin-top:6px; font-family:var(--crest); font-size:clamp(54px,14vw,80px); line-height:1.02; font-weight:700; }
.lgp .lgp-deal { margin-top:8px; font-size:19px; line-height:27px; font-weight:600; }
.lgp .lgp-refund { margin-top:2px; font-size:15.5px; line-height:23px; }
.lgp .lgp-close { margin-top:20px; display:grid; grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr)); gap:14px; }
.lgp .lgp-btn { display:block; text-decoration:none; padding:15px 18px; font-size:16.5px; line-height:21px; font-weight:700; background:var(--accent); color:var(--paper); border:2px solid var(--accent); }
.lgp .lgp-btn.is-second { background:var(--paper); color:var(--accent-text); }
.lgp .lgp-price .lgp-fine { margin-top:18px; }

/* 4 · What they get, in three plain columns. */
.lgp .lgp-rest { padding:50px 60px 0; }
.lgp .lgp-rest h2 { font-family:var(--crest); font-size:clamp(17px,4vw,21px); line-height:1.3; letter-spacing:.02em; }
.lgp .lgp-cols { margin-top:30px; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); }
.lgp .lgp-col { padding:4px 22px; }
.lgp .lgp-col + .lgp-col { border-left:1px solid var(--gold-soft); }
.lgp .lgp-col h3 { font-family:var(--crest); font-size:15px; line-height:22px; font-weight:700; letter-spacing:.04em; }
.lgp .lgp-col p { margin-top:8px; font-size:14.5px; line-height:22px; color:var(--ink-muted); }

/* 5 · The sign-off. */
.lgp .lgp-end { margin:46px 60px 0; padding-top:44px; border-top:1px solid var(--gold-soft); }
.lgp .lgp-end p { font-size:17px; line-height:26px; }
.lgp .lgp-end .lgp-sign { margin-top:12px; font-family:var(--font-signature),'Mrs Saint Delafield','Snell Roundhand',cursive; font-size:68px; line-height:1.1; font-weight:400; }
.lgp .lgp-end img.lgp-sign { display:block; margin:16px auto 0; height:66px; width:auto; }
.lgp .lgp-end .lgp-who { margin-top:6px; font-size:14.5px; line-height:21px; }
.lgp .lgp-who strong { font-weight:700; }
.lgp .lgp-who a { color:inherit; text-decoration:underline; text-underline-offset:3px; }

/* The second document: the saved calculator, as questions and answers. It is a
   list to read down, so it is set from the left. */
.lgp .lgp-answers { padding:36px 60px 0; text-align:left; }
.lgp .lgp-answers p { text-wrap:wrap; }
.lgp .lgp-whose { font-size:17.5px; line-height:24px; }
.lgp .lgp-nums { margin-top:22px; border-top:1px solid var(--gold-soft); }
.lgp .lgp-nums div { display:flex; justify-content:space-between; align-items:baseline; gap:20px; padding:11px 0; border-bottom:1px solid var(--gold-soft); }
.lgp .lgp-nums dd { font-weight:700; white-space:nowrap; }
.lgp .lgp-qs { list-style:none; padding:0; }
.lgp .lgp-q { display:flex; justify-content:space-between; gap:28px; padding:22px 0; border-bottom:1px solid var(--gold-soft); }
.lgp .lgp-q-label { font-size:14px; line-height:20px; color:var(--ink-muted); }
.lgp .lgp-q-answer { margin-top:6px; font-weight:700; }
.lgp .lgp-q-answer.is-blank { font-weight:500; color:var(--ink-muted); }
.lgp .lgp-q .lgp-fine { margin-top:4px; }
.lgp .lgp-q-side { flex:none; text-align:right; white-space:nowrap; }
.lgp .lgp-q-fig { font-weight:700; }
.lgp .lgp-q-fig.is-good { color:var(--good); }
.lgp .lgp-sum { margin-top:24px; }
.lgp .lgp-sum p { display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:4px 20px; }
.lgp .lgp-sum p + p { margin-top:6px; color:var(--ink-muted); }
.lgp .lgp-sum-fig { font-family:var(--crest); font-size:24px; line-height:32px; font-weight:600; white-space:nowrap; }

@media (max-width: 640px) {
  .lgp { padding:10px 10px 14px; font-size:16px; }
  .lgp .lgp-doc { padding-bottom:40px; }
  .lgp .lgp-banner::after { margin:22px 20px 0; }
  .lgp .lgp-loss { padding:26px 20px 0; }
  .lgp .lgp-loss .lgp-lead::before, .lgp .lgp-loss .lgp-lead::after { display:none; }
  .lgp .lgp-frame { margin:26px 14px 0; }
  .lgp .lgp-price { padding:26px 14px 24px; }
  .lgp .lgp-rest { padding:40px 20px 0; }
  .lgp .lgp-cols { margin-top:20px; grid-template-columns:1fr; }
  .lgp .lgp-col { padding:18px 0; }
  .lgp .lgp-col + .lgp-col { border-left:0; border-top:1px solid var(--gold-soft); }
  .lgp .lgp-end { margin:26px 20px 0; padding-top:34px; }
  .lgp .lgp-end .lgp-sign { font-size:58px; }
  .lgp .lgp-answers { padding:28px 20px 0; }
  .lgp .lgp-q { display:block; }
  .lgp .lgp-q-side { margin-top:8px; text-align:left; }
}
/* On paper it is the sheet alone, with its band and its button printed solid. */
@media print {
  .lgp { background:none; padding:0; }
  .lgp .lgp-bar { display:none; }
  .lgp .lgp-doc { border:0; max-width:none; }
  .lgp .lgp-band, .lgp .lgp-seal i::before, .lgp .lgp-btn { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
}
`;

/** The sheet, with its header: the black band, the logo in its seal, the name
 *  and one heading. */
export function ClientSheet({ tools, heading, children }: { tools?: React.ReactNode; heading: string; children: React.ReactNode }) {
  return (
    <div className="lgp">
      {/* dangerouslySetInnerHTML, not {CSS}, and it is not optional.
          As a child, React escapes the stylesheet's quotes server-side
          (&#x27;Plus Jakarta Sans&#x27;) and leaves them raw on the client, so
          the two renders disagree, hydration fails and React throws away the
          server HTML and repaints the entire document. On a page a client opens
          on a phone that is a visible flash of unstyled content. The content is
          our own constant above — no user input reaches it. */}
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {tools ? <div className="lgp-bar">{tools}</div> : null}
      <div className="lgp-doc">
        <header className="lgp-banner">
          <div className="lgp-band" aria-hidden="true" />
          <div className="lgp-seal" aria-hidden="true">
            <i />
          </div>
          <p className="lgp-brand">ReclaimedHQ</p>
          <h1 className="lgp-welcome">{heading}</h1>
        </header>
        {children}
      </div>
    </div>
  );
}

export function ClientOffer({ offer, tools, answersHref }: { offer: Offer; tools?: React.ReactNode; answersHref?: string }) {
  const first = offer.business.ownerFirstName;
  return (
    <ClientSheet tools={tools} heading={first ? `Welcome, ${first}.` : "Welcome."}>
      <Loss offer={offer} answersHref={answersHref} />

      <div className="lgp-frame">
        <section className="lgp-price">
          <p className="lgp-lead">We fix it for</p>
          <Terms offer={offer} />
          <Close offer={offer} />
          <p className="lgp-fine">After you pay, we email you one page that lists everything we&apos;re building for you.</p>
        </section>
      </div>

      <section className="lgp-rest">
        <h2>You run your business. We take care of the rest.</h2>
        <div className="lgp-cols">
          <div className="lgp-col">
            <h3>We build it for you</h3>
            <p>Set up and tested before it&apos;s switched on, in about two weeks.</p>
          </div>
          <div className="lgp-col">
            <h3>We show you around</h3>
            <p>One call together. You also get a mobile app and a CRM to see every lead.</p>
          </div>
          <div className="lgp-col">
            <h3>We look after it</h3>
            <p>We watch it, fix it, and send you a report every month.</p>
          </div>
        </div>
      </section>

      <section className="lgp-end">
        <p>{first ? `It will be a pleasure looking after you, ${first}.` : "It will be a pleasure looking after you."}</p>
        <p>If you need anything, call or text me directly.</p>
        {SIGNATURE_IMAGE_PATH ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="lgp-sign" src={SIGNATURE_IMAGE_PATH} alt={FOUNDER.name} />
        ) : (
          <p className="lgp-sign">{FOUNDER.name}</p>
        )}
        <p className="lgp-who">
          <strong>{FOUNDER.name}</strong>, {FOUNDER.title} · <a href={`tel:${FOUNDER.tel}`}>{FOUNDER.phone}</a>
        </p>
      </section>
    </ClientSheet>
  );
}

// ── 2 · What they are losing a month ────────────────────────────────────────
// The scan's own total, as one range, and nothing else from the call. It shows
// only when the scan priced it: without their two numbers every figure would be
// built on a number nobody gave us, and a sheet that came back all covered has
// nothing to state.
function Loss({ offer, answersHref }: { offer: Offer; answersHref?: string }) {
  if (!offer.priced || offer.allClean || offer.totalHigh <= 0) return null;
  return (
    <section className="lgp-loss">
      <p className="lgp-lead">Right now, you&apos;re losing about</p>
      {/* Each figure stays whole; on a phone the line breaks between them,
          never inside a number. */}
      <p className="lgp-big">
        <span className="lgp-fig">{money(offer.totalLow)}</span>
        {offer.totalLow !== offer.totalHigh && (
          <>
            {" to "}
            <span className="lgp-fig">{money(offer.totalHigh)}</span>
          </>
        )}{" "}
        <span className="lgp-fig">a month</span>
      </p>
      <p className="lgp-fine">Our estimate, from the numbers you gave us.</p>
      {answersHref ? (
        <a className="lgp-more" href={answersHref}>
          See your answers
        </a>
      ) : null}
    </section>
  );
}

// ── 3 · What it costs ───────────────────────────────────────────────────────
// Founding and standard are different blocks, not one block with two prices: in
// founding mode the standard figures are never rendered.
function Terms({ offer }: { offer: Offer }) {
  if (offer.mode === "standard") {
    return (
      <>
        <p className="lgp-amount">{money(offer.setupFeeCad)}</p>
        <p className="lgp-deal">One payment, then {money(offer.monthlyRetainerCad)} a month once it&apos;s switched on.</p>
      </>
    );
  }
  return (
    <>
      <p className="lgp-amount">{money(offer.foundingFeeCad)}</p>
      <p className="lgp-deal">One payment. No monthly fee.</p>
      <p className="lgp-refund">Not happy in the first 60 days of using it? You get every dollar back.</p>
    </>
  );
}

/** FAILS CLOSED. Only a configured link is on the offer at all, so an unset one
 *  renders nothing — no dead button and no placeholder. The row itself goes
 *  when neither is set. What is missing is said to the operator instead, by the
 *  pre-send check (preSendProblems in src/lib/share-link.ts). The "1." and "2."
 *  put the two in order, so they are only there when there are two. */
function Close({ offer }: { offer: Offer }) {
  const { agreement, payment } = offer;
  if (!agreement && !payment) return null;
  const both = Boolean(agreement && payment);
  return (
    <div className="lgp-close">
      {agreement && <CloseButton link={agreement} step={both ? 1 : undefined} />}
      {payment && <CloseButton link={payment} step={both ? 2 : undefined} />}
    </div>
  );
}

function CloseButton({ link, step }: { link: OfferLink; step?: 1 | 2 }) {
  return (
    <a
      className={step === 2 ? "lgp-btn is-second" : "lgp-btn"}
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {step ? `${step}. ${link.label}` : link.label}
    </a>
  );
}
