"use client";

// One run's accounts as a table, and the two DMs under it. "Copy DM" puts the
// first DM on the clipboard with the account's name filled in; nothing is ever
// sent from here.

import { useState, type CSSProperties } from "react";
import { ArrowUpRight, Copy } from "lucide-react";
import { toast } from "sonner";
import { MAX_TEMPLATE, fillTemplate, followersLabel, typeName, type Templates } from "@/lib/partner-leads";

export interface PartnerRow {
  id: string;
  handle: string;
  url: string;
  name: string | null;
  type: string;
  followers: number | null;
  bio: string;
  website: string | null;
}

const cell: CSSProperties = { padding: "9px 12px", border: "1px solid var(--line)", textAlign: "left", verticalAlign: "top" };
const head: CSSProperties = { ...cell, fontSize: 13, fontWeight: 500, color: "var(--text-2)", whiteSpace: "nowrap" };

export function PartnerList({ rows, templates }: { rows: PartnerRow[]; templates: Templates }) {
  const [saved, setSaved] = useState(templates);
  const [draft, setDraft] = useState(templates);
  const [saving, setSaving] = useState(false);
  const changed = draft.first !== saved.first || draft.followUp !== saved.followUp;

  const copyDm = (r: PartnerRow) =>
    navigator.clipboard.writeText(fillTemplate(saved.first, r.name, r.handle)).then(() => toast.success("DM copied"), () => toast.error("Couldn't copy. Try again."));

  const save = async () => {
    setSaving(true);
    const res = await fetch("/api/partner-leads/templates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok || !body?.templates) return void toast.error(body?.error ?? "Couldn't save. Try again.");
    setSaved(body.templates);
    setDraft(body.templates);
    toast.success("DMs saved");
  };

  return (
    <>
      <div className="surface" style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: 14, lineHeight: "20px" }}>
          <colgroup>
            <col style={{ width: 44 }} />
            <col style={{ width: 170 }} />
            <col style={{ width: 150 }} />
            <col style={{ width: 124 }} />
            <col style={{ width: 88 }} />
            {/* The bio takes what is left: the fixed columns are kept tight so
                it is not squeezed to three words a line on a laptop. */}
            <col />
            <col style={{ width: 150 }} />
            <col style={{ width: 120 }} />
            <col style={{ width: 108 }} />
          </colgroup>
          <thead>
            <tr>
              <th style={head} aria-label="Row" />
              {["Name", "Handle", "Type", "Followers", "Bio", "Website", "Profile", "DM"].map((h) => (
                <th key={h} scope="col" style={head}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id}>
                <td className="tnum" style={{ ...cell, padding: "9px 0", textAlign: "center", fontSize: 12, color: "var(--text-4)" }}>
                  {i + 1}
                </td>
                <td style={{ ...cell, color: "var(--text)", overflowWrap: "anywhere" }}>{r.name ?? "—"}</td>
                <td style={{ ...cell, color: "var(--text-2)", overflowWrap: "anywhere" }}>@{r.handle}</td>
                <td style={{ ...cell, color: "var(--text-3)" }}>{typeName(r.type)}</td>
                <td className="tnum" style={{ ...cell, color: r.followers === null ? "var(--text-4)" : "var(--text-3)" }}>
                  {followersLabel(r.followers)}
                </td>
                <td style={{ ...cell, color: "var(--text-3)", overflowWrap: "anywhere" }}>{r.bio || "—"}</td>
                <td style={{ ...cell, overflowWrap: "anywhere" }}>
                  {r.website ? (
                    <a className="lg-dashed-link" href={`https://${r.website}`} target="_blank" rel="noopener noreferrer">
                      {r.website}
                    </a>
                  ) : (
                    <span style={{ color: "var(--text-4)" }}>—</span>
                  )}
                </td>
                <td style={cell}>
                  <a className="lg-dashed-link" href={r.url} target="_blank" rel="noopener noreferrer" style={{ whiteSpace: "nowrap" }}>
                    Open profile <ArrowUpRight size={13} strokeWidth={1.8} style={{ display: "inline", verticalAlign: "-2px" }} />
                  </a>
                </td>
                <td style={{ ...cell, padding: "5px 8px" }}>
                  <button type="button" className="lg-btn lg-btn-chip lg-btn-sm" onClick={() => copyDm(r)}>
                    <Copy size={13} strokeWidth={1.8} /> Copy DM
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="surface" aria-labelledby="dm-templates" style={{ marginTop: 24, padding: 32 }}>
        <h2 id="dm-templates" className="lg-display" style={{ margin: 0, fontSize: 18, lineHeight: "26px", fontWeight: 500, color: "var(--text)" }}>
          DM templates
        </h2>
        <div style={{ fontSize: 14, color: "var(--text-3)", marginBottom: 20 }}>
          {"{name}"} becomes the first word of their name, or their handle if they don&apos;t show one.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
          {(
            [
              ["first", "First DM"],
              ["followUp", "Follow-up"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} style={{ display: "block", fontSize: 14, fontWeight: 500, color: "var(--text-2)" }}>
              <span style={{ display: "block", marginBottom: 8 }}>{label}</span>
              <textarea
                className="lg-field"
                value={draft[key]}
                maxLength={MAX_TEMPLATE}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                style={{ display: "block", width: "100%", height: 150, padding: 10, lineHeight: "20px", resize: "vertical" }}
              />
            </label>
          ))}
        </div>
        <button type="button" className="lg-btn lg-btn-primary" onClick={save} disabled={saving || !changed || !draft.first.trim() || !draft.followUp.trim()} style={{ marginTop: 20 }}>
          {saving ? "Saving…" : "Save DMs"}
        </button>
      </section>
    </>
  );
}
