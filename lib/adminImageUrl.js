// Image URLs saved from the admin dashboard: only files uploaded through the signed ImageKit flow, or bundled /images/ files.
// Returns "" for an empty value and throws an Error with a user-facing message otherwise.
export function validateAdminImageUrl(value, label = "Image") {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new Error(`${label} must be a URL.`);
  const url = value.trim();
  if (url === "") return "";
  if (url.length > 2000) throw new Error(`${label} URL is too long.`);
  if (url.startsWith("/images/") && !url.includes("..") && !url.includes("//") && !url.includes("\\")) return url;
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error(`${label} must be a valid URL.`); }
  if (parsed.protocol !== "https:" || parsed.hostname !== "ik.imagekit.io") throw new Error(`${label} must be uploaded through the dashboard.`);
  return parsed.toString();
}
