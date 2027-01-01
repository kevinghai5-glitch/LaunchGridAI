"use client";

// What the Broker pipeline writes for him, one click per step: the emails and
// the LinkedIn messages, the bottom of every email and the two inboxes they go
// from in turns. Saved and laid out like the Instagram DM templates. Nothing
// is ever sent from here.

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MAX_MESSAGE, type Messages } from "@/lib/broker-messages";

const AUDIENCES = [
  { id: "it", label: "IT owners" },
  { id: "freight", label: "Freight owners" },
] as const;

const KEYS = Object.keys(MAX_MESSAGE) as (keyof Messages)[];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: "block", fontSize: 14, fontWeight: 500, color: "var(--text-2)" }}>
      <span style={{ display: "block", marginBottom: 8 }}>{label}</span>
      {children}
    </label>
  );
}

export function BrokerMessages({ messages }: { messages: Messages }) {
  const router = useRouter();
  const [saved, setSaved] = useState(messages);
  const [draft, setDraft] = useState(messages);
  const [saving, setSaving] = useState(false);
  const [audience, setAudience] = useState<(typeof AUDIENCES)[number]["id"]>("it");
  const changed = KEYS.some((k) => draft[k] !== saved[k]);

  const save = async () => {
    setSaving(true);
    const res = await fetch("/api/broker/messages", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok || !body?.messages) return void toast.error(body?.error ?? "Couldn't save. Try again.");
    setSaved(body.messages);
    setDraft(body.messages);
    toast.success("Messages saved");
    router.refresh();
    try {
      // A pipeline open in another tab takes the new texts from this.
      localStorage.setItem("broker-messages", String(Date.now()));
    } catch {}
  };

  const line = (key: keyof Messages, label: string, type = "text") => (
    <Field label={label}>
      <input type={type} className="lg-field" value={draft[key]} maxLength={MAX_MESSAGE[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} style={{ display: "block", width: "100%", padding: "0 10px" }} />
    </Field>
  );
  const box = (key: keyof Messages, label: string, height: number) => (
    <Field label={label}>
      <textarea
        className="lg-field"
        value={draft[key]}
        maxLength={MAX_MESSAGE[key]}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
        style={{ display: "block", width: "100%", height, padding: 10, lineHeight: "20px", resize: "vertical" }}
      />
    </Field>
  );
  const pair = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 };

  return (
    <section className="surface" aria-labelledby="broker-messages" style={{ marginTop: 24, padding: 32 }}>
      <h2 id="broker-messages" className="lg-display" style={{ margin: 0, fontSize: 18, lineHeight: "26px", fontWeight: 500, color: "var(--text)" }}>
        Messages
      </h2>
      <div style={{ fontSize: 14, color: "var(--text-3)", marginBottom: 20 }}>The day 3 and day 7 emails go out by themselves.</div>
      <div className="flex" role="group" aria-label="Who they are for" style={{ gap: 8, marginBottom: 20 }}>
        {AUDIENCES.map((a) => (
          <button key={a.id} type="button" aria-pressed={a.id === audience} onClick={() => setAudience(a.id)} className={`lg-btn lg-btn-sm ${a.id === audience ? "lg-btn-primary" : "lg-btn-chip"}`}>
            {a.label}
          </button>
        ))}
      </div>
      <div style={{ display: "grid", gap: 20 }}>
        {audience === "it" ? (
          <>
            {line("itSubject", "Email subject")}
            {box("itEmail", "Email", 290)}
            <div style={pair}>
              {box("itAccepted", "LinkedIn message when they accept", 190)}
              {box("itDay7", "LinkedIn day 7", 190)}
            </div>
          </>
        ) : (
          <>
            {line("freightSubject", "Email subject")}
            {box("freightEmail", "Email", 290)}
          </>
        )}
        {box("footer", "Bottom of every email", 96)}
        <div style={pair}>
          {line("inboxA", "First inbox", "email")}
          {line("inboxB", "Second inbox", "email")}
        </div>
      </div>
      <button type="button" className="lg-btn lg-btn-primary" onClick={save} disabled={saving || !changed || KEYS.some((k) => !draft[k].trim())} style={{ marginTop: 20 }}>
        {saving ? "Saving…" : "Save messages"}
      </button>
    </section>
  );
}
