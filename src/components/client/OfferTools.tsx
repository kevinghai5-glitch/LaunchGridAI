"use client";

// The two controls over the offer document on its public page: copy the link to
// send it on, and download it as a PDF. They belong to the viewer, not to the
// document, so the offer's own wording is untouched by them. Styled by the
// document's stylesheet (.lgp-tool in ClientOffer.tsx), which is why this is
// only ever rendered inside it.

import React, { useState } from "react";

/** Works where the clipboard API is refused (an old browser, an embedded view). */
function legacyCopy(text: string): boolean {
  try {
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(box);
    return ok;
  } catch {
    return false;
  }
}

export function OfferTools({ pdfHref }: { pdfHref: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    // The page's own address, without anything a mail app tacked on the end.
    const url = window.location.origin + window.location.pathname;
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      ok = legacyCopy(url);
    }
    if (!ok) {
      window.prompt("Copy this link", url);
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <button type="button" className="lgp-tool" onClick={copy} aria-live="polite">
        {copied ? "Link copied" : "Copy link"}
      </button>
      <a className="lgp-tool" href={pdfHref} download>
        Download
      </a>
    </>
  );
}
