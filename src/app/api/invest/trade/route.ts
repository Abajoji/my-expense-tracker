import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getFund } from "@/lib/fund-prices";
import { isStale, tradeUnits } from "@/lib/practice";

export const maxDuration = 30;

const body = z.object({
  kind: z.enum(["invest", "withdraw"]),
  code: z.number().int().positive().max(999999999),
  amount: z.number().positive().max(1e9).multipleOf(0.01),
  all: z.boolean().optional(),
});

/** Records one PRACTICE trade at the latest published price. The price is looked up here, never taken from the browser. */
export async function POST(request: NextRequest) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter an amount above 0 with up to 2 decimals." }, { status: 400 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });

  const { kind, code, amount, all } = parsed.data;
  const fund = await getFund(code);
  if (!fund) return NextResponse.json({ error: "Today's price couldn't be loaded, so nothing was changed. Try again later." }, { status: 502 });
  if (isStale(fund.navDate, new Date())) return NextResponse.json({ error: "This fund's price is more than a week old, so nothing was changed." }, { status: 409 });

  let held = 0;
  if (kind === "withdraw") {
    const { data, error } = await supabase.from("practice_trades").select("kind,units").eq("user_id", user.id).eq("scheme_code", code);
    if (error) return NextResponse.json({ error: "Could not load your practice money." }, { status: 500 });
    held = Math.round(data.reduce((s, t) => s + (t.kind === "invest" ? 1 : -1) * Number(t.units), 0) * 1e6) / 1e6;
  }
  const t = tradeUnits(kind, amount, fund.nav, held, all ?? false);
  if ("error" in t) return NextResponse.json({ error: t.error }, { status: 400 });

  const { error } = await supabase.from("practice_trades").insert({
    user_id: user.id, kind, scheme_code: code, scheme_name: fund.name, amount: t.amount, units: t.units, nav: fund.nav, nav_date: fund.navDate,
  });
  if (error) return NextResponse.json({ error: error.code === "P0001" ? error.message : "Could not save that. Nothing was changed." }, { status: error.code === "P0001" ? 409 : 500 });
  return NextResponse.json({ ok: true, amount: t.amount });
}
