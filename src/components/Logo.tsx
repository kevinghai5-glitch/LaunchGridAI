import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  iconOnly?: boolean;
  textOnly?: boolean;
  size?: "sm" | "md" | "lg";
}

export function Logo({ className, iconOnly = false, textOnly = false, size = "md" }: LogoProps) {
  const sizes = {
    sm: { icon: 24, fs: 14 },
    md: { icon: 26, fs: 16 },
    lg: { icon: 30, fs: 20 },
  };
  const { icon, fs } = sizes[size];

  return (
    <div className={cn("flex items-center", className)} style={{ gap: 10 }}>
      {!textOnly && (
        <div
          aria-label="ReclaimedHQ OS logo"
          className="relative grid place-items-center"
          // The ink of the theme, so the tile is white on black or black on white.
          // src/app/icon.svg is the same mark for the browser tab.
          style={{ width: icon, height: icon, borderRadius: "var(--radius)", background: "var(--accent)" }}
        >
          <svg
            width={icon * 0.54}
            height={icon * 0.54}
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--accent-text)"
            strokeWidth="2.4"
            strokeLinecap="square"
            strokeLinejoin="miter"
          >
            <path d="M3 12 L9 12 L9 4 L15 4 L15 20 L21 20 L21 12" />
          </svg>
        </div>
      )}
      {!iconOnly && (
        <span
          className="whitespace-nowrap"
          style={{
            fontWeight: 500,
            fontSize: fs,
            color: "var(--text)",
          }}
        >
          ReclaimedHQ
          <span style={{ color: "var(--text-3)", fontWeight: 500 }}>/OS</span>
        </span>
      )}
    </div>
  );
}
