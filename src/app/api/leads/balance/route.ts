/** GET → { balance } — the Outscraper account balance in USD, read live (free).
 *  Shown once at the top of the Lead generator card; the start route reads it
 *  again itself, so a stale number on screen can never start a run. */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fetchBalance, outscraperConfigured } from "@/lib/outscraper";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!outscraperConfigured()) return NextResponse.json({ error: "OUTSCRAPER_API_KEY not configured" }, { status: 503 });
  try {
    return NextResponse.json({ balance: await fetchBalance() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not read the balance" }, { status: 502 });
  }
}
