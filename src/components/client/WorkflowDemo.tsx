"use client";

// The build, as cards that open into a demo — ported from the click-to-expand
// component on reclaimedhq.net/what-we-do, driven by the same data
// (WORKFLOWS[].demo in src/lib/workflow-catalogue.ts).
//
// It matters more here than on the site. The offer is read after the Zoom, and
// it is often forwarded to a partner or a spouse who was not on the call. That
// reader never heard anyone explain what "Missed Visit Recovery" does, so each
// card has to show it running: what the customer did, how fast the system
// answered, and the message that landed on her phone.
//
// NOT ON THE OFFER PAGE ANY MORE (owner ruling, 2026-12-23): the page is now
// short and lists the installed workflows by name, with no demos. This file is
// kept, not removed. To bring the demos back, render <WorkflowDemos> inside
// ClientOffer and add DEMO_CSS below to its stylesheet: every rule is .lgp
// scoped and reads the tokens ClientOffer declares on .lgp.
//
// Every animation is skipped under prefers-reduced-motion, and the dialog is the
// native <dialog>: Escape, focus trapping and the backdrop come with it.

// Next does not need this import; the offline verifiers do — they render the
// offer through tsx's classic JSX transform, which calls React.createElement.
import React, { useCallback, useEffect, useRef, useState } from "react";
import type { OfferBuildItem } from "@/lib/client-offer";

/** The cards and the demo dialog, as they were styled on the offer page. Not
 *  injected anywhere today; see the note at the top of this file. */
export const DEMO_CSS = `
.lgp .lgp-build { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr)); gap:10px; }
.lgp .lgp-item { border:1px solid var(--border); border-radius:6px; padding:13px 15px; background:var(--surface); }
.lgp .lgp-item-t { display:block; font-family:var(--heading); font-weight:700; font-size:14.5px; letter-spacing:-.01em; margin-bottom:4px; color:var(--ink); }
.lgp .lgp-item-d { display:block; font-size:13px; line-height:1.45; color:var(--ink-muted); }
.lgp .lgp-card { position:relative; display:block; width:100%; text-align:left; font:inherit; color:inherit; cursor:pointer; padding-right:46px; transition:border-color .15s, box-shadow .15s; }
.lgp .lgp-card:hover { border-color:var(--accent); box-shadow:0 6px 18px rgba(26,24,20,.07); }
.lgp .lgp-card:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.lgp .lgp-card-go { position:absolute; right:12px; top:12px; width:24px; height:24px; border-radius:99px; display:grid; place-items:center; background:var(--surface-2); font-size:12px; font-weight:700; color:var(--ink); transition:background .15s, color .15s; }
.lgp .lgp-card:hover .lgp-card-go { background:var(--accent-text); color:var(--surface); }
.lgp .lgp-demo { width:min(980px, calc(100vw - 32px)); max-height:calc(100vh - 32px); padding:0; border:none; border-radius:8px; background:var(--surface); color:var(--ink); box-shadow:0 30px 80px rgba(26,24,20,.28); overflow:auto; }
.lgp .lgp-demo::backdrop { background:rgba(26,24,20,.46); }
.lgp .lgp-demo-head { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; padding:22px 26px 14px; }
.lgp .lgp-demo-t { font-size:22px; font-weight:400; letter-spacing:-.015em; line-height:1.2; }
.lgp .lgp-demo-when { font-size:14px; color:var(--ink-muted); margin:4px 0 0; }
.lgp .lgp-demo-close { flex:none; font:inherit; font-size:13px; font-weight:600; color:var(--ink); background:var(--surface-2); border:1px solid var(--border); border-radius:99px; padding:8px 15px; cursor:pointer; }
.lgp .lgp-demo-close:focus-visible, .lgp .lgp-next button:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.lgp .lgp-scene { display:grid; grid-template-columns:minmax(0,300px) minmax(0,1fr) minmax(0,240px); align-items:center; gap:0; padding:6px 26px 22px; }
.lgp .lgp-scene-k { font-size:9.5px; letter-spacing:.14em; text-transform:uppercase; color:var(--ink-muted); margin:0 0 9px; }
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
.lgp .lgp-elapsed small { margin-top:5px; font-size:9.5px; letter-spacing:.14em; text-transform:uppercase; color:var(--ink-muted); }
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
.lgp .lgp-steps li b { display:block; margin-bottom:3px; font-size:10.5px; font-weight:600; letter-spacing:.06em; color:var(--accent-text); }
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
`;

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const cardId = (id: string) => `lgp-card-${id}`;

