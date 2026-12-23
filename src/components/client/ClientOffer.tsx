// The offer, as the client reads it. A page that stands on its own, like a
// document (owner ruling, 2026-12-23). It is shown on the call and ideally
// signed there. When they don't close, it is the link they forward to a partner
// who was never on the call, usually opened on a phone, and when they are ready
// they press two buttons.
//
// IT IS THE OFFER, NOT A RECORD OF THE CALL. Who it is for, what it is costing
// them a month, the price, and the two buttons that start it. No list of what
// the scan found, and no list of what gets installed: that is the one-page
// scope, which is sent after the call or after payment. No section numbers and
// no footer.
//
// ONE RENDERING, TWO PLACES. It is the page behind the share link, and it is
// what the operator presents live in the Zoom runner. There is deliberately no
// second "presentation" version: a client who is shown one thing on the call and
// sent another afterwards notices.
//
// TWO MODES, ONE SWITCH (OFFER_MODE in src/lib/constants.ts). Founding is one
// payment with no monthly fee; standard is the one-time build and the monthly.
// Only the price card and the Pay button differ. In founding mode the standard
// prices are not rendered anywhere on the page.
//
// EVERY STRING HERE REACHES A CLIENT. Held to the same bar as the deliverables:
// no lead-generation language, no promise to build or rebuild a website, owner
// vocabulary, no hype. If the thing being bought is ever named here it is
// "custom AI infrastructure", never the other phrase.
//
// THE LOOK IS THE CALCULATOR'S AND THE DEMO'S, down to the shape of the page:
// who it is for and the ReclaimedHQ mark across the top, then one white sheet
// on the cream ground. One typeface, red for money lost, gold for anything you
// can press. Depth is shadow and tint; a box never gets a border. It fits one
// laptop screen, and on a phone it reads top to bottom.
//
// SELF-CONTAINED PALETTE. Every rule below is scoped to `.lgp` and every token it
// reads is declared on `.lgp` itself, so the operator's dark theme cannot reach
// inside it — not on the public page, and not when it renders inside the dark
// call cockpit. scripts/verify-theme.ts asserts both. No monospace face.

// Next does not need this import; the offline verifier does. tsconfig sets
// jsx:"preserve", so scripts/verify-phase4.ts renders this component through
// tsx's classic JSX transform, which calls React.createElement by name. Without
// it the money-law checks fail with "React is not defined" — they render the
// REAL component rather than a copy of it, and that is the point of them.
import React from "react";
import { cad } from "@/lib/leak-calculator";
import type { ClientOffer as Offer, OfferLink } from "@/lib/client-offer";

