"use client";

// What a client gets, in the order they get it: the calculator, the demo, the
// offer page, the full scope one-pager. Nothing else (owner ruling, 2026-12-17).
//
// EVERY "OPEN" IS ITS OWN TAB. These are used with a prospect watching a shared
// tab; opening one in place would put this screen, and every other client on it,
// in front of them on the way there.

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Calculator, FileText, Play, ScrollText, type LucideIcon } from "lucide-react";
import { DEMO_PATH, SCOPE_PATH } from "@/lib/constants";
import {
  CALCULATOR_FILE_PATH,
  calculatorFileName,
  fillCalculatorFile,
  type CalculatorFileData,
} from "@/lib/calculator-file";
import { firstNameOf } from "@/lib/first-name";
import { displayCity } from "@/lib/utils";
import { demoShareUrl, offerPath, offerShareUrl, preSendProblems, SHARE_URL_UNSET } from "@/lib/share-link";

const BTN = "lg-btn lg-btn-sm lg-btn-outline";

export function ClientKit({
  businessId,
  offerPublicId,
  agreementUrl,
  ownerName,
  onOwnerName,
}: {
  businessId: string;
  /** Share id of the saved calculator, or null when there is none yet. */
  offerPublicId: string | null;
  agreementUrl: string | null;
  /** Business.ownerName: whose first name the offer page opens with. */
  ownerName: string | null;
  onOwnerName: (ownerName: string | null) => void;
}) {
  // What the offer page will say, so a name the page cannot use is seen here
  // and not by the client.
  const first = firstNameOf(ownerName);
  const welcome = first ? `Opens with “Welcome, ${first}.”` : "Opens with “Welcome.” until you add the owner’s name.";
  return (
    <div>
      <KitRow
        icon={Calculator}
        title="Calculator"
        note={offerPublicId ? "Filled in. Shown on the Zoom, not sent." : "Not filled in yet. Shown on the Zoom, not sent."}
      >
        <DownloadCalculator businessId={businessId} />
        <OpenLink href={`/library/${businessId}/calculator`} label="Open the calculator" />
      </KitRow>

      <KitRow icon={Play} title="Demo" note="The same demo for every client.">
        <CopyLink url={demoShareUrl()} what="Demo link" />
        <OpenLink href={DEMO_PATH} label="Open the demo" />
      </KitRow>

      <KitRow
        icon={ScrollText}
        title="Offer page"
        note={offerPublicId ? `Live, with their numbers. ${welcome}` : "Goes live when you save the calculator."}
        problems={offerPublicId ? preSendProblems(agreementUrl) : []}
        empty={!offerPublicId}
      >
        {offerPublicId && (
          <>
            {/* Their answers and the five on/off automations, both of which are
                on the offer page. */}
            <OwnerName businessId={businessId} ownerName={ownerName} onSaved={onOwnerName} />
            <Link className={BTN} href={`/library/${businessId}/intake`}>
              Edit
            </Link>
            <CopyLink url={offerShareUrl(offerPublicId)} what="Offer link" />
            <OpenLink href={offerPath(offerPublicId)} label="Open the offer page" />
          </>
        )}
      </KitRow>

      <KitRow
        icon={FileText}
        title="Full scope one-pager"
        note={SCOPE_PATH ? "The same one-pager for every client." : "Not added yet."}
        empty={!SCOPE_PATH}
        last
      >
        {SCOPE_PATH && <OpenLink href={SCOPE_PATH} label="Open the one-pager" />}
      </KitRow>
    </div>
  );
}

function KitRow({
  icon: Icon,
  title,
  note,
  problems = [],
  empty,
  last,
  children,
}: {
  icon: LucideIcon;
  title: string;
  note: string;
  /** What is still missing from the page before it goes to a client. */
  problems?: string[];
  /** Nothing to open yet. */
  empty?: boolean;
  last?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className="flex flex-wrap items-center"
      style={{ gap: 14, padding: "16px 20px", borderBottom: last ? "none" : "1px solid var(--line)" }}
    >
      <span
        className="grid place-items-center flex-none"
        style={{
          width: 32,
          height: 32,
          borderRadius: "var(--radius)",
          background: "var(--tint-2)",
          color: empty ? "var(--text-3)" : "var(--text)",
        }}
      >
        <Icon size={15} strokeWidth={1.75} />
      </span>
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: empty ? "var(--text-3)" : "var(--text)" }}>{title}</div>
        <div style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2, lineHeight: 1.45 }}>{note}</div>
        {problems.map((p) => (
          <div key={p} style={{ fontSize: 13, color: "var(--warn)", marginTop: 2, lineHeight: 1.45 }}>
            {p}
          </div>
        ))}
      </div>
      <div className="flex items-center" style={{ gap: 8 }}>
        {children}
      </div>
    </div>
  );
}

function OpenLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      className="lg-btn lg-btn-sm lg-btn-secondary"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} in a new tab`}
    >
      Open
    </a>
  );
}

// The calculator as it stands right now, as one file that works offline. Read
// fresh on every click: it is usually filled in from another tab.
function DownloadCalculator({ businessId }: { businessId: string }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const [blank, saved] = await Promise.all([
        fetch(CALCULATOR_FILE_PATH, { cache: "no-store" }),
        fetch(`/api/leak-assessment/${businessId}`, { cache: "no-store" }),
      ]);
      if (!blank.ok || !saved.ok) throw new Error();
      const { business, inputs } = await saved.json();
      const data: CalculatorFileData = {
        name: business.name,
        city: displayCity(business.city, business.address) ?? "",
        inputs,
        madeAt: new Date().toISOString(),
      };
      const url = URL.createObjectURL(new Blob([fillCalculatorFile(await blank.text(), data)], { type: "text/html" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = calculatorFileName(data.name);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success("Calculator downloaded");
    } catch {
      toast.error("Couldn't download the calculator");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={BTN} onClick={download} disabled={busy} aria-label="Download the calculator">
      {busy ? "Downloading…" : "Download"}
    </button>
  );
}

// Whose first name the offer page opens with. Saved when you leave the field or
// press Enter; clearing it takes the name off the page.
function OwnerName({
  businessId,
  ownerName,
  onSaved,
}: {
  businessId: string;
  ownerName: string | null;
  onSaved: (ownerName: string | null) => void;
}) {
  const [value, setValue] = useState(ownerName ?? "");
  const [saved, setSaved] = useState(ownerName ?? "");
  const save = async () => {
    const next = value.trim();
    if (next === saved) return;
    try {
      const res = await fetch(`/api/businesses/${businessId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerName: next }),
      });
      if (!res.ok) throw new Error();
      setSaved(next);
      setValue(next);
      onSaved(next || null);
      toast.success(next ? "Owner’s name saved" : "Owner’s name cleared");
    } catch {
      toast.error("Couldn't save the owner’s name");
    }
  };
  return (
    <input
      className="lg-field"
      style={{ width: 150, height: 28, fontSize: 13 }}
      value={value}
      maxLength={120}
      placeholder="Owner’s name"
      aria-label="Owner’s name, for the welcome on the offer page"
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

function CopyLink({ url, what }: { url: string | null; what: string }) {
  const copy = async () => {
    if (!url) {
      toast.error(SHARE_URL_UNSET);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`${what} copied`);
    } catch {
      toast.error("Couldn't copy the link");
    }
  };
  return (
    <button type="button" className={BTN} onClick={copy} aria-label={`Copy ${what.toLowerCase()}`}>
      Copy link
    </button>
  );
}
