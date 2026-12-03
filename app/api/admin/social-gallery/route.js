import { NextResponse } from "next/server";
import { createAdminCatalogClient, isAuthorizedAdminRequest } from "@/lib/adminCatalog";
import { validateAdminImageUrl } from "@/lib/adminImageUrl";
import { DEFAULT_SOCIAL_TILES, MAX_SOCIAL_TILES, mergeSocialTiles, validateInstagramLink } from "@/lib/socialTiles";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store, max-age=0" };

function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers });
}

function databaseError(error) {
  console.error("Social gallery operation failed", { code: error.code || "unknown", message: error.message });
  // 42P01 / PGRST205 = table missing: the migration has not been applied to this database yet.
  if (error.code === "42P01" || error.code === "PGRST205") {
    return reply({ error: "Gallery table is missing. Run: npm run db:migrate -- 20261205_social_gallery_tiles.sql 20261206_social_gallery_more_tiles.sql" }, 503);
  }
  // 23514 / 42703 / PGRST204 = the database still has the older six-photo table without post links.
  if (["23514", "42703", "PGRST204"].includes(error.code)) {
    return reply({ error: "The database needs an update. Run: npm run db:migrate -- 20261206_social_gallery_more_tiles.sql" }, 503);
  }
  return reply({ error: "Unable to load or save the gallery. Please try again." }, 503);
}

async function readTiles(supabase) {
  // "*" so the gallery still loads before the post-link column exists.
  const { data, error } = await supabase.from("social_gallery_tiles").select("*");
  if (error) throw error;
  return mergeSocialTiles(data);
}

export async function GET(request) {
  if (!isAuthorizedAdminRequest(request)) return reply({ error: "Administrator authentication is required." }, 401);
  try {
    return reply({ tiles: await readTiles(createAdminCatalogClient()) });
  } catch (error) {
    return databaseError(error);
  }
}

// Body: { position: 1-24, image_url?, link_url? }. An empty image_url restores the default photo
// (slots 1-6) or removes the photo (slots 7 and up). An empty link_url opens the brand profile.
export async function PUT(request) {
  if (!isAuthorizedAdminRequest(request)) return reply({ error: "Administrator authentication is required." }, 401);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return reply({ error: "Request origin is not allowed." }, 403);

  let position;
  const changes = {};
  try {
    const body = await request.json();
    position = body?.position;
    if (!Number.isInteger(position) || position < 1 || position > MAX_SOCIAL_TILES) throw new Error("Unknown gallery slot.");
    if (body.image_url !== undefined) {
      if (typeof body.image_url !== "string") throw new Error("Image must be a URL.");
      changes.image_url = validateAdminImageUrl(body.image_url, "Gallery image");
    }
    if (body.link_url !== undefined) changes.link_url = validateInstagramLink(body.link_url);
    if (Object.keys(changes).length === 0) throw new Error("Nothing to update.");
  } catch (error) {
    return reply({ error: error instanceof SyntaxError ? "Invalid request." : error.message }, 400);
  }

  try {
    const supabase = createAdminCatalogClient();
    const { data: current, error: readError } = await supabase.from("social_gallery_tiles").select("*").eq("position", position).maybeSingle();
    if (readError) throw readError;

    const imageUrl = changes.image_url ?? current?.image_url ?? "";
    const linkUrl = changes.link_url ?? current?.link_url ?? "";
    const isAddedSlot = position > DEFAULT_SOCIAL_TILES.length;
    // Nothing left to store: an added photo without an image, or a default slot with no overrides.
    const remove = !imageUrl && (isAddedSlot || !linkUrl);

    const table = supabase.from("social_gallery_tiles");
    const { error } = remove
      ? await table.delete().eq("position", position)
      : await table.upsert({ position, ...changes, image_url: imageUrl });
    if (error) throw error;
    return reply({ tiles: await readTiles(supabase) });
  } catch (error) {
    return databaseError(error);
  }
}
