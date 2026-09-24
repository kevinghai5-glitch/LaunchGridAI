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
// Styles live in ClientOffer's .lgp stylesheet with everything else on the page,
// so the offer keeps one self-contained palette (scripts/verify-theme.ts B8).
// Every animation is skipped under prefers-reduced-motion, and the dialog is the
// native <dialog>: Escape, focus trapping and the backdrop come with it.

// Next does not need this import; the offline verifiers do — they render the
// offer through tsx's classic JSX transform, which calls React.createElement.
import React, { useCallback, useEffect, useRef, useState } from "react";
import type { OfferBuildItem } from "@/lib/client-offer";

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