const CSS = `
.lgp {
  --bg:#FBFAF7; --surface:#FFFFFF; --surface-2:#F4F2EC; --ink:#1A1814;
  --ink-muted:#6B6659; --accent:#8C6F38; --accent-text:#7E6229; --accent-tint:#F2ECDD;
  --good:#2F6B4A; --critical:#A8443B;
  color-scheme:light;
  background:var(--bg); color:var(--ink); padding:28px 20px 40px;
  font-family:var(--font-app),'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
  font-size:15px; font-weight:500; line-height:1.5; -webkit-font-smoothing:antialiased;
  font-variant-numeric:tabular-nums;
}
.lgp * { box-sizing:border-box; }
.lgp h1, .lgp p { margin:0; }
.lgp strong { color:var(--ink); font-weight:600; }
.lgp .lgp-fig { white-space:nowrap; }
.lgp .lgp-doc { max-width:760px; margin:0 auto; }

.lgp .lgp-top { display:flex; align-items:flex-end; justify-content:space-between; gap:20px; padding:0 6px; margin-bottom:14px; }
.lgp .lgp-label { font-size:13px; line-height:18px; font-weight:700; color:var(--ink-muted); }
.lgp .lgp-title { margin-top:2px; font-size:clamp(24px,5.4vw,32px); font-weight:600; letter-spacing:-.03em; line-height:1.1; overflow-wrap:anywhere; text-wrap:balance; }
.lgp .lgp-brand { flex:none; display:flex; align-items:center; gap:9px; font-size:17px; font-weight:700; letter-spacing:-.02em; line-height:1.4; white-space:nowrap; }
.lgp .lgp-brand i { flex:none; width:28px; height:20px; background:currentColor; -webkit-mask:url(/brand/reclaimedhq.png) center/contain no-repeat; mask:url(/brand/reclaimedhq.png) center/contain no-repeat; }

.lgp .lgp-panel { background:var(--surface); border-radius:28px; padding:40px 44px; box-shadow:0 0 0 1px rgba(26,24,20,.04),0 1px 2px rgba(26,24,20,.04),0 12px 32px rgba(26,24,20,.07); }
.lgp .lgp-panel > * + * { margin-top:26px; }
.lgp .lgp-eyebrow { color:var(--accent-text); font-size:12px; line-height:16px; font-weight:700; text-transform:uppercase; letter-spacing:.1em; overflow-wrap:anywhere; }
.lgp .lgp-fine { font-size:13px; line-height:18px; color:var(--ink-muted); }

.lgp .lgp-figure { display:flex; flex-wrap:wrap; align-items:baseline; gap:0 12px; margin:8px 0 6px; font-weight:600; letter-spacing:-.03em; line-height:1.1; font-size:clamp(26px,7.4vw,46px); color:var(--critical); }
.lgp .lgp-per { font-size:.5em; letter-spacing:-.01em; color:var(--ink); white-space:nowrap; }

.lgp .lgp-price { background:var(--surface-2); border-radius:18px; padding:22px 24px; }
.lgp .lgp-price-v { margin-top:6px; font-size:30px; line-height:1.15; font-weight:600; letter-spacing:-.03em; color:var(--ink); }
.lgp .lgp-cad { font-size:15px; font-weight:600; letter-spacing:0; color:var(--ink-muted); }
.lgp .lgp-price-d { margin-top:4px; font-size:15px; }
.lgp .lgp-terms { list-style:none; margin:14px 0 0; padding:0; display:grid; gap:8px; }
.lgp .lgp-terms li { position:relative; padding-left:18px; font-size:14.5px; line-height:1.45; }
.lgp .lgp-terms li::before { content:""; position:absolute; left:0; top:.55em; width:7px; height:7px; border-radius:99px; background:var(--good); }
.lgp .lgp-price .lgp-fine { margin-top:14px; }

.lgp .lgp-close { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr)); gap:10px; }
.lgp .lgp-btn { display:block; text-align:center; text-decoration:none; border-radius:9999px; padding:14px 20px; font-size:15px; line-height:22px; font-weight:700; letter-spacing:-.01em; background:var(--accent); color:var(--surface); }
.lgp .lgp-btn.is-second { background:var(--accent-tint); color:var(--accent-text); }
.lgp .lgp-close + .lgp-fine { margin-top:10px; text-align:center; }

/* A short laptop screen: the same page, a little closer together, so the two
   buttons are on screen without scrolling. */
@media (min-width: 561px) and (max-height: 700px) {
  .lgp { padding:16px 20px 20px; }
  .lgp .lgp-top { margin-bottom:10px; }
  .lgp .lgp-panel { padding:28px 40px; }
  .lgp .lgp-panel > * + * { margin-top:18px; }
}
/* A phone: the mark sits over who it is for, and the sheet runs edge to edge. */
@media (max-width: 560px) {
  .lgp { padding:18px 12px 28px; }
  .lgp .lgp-top { flex-direction:column-reverse; align-items:flex-start; gap:14px; }
  .lgp .lgp-panel { padding:26px 22px; border-radius:24px; }
  .lgp .lgp-panel > * + * { margin-top:22px; }
  .lgp .lgp-price { padding:20px; }
  .lgp .lgp-price-v { font-size:27px; }
}
`;

export function ClientOffer({ offer }: { offer: Offer }) {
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
      <div className="lgp-doc">
        {/* Who it is for and who it is from, laid out as the calculator's own
            page is. A partner who was never on the call starts here. */}
        <header className="lgp-top">
          <div>
            <p className="lgp-label">Offer for</p>
            <h1 className="lgp-title">{offer.business.name}</h1>
          </div>
          <p className="lgp-brand">
            <i aria-hidden="true" />
            ReclaimedHQ
          </p>
        </header>

        <div className="lgp-panel">
          <Loss offer={offer} />
          <Price offer={offer} />
          <Close offer={offer} />
        </div>
      </div>
    </div>
  );
}

