import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getFund } from "@/lib/fund-prices";

export const maxDuration = 30;

/** Latest published prices for up to 20 funds. A fund whose price can't be loaded is left out. */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const codes = [...new Set((request.nextUrl.searchParams.get("codes") ?? "").split(",").filter((c) => /^\d{1,9}$/.test(c)).map(Number))].slice(0, 20);
  const funds = (await Promise.all(codes.map(getFund))).filter((f) => f !== null);
  return NextResponse.json({ funds }, { headers: { "Cache-Control": "no-store" } });
}
