"use client";

// One password, typed once per device. The session lasts a year (lib/auth.ts).

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Logo } from "@/components/Logo";
import { DotField } from "@/components/dashboard/DotField";
import { LgButton } from "@/components/ui/lg-button";

export default function LoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await signIn("credentials", { password, redirect: false });
      if (result?.ok && !result.error) {
        router.push("/dashboard");
        return;
      }
      setError(result?.error === "CredentialsSignin" ? "Wrong password" : "Couldn't sign in. Try again.");
    } catch {
      setError("Couldn't sign in. Try again.");
    }
    setLoading(false);
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center relative overflow-hidden"
      style={{ padding: 16 }}
    >
      <DotField
        style={{ position: "absolute", left: "50%", bottom: 0, width: "max(100%, 900px)", transform: "translateX(-50%)" }}
      />
      <form onSubmit={handleSubmit} className="flex flex-col relative" style={{ width: "100%", maxWidth: 288, gap: 8 }}>
        <div className="flex justify-center" style={{ marginBottom: 24 }}>
          <Logo size="md" />
        </div>
        <input
          type="password"
          aria-label="Password"
          aria-invalid={!!error}
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoFocus
          autoComplete="current-password"
          style={{
            width: "100%",
            height: 40,
            padding: "0 12px",
            background: "var(--bg)",
            border: `1px solid ${error ? "var(--danger)" : "var(--line-strong)"}`,
            borderRadius: "var(--radius)",
            color: "var(--text)",
            fontSize: 16, // below 16px an iPhone zooms the page on focus
            fontFamily: "inherit",
          }}
        />
        <LgButton type="submit" variant="primary" size="lg" disabled={loading} style={{ width: "100%" }}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enter"}
        </LgButton>
        <p role="alert" style={{ minHeight: 18, margin: 0, fontSize: 13, textAlign: "center", color: "var(--danger)" }}>
          {error}
        </p>
      </form>
    </div>
  );
}
