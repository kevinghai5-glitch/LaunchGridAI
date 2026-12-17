"use client";

import Link from "next/link";
import { Eye, Sparkles, Check, FileText, Radar, ArrowUpRight, BookOpen, ChevronRight } from "lucide-react";
import { LgButton } from "@/components/ui/lg-button";
import { DotField } from "@/components/dashboard/DotField";
import { Surface, PanelHeader, Spark, useCountUp } from "@/components/dashboard/os";
import { ASSET_PACKS_ENABLED } from "@/lib/constants";
import { CRM_BOARD_STAGES } from "@/lib/crm";

interface BusinessRow {
  id: string;
  name: string;
  industry: string;
  city: string;
  rating: number;
  status: string;
}

interface ActivityRow {
  kind: "signed" | "generated" | "saved";
  tone: "money" | "accent" | "neutral";
  actor: string;
  what: string;
  when: string;
  highlight?: boolean;
}

interface OpportunityRow {
  band: string;
  name: string;
  city: string;
  weakness: string;
}

interface GenerationRow {
  title: string;
  sub: string;
  time: string;
  closed: boolean;
}

interface Props {
  firstName: string;
  totalMRR: number;
  pipelineMRR: number;
  wonCount: number;
  businessCount: number;
  stageCounts: Record<string, number>;
  sparkMRR: number[];
  sparkPipe: number[];
  activity: ActivityRow[];
  opportunities: OpportunityRow[];
  generations: GenerationRow[];
  recentBusinesses: BusinessRow[];
}

const KIND_ICON: Record<ActivityRow["kind"], typeof Eye> = {
  signed: Check,
  generated: Sparkles,
  saved: Radar,
};

const TONE_C: Record<string, string> = {
  accent: "var(--accent)",
  money: "var(--money)",
  warn: "var(--warn)",
  neutral: "var(--text-3)",
};

