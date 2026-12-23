"use client";

// One list's companies, as a table: one column per fact. The small link under
// a value opens the page it was read from. Each row has a status that moves
// until they apply.

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Download, Mail, X } from "lucide-react";
import { toast } from "sonner";
import { STATUSES, emailStanding, laneOf } from "@/lib/broker";
import type { BrokerRow } from "@/lib/broker-io";

const host = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
const google = (query: string): string => `https://www.google.com/search?q=${encodeURIComponent(query)}`;
const isProfile = (url: string | null): url is string => Boolean(url && /(^|\.)linkedin\.com$/i.test(host(url)) && /\/in\//.test(url));

const HEADERS = ["Company", "Lane", "City", "Founded", "Headcount", "Decision maker", "Email", "LinkedIn", "Stack signals", "Hook", "Status"];
const TH: CSSProperties = { fontWeight: 500, padding: "0 16px 12px 0", whiteSpace: "nowrap", textAlign: "left" };
const TD: CSSProperties = { padding: "14px 16px 14px 0", verticalAlign: "top" };
const SMALL: CSSProperties = { display: "block", fontSize: 12, lineHeight: "16px", color: "var(--text-4)", marginTop: 2 };
const NONE = <span style={{ color: "var(--text-4)" }}>—</span>;
const FROM_LINKEDIN = "Read from their LinkedIn page, as Google shows it.";

/** Where a fact came from: a small dotted link under it. */
function Source({ href, title, children }: { href: string; title?: string; children: ReactNode }) {
  return (
    <a href={href} title={title} target="_blank" rel="noopener noreferrer" style={{ ...SMALL, textDecoration: "underline dotted", textUnderlineOffset: 3 }}>
      {children}
    </a>
  );
}

function StatusSelect({ value, name, onChange }: { value: string; name: string; onChange: (status: string) => void }) {
  return (
    <select
      value={value}
      aria-label={`Status of ${name}`}
      onChange={(e) => onChange(e.target.value)}
      style={{
        fontSize: 12,
        fontWeight: 500,
        fontFamily: "inherit",
        padding: "4px 24px 4px 10px",
        borderRadius: "var(--radius-sm)",
        color: value === "dead" ? "var(--text-4)" : value === "applied" || value === "closed" ? "var(--money)" : "var(--text)",
        background: "var(--surface-hi)",
        border: "1px solid transparent",
        cursor: "pointer",
        appearance: "none",
        backgroundImage:
          "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='3'><path d='M6 9l6 6 6-6'/></svg>\")",
        backgroundRepeat: "no-repeat",
        backgroundPosition: "right 8px center",
      }}
    >
      {STATUSES.map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
    </select>
  );
}

export function BrokerList({ runId, lane, rows }: { runId: string; lane: string; rows: BrokerRow[] }) {
  const router = useRouter();
  const [status, setStatus] = useState("all");
  // What was changed here and hasn't come back from the server yet.
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [cleared, setCleared] = useState<Record<string, boolean>>({});
  const [finding, setFinding] = useState(false);

  const patch = (id: string, change: { status?: string; cleared?: boolean }): Promise<boolean> =>
    fetch(`/api/broker/companies/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) })
      .then((r) => r.ok)
      .catch(() => false);

  const move = async (row: BrokerRow, to: string) => {
    const from = statuses[row.id] ?? row.status;
    setStatuses((s) => ({ ...s, [row.id]: to }));
    if (await patch(row.id, { status: to })) return;
    setStatuses((s) => ({ ...s, [row.id]: from }));
    toast.error("Couldn't save that. Try again.");
  };

  const clear = async (row: BrokerRow) => {
    setCleared((c) => ({ ...c, [row.id]: true }));
    if (!(await patch(row.id, { cleared: true }))) {
      setCleared((c) => ({ ...c, [row.id]: false }));
      return void toast.error("Couldn't clear that. Try again.");
    }
    router.refresh();
    toast(`${row.name} cleared. It won't come back.`, {
      action: {
        label: "Undo",
        onClick: async () => {
          if (!(await patch(row.id, { cleared: false }))) return;
          setCleared((c) => ({ ...c, [row.id]: false }));
          router.refresh();
        },
      },
    });
  };

  // Ask the free email sources about the rows that aren't settled, a few at a
  // time, until nothing is left or nothing moves. No search is spent.
  const findEmails = async () => {
    setFinding(true);
    try {
      for (let step = 0; step < 60; step++) {
        const res = await fetch(`/api/broker/runs/${runId}/emails`, { method: "POST" }).catch(() => null);
        if (!res || !res.ok) return void toast.error("Couldn't look for emails. Try again.");
        const out = (await res.json()) as { left: number; moved: number; busy?: boolean };
        router.refresh();
        if (out.left === 0) return void toast("Done. That's as far as the free sources go for this list.");
        if (out.busy) {
          await new Promise((r) => setTimeout(r, 3000));
          continue;
        }
        if (out.moved === 0) return void toast("Stopped: today's free checks are used up, or a service didn't answer. Try again later.");
      }
    } finally {
      setFinding(false);
    }
  };

  const live = useMemo(() => rows.filter((r) => !cleared[r.id]).map((r) => ({ ...r, status: statuses[r.id] ?? r.status })), [rows, cleared, statuses]);
  const shown = live.filter((r) => status === "all" || r.status === status);
  const withEmail = shown.filter((r) => emailStanding(r).exported).length;
  const open = live.filter((r) => r.emailOpen).length;
  const csvHref = `/api/broker/csv?${new URLSearchParams({ run: runId, lane, ...(status === "all" ? {} : { status }) }).toString()}`;
  const laneLabel = laneOf(lane)?.label ?? lane;

  return (
    <>
      <div className="flex items-center" style={{ gap: 8, marginBottom: 12 }}>
        <select className="lg-field" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ height: 32, fontSize: 13, paddingRight: 24 }}>
          <option value="all">Every status</option>
          {STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <span style={{ flex: 1 }} />
        {open > 0 && (
          <button type="button" className="lg-btn lg-btn-secondary" onClick={findEmails} disabled={finding} title="Asks the free email sources about the rows that aren't settled yet. Costs no search credits.">
            <Mail size={14} strokeWidth={1.8} /> {finding ? "Looking…" : "Find emails"} <span className="tnum" style={{ opacity: 0.7 }}>{open}</span>
          </button>
        )}
        {withEmail > 0 ? (
          <a className="lg-btn lg-btn-secondary" href={csvHref} download title="Only rows whose email is published, or was found and its mailbox confirmed. A guessed address is never exported.">
            <Download size={14} strokeWidth={1.8} /> Export CSV <span className="tnum" style={{ opacity: 0.7 }}>{withEmail}</span>
          </a>
        ) : (
          <button type="button" className="lg-btn lg-btn-secondary" disabled title="No row here has a published or confirmed email yet.">
            <Download size={14} strokeWidth={1.8} /> Export CSV
          </button>
        )}
      </div>

      <section className="surface" aria-label={`${laneLabel} companies`} style={{ padding: shown.length ? "20px 0 4px 24px" : 0, overflowX: "auto" }}>
        {shown.length === 0 ? (
          <div style={{ padding: "56px 24px", textAlign: "center", fontSize: 15, color: "var(--text-3)" }}>Nothing matches that status.</div>
        ) : (
          <table style={{ width: "100%", minWidth: 1240, borderCollapse: "collapse", fontSize: 13, lineHeight: "18px", color: "var(--text)" }}>
            <thead>
              <tr style={{ color: "var(--text-4)", fontSize: 12 }}>
                {HEADERS.map((h) => (
                  <th key={h} scope="col" style={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                // Size, city and founded year all come off the company's LinkedIn
                // page as Google shows it.
                const linkedinPage = r.linkedinUrl ?? google(r.foundBy);
                const profile = isProfile(r.leaderSource) ? r.leaderSource : null;
                const mail = emailStanding(r);
                return (
                  <tr key={r.id} className="row-hover" style={{ borderTop: "1px solid var(--line)" }}>
                    <td style={{ ...TD, minWidth: 150 }}>
                      {r.website ? (
                        <a href={r.website} target="_blank" rel="noopener noreferrer" className="lg-lead" style={{ fontWeight: 500 }}>
                          {r.name}
                        </a>
                      ) : (
                        <span style={{ fontWeight: 500 }}>{r.name}</span>
                      )}
                      {r.website && (
                        <Source
                          href={r.websiteHow === "guessed" ? r.website : google(`"${r.name}" ${[r.city, r.state].filter(Boolean).join(" ")}`)}
                          title={r.websiteHow === "guessed" ? "Their name as a web address. The page there names the company, what it does and its city or state." : "Their website, found on Google. The site names the company."}
                        >
                          {r.domain ?? host(r.website)}
                        </Source>
                      )}
                    </td>
                    <td style={{ ...TD, whiteSpace: "nowrap", color: "var(--text-2)" }}>{laneOf(r.lane)?.label ?? r.lane}</td>
                    <td style={{ ...TD, whiteSpace: "nowrap" }} title={FROM_LINKEDIN}>
                      {[r.city, r.state].filter(Boolean).join(", ") || "United States"}
                    </td>
                    <td className="tnum" style={TD} title={r.founded ? FROM_LINKEDIN : "Their LinkedIn page doesn't show a year."}>
                      {r.founded ?? NONE}
                    </td>
                    <td className="tnum" style={{ ...TD, whiteSpace: "nowrap" }}>
                      {r.band}
                      <Source href={linkedinPage} title={r.snippet}>
                        LinkedIn page
                      </Source>
                    </td>
                    <td style={{ ...TD, minWidth: 150 }}>
                      {r.leaderName ? (
                        <>
                          <span style={{ fontWeight: 500 }}>{r.leaderName}</span>
                          <span style={{ ...SMALL, color: "var(--text-3)" }}>{r.leaderTitle}</span>
                          {r.leaderSource && (
                            <Source href={r.leaderSource}>
                              {profile
                                ? "LinkedIn, via Google"
                                : r.domain && host(r.leaderSource).endsWith(r.domain)
                                  ? "their site"
                                  : host(r.leaderSource) === "data.transportation.gov"
                                    ? "their FMCSA filing"
                                    : `${host(r.leaderSource)}, via Google`}
                            </Source>
                          )}
                        </>
                      ) : (
                        <>
                          {NONE}
                          <span style={SMALL}>not found</span>
                        </>
                      )}
                    </td>
                    <td style={{ ...TD, minWidth: 190 }}>
                      {mail.as === "theirs" ? (
                        <>
                          <span style={{ userSelect: "all", overflowWrap: "anywhere", color: mail.exported ? undefined : "var(--text-2)" }}>{mail.email}</span>
                          {mail.href ? <Source href={mail.href}>{mail.says}</Source> : <span style={SMALL}>{mail.says}</span>}
                        </>
                      ) : mail.as === "guess" ? (
                        <>
                          <span style={{ fontStyle: "italic", color: "var(--text-3)", overflowWrap: "anywhere" }} title={`Not verified. ${mail.says}`}>
                            guess: {mail.email}
                          </span>
                          <span style={SMALL}>{mail.says}</span>
                        </>
                      ) : (
                        <>
                          {NONE}
                          <span style={SMALL}>{mail.says || "none published"}</span>
                        </>
                      )}
                      {r.filing && (
                        <Source href={r.filing.url} title="The address this company filed with the FMCSA. It may be a general inbox.">
                          FMCSA filing lists {r.filing.email}
                          {r.filing.filed ? `, ${r.filing.filed}` : ""}
                        </Source>
                      )}
                    </td>
                    <td style={{ ...TD, whiteSpace: "nowrap" }}>
                      <a
                        href={profile ?? r.linkedinSearch}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="lg-lead flex items-center"
                        title={profile ? `${r.leaderName}'s LinkedIn profile` : r.leaderName ? `Search LinkedIn for ${r.leaderName}` : `Search LinkedIn for the CEO of ${r.name}`}
                        style={{ gap: 4, fontWeight: 500 }}
                      >
                        {profile ? "Profile" : "Search"} <ArrowUpRight size={13} strokeWidth={1.8} />
                      </a>
                    </td>
                    <td style={{ ...TD, minWidth: 120, maxWidth: 190 }}>
                      {r.stack.length === 0 ? (
                        NONE
                      ) : (
                        <span className="flex flex-wrap" style={{ gap: 4 }}>
                          {r.stack.map((s) => (
                            <a
                              key={s.name}
                              href={s.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`On their site: ${s.url}`}
                              style={{ padding: "1px 6px", borderRadius: "var(--radius-sm)", background: "var(--surface-2)", color: "var(--text-2)", fontSize: 12, textDecoration: "none", whiteSpace: "nowrap" }}
                            >
                              {s.name}
                            </a>
                          ))}
                        </span>
                      )}
                    </td>
                    <td style={{ ...TD, minWidth: 190, maxWidth: 280, color: "var(--text-2)" }}>{r.hook ?? NONE}</td>
                    <td style={{ ...TD, whiteSpace: "nowrap", paddingRight: 24 }}>
                      <span className="flex items-center" style={{ gap: 4 }}>
                        <StatusSelect value={r.status} name={r.name} onChange={(to) => move(r, to)} />
                        <button type="button" className="lg-btn lg-btn-ghost lg-btn-sm" aria-label={`Clear ${r.name}`} title="Clear. It won't come back." onClick={() => clear(r)} style={{ padding: "0 4px" }}>
                          <X size={14} strokeWidth={1.8} />
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      <p style={{ margin: "12px 0 0", fontSize: 12, color: "var(--text-4)" }}>
        City, founded year and headcount are read from each company&apos;s LinkedIn page as Google shows it. A small link under a value opens the page it came from.
      </p>
    </>
  );
}
