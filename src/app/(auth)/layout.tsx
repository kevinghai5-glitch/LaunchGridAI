import { cookies } from "next/headers";
import { ThemeShell } from "@/components/dashboard/ThemeShell";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <ThemeShell initialTheme={parseTheme(cookies().get(THEME_COOKIE)?.value)}>{children}</ThemeShell>
  );
}
