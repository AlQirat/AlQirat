import { NextResponse } from "next/server";
import { createAdminCatalogClient, isAuthorizedAdminRequest } from "@/lib/adminCatalog";
import { requireSameOrigin, scentError, scentHeaders } from "@/lib/customPerfumeServer";
import { ScentValidationError } from "@/lib/customPerfume.mjs";
import { validateAdminImageUrl } from "@/lib/adminImageUrl";

export const dynamic = "force-dynamic";

function validateHomepageImage(value) {
  try { return validateAdminImageUrl(value, "Homepage image"); }
  catch (error) { throw new ScentValidationError(error.message); }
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
