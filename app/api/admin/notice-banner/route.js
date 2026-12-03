import { NextResponse } from "next/server";
import { createAdminCatalogClient, isAuthorizedAdminRequest } from "@/lib/adminCatalog";
import { validateAdminImageUrl } from "@/lib/adminImageUrl";
import { toNoticeBanner } from "@/lib/noticeBanner";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store, max-age=0" };
const columns = "image_url,mobile_image_url,is_active";

function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers });
}

function databaseError(error) {
  console.error("Notice banner operation failed", { code: error.code || "unknown", message: error.message });
  // 42P01 / PGRST205 = table missing: the migration has not been applied to this database yet.
  if (error.code === "42P01" || error.code === "PGRST205") {
    return reply({ error: "Banner table is missing. Run: npm run db:migrate -- 20261205_home_notice_banner.sql" }, 503);
  }
  return reply({ error: "Unable to load or save the banner. Please try again." }, 503);
}

export async function GET(request) {
  if (!isAuthorizedAdminRequest(request)) return reply({ error: "Administrator authentication is required." }, 401);
  try {
    const { data, error } = await createAdminCatalogClient().from("home_notice_banner").select(columns).maybeSingle();
    if (error) throw error;
    return reply({ banner: toNoticeBanner(data) });
  } catch (error) {
    return databaseError(error);
  }
}

// Body: any of { image_url, mobile_image_url, is_active }. An empty URL restores the default.
export async function PUT(request) {
  if (!isAuthorizedAdminRequest(request)) return reply({ error: "Administrator authentication is required." }, 401);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return reply({ error: "Request origin is not allowed." }, 403);

  const changes = {};
  try {
    const body = await request.json();
    for (const field of ["image_url", "mobile_image_url"]) {
      if (body?.[field] === undefined) continue;
      if (typeof body[field] !== "string") throw new Error("Image must be a URL.");
      changes[field] = validateAdminImageUrl(body[field], "Banner image");
    }
    if (body?.is_active !== undefined) {
      if (typeof body.is_active !== "boolean") throw new Error("Visibility must be true or false.");
      changes.is_active = body.is_active;
    }
    if (Object.keys(changes).length === 0) throw new Error("Nothing to update.");
  } catch (error) {
    return reply({ error: error instanceof SyntaxError ? "Invalid request." : error.message }, 400);
  }

  try {
    const { data, error } = await createAdminCatalogClient().from("home_notice_banner").upsert({ id: true, ...changes }).select(columns).single();
    if (error) throw error;
    return reply({ banner: toNoticeBanner(data) });
  } catch (error) {
    return databaseError(error);
  }
}