export function DashboardBody({
  firstName,
  totalMRR,
  pipelineMRR,
  wonCount,
  stageCounts,
  sparkMRR,
  sparkPipe,
  activity,
  opportunities,
  generations,
}: Props) {
  const animMRR = useCountUp(totalMRR, 1100);
  const animPipe = useCountUp(pipelineMRR, 1100);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div style={{ width: "100%", padding: "40px 40px 80px", maxWidth: 1280, margin: "0 auto" }}>
      {/* Editorial hero */}
      <div className="relative" style={{ padding: "24px 0 48px" }}>
        <DotField style={{ position: "absolute", right: 0, top: -24, width: 600 }} />
        <div className="relative rise">
        <div className="lg-eyebrow" style={{ marginBottom: 16 }}>
          {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
        </div>
        <h1
          className="lg-display"
          style={{
            margin: 0,
            fontSize: 32,
            fontWeight: 500,
            lineHeight: "40px",
            maxWidth: 640,
            color: "var(--text)",
          }}
        >
          {greeting}, {firstName}.
          <br />
          <span style={{ color: "var(--text-3)" }}>
            Your acquisition engine is running.
          </span>
        </h1>
        <div className="flex" style={{ gap: 8, marginTop: 24 }}>
          <Link href="/businesses">
            <LgButton variant="primary" icon="search">
              Find businesses to call
            </LgButton>
          </Link>
          {ASSET_PACKS_ENABLED ? (
            <Link href="/studio">
              <LgButton variant="secondary" icon="sparkles">
                Open Studio
              </LgButton>
            </Link>
          ) : (
            <Link href="/library">
              <LgButton variant="secondary">Open Prospects</LgButton>
            </Link>
          )}
          <Link href="/playbook">
            <LgButton variant="outline">
              <BookOpen size={14} strokeWidth={1.75} />
              Sales Playbook
            </LgButton>
          </Link>
        </div>
        </div>
      </div>

      {/* Headline numbers */}
      <div
        className="rise grid"
        style={{ gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}
      >
        <MetricCard
          label="Active MRR"
          value={`$${Math.round(animMRR).toLocaleString()}`}
          unit="/mo"
          delta={wonCount > 0 ? `${wonCount} retainer${wonCount === 1 ? "" : "s"} active` : "No retainers yet"}
          spark={sparkMRR}
          accent="money"
          sub="Recurring · won deals"
        />
        <MetricCard
          label="In pipeline"
          value={`$${Math.round(animPipe).toLocaleString()}`}
          unit="/mo"
          delta={pipelineMRR > 0 ? "Deals warming" : "No open deals"}
          spark={sparkPipe}
          accent="accent"
          sub="Awaiting reply · negotiating"
        />
      </div>

      {/* Sales Playbook entry */}
      <Link href="/playbook" style={{ textDecoration: "none", color: "inherit" }}>
        <div
          className="surface hover-lift flex items-center"
          style={{ gap: 16, padding: "16px 24px", marginBottom: 8 }}
        >
          <div
            className="grid place-items-center flex-none"
            style={{
              width: 32,
              height: 32,
              borderRadius: "var(--radius)",
              background: "var(--cobalt)",
              color: "var(--cobalt-text)",
            }}
          >
            <BookOpen size={16} strokeWidth={1.75} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 500, color: "var(--text)" }}>
              Sales Playbook
            </div>
            <div style={{ fontSize: 14, color: "var(--text-3)" }}>
              Pricing & ROI math, copy-paste scripts, and objection handling — everything to close the deal.
            </div>
          </div>
          <div className="flex items-center flex-none" style={{ gap: 4, fontSize: 14, fontWeight: 500, color: "var(--text)" }}>
            Open playbook
            <ChevronRight size={14} strokeWidth={1.75} />
          </div>
        </div>
      </Link>

      {/* Activity + Opportunities */}
      <div className="grid" style={{ gridTemplateColumns: "1.4fr 1fr", gap: 8, marginBottom: 8 }}>
        <Surface padded={0}>
          <PanelHeader
            title="Activity"
            sub="Last 24 hours"
            right={
              <LgButton variant="ghost" size="sm" iconRight="arrow">
                All events
              </LgButton>
            }
          />
          <div style={{ padding: "6px 0 14px" }}>
            {activity.length === 0 ? (
              <EmptyRow text="No activity yet — scan a niche or ship a pack to get started." />
            ) : (
              activity.map((a, i) => {
                const Icon = KIND_ICON[a.kind];
                return (
                  <div
                    key={i}
                    className="row-hover grid items-center"
                    style={{ gridTemplateColumns: "32px 1fr auto", gap: 14, padding: "12px 24px" }}
                  >
                    <div
                      className="grid place-items-center"
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "var(--radius)",
                        background: "var(--surface-2)",
                        color: TONE_C[a.tone],
                      }}
                    >
                      <Icon size={13} strokeWidth={1.75} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, color: "var(--text-2)", lineHeight: 1.5 }}>
                        <span style={{ color: "var(--text)", fontWeight: 500 }}>{a.actor}</span> {a.what}
                      </div>
                    </div>
                    <span style={{ fontSize: 13, color: "var(--text-3)", whiteSpace: "nowrap" }}>
                      {a.when}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </Surface>

        <Surface padded={0}>
          <PanelHeader title="Cold Call" sub="Auto-detected this week" />
          <div style={{ padding: "6px 16px 16px" }}>
            {opportunities.length === 0 ? (
              <EmptyRow text="No businesses found yet. Run a search to fill this." />
            ) : (
              opportunities.map((o) => (
              <Link
                key={o.name}
                href="/businesses"
                className="row-hover flex items-center"
                style={{ gap: 14, padding: "12px 10px", borderRadius: "var(--radius)", textDecoration: "none", color: "inherit" }}
              >
                <div
                  className="grid place-items-center"
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: "var(--radius)",
                    background: "var(--surface-2)",
                    border: "1px solid var(--line)",
                  }}
                >
                  <span className="lg-mono tnum" style={{ fontSize: 12, fontWeight: 500, color: "var(--text)" }}>
                    {o.band}
                  </span>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: "var(--text)" }}>{o.name}</div>
                  <div style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2 }}>
                    {o.city}
                    {o.weakness ? ` · ${o.weakness}` : ""}
                  </div>
                </div>
                <ArrowUpRight size={13} strokeWidth={1.75} style={{ color: "var(--text-3)" }} />
              </Link>
              ))
            )}
          </div>
        </Surface>
      </div>

      {/* Recent generations + Pipeline */}
      <div className="grid" style={{ gridTemplateColumns: ASSET_PACKS_ENABLED ? "1fr 1.2fr" : "1fr", gap: 8 }}>
        {ASSET_PACKS_ENABLED && (
        <Surface padded={0}>
          <PanelHeader
            title="Recent generations"
            sub="Studio output"
            right={
              <Link href="/studio">
                <LgButton variant="ghost" size="sm" iconRight="arrow">
                  Studio
                </LgButton>
              </Link>
            }
          />
          <div style={{ padding: "6px 14px 16px", display: "flex", flexDirection: "column", gap: 4 }}>
            {generations.length === 0 ? (
              <EmptyRow text="No generations yet — open Studio to ship your first pack." />
            ) : (
              generations.map((g, i) => (
              <div
                key={i}
                className="row-hover flex items-center"
                style={{ gap: 12, padding: "11px 10px", borderRadius: "var(--radius)" }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: "var(--text)" }}>{g.title}</div>
                  <div style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2 }}>{g.sub}</div>
                </div>
                {g.closed && (
                  <span style={{ fontSize: 12, color: "var(--money)", fontWeight: 500 }}>Signed</span>
                )}
                <span style={{ fontSize: 12, color: "var(--text-3)", minWidth: 60, textAlign: "right" }}>
                  {g.time}
                </span>
              </div>
              ))
            )}
          </div>
        </Surface>
        )}

        <Surface padded={0}>
          <PanelHeader
            title="Pipeline"
            sub="By stage"
            right={
              <Link href="/deals">
                <LgButton variant="ghost" size="sm" iconRight="arrow">
                  Open
                </LgButton>
              </Link>
            }
          />
          <div style={{ padding: "12px 22px 22px" }}>
            <PipelineFlow stageCounts={stageCounts} />
          </div>
        </Surface>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  unit,
  delta,
  spark,
  accent,
  sub,
}: {
  label: string;
  value: string;
  unit: string;
  delta: string;
  spark: number[];
  accent: "money" | "accent";
  sub: string;
}) {
  const c = accent === "money" ? "var(--money)" : "var(--accent)";
  return (
    <Surface padded={0} style={{ padding: 24, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontSize: 14, color: "var(--text-3)" }}>{label}</div>
      <div
        className="lg-display tnum"
        style={{ fontSize: 32, fontWeight: 400, lineHeight: "40px", color: "var(--text)" }}
      >
        {value}
        <span style={{ fontSize: 16, color: "var(--text-3)", fontWeight: 500, marginLeft: 4 }}>{unit}</span>
      </div>
      <div className="flex items-end justify-between" style={{ gap: 12 }}>
        <div>
          <div style={{ fontSize: 13, color: c, fontWeight: 500 }}>{delta}</div>
          <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 3 }}>{sub}</div>
        </div>
        {spark.length >= 2 && <Spark data={spark} color={c} w={120} h={32} />}
      </div>
    </Surface>
  );
}

