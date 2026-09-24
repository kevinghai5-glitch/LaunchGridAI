// The offer, as the client reads it.
//
// ONE RENDERING, TWO PLACES. It is the page behind the share link, and it is
// what the operator presents live in the Zoom runner. There is deliberately no
// second "presentation" version: a client who is shown one thing on the call and
// sent another afterwards notices.
//
// EVERY STRING HERE REACHES A CLIENT. Held to the same bar as the deliverables:
// no lead-generation language (no ads, no ranking, no "more leads" — we recover
// demand that already exists), no promise to build or rebuild a website, owner
// vocabulary (calls, jobs, booked work), no hype.
//
// SELF-CONTAINED PALETTE. Every rule below is scoped to `.lgp` and every token it
// reads is declared on `.lgp` itself, so the operator's dark theme cannot reach
// inside it — not on the public page, and not when it renders inside the dark
// call cockpit. scripts/verify-theme.ts asserts both.

// Next does not need this import; the offline verifier does. tsconfig sets
// jsx:"preserve", so scripts/verify-phase4.ts renders this component through
// tsx's classic JSX transform, which calls React.createElement by name. Without
// it the money-law checks fail with "React is not defined" — they render the
// REAL component rather than a copy of it, and that is the point of them.
import React from "react";
import { cad, cadRange, type ComputedRow } from "@/lib/leak-calculator";
import type { ClientOffer as Offer, OfferLink } from "@/lib/client-offer";
import { WorkflowDemos } from "./WorkflowDemo";

