import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { scentError, scentHeaders } from "@/lib/customPerfumeServer";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = createClient();
    let { data, error } = await supabase.from("custom_perfume_settings").select("enabled,homepage_enabled,homepage_image_url").eq("id", true).single();
    // 42703 = column missing: the homepage-image migration has not been applied yet, so keep the section working.
    if (error?.code === "42703") ({ data, error } = await supabase.from("custom_perfume_settings").select("enabled,homepage_enabled").eq("id", true).single());
    if (error) throw error;
    return NextResponse.json({ homepage_image_url: "", ...data }, { headers: scentHeaders });
  } catch (error) { return scentError(error); }
}