function EmptyRow({ text }: { text: string }) {
  return (
    <div
      style={{
        padding: "22px 24px",
        fontSize: 14,
        color: "var(--text-3)",
        lineHeight: 1.5,
      }}
    >
      {text}
    </div>
  );
}

function PipelineFlow({ stageCounts }: { stageCounts: Record<string, number> }) {
  const counts = CRM_BOARD_STAGES.map((s) => stageCounts[s.id] || 0);
  const max = Math.max(...counts, 1);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {CRM_BOARD_STAGES.map((s, i) => (
        <Link
          key={s.id}
          href="/deals"
          className="row-hover grid items-center"
          style={{
            gridTemplateColumns: "120px 1fr 60px",
            gap: 16,
            padding: "10px 10px",
            borderRadius: "var(--radius)",
            textDecoration: "none",
            color: "inherit",
          }}
        >
          <span style={{ fontSize: 14, color: "var(--text-2)" }}>{s.label}</span>
          <div className="bar">
            <span
              style={{
                transform: `scaleX(${counts[i] / max || 0.04})`,
                animationDelay: `${i * 0.08}s`,
                background: s.id === "WON" ? "var(--money)" : "var(--accent)",
              }}
            />
          </div>
          <span
            className="lg-mono tnum"
            style={{
              fontSize: 14,
              fontWeight: 500,
              textAlign: "right",
              color: s.id === "WON" ? "var(--money)" : "var(--text)",
            }}
          >
            {counts[i]}
          </span>
        </Link>
      ))}
    </div>
  );
}
