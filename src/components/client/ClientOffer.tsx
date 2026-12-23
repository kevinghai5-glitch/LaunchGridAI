// The offer, as the client reads it. Short on purpose: what we found, what we
// install, the price, and how to start.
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
// no lead-generation language (no ads, no ranking, no "more leads" — we recover
// demand that already exists), no promise to build or rebuild a website, owner
// vocabulary (calls, jobs, booked work), no hype. It is "custom AI
// infrastructure", never an "AI system".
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
import { cad, cadRange } from "@/lib/leak-calculator";
import type { ClientOffer as Offer, OfferLink } from "@/lib/client-offer";

const CSS = `
.lgp {
  --bg:#FBFAF7; --surface:#FFFFFF; --surface-2:#F4F2EC; --ink:#1A1814;
  --ink-muted:#6B6659; --accent:#9A7B3F; --accent-text:#7E6229; --accent-tint:#F2ECDD; --border:#E7E3D8;
  --good:#3F7D5A; --critical:#A8443B;
  --on-ink-accent:#C9A961; --on-ink-muted:#A5A092; --on-ink-rule:#3A362E;
  --heading:var(--font-serif),'Source Serif 4',Georgia,'Times New Roman',serif;
  background:var(--bg); color:var(--ink); padding:36px 28px 56px;
  font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
  font-size:15.5px; line-height:1.65; -webkit-font-smoothing:antialiased;
  font-variant-numeric:tabular-nums;
}
.lgp * { box-sizing:border-box; }
.lgp h1,.lgp h2 { font-family:var(--heading); margin:0; }
.lgp p { margin:0 0 12px; max-width:68ch; }
.lgp p:last-child { margin-bottom:0; }
.lgp strong { color:var(--ink); font-weight:600; }
.lgp .lgp-fig { white-space:nowrap; }

.lgp .lgp-head { background:var(--ink); border-radius:4px; padding:48px 44px 40px; margin-bottom:32px; }
.lgp .lgp-title { font-size:46px; line-height:1.04; letter-spacing:-.022em; font-weight:300; max-width:18ch; color:var(--bg); overflow-wrap:anywhere; }
.lgp .lgp-where { font-size:15px; font-weight:500; color:var(--on-ink-accent); margin-top:18px; }
.lgp .lgp-sub { font-size:15px; color:var(--on-ink-muted); margin-top:6px; max-width:52ch; }

.lgp .lgp-sec { margin-bottom:36px; }
.lgp .lgp-sec h2 { font-size:25px; letter-spacing:-.014em; font-weight:400; line-height:1.2; margin-bottom:16px; padding-bottom:14px; border-bottom:1px solid var(--border); }
.lgp .lgp-note { font-size:14px; color:var(--ink-muted); }

.lgp .lgp-pills { display:flex; flex-wrap:wrap; gap:8px; list-style:none; margin:0; padding:0; }
.lgp .lgp-pill { font-size:13px; font-weight:600; line-height:1.4; color:var(--ink); background:var(--surface); border:1px solid var(--border); border-radius:99px; padding:4px 12px; }
.lgp .lgp-clean-v { font-weight:600; color:var(--good); }

.lgp .lgp-list { list-style:none; margin:0 0 14px; padding:0; columns:2; column-gap:32px; }
.lgp .lgp-list li { break-inside:avoid; padding:5px 0 5px 16px; position:relative; font-size:15px; line-height:1.4; }
.lgp .lgp-list li::before { content:""; position:absolute; left:0; top:13px; width:7px; height:2px; background:var(--accent); }

.lgp .lgp-price { border:1px solid var(--border); border-radius:6px; padding:22px 24px; background:var(--surface); position:relative; overflow:hidden; }
.lgp .lgp-price::before { content:""; position:absolute; top:0; left:0; right:0; height:3px; background:var(--accent); }
.lgp .lgp-price-k { font-family:var(--heading); font-size:11px; text-transform:uppercase; letter-spacing:.1em; font-weight:700; color:var(--ink-muted); margin-bottom:7px; }
.lgp .lgp-price-v { font-family:var(--heading); font-size:31px; font-weight:700; letter-spacing:-.03em; color:var(--ink); line-height:1.15; margin-bottom:6px; }
.lgp .lgp-cad { font-family:'Inter',sans-serif; font-size:13px; font-weight:600; color:var(--ink-muted); letter-spacing:0; }
.lgp .lgp-price-d { font-size:15px; margin:0; }
.lgp .lgp-terms { list-style:none; margin:14px 0 0; padding:0; }
.lgp .lgp-terms li { font-size:14.5px; line-height:1.5; padding:9px 0; border-top:1px solid var(--border); }
.lgp .lgp-small { font-size:13px; color:var(--ink-muted); margin:0; padding-top:12px; border-top:1px solid var(--border); max-width:none; }

.lgp .lgp-close { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr)); gap:12px; }
.lgp .lgp-btn { display:block; text-align:center; text-decoration:none; border-radius:6px; padding:17px 20px; font-size:15.5px; font-weight:700; border:1px solid var(--accent); background:var(--accent); color:var(--surface); font-family:var(--heading); letter-spacing:-.01em; }
.lgp .lgp-btn.is-second { background:var(--surface); color:var(--accent); }

.lgp .lgp-foot { font-size:12.5px; color:var(--ink-muted); margin:0 auto; text-align:center; }
@media (max-width: 560px) {
  .lgp { padding:20px 16px 40px; }
  .lgp .lgp-head { padding:32px 22px 28px; }
  .lgp .lgp-title { font-size:34px; }
  .lgp .lgp-list { columns:1; }
}
`;

