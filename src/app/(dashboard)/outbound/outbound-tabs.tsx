import Link from "next/link";
import { InstagramMark } from "./instagram-mark";
import { LinkedinMark } from "./linkedin-mark";

// The two pages of the Outbound tab (owner ruling, 2026-12-23): LinkedIn leads
// and Instagram partners. One tab in the sidebar, two pages inside it. Each
// page has its own finder and its own pipeline, and the two never share a row.
const PAGES = [
  { id: "linkedin", label: "LinkedIn", href: "/outbound", Mark: LinkedinMark },
  { id: "instagram", label: "Instagram", href: "/outbound/instagram", Mark: InstagramMark },
] as const;

export type OutboundPageId = (typeof PAGES)[number]["id"];

export function OutboundTabs({ current }: { current: OutboundPageId }) {
  return (
    <nav aria-label="Outbound pages" className="flex" style={{ gap: 8, marginBottom: 24 }}>
      {PAGES.map(({ id, label, href, Mark }) => (
        <Link
          key={id}
          href={href}
          aria-current={id === current ? "page" : undefined}
          className={`lg-btn ${id === current ? "lg-btn-primary" : "lg-btn-chip"}`}
          style={{ gap: 8 }}
        >
          <Mark size={16} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