const CSS = `
.lgp {
  --bg:#FBFAF7; --surface:#FFFFFF; --surface-2:#F4F2EC; --ink:#1A1814;
  --ink-muted:#6B6659; --accent:#9A7B3F; --accent-text:#7E6229; --accent-tint:#F2ECDD; --border:#E7E3D8;
  --good:#3F7D5A; --critical:#A8443B;
  --on-ink-accent:#C9A961; --on-ink-muted:#A5A092; --on-ink-rule:#3A362E;
  --mono:ui-monospace,SFMono-Regular,Menlo,monospace;
  --heading:var(--font-serif),'Source Serif 4',Georgia,'Times New Roman',serif;
  background:var(--bg); color:var(--ink); padding:36px 28px 64px;
  font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
  font-size:15.5px; line-height:1.65; -webkit-font-smoothing:antialiased;
  font-variant-numeric:tabular-nums;
}
.lgp * { box-sizing:border-box; }
.lgp h1,.lgp h2,.lgp h3 { font-family:var(--heading); margin:0; }
.lgp p { margin:0 0 12px; max-width:68ch; }
.lgp p:last-child { margin-bottom:0; }
.lgp strong { color:var(--ink); font-weight:600; }

.lgp .lgp-head {
  background:var(--ink); border:none; border-radius:4px;
  padding:56px 44px 40px; margin-bottom:22px;
}
.lgp .lgp-eyebrow {
  display:flex; align-items:center; gap:10px;
  font-family:var(--mono); text-transform:uppercase; letter-spacing:.2em;
  font-size:10px; color:var(--on-ink-accent); margin-bottom:38px; font-weight:500;
}
.lgp .lgp-eyebrow::before { content:""; width:20px; height:2px; background:var(--on-ink-accent); flex:none; }
.lgp .lgp-title { font-size:46px; line-height:1.04; letter-spacing:-.022em; font-weight:300; max-width:18ch; color:var(--bg); }
.lgp .lgp-sub { font-size:15px; color:var(--on-ink-muted); margin-top:16px; max-width:52ch; }

/* Sections stop being cards. Inside them the rows ARE cards, and a card in a
   card is what made the deliverables read as slop before the same fix. */
.lgp .lgp-sec { background:transparent; border:none; border-radius:0; padding:0; margin-bottom:40px; }
.lgp .lgp-sec-head { display:flex; align-items:baseline; gap:16px; margin-bottom:22px; padding-bottom:16px; border-bottom:1px solid var(--border); flex-wrap:wrap; }
.lgp .lgp-sec-n { font-family:var(--mono); font-size:11.5px; font-weight:600; color:#7E6229; background:transparent; padding:0; border-radius:0; line-height:1; letter-spacing:.06em; }
.lgp .lgp-sec h2 { font-size:27px; letter-spacing:-.014em; font-weight:400; line-height:1.2; }
.lgp .lgp-note { font-size:13px; color:var(--ink-muted); margin-top:10px; }

.lgp .lgp-row { border:1px solid var(--border); border-left:3px solid var(--critical); border-radius:0 6px 6px 0; padding:14px 16px; margin-bottom:10px; background:var(--surface); }
.lgp .lgp-row-head { display:flex; justify-content:space-between; align-items:baseline; gap:14px; flex-wrap:wrap; margin-bottom:5px; }
.lgp .lgp-row-t { font-family:var(--heading); font-weight:700; font-size:16px; letter-spacing:-.01em; }
.lgp .lgp-cost { font-family:var(--heading); font-weight:700; font-size:15px; color:var(--critical); white-space:nowrap; }
.lgp .lgp-said { font-size:13.5px; color:var(--ink-muted); margin:0 0 4px; }
.lgp .lgp-row p { font-size:14px; margin:0; }
.lgp .lgp-tag { display:inline-block; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.08em; color:var(--ink-muted); border:1px solid var(--border); background:var(--surface-2); border-radius:99px; padding:2px 8px; margin-left:8px; vertical-align:middle; }

.lgp .lgp-clean { border:1px solid var(--border); border-left:3px solid var(--good); border-radius:0 6px 6px 0; padding:12px 16px; margin-bottom:8px; background:var(--surface); }
.lgp .lgp-clean-t { font-family:var(--heading); font-weight:700; font-size:15px; }
.lgp .lgp-clean-v { font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:.08em; color:var(--good); }

.lgp .lgp-total { border:1px solid var(--border); border-left:3px solid var(--accent); border-radius:0 6px 6px 0; background:var(--accent-tint); padding:20px 24px; }
.lgp .lgp-total-k { font-family:var(--heading); font-size:10.5px; text-transform:uppercase; letter-spacing:.14em; font-weight:700; color:var(--ink-muted); margin-bottom:5px; }
.lgp .lgp-total-v { font-family:var(--heading); font-size:30px; font-weight:700; letter-spacing:-.02em; color:var(--accent); line-height:1.1; }
.lgp .lgp-total-a { font-size:13.5px; color:var(--ink-muted); margin-top:8px; }
.lgp .lgp-basis { font-size:13px; color:var(--ink-muted); margin-top:14px; padding-top:12px; border-top:1px solid var(--border); }

.lgp .lgp-build { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr)); gap:10px; }
.lgp .lgp-item { border:1px solid var(--border); border-radius:6px; padding:13px 15px; background:var(--surface); }
.lgp .lgp-item-t { display:block; font-family:var(--heading); font-weight:700; font-size:14.5px; letter-spacing:-.01em; margin-bottom:4px; color:var(--ink); }
.lgp .lgp-item-d { display:block; font-size:13px; line-height:1.45; color:var(--ink-muted); }
.lgp .lgp-item.is-out { background:var(--surface-2); border-style:dashed; }

/* A workflow card is a button that opens its demo. The arrow is the only cue it
   is one; the hover and focus states are the rest. */
.lgp .lgp-card { position:relative; display:block; width:100%; text-align:left; font:inherit; color:inherit; cursor:pointer; padding-right:46px; transition:border-color .15s, box-shadow .15s; }
.lgp .lgp-card:hover { border-color:var(--accent); box-shadow:0 6px 18px rgba(26,24,20,.07); }
.lgp .lgp-card:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.lgp .lgp-card-go { position:absolute; right:12px; top:12px; width:24px; height:24px; border-radius:99px; display:grid; place-items:center; background:var(--surface-2); font-size:12px; font-weight:700; color:var(--ink); transition:background .15s, color .15s; }
.lgp .lgp-card:hover .lgp-card-go { background:var(--accent-text); color:var(--surface); }

/* ── The demo ─────────────────────────────────────────────────────────────
   The site's scene, in this page's palette. The phone keeps its rounded
   corners because it is a drawing of a phone; everything else keeps the
   document's. Message bubbles sit on the -text accent, not the rule accent:
   white on --accent measures 3.98:1 and a bubble is text someone reads. */
.lgp .lgp-demo { width:min(980px, calc(100vw - 32px)); max-height:calc(100vh - 32px); padding:0; border:none; border-radius:8px; background:var(--surface); color:var(--ink); box-shadow:0 30px 80px rgba(26,24,20,.28); overflow:auto; }
.lgp .lgp-demo::backdrop { background:rgba(26,24,20,.46); }
.lgp .lgp-demo-head { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; padding:22px 26px 14px; }
.lgp .lgp-demo-t { font-size:22px; font-weight:400; letter-spacing:-.015em; line-height:1.2; }
.lgp .lgp-demo-when { font-size:14px; color:var(--ink-muted); margin:4px 0 0; }
.lgp .lgp-demo-close { flex:none; font:inherit; font-size:13px; font-weight:600; color:var(--ink); background:var(--surface-2); border:1px solid var(--border); border-radius:99px; padding:8px 15px; cursor:pointer; }
.lgp .lgp-demo-close:focus-visible, .lgp .lgp-next button:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.lgp .lgp-scene { display:grid; grid-template-columns:minmax(0,300px) minmax(0,1fr) minmax(0,240px); align-items:center; gap:0; padding:6px 26px 22px; }
.lgp .lgp-scene-k { font-family:var(--mono); font-size:9.5px; letter-spacing:.14em; text-transform:uppercase; color:var(--ink-muted); margin:0 0 9px; }
.lgp .lgp-window { overflow:hidden; border-radius:10px; background:var(--surface); border:1px solid var(--border); box-shadow:0 16px 36px rgba(26,24,20,.12); }
.lgp .lgp-window-bar { display:flex; align-items:center; gap:6px; background:var(--surface-2); padding:8px 12px; font-size:12px; font-weight:600; color:var(--ink-muted); }
.lgp .lgp-window-bar i { width:7px; height:7px; border-radius:99px; background:var(--border); flex:none; }
.lgp .lgp-window-bar span { margin-left:6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.lgp .lgp-window-body { padding:14px 14px 6px; }
.lgp .lgp-window-body b { display:block; font-size:15px; margin-bottom:9px; letter-spacing:-.01em; }
.lgp .lgp-field { margin-bottom:7px; border-radius:6px; background:var(--bg); padding:8px 11px; font-size:12.5px; line-height:1.4; }
.lgp .lgp-window-action { display:inline-block; margin:2px 0 6px; border-radius:99px; background:var(--accent-text); color:var(--surface); padding:6px 14px; font-size:12.5px; font-weight:700; }
.lgp .lgp-window-stamp { padding:6px 14px 12px; font-size:12px; font-weight:600; color:var(--accent-text); }
.lgp .lgp-elapsed { display:flex; flex-direction:column; align-items:center; padding:0 22px; }
.lgp .lgp-elapsed b { font-family:var(--heading); font-size:40px; font-weight:400; line-height:1; letter-spacing:-.03em; }
.lgp .lgp-elapsed small { margin-top:5px; font-family:var(--mono); font-size:9.5px; letter-spacing:.14em; text-transform:uppercase; color:var(--ink-muted); }
.lgp .lgp-arrow { position:relative; display:block; width:100%; height:2px; margin-top:16px; background:var(--accent); }
.lgp .lgp-arrow::after { content:""; position:absolute; right:-1px; top:-5px; border-left:9px solid var(--accent); border-top:6px solid transparent; border-bottom:6px solid transparent; }
.lgp .lgp-phone { width:220px; max-width:100%; margin:0 auto; border-radius:38px; background:var(--ink); padding:8px; box-shadow:0 24px 50px rgba(26,24,20,.18); }
.lgp .lgp-phone-screen { display:flex; flex-direction:column; min-height:280px; border-radius:31px; background:var(--surface); padding:14px 12px 12px; }
.lgp .lgp-phone-head { margin:0; padding-bottom:9px; border-bottom:1px solid var(--border); text-align:center; font-size:12px; font-weight:700; color:var(--ink-muted); }
.lgp .lgp-bubbles { display:flex; flex-direction:column; gap:9px; margin-top:12px; flex:1; }
.lgp .lgp-bubble { max-width:92%; margin:0; padding:10px 12px; font-size:12.5px; line-height:1.45; border-radius:14px; }
.lgp .lgp-bubble.is-out { align-self:flex-start; border-bottom-left-radius:4px; background:var(--accent-text); color:var(--surface); }
.lgp .lgp-bubble.is-in { align-self:flex-end; border-bottom-right-radius:4px; background:var(--surface-2); color:var(--ink); }
.lgp .lgp-phone-empty { margin:0; font-size:12.5px; line-height:1.5; color:var(--ink-muted); }
.lgp .lgp-phone-stamp { margin:8px 0 0; font-size:11.5px; font-weight:600; color:var(--ink-muted); }
.lgp .lgp-steps { list-style:none; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; margin:0; padding:0 26px 22px; }
.lgp .lgp-steps li { border-radius:6px; background:var(--bg); border:1px solid var(--border); padding:11px 13px; font-size:13px; line-height:1.45; animation:lgp-tick .36s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.lgp .lgp-steps li b { display:block; margin-bottom:3px; font-family:var(--mono); font-size:10.5px; font-weight:600; letter-spacing:.06em; color:var(--accent-text); }
.lgp .lgp-demo-foot { display:flex; align-items:flex-end; justify-content:space-between; gap:20px; padding:0 26px 26px; flex-wrap:wrap; }
.lgp .lgp-outcome { margin:0; max-width:34ch; font-family:var(--heading); font-size:20px; line-height:1.35; letter-spacing:-.012em; }
.lgp .lgp-next { display:flex; flex-wrap:wrap; gap:8px; }
.lgp .lgp-next button { font:inherit; font-size:12.5px; font-weight:700; color:var(--accent-text); background:var(--accent-tint); border:1px solid var(--border); border-radius:99px; padding:7px 14px; cursor:pointer; }
.lgp .lgp-next button:hover { background:var(--accent-text); color:var(--surface); }
@keyframes lgp-tick { from { opacity:0; transform:translateY(6px); } to { opacity:1; transform:none; } }
@media (max-width: 760px) {
  .lgp .lgp-scene { grid-template-columns:minmax(0,1fr); gap:18px; }
  .lgp .lgp-elapsed { padding:0; }
  .lgp .lgp-arrow { width:2px; height:28px; margin-top:12px; }
  .lgp .lgp-arrow::after { right:auto; left:-5px; top:auto; bottom:-1px; border-left:6px solid transparent; border-right:6px solid transparent; border-top:9px solid var(--accent); border-bottom:none; }
  .lgp .lgp-steps { grid-template-columns:minmax(0,1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .lgp .lgp-steps li { animation:none; }
  .lgp .lgp-card, .lgp .lgp-card-go { transition:none; }
}
@media print {
  .lgp .lgp-demo, .lgp .lgp-card-go { display:none; }
}
.lgp .lgp-why { font-size:12px; font-weight:600; color:var(--ink-muted); margin-top:6px; }
.lgp .lgp-why strong { color:var(--ink-muted); }

.lgp .lgp-prices { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr)); gap:14px; }
.lgp .lgp-price { border:1px solid var(--border); border-radius:6px; padding:20px 22px; background:var(--surface); position:relative; overflow:hidden; }
.lgp .lgp-price::before { content:""; position:absolute; top:0; left:0; right:0; height:3px; background:var(--accent); }
.lgp .lgp-price-k { font-family:var(--heading); font-size:11px; text-transform:uppercase; letter-spacing:.1em; font-weight:700; color:var(--ink-muted); margin-bottom:7px; }
.lgp .lgp-price-v { font-family:var(--heading); font-size:31px; font-weight:700; letter-spacing:-.03em; color:var(--ink); line-height:1.1; margin-bottom:8px; }
.lgp .lgp-cad { font-family:'Inter',sans-serif; font-size:13px; font-weight:600; color:var(--ink-muted); letter-spacing:0; }
.lgp .lgp-price-d { font-size:13px; color:var(--ink-muted); margin:0; }

.lgp .lgp-close { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr)); gap:12px; margin-top:4px; }
.lgp .lgp-btn { display:block; text-align:center; text-decoration:none; border-radius:6px; padding:17px 20px; font-size:15.5px; font-weight:700; border:1px solid var(--accent); background:var(--accent); color:var(--surface); font-family:var(--heading); letter-spacing:-.01em; }
.lgp .lgp-btn.is-second { background:var(--surface); color:var(--accent); }

.lgp .lgp-foot { font-size:12.5px; color:var(--ink-muted); margin-top:18px; text-align:center; }
`;