export function ClientOffer({ offer }: { offer: Offer }) {
  const { business } = offer;
  // The trade from the lead record and a real city — never Google's category
  // guess, never the province-and-postal-code a manual add used to store.
  const where = [business.trade, business.city].filter(Boolean).join(" · ");

  return (
    <div className="lgp">
      {/* dangerouslySetInnerHTML, not {CSS}, and it is not optional.
          As a child, React escapes the stylesheet's quotes server-side
          (&#x27;Source Serif 4&#x27;) and leaves them raw on the client, so the
          two renders disagree, hydration fails and React throws away the server
          HTML and repaints the entire document. On a page a client opens on a
          phone that is a visible flash of unstyled content. The content is our
          own constant above — no user input reaches it. */}
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      <header className="lgp-head">
        <h1 className="lgp-title">{business.name}</h1>
        {where && <div className="lgp-where">{where}</div>}
        <div className="lgp-sub">What we found, what we install, and how to start.</div>
      </header>

      <Leaks offer={offer} />

      <section className="lgp-sec">
        <h2>What we install</h2>
        <p className="lgp-note">Your custom AI infrastructure:</p>
        <ul className="lgp-list">
          {offer.installed.map((w) => (
            <li key={w.id}>{w.name}</li>
          ))}
        </ul>
        <p className="lgp-note">Built inside your own account and handed over working.</p>
      </section>

      <section className="lgp-sec">
        <h2>What it costs</h2>
        <Price offer={offer} />
      </section>

      <Close offer={offer} />

      <p className="lgp-foot">Prepared by ReclaimedHQ. Figures are estimates, not guarantees.</p>
    </div>
  );
}

// ── What's leaking ───────────────────────────────────────────────────────────
// One line and the areas, no rows and no math. The total is the scan's own,
// and it shows only when both of their numbers were entered: without them every
// figure would be built on a number nobody gave us.
function Leaks({ offer }: { offer: Offer }) {
  // Every area came back covered. A real outcome, said in one line.
  if (offer.allClean) {
    return (
      <section className="lgp-sec">
        <h2>What&apos;s leaking</h2>
        <p>
          <span className="lgp-clean-v">No leak found.</span> Every area we asked about came back covered.
        </p>
      </section>
    );
  }
  if (offer.leakRows.length === 0) return null;
  return (
    <section className="lgp-sec">
      <h2>What&apos;s leaking</h2>
      {offer.priced && (
        <p>
          Estimated <strong className="lgp-fig">{cadRange(offer.totalLow, offer.totalHigh)}</strong> a month, from your
          scan.
        </p>
      )}
      <ul className="lgp-pills">
        {offer.leakRows.map((row) => (
          <li key={row.id} className="lgp-pill">
            {row.label}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── The one price card ───────────────────────────────────────────────────────
// Founding and standard are different cards, not one card with two prices: in
// founding mode the standard figures are never rendered.
function Price({ offer }: { offer: Offer }) {
  if (offer.mode === "standard") {
    return (
      <div className="lgp-price">
        <div className="lgp-price-v">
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
      <div className="lgp-price-k">Founding client</div>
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
      <p className="lgp-small">
        Optional 24/7 Service Agent: <span className="lgp-fig">{cad(offer.serviceAgentCad)}/month</span> from go-live.
        Tick it on the agreement if you want it.
      </p>
    </div>
  );
}

// ── Sign, then pay ───────────────────────────────────────────────────────────

/** FAILS CLOSED. Only a configured link is on the offer at all, so an unset one
 *  renders nothing — no dead button and no placeholder. The section itself goes
 *  when neither is set. What is missing is said to the operator instead, by the
 *  pre-send check (preSendProblems in src/lib/share-link.ts). */
function Close({ offer }: { offer: Offer }) {
  const { agreement, payment } = offer;
  if (!agreement && !payment) return null;
  const note =
    agreement && payment
      ? "Sign first, then pay. Kickoff is the same week."
      : agreement
        ? "Sign the agreement to start. Kickoff is the same week."
        : "Pay to start. Kickoff is the same week.";
  return (
    <section className="lgp-sec">
      <h2>Ready to start</h2>
      <div className="lgp-close">
        {agreement && <CloseButton link={agreement} />}
        {payment && <CloseButton link={payment} second={Boolean(agreement)} />}
      </div>
      <p className="lgp-note" style={{ marginTop: 12 }}>
        {note}
      </p>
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
