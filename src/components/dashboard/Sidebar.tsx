"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  ChevronDown,
  Check,
  LogOut,
  Home,
  Target,
  Workflow,
  FileText,
  Library,
  Send,
  Handshake,
  PhoneCall,
  // Used only by the commented-out Dial Status row below — kept so restoring
  // that one line is genuinely one line.
  PhoneOff,
  CalendarDays,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/Logo";

/** public/brand/reclaimedhq.png, used as a mask. The calculator keeps its own
 *  inline copy (calculator/mark.ts) because its downloadable file has to carry it. */
const BRAND_MARK = "url(/brand/reclaimedhq.png) center / contain no-repeat";

type NavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  href: string;
  badgeKey?: "opportunities" | "pipeline";
};

// Two halves of the work (owner ruling, 2026-12-23): finding clients, then
// fulfilling for the ones who booked. Home sits above both.
const NAV_GROUPS: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Overview",
    items: [{ id: "dashboard", label: "Home", icon: Home, href: "/dashboard" }],
  },
  {
    heading: "Find Clients",
    items: [
      // Shown as "Cold Call" and "Prospects" since Dec 2026. The routes and the
      // code comments still use the old names, Opportunities and Library.
      { id: "businesses", label: "Cold Call", icon: Target, href: "/businesses", badgeKey: "opportunities" },
      { id: "call-queue", label: "Call Queue", icon: PhoneCall, href: "/call-queue" },
      // Dial Status is HIDDEN, not removed. Exporting the CSV marks a lead
      // "dialed" and soft-deletes it in the same request, and every query on that
      // screen filters deletedAt: null — so its "in retry, awaiting outcome" list
      // is now permanently empty by construction, not merely empty today.
      //
      // Outcomes are logged in GoHighLevel, which is where the dialling happens.
      // The route and the dial-status axis both stay: do_not_call is a real
      // status and the export's clear reads it to decide what it may not touch.
      // Only the way in is gone. Restore by uncommenting.
      // { id: "dial-status", label: "Dial Status", icon: PhoneOff, href: "/dial-status" },
      { id: "outbound", label: "Outbound", icon: Send, href: "/outbound" },
      // The weekend side business (micro1 referrals), not ReclaimedHQ work.
      { id: "broker", label: "Broker", icon: Handshake, href: "/broker" },
    ],
  },
  {
    heading: "Fulfillment",
    items: [
      { id: "library", label: "Prospects", icon: Library, href: "/library" },
      { id: "calendar", label: "Calendar", icon: CalendarDays, href: "/calendar" },
      { id: "crm", label: "CRM", icon: Workflow, href: "/crm", badgeKey: "pipeline" },
    ],
  },
];

interface SidebarProps {
  totalMRR: number;
  pipelineMRR: number;
  activeClients: number;
  opportunityCount: number;
  pipelineCount: number;
  userName: string;
  userPlan: string;
}

