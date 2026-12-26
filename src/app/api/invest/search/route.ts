import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { searchFunds } from "@/lib/fund-prices";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 3) return NextResponse.json({ error: "Type at least 3 letters." }, { status: 400 });
  const results = await searchFunds(q);
  if (!results) return NextResponse.json({ error: "Fund search isn't available right now. Try again later." }, { status: 502 });
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
