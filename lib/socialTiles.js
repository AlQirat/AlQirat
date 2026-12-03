// Homepage "Join the Al Qirat Family" gallery (Admin > Instagram Gallery). Slots 1-6 always show,
// using these bundled photos until replaced. The admin can add more, up to MAX_SOCIAL_TILES;
// with more than six, the gallery becomes a swipeable row (except on phones, which show a grid).
export const MAX_SOCIAL_TILES = 24;

export const DEFAULT_SOCIAL_TILES = [
  { position: 1, src: "/images/home/social-qirat-wave.jpg", alt: "Qirat Wave extrait de parfum" },
  { position: 2, src: "/images/home/social-musk-al-tahra.jpg", alt: "Musk Al Tahra attar" },
  { position: 3, src: "/images/home/social-signature-qahwa.jpg", alt: "Signature Qahwa extrait de parfum" },
  { position: 4, src: "/images/home/social-packaging-box.jpg", alt: "Al Qirat gift packaging with Qirat Wave" },
  { position: 5, src: "/images/home/social-8pm-nightout.jpg", alt: "8 PM Nightout extrait de parfum" },
  { position: 6, src: "/images/home/social-roses-and-oud.jpg", alt: "Roses and Oud extrait de parfum" },
];

const uploadedTile = (row) => ({ position: row.position, src: row.image_url, alt: `Al Qirat Perfumes gallery photo ${row.position}`, link: row.link_url || "", custom: true });

// rows: saved records from social_gallery_tiles ({ position, image_url, link_url }).
export function mergeSocialTiles(rows = []) {
  const saved = new Map(rows.map((row) => [row.position, row]));
  const fixed = DEFAULT_SOCIAL_TILES.map((tile) => {
    const row = saved.get(tile.position);
    return row?.image_url ? uploadedTile(row) : { ...tile, link: row?.link_url || "", custom: false };
  });
  const added = rows
    .filter((row) => row.position > DEFAULT_SOCIAL_TILES.length && row.image_url)
    .sort((a, b) => a.position - b.position)
    .map(uploadedTile);
  return [...fixed, ...added];
}

// A tile may only link to an Instagram page. Returns "" for an empty value (the tile then opens
// the brand profile) and throws an Error with a user-facing message otherwise.
export function validateInstagramLink(value) {
  if (typeof value !== "string") throw new Error("Post link must be a URL.");
  const link = value.trim();
  if (link === "") return "";
  const message = "Not saved: only Instagram links work, for example https://www.instagram.com/p/…";
  let parsed;
  try { parsed = new URL(link); } catch { throw new Error(message); }
  if (parsed.protocol !== "https:" || !["instagram.com", "www.instagram.com"].includes(parsed.hostname) || parsed.username || parsed.password || parsed.port) throw new Error(message);
  if (parsed.toString().length > 500) throw new Error("Post link is too long.");
  return parsed.toString();
}