/** The card's rectangle, if it is on screen — the demo grows out of it and
 *  shrinks back into it. Off screen, the dialog simply fades. */
function cardRect(id: string | null): DOMRect | null {
  if (!id) return null;
  const r = document.getElementById(cardId(id))?.getBoundingClientRect();
  return r && r.bottom > 0 && r.top < window.innerHeight ? r : null;
}

/** `**New Lead**` → <strong>New Lead</strong>. */
function Bold({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, i) =>
        part.startsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>
      )}
    </>
  );
}

export function WorkflowDemos({ items }: { items: OfferBuildItem[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [originId, setOriginId] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const closing = useRef(false);

  const byId = new Map(items.map((w) => [w.id, w]));
  const open = openId ? byId.get(openId) ?? null : null;

  // Open, switch, or close the dialog to match state.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!open) {
      shown.current = null;
      if (d.open) d.close();
      d.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      document.documentElement.style.overflow = "";
      return;
    }
    if (d.open) {
      // A hand-off chip: same dialog, new demo.
      if (shown.current !== open.id) {
        d.scrollTop = 0;
        if (!reducedMotion())
          body.current?.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], {
            duration: 280,
            easing: EASE,
          });
      }
    } else {
      d.showModal();
      d.scrollTop = 0;
      document.documentElement.style.overflow = "hidden";
      if (!reducedMotion()) {
        const from = cardRect(originId);
        const to = d.getBoundingClientRect();
        d.style.transformOrigin = "top left";
        d.animate(
          from
            ? [
                {
                  transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
                  opacity: 0.6,
                },
                { transform: "none", opacity: 1 },
              ]
            : [{ transform: "translateY(18px) scale(0.96)", opacity: 0 }, { transform: "none", opacity: 1 }],
          { duration: from ? 480 : 340, easing: EASE }
        );
        body.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }], {
          duration: 520,
          easing: "ease-out",
        });
      }
    }
    shown.current = open.id;
  }, [open, originId]);

  // Close back into the card it came from, then hand focus back to that card.
  const close = useCallback(() => {
    const d = dialog.current;
    if (!d || closing.current) return;
    const finish = () => {
      closing.current = false;
      const back = originId;
      setOpenId(null);
      if (back) requestAnimationFrame(() => document.getElementById(cardId(back))?.focus());
    };
    if (!d.open || reducedMotion()) return finish();
    closing.current = true;
    const to = cardRect(originId);
    const from = d.getBoundingClientRect();
    body.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: "forwards" });
    const anim = d.animate(
      to
        ? [
            { transform: "none", opacity: 1 },
            {
              transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})`,
              opacity: 0,
            },
          ]
        : [{ transform: "none", opacity: 1 }, { transform: "translateY(12px) scale(0.97)", opacity: 0 }],
      { duration: 320, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" }
    );
    let done = false;
    const once = () => {
      if (done) return;
      done = true;
      finish();
    };
    anim.finished.then(once, once);
    window.setTimeout(once, 450);
  }, [originId]);

  // Never leave the page scroll-locked if the offer unmounts mid-demo.
  useEffect(() => () => void (document.documentElement.style.overflow = ""), []);

  return (
    <>
      <div className="lgp-build">
        {items.map((w) => (
          <button
            key={w.id}
            id={cardId(w.id)}
            type="button"
            className="lgp-item lgp-card"
            aria-haspopup="dialog"
            onClick={() => {
              setOriginId(w.id);
              setOpenId(w.id);
            }}
          >
            <span className="lgp-item-t">{w.name}</span>
            <span className="lgp-item-d">{w.blurb}</span>
            <span className="lgp-card-go" aria-hidden="true">→</span>
          </button>
        ))}
      </div>

      <dialog
        ref={dialog}
        className="lgp-demo"
        aria-labelledby={open ? `lgp-demo-title-${open.id}` : undefined}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div ref={body}>
          {open?.demo && (
            <Demo
              item={open}
              next={open.demo.handsOffTo.map((id) => byId.get(id)).filter((w): w is OfferBuildItem => Boolean(w))}
              onClose={close}
              onNavigate={setOpenId}
            />
          )}
        </div>
      </dialog>
    </>
  );
}

function Demo({
  item,
  next,
  onClose,
  onNavigate,
}: {
  item: OfferBuildItem;
  /** Only the hand-offs that are in THIS build — a chip to a workflow the client
   *  is not getting would open a demo of work we are not doing. */
  next: OfferBuildItem[];
  onClose: () => void;
  onNavigate: (id: string) => void;
}) {
  const demo = item.demo!;
  const { left, elapsed, right } = demo.scene;
  return (
    <>
      <div className="lgp-demo-head">
        <div>
          <h2 id={`lgp-demo-title-${item.id}`} className="lgp-demo-t">
            {item.name}
          </h2>
          <p className="lgp-demo-when">Starts when {demo.trigger}</p>
        </div>
        <button type="button" className="lgp-demo-close" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="lgp-scene">
        <div>
          <p className="lgp-scene-k">{left.label}</p>
          <div className="lgp-window">
            <div className="lgp-window-bar">
              <i />
              <i />
              <i />
              <span>{left.caption}</span>
            </div>
            <div className="lgp-window-body">
              <b>{left.title}</b>
              {left.fields.map((f) => (
                <div key={f} className="lgp-field">
                  {f}
                </div>
              ))}
              {left.action && (
                <span className="lgp-window-action" aria-hidden="true">
                  {left.action}
                </span>
              )}
            </div>
            <div className="lgp-window-stamp">{left.stamp}</div>
          </div>
        </div>

        <div className="lgp-elapsed">
          <b>{elapsed.value}</b>
          <small>{elapsed.label}</small>
          <span className="lgp-arrow" aria-hidden="true" />
        </div>

        <div>
          <p className="lgp-scene-k">{right.label}</p>
          <div className="lgp-phone">
            <div className="lgp-phone-screen">
              <p className="lgp-phone-head">{right.header}</p>
              <div className="lgp-bubbles">
                {right.bubbles.map((b, i) => (
                  <p key={i} className={b.from === "business" ? "lgp-bubble is-out" : "lgp-bubble is-in"}>
                    {b.text}
                  </p>
                ))}
                {right.empty && <p className="lgp-phone-empty">{right.empty}</p>}
              </div>
              <p className="lgp-phone-stamp">{right.stamp}</p>
            </div>
          </div>
        </div>
      </div>

      <ol className="lgp-steps">
        {demo.steps.map((s, i) => (
          <li key={`${item.id}-${i}`} style={{ animationDelay: `${400 * i}ms` }}>
            <b>{s.at}</b>
            <Bold text={s.text} />
          </li>
        ))}
      </ol>

      <div className="lgp-demo-foot">
        <p className="lgp-outcome">{demo.outcome}</p>
        {next.length > 0 && (
          <div className="lgp-next">
            {next.map((n) => (
              <button key={n.id} type="button" onClick={() => onNavigate(n.id)}>
                {n.demo?.short ?? n.name} →
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