export function ClientOffer({ offer }: { offer: Offer }) {
  const { business } = offer;
  // The trade from the lead record and a real city — never Google's category
  // guess, never the province-and-postal-code a manual add used to store.
  const where = [business.trade, business.city].filter(Boolean).join(" · ");

  // Section numbers follow what is actually on the page. The total gets its own
  // section only when there is a total — no numbers, no figures, no section.
  // Written out rather than counted at render time: a counter threaded through
  // child components renumbers itself if React ever reorders them.
  const leaking = !offer.allClean;
  const hasTotal = leaking && offer.priced;
  const nBuild = hasTotal ? "03" : "02";
  const nInvest = hasTotal ? "04" : "03";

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
        <div className="lgp-eyebrow">Conversion recovery</div>
        <h1 className="lgp-title">{business.name}</h1>
        <div className="lgp-sub">
          {where ? `${where} — ` : ""}what we found, what we build, and what it costs.
        </div>
      </header>

      {leaking ? <Leaks offer={offer} /> : <AllClean rows={offer.cleanRows} />}

      <Build offer={offer} n={nBuild} />
      <Investment offer={offer} n={nInvest} />
      <Close offer={offer} />

      <p className="lgp-foot">Prepared by ReclaimedHQ. Figures are estimates, not guarantees.</p>
    </div>
  );
}

