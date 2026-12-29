"use client";

// The two DMs the Instagram pipeline copies: the first one and the follow-up.
// They used to sit under the partners table; that page is gone (owner ruling,
// 2026-12-23: the pipeline does that job), so they live here. Nothing is ever
// sent from here.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MAX_TEMPLATE, type Templates } from "@/lib/partner-leads";

export function DmTemplates({ templates }: { templates: Templates }) {
  const router = useRouter();
  const [saved, setSaved] = useState(templates);
  const [draft, setDraft] = useState(templates);
  const [saving, setSaving] = useState(false);
  const changed = draft.first !== saved.first || draft.followUp !== saved.followUp;

  const save = async () => {
    setSaving(true);
    const res = await fetch("/api/partner-leads/templates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok || !body?.templates) return void toast.error(body?.error ?? "Couldn't save. Try again.");
    setSaved(body.templates);
    setDraft(body.templates);
    toast.success("DMs saved");
    // The pipeline above copies these, so it is read again with the new words.
    router.refresh();
  };

  return (
    <section className="surface" aria-labelledby="dm-templates" style={{ marginTop: 24, padding: 32 }}>
      <h2 id="dm-templates" className="lg-display" style={{ margin: 0, fontSize: 18, lineHeight: "26px", fontWeight: 500, color: "var(--text)" }}>
        DM templates
      </h2>
      <div style={{ fontSize: 14, color: "var(--text-3)", marginBottom: 20 }}>
        {"{niche}"} becomes who they work with, like roofers, plumbers or home service businesses. {"{name}"} becomes the first word of their name, or their handle if they don&apos;t show one.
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
  );
}
