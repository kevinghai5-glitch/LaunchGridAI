"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

// Shared Apple-Calendar-style date navigator: ‹  [label]  ›  · Today, with an
// optional Day/Week segmented control. Used by both the Call Queue and the
// Calendar so they read as one system.

export type CalScale = "day" | "week";

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

// Sunday-start week (matches Apple Calendar's default).
export function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  x.setDate(x.getDate() - x.getDay());
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function DateNav({
  date,
  onChange,
  scale,
  onScaleChange,
}: {
  date: Date;
  onChange: (d: Date) => void;
  /** When provided, renders the Day/Week segmented control. */
  scale?: CalScale;
  onScaleChange?: (s: CalScale) => void;
}) {
  const step = scale === "week" ? 7 : 1;
  const today = new Date();
  const atToday =
    scale === "week"
      ? isSameDay(startOfWeek(date), startOfWeek(today))
      : isSameDay(date, today);

  const label =
    scale === "week"
      ? weekLabel(date)
      : date.toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: isSameDay(startOfDay(date), startOfDay(today)) ? undefined : "numeric",
        });

  return (
    <div className="flex items-center" style={{ gap: 10 }}>
      <div
        className="flex items-center"
        style={{
          gap: 2,
          border: "1px solid var(--line)",
          borderRadius: "var(--radius)",
          padding: 1,
        }}
      >
        <NavBtn ariaLabel="Previous" onClick={() => onChange(addDays(date, -step))}>
          <ChevronLeft size={16} strokeWidth={1.75} />
        </NavBtn>
        <button
          onClick={() => onChange(new Date())}
          style={{
            height: 28,
            padding: "0 10px",
            fontSize: 13,
            fontWeight: 500,
            color: atToday ? "var(--text)" : "var(--text-2)",
            background: atToday ? "var(--surface-2)" : "transparent",
            border: "none",
            borderRadius: "var(--radius-sm)",
            cursor: "pointer",
            fontFamily: "inherit",
            transition: "background var(--t), color var(--t)",
          }}
        >
          Today
        </button>
        <NavBtn ariaLabel="Next" onClick={() => onChange(addDays(date, step))}>
          <ChevronRight size={16} strokeWidth={1.75} />
        </NavBtn>
      </div>

      <div
        className="lg-display"
        style={{ fontSize: 16, fontWeight: 500, color: "var(--text)" }}
      >
        {label}
      </div>

      {scale && onScaleChange && (
        <div
          className="flex items-center"
          style={{
            marginLeft: "auto",
            gap: 2,
            border: "1px solid var(--line)",
            borderRadius: "var(--radius)",
            padding: 1,
          }}
        >
          <ScaleBtn active={scale === "day"} onClick={() => onScaleChange("day")}>
            Day
          </ScaleBtn>
          <ScaleBtn active={scale === "week"} onClick={() => onScaleChange("week")}>
            Week
          </ScaleBtn>
        </div>
      )}
    </div>
  );
}

function weekLabel(date: Date): string {
  const start = startOfWeek(date);
  const end = addDays(start, 6);
  const sameMonth = start.getMonth() === end.getMonth();
  const startStr = start.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  // Day and year alone are not a format browsers have, so a week inside one
  // month is written out by hand.
  const endStr = sameMonth
    ? `${end.getDate()}, ${end.getFullYear()}`
    : end.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return `${startStr} – ${endStr}`;
}

function NavBtn({
  children,
  onClick,
  ariaLabel,
}: {
  children: React.ReactNode;
  onClick: () => void;
  ariaLabel: string;
}) {
  return (
    <button
      aria-label={ariaLabel}
      onClick={onClick}
      className="grid place-items-center"
      style={{
        width: 28,
        height: 28,
        borderRadius: "var(--radius-sm)",
        background: "transparent",
        border: "none",
        color: "var(--text-2)",
        cursor: "pointer",
        transition: "background var(--t), color var(--t)",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.background = "var(--surface-2)";
        (e.currentTarget as HTMLElement).style.color = "var(--text)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.background = "transparent";
        (e.currentTarget as HTMLElement).style.color = "var(--text-2)";
      }}
    >
      {children}
    </button>
  );
}

function ScaleBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        height: 28,
        padding: "0 10px",
        fontSize: 13,
        fontWeight: 500,
        color: active ? "var(--text)" : "var(--text-3)",
        background: active ? "var(--surface-2)" : "transparent",
        border: "none",
        borderRadius: "var(--radius-sm)",
        cursor: "pointer",
        fontFamily: "inherit",
        transition: "background var(--t), color var(--t)",
      }}
    >
      {children}
    </button>
  );
}
