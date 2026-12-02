import { NextResponse } from "next/server";
import { createAdminCatalogClient, isAuthorizedAdminRequest } from "@/lib/adminCatalog";
import { requireSameOrigin, scentError, scentHeaders } from "@/lib/customPerfumeServer";
import { ScentValidationError } from "@/lib/customPerfume.mjs";

export const dynamic = "force-dynamic";

// Only ImageKit uploads (made through the signed admin flow) or bundled /images/ files are accepted.
function validateHomepageImage(value) {
  if (typeof value !== "string") throw new ScentValidationError("Homepage image must be a URL.");
  const url = value.trim();
  if (url === "") return "";
  if (url.length > 2000) throw new ScentValidationError("Homepage image URL is too long.");
  if (url.startsWith("/images/") && !url.includes("..") && !url.includes("//")) return url;
  let parsed;
  try { parsed = new URL(url); } catch { throw new ScentValidationError("Homepage image must be a valid URL."); }
  if (parsed.protocol !== "https:" || parsed.hostname !== "ik.imagekit.io") throw new ScentValidationError("Homepage image must be uploaded through the dashboard.");
  return parsed.toString();
}

export async function PUT(request) {
  if (!isAuthorizedAdminRequest(request)) return NextResponse.json({ error: "Administrator authentication is required." }, { status: 401 });
  try {
    requireSameOrigin(request);
    const body = await request.json();
    if (typeof body.enabled !== "boolean" || typeof body.homepage_enabled !== "boolean") throw new ScentValidationError("Both settings must be true or false.");
    const update = { enabled: body.enabled, homepage_enabled: body.homepage_enabled };
    if (body.homepage_image_url !== undefined) update.homepage_image_url = validateHomepageImage(body.homepage_image_url);
    const columns = "enabled,homepage_enabled" + (update.homepage_image_url !== undefined ? ",homepage_image_url" : "");
    const { data, error } = await createAdminCatalogClient().from("custom_perfume_settings").update(update).eq("id", true).select(columns).single();
    if (error) throw error;
    return NextResponse.json(data, { headers: scentHeaders });
  } catch (error) { return scentError(error); }
}