// ── What's leaking ───────────────────────────────────────────────────────────

function Leaks({ offer }: { offer: Offer }) {
  return (
    <>
      <section className="lgp-sec">
        <div className="lgp-sec-head">
          <span className="lgp-sec-n">01</span>
          <h2>What&apos;s leaking</h2>
        </div>

        {offer.leakRows.map((row) => (
          <LeakRow key={row.id} row={row} priced={offer.priced} />
        ))}

        {offer.cleanRows.length > 0 && (
          <>
            <p className="lgp-note">
              {offer.cleanRows.length === 1
                ? "This area came back covered. Nothing is priced against it."
                : "These areas came back covered. Nothing is priced against them."}
            </p>
            {offer.cleanRows.map((row) => (
              <div key={row.id} className="lgp-clean">
                <div className="lgp-row-head">
                  <span className="lgp-clean-t">{row.label}</span>
                  <span className="lgp-clean-v">No leak</span>
                </div>
                <p className="lgp-said">{row.answerText}</p>
              </div>
            ))}
          </>
        )}
      </section>

      {/* NO NUMBERS, NO TOTAL. Without their enquiry count and job value every
          figure would be built on a number nobody gave us, so the rows above
          carry the answers and nothing is summed. */}
      {offer.priced && (
        <section className="lgp-sec">
          <div className="lgp-sec-head">
            <span className="lgp-sec-n">02</span>
            <h2>What that adds up to</h2>
          </div>
          <div className="lgp-total">
            <div className="lgp-total-k">Estimated monthly recoverable</div>
            <div className="lgp-total-v">{cadRange(offer.totalLow, offer.totalHigh)}</div>
            <div className="lgp-total-a">
              {cadRange(offer.annualLow, offer.annualHigh)} across a year
              {offer.capped ? " · conservatively capped" : ""}
            </div>
          </div>
          <p className="lgp-basis">{offer.derivation}</p>
        </section>
      )}
    </>
  );
}

