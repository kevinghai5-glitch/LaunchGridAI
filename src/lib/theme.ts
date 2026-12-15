export type Theme = "dark" | "light";

export const THEME_COOKIE = "lg-theme";

/** Dark is the default: anything that isn't exactly "light" is dark. */
export function parseTheme(value: string | undefined): Theme {
  return value === "light" ? "light" : "dark";
}
