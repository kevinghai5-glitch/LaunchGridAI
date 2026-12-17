"use client";

import Link from "next/link";
import { ExternalLink, Trash2 } from "lucide-react";
import { ASSET_PACKS_ENABLED } from "@/lib/constants";

// Shared card used by both /library and the Opportunities "Saved" tab so the two
// surfaces stay visually identical. Clicking opens the business's own page (the
// Studio, with its saved pack, while asset packs are switched on).
export interface SavedCardData {
  businessId: string;
  name: string;
  city: string | null;
  niche: string | null;
  hasPack: boolean;
  /** ISO date — pack-generated date when hasPack, else saved date. */
  date: string;
}

export function SavedBusinessCard({
  item,
  onDelete,
}: {
  item: SavedCardData;
  onDelete?: () => void;
}) {
  const niche = item.niche ?? "—";
  const showPack = ASSET_PACKS_ENABLED && item.hasPack;
  const when = new Date(item.date).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  return (
    <Link
      href={
        ASSET_PACKS_ENABLED
          ? `/studio?businessId=${item.businessId}${item.hasPack ? "&restore=pack" : ""}`
          : `/businesses/${item.businessId}`
      }
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: 18,
        background: "var(--surface)",
        borderRadius: "var(--radius)",
        textDecoration: "none",
        color: "inherit",
        transition: "border-color 160ms ease, transform 160ms ease",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = "var(--line-bright)";
        (e.currentTarget as HTMLElement).style.transform = "translateY(-1px)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = "var(--line)";
        (e.currentTarget as HTMLElement).style.transform = "none";
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div
          style={{
            fontSize: 14,
            fontWeight: 500,
            color: "var(--text)",
            lineHeight: 1.3,
          }}
        >
          {item.name}
        </div>
        {onDelete ? (
          <button
            className="lg-icon-btn"
            aria-label="Remove"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDelete();
            }}
            style={{ marginTop: -2, marginRight: -2 }}
          >
            <Trash2 size={13} strokeWidth={1.8} />
          </button>
        ) : (
          <ExternalLink size={13} strokeWidth={1.6} style={{ color: "var(--text-3)", flex: "none" }} />
        )}
      </div>
      <div style={{ fontSize: 13, color: "var(--text-3)", lineHeight: 1.4 }}>
        {item.city ? `${item.city} · ` : ""}
        <span style={{ textTransform: "capitalize" }}>{niche}</span>
      </div>
      <div
        style={{
          marginTop: "auto",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingTop: 10,
          borderTop: "1px solid var(--line)",
        }}
      >
        <span
          style={{
            fontSize: 12,
            color: showPack ? "var(--money)" : "var(--text-3)",
            fontWeight: 500,
          }}
        >
          {showPack ? "Asset pack" : "Saved"}
        </span>
        <span className="lg-mono tnum" style={{ fontSize: 12, color: "var(--text-2)" }}>
          {when}
        </span>
      </div>
    </Link>
  );
}