function LeakRow({ row, priced }: { row: ComputedRow; priced: boolean }) {
  return (
    <div className="lgp-row">
      <div className="lgp-row-head">
        <span className="lgp-row-t">
          {row.label}
          {row.assumed && <span className="lgp-tag">Assumed</span>}
        </span>
        {priced && row.monthlyLow !== null && row.monthlyHigh !== null && (
          <span className="lgp-cost">{cadRange(row.monthlyLow, row.monthlyHigh)}/mo</span>
        )}
      </div>
      {row.answerText && <p className="lgp-said">You said: {row.answerText}</p>}
      {row.consequence && <p>{row.consequence}</p>}
    </div>
  );
}

// The genuinely-clean outcome. NOT an error state and not an empty state: they
// answered every question and every answer was good. Saying so plainly is worth
// more than padding the page with a leak we did not find. The areas are named
// from the rows themselves, so the sentence can never list a question that was
// not asked.
function AllClean({ rows }: { rows: ComputedRow[] }) {
  const areas = rows.map((r) => r.label.toLowerCase());
  const list = areas.length > 1 ? `${areas.slice(0, -1).join(", ")} and ${areas[areas.length - 1]}` : areas[0];
  return (
    <section className="lgp-sec">
      <div className="lgp-sec-head">
        <span className="lgp-sec-n">01</span>
        <h2>What&apos;s leaking</h2>
      </div>
      <div className="lgp-clean">
        <div className="lgp-clean-v">No leak found</div>
      </div>
      <p style={{ marginTop: 12 }}>
        Every area we asked about came back covered{list ? ` — ${list}` : ""}. On these questions there
        is nothing leaking, so nothing here is priced.
      </p>
      <p>
        The build below still applies: it makes the coverage you already have run
        automatically rather than depending on somebody being free.
      </p>
    </section>
  );
}