export function Sidebar({
  totalMRR,
  pipelineMRR,
  activeClients,
  opportunityCount,
  pipelineCount,
  userName,
  userPlan,
}: SidebarProps) {
  const badgeFor = (key?: NavItem["badgeKey"]): number | undefined => {
    if (key === "opportunities") return opportunityCount;
    if (key === "pipeline") return pipelineCount;
    return undefined;
  };
  const pathname = usePathname();
  const initials =
    userName
      .split(" ")
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase())
      .join("") || "U";
  const firstName = userName.split(" ")[0] || "Operator";

  const [wsOpen, setWsOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});
  const wsRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  // Restore persisted layout prefs.
  useEffect(() => {
    try {
      if (localStorage.getItem("lg-sidebar-collapsed") === "1") setCollapsed(true);
      const cg = localStorage.getItem("lg-sidebar-groups");
      if (cg) setClosedGroups(JSON.parse(cg));
    } catch {
      /* ignore */
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((v) => {
      const next = !v;
      try {
        localStorage.setItem("lg-sidebar-collapsed", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
    setWsOpen(false);
    setUserOpen(false);
  };

  const toggleGroup = (heading: string) => {
    setClosedGroups((prev) => {
      const next = { ...prev, [heading]: !prev[heading] };
      try {
        localStorage.setItem("lg-sidebar-groups", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Close menus on outside click or Escape.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (wsRef.current && !wsRef.current.contains(e.target as Node)) setWsOpen(false);
      if (userRef.current && !userRef.current.contains(e.target as Node)) setUserOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setWsOpen(false);
        setUserOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <aside
      className="flex flex-col flex-none sticky top-0"
      style={{
        width: collapsed ? 57 : 232,
        background: "var(--sidebar)",
        borderRight: "1px solid var(--line)",
        padding: "0 12px 12px",
        height: "100vh",
        transition: "width var(--t)",
      }}
    >
      {/* header: logo + collapse toggle */}
      <div
        className="flex items-center"
        style={{
          // The same 64px + hairline as the top bar, so the rule runs edge to edge.
          flex: "none",
          height: 64,
          justifyContent: collapsed ? "center" : "space-between",
          margin: "0 -12px 12px",
          padding: collapsed ? 0 : "0 12px 0 20px",
          borderBottom: "1px solid var(--line)",
        }}
      >
        {!collapsed && (
          <Link href="/" aria-label="ReclaimedHQ home" className="flex items-center" style={{ gap: 9, minWidth: 0 }}>
            {/* The ReclaimedHQ mark, the same one the calculator and
                reclaimedhq.net carry. Drawn as a mask, so it takes the ink of
                the theme: white in dark mode, black in light. */}
            <span aria-hidden style={{ flex: "none", width: 26, height: 19, background: "var(--text)", WebkitMask: BRAND_MARK, mask: BRAND_MARK }} />
            <Logo textOnly />
          </Link>
        )}
        <button
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="lg-icon-btn"
        >
          {collapsed ? (
            <PanelLeftOpen size={16} strokeWidth={1.75} />
          ) : (
            <PanelLeftClose size={16} strokeWidth={1.75} />
          )}
        </button>
      </div>

      {/* workspace switcher */}
      {!collapsed ? (
        <div ref={wsRef} className="relative" style={{ marginBottom: 14 }}>
          <button
            className="lg-menu-item"
            aria-haspopup="menu"
            aria-expanded={wsOpen}
            onClick={() => {
              setWsOpen((v) => !v);
              setUserOpen(false);
            }}
          >
            <div
              className="grid place-items-center"
              style={{
                width: 20,
                height: 20,
                marginLeft: -2,
                borderRadius: "var(--radius-sm)",
                background: "var(--surface-hi)",
                color: "var(--text-2)",
                fontSize: 11,
                fontWeight: 500,
              }}
            >
              {initials}
            </div>
            <div
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: 14,
                fontWeight: 500,
                color: "var(--text)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {firstName}&apos;s Workspace
            </div>
            <ChevronDown
              size={12}
              strokeWidth={1.75}
              style={{
                color: "var(--text-3)",
                transition: "transform var(--t)",
                transform: wsOpen ? "rotate(180deg)" : "rotate(0deg)",
              }}
            />
          </button>
          {wsOpen && (
            <Menu>
              <MenuLabel>Workspace</MenuLabel>
              <button
                className="lg-menu-item"
                onClick={() => setWsOpen(false)}
              >
                <div
                  className="grid place-items-center flex-none"
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: "var(--radius-sm)",
                    background: "var(--accent)",
                    color: "var(--accent-text)",
                    fontSize: 11,
                    fontWeight: 500,
                  }}
                >
                  {initials}
                </div>
                <span style={{ flex: 1, color: "var(--text)" }}>
                  {firstName}&apos;s Workspace
                </span>
                <Check size={14} strokeWidth={1.75} />
              </button>
            </Menu>
          )}
        </div>
      ) : (
        <div
          className="grid place-items-center"
          title={`${firstName}'s Workspace`}
          style={{
            width: 28,
            height: 28,
            margin: "0 auto 14px",
            borderRadius: "var(--radius)",
            background: "var(--surface-hi)",
            color: "var(--text-2)",
            fontSize: 12,
            fontWeight: 500,
          }}
        >
          {initials}
        </div>
      )}

      <nav className="flex flex-col flex-1" style={{ gap: collapsed ? 8 : 20 }}>
        {NAV_GROUPS.map((group) => {
          const groupClosed = !collapsed && closedGroups[group.heading];
          return (
            <div key={group.heading} className="flex flex-col" style={{ gap: 2 }}>
              {!collapsed && (
                <button
                  onClick={() => toggleGroup(group.heading)}
                  aria-expanded={!groupClosed}
                  className="flex items-center w-full"
                  style={{
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    fontSize: 13,
                    color: "var(--text-4)",
                    padding: "0 8px",
                    marginBottom: 6,
                  }}
                >
                  <span style={{ flex: 1, textAlign: "left" }}>{group.heading}</span>
                  <ChevronDown
                    size={11}
                    strokeWidth={2}
                    style={{
                      transition: "transform var(--t)",
                      transform: groupClosed ? "rotate(-90deg)" : "rotate(0deg)",
                    }}
                  />
                </button>
              )}
              {!groupClosed &&
                group.items.map((item) => {
                  const active =
                    pathname === item.href ||
                    (item.href !== "/dashboard" && pathname?.startsWith(item.href));
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      title={collapsed ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className="lg-nav-link"
                    >
                      <Icon size={16} strokeWidth={1.75} style={{ flex: "none" }} />
                      {!collapsed && <span style={{ flex: 1 }}>{item.label}</span>}
                    </Link>
                  );
                })}
            </div>
          );
        })}
      </nav>

      {/* Revenue snapshot */}
      {!collapsed ? (
        <div style={{ padding: "0 8px 16px" }}>
          <div className="lg-rule" style={{ margin: "0 -8px 16px" }} />
          <div
            style={{
              fontSize: 13,
              fontWeight: 500,
              color: "var(--text-4)",
              marginBottom: 8,
            }}
          >
            Revenue
          </div>
          <div className="flex items-baseline justify-between" style={{ marginBottom: 12 }}>
            <span
              className="lg-display tnum"
              style={{ fontSize: 20, lineHeight: "32px", fontWeight: 400, color: "var(--text)" }}
            >
              ${totalMRR.toLocaleString()}
              <span style={{ fontSize: 13, color: "var(--text-3)", fontWeight: 500, marginLeft: 3 }}>
                /mo
              </span>
            </span>
            <span style={{ fontSize: 13, color: "var(--text-4)" }}>MRR</span>
          </div>
          <div className="flex flex-col" style={{ gap: 7 }}>
            <StatLine label="Pipeline value" value={`$${pipelineMRR.toLocaleString()}`} />
            <StatLine label="Active clients" value={activeClients.toLocaleString()} accent="money" />
          </div>
        </div>
      ) : (
        <div style={{ borderTop: "1px solid var(--line)", margin: "0 auto", paddingTop: 14 }} />
      )}

      {/* profile row */}
      <div ref={userRef} className="relative" style={{ marginTop: 4 }}>
        <button
          className="lg-menu-item"
          aria-haspopup="menu"
          aria-expanded={userOpen}
          title={collapsed ? userName : undefined}
          onClick={() => {
            setUserOpen((v) => !v);
            setWsOpen(false);
          }}
          style={collapsed ? { padding: "6px 2px" } : undefined}
        >
          <div
            className="grid place-items-center flex-none"
            style={{
              width: 28,
              height: 28,
              borderRadius: "var(--radius)",
              background: "var(--surface-hi)",
              color: "var(--text)",
              fontSize: 12,
              fontWeight: 500,
            }}
          >
            {initials}
          </div>
          {!collapsed && (
            <>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 500,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    color: "var(--text)",
                  }}
                >
                  {userName}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-3)" }}>{userPlan}</div>
              </div>
              <Settings
                size={14}
                strokeWidth={1.75}
                style={{
                  flex: "none",
                  color: "var(--text-3)",
                  transition: "transform var(--t)",
                  transform: userOpen ? "rotate(60deg)" : "rotate(0deg)",
                }}
              />
            </>
          )}
        </button>
        {userOpen && (
          <Menu up>
            <div style={{ padding: "8px 10px 6px" }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: "var(--text)" }}>{userName}</div>
              <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 1 }}>
                {userPlan} plan
              </div>
            </div>
            <div style={{ height: 1, background: "var(--line)", margin: "4px 0" }} />
            <button
              className="lg-menu-item lg-menu-item-danger"
              onClick={() => signOut({ callbackUrl: "/" })}
            >
              <LogOut size={14} strokeWidth={1.75} style={{ flex: "none" }} />
              Sign out
            </button>
          </Menu>
        )}
      </div>
    </aside>
  );
}

function StatLine({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: "money";
}) {
  return (
    <div className="flex justify-between items-center" style={{ fontSize: 13 }}>
      <span style={{ color: "var(--text-3)" }}>{label}</span>
      <span
        className="lg-mono tnum"
        style={{ color: accent === "money" ? "var(--money)" : "var(--text-2)", fontWeight: 500 }}
      >
        {value}
      </span>
    </div>
  );
}

function MenuLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 13,
        fontWeight: 500,
        color: "var(--text-3)",
        padding: "6px 8px",
      }}
    >
      {children}
    </div>
  );
}

function Menu({ children, up }: { children: React.ReactNode; up?: boolean }) {
  return (
    <div
      role="menu"
      className="lg-menu"
      style={{
        position: "absolute",
        ...(up ? { bottom: "calc(100% + 6px)" } : { top: "calc(100% + 6px)" }),
        left: 0,
        right: 0,
        zIndex: 50,
        animation: "lg-menu-in 0.12s ease-out",
      }}
    >
      {children}
    </div>
  );
}