// ── 1 · What they are losing a month ────────────────────────────────────────
// The scan's own total, as one range, and nothing else from the call. It shows
// only when the scan priced it: without their two numbers every figure would be
// built on a number nobody gave us, and a sheet that came back all covered has
// nothing to state.
function Loss({ offer }: { offer: Offer }) {
  if (!offer.priced || offer.allClean || offer.totalHigh <= 0) return null;
  // "CAD $4,200 to $7,900": one marker for the range, in front, as the money
  // law has it. The upper figure is the marked one with its marker taken off,
  // so no figure here is formatted by anything but cad().
  const low = cad(offer.totalLow);
  const high = cad(offer.totalHigh).replace(/^CAD /, "");
  return (
    <section>
      <div className="lgp-eyebrow">What {offer.business.name} is losing</div>
      <div className="lgp-figure">
        {/* Each figure stays whole; a long range breaks after "to", never
            inside a number and never off the side of a phone. */}
        <span>
          <span className="lgp-fig">{low}</span>
          {offer.totalLow !== offer.totalHigh && (
            <>
              {" to "}
              <span className="lgp-fig">{high}</span>
            </>
          )}
        </span>
        <span className="lgp-per">a month</span>
      </div>
      <p className="lgp-fine">Estimate, not a guarantee.</p>
    </section>
  );
}

// ── 2 · The one price card ──────────────────────────────────────────────────
// Founding and standard are different cards, not one card with two prices: in
// founding mode the standard figures are never rendered.
function Price({ offer }: { offer: Offer }) {
  if (offer.mode === "standard") {
    return (
      <div className="lgp-price">
        <div className="lgp-price-v" style={{ marginTop: 0 }}>
          {cad(offer.setupFeeCad)} <span className="lgp-cad">one-time build</span>
        </div>
        <p className="lgp-price-d">
          <span className="lgp-fig">{cad(offer.monthlyRetainerCad)}/month,</span> starting at go-live
        </p>
      </div>
    );
  }
  return (
    <div className="lgp-price">
      <div className="lgp-eyebrow">Founding client</div>
      <div className="lgp-price-v">
        {cad(offer.foundingFeeCad)} <span className="lgp-cad">one time</span>
      </div>
      <p className="lgp-price-d">
        <strong>No monthly fee.</strong>
      </p>
      <ul className="lgp-terms">
        <li>Every dollar back if you&apos;re not happy within 60 days of go-live.</li>
        <li>In return: a short video once it&apos;s booking you jobs.</li>
        <li>No minimum term. Either side can end it on 30 days&apos; notice.</li>
      </ul>
      <p className="lgp-fine">
        Optional 24/7 Service Agent: <span className="lgp-fig">{cad(offer.serviceAgentCad)}/month</span> from go-live.
        Tick it on the agreement if you want it.
      </p>
    </div>
  );
}

// ── 3 · Sign, then pay ──────────────────────────────────────────────────────

/** FAILS CLOSED. Only a configured link is on the offer at all, so an unset one
 *  renders nothing — no dead button and no placeholder. The block itself goes
 *  when neither is set. What is missing is said to the operator instead, by the
 *  pre-send check (preSendProblems in src/lib/share-link.ts). The one line
 *  under the buttons is only there when there are two of them to put in order. */
function Close({ offer }: { offer: Offer }) {
  const { agreement, payment } = offer;
  if (!agreement && !payment) return null;
  return (
    <section>
      <div className="lgp-close">
        {agreement && <CloseButton link={agreement} />}
        {payment && <CloseButton link={payment} second={Boolean(agreement)} />}
      </div>
      {agreement && payment && <p className="lgp-fine">Sign first, then pay.</p>}
    </section>
  );
}

function CloseButton({ link, second }: { link: OfferLink; second?: boolean }) {
  return (
    <a
      className={second ? "lgp-btn is-second" : "lgp-btn"}
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {link.label}
    </a>
  );
}