// ── The build ────────────────────────────────────────────────────────────────

function Build({ offer, n }: { offer: Offer; n: string }) {
  return (
    <section className="lgp-sec">
      <div className="lgp-sec-head">
        <span className="lgp-sec-n">{n}</span>
        <h2>What we install</h2>
      </div>
      <p className="lgp-note">
        {offer.installedCount} automations, built inside your own account and handed over
        working. Everything below is included in the one-time build. Tap any one to watch it run.
      </p>
      <WorkflowDemos items={offer.installed} />

      {/* Every omission is named with its reason. A list of what we skipped, with
          no reason beside it, reads as something we forgot. */}
      {offer.omitted.length > 0 && (
        <>
          <p className="lgp-note" style={{ marginTop: 20 }}>
            Not installed for you, and why:
          </p>
          <div className="lgp-build">
            {offer.omitted.map((w) => (
              <div key={w.id} className="lgp-item is-out">
                <div className="lgp-item-t">{w.name}</div>
                <div className="lgp-why">{w.omittedBecause}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

// ── The investment ───────────────────────────────────────────────────────────

function Investment({ offer, n }: { offer: Offer; n: string }) {
  return (
    <section className="lgp-sec">
      <div className="lgp-sec-head">
        <span className="lgp-sec-n">{n}</span>
        <h2>The investment</h2>
      </div>
      <div className="lgp-prices">
        <div className="lgp-price">
          <div className="lgp-price-k">One-time build</div>
          <div className="lgp-price-v">{cad(offer.setupFeeCad)}</div>
          <p className="lgp-price-d">
            Everything above, built and tested in your account, plus the pipeline, the
            booking calendar and page, the enquiry form, and your dedicated number. Live in
            about two weeks.
          </p>
        </div>
        <div className="lgp-price">
          <div className="lgp-price-k">Monthly</div>
          <div className="lgp-price-v">
            {cad(offer.monthlyRetainerCad)} <span className="lgp-cad">/ month</span>
          </div>
          <p className="lgp-price-d">
            Every new enquiry qualified before it reaches you, the system run and tuned as
            your business changes, and a report each month showing what it caught.
          </p>
        </div>
      </div>
    </section>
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
      ? "Sign the agreement first, then the payment link opens the build. Kickoff is the same week."
      : agreement
        ? "Sign the agreement to start the build. Kickoff is the same week."
        : "The payment link opens the build. Kickoff is the same week.";
  return (
    <section className="lgp-sec">
      <div className="lgp-sec-head">
        <h2>Ready to start</h2>
      </div>
      <p className="lgp-note" style={{ marginBottom: 14 }}>
        {note}
      </p>
      <div className="lgp-close">
        {agreement && <CloseButton link={agreement} />}
        {payment && <CloseButton link={payment} second={Boolean(agreement)} />}
      </div>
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
