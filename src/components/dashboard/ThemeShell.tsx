"use client";

// THE SHELL THAT CARRIES THE OPERATOR THEME.
//
// `lg-app` is the fence (see globals.css): everything that paints the dashboard
// hangs off it, and only the (dashboard) and (auth) layouts render it. The pages
// a prospect opens never do, so neither theme can reach them.
//
// The choice is kept in a cookie rather than localStorage so the SERVER knows it
// and the first paint is already in the right theme.

import { createContext, useCallback, useContext, useState } from "react";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const ThemeContext = createContext<{ theme: Theme; toggle: () => void } | null>(null);

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme needs <ThemeShell>");
  return ctx;
}

export function ThemeShell({
  initialTheme,
  className = "",
  children,
}: {
  initialTheme: Theme;
  className?: string;
  children: React.ReactNode;
}) {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  const toggle = useCallback(() => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    setTheme(next);
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, toggle }}>
      <div className={`lg-app ${className}`} data-theme={theme} style={{ minHeight: "100vh" }}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
}
