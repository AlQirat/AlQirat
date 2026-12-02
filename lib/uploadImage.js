const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const AUTH_TIMEOUT_MS = 20 * 1000;
const UPLOAD_TIMEOUT_MS = 2 * 60 * 1000;

// fetch that fails with a readable error instead of hanging forever on a stalled connection.
async function fetchWithTimeout(url, options, timeoutMs, timeoutMessage) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error?.name === "AbortError") throw new Error(timeoutMessage);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// Browser-side upload straight to ImageKit using server-signed parameters from /api/admin/imagekit-auth.
export async function uploadImage(file, folder = "/al-qirat/products") {
  if (!file.type.startsWith("image/")) throw new Error("Only image files can be uploaded.");
  if (file.size > MAX_IMAGE_BYTES) throw new Error("Images must be 10 MB or smaller.");

  const authResponse = await fetchWithTimeout("/api/admin/imagekit-auth", { cache: "no-store" }, AUTH_TIMEOUT_MS, "Upload authorisation timed out. Please try again.");
  const auth = await authResponse.json().catch(() => ({}));
  if (!authResponse.ok) throw new Error(auth.error || "Unable to authorise the image upload.");

  const extension = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "jpg";
  const baseName = file.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "upload";

  const body = new FormData();
  body.append("file", file);
  body.append("fileName", `${baseName}.${extension}`);
  body.append("folder", folder);
  body.append("useUniqueFileName", "true");
  body.append("tags", "al-qirat,admin-upload");
  body.append("publicKey", auth.publicKey);
  body.append("signature", auth.signature);
  body.append("expire", String(auth.expire));
  body.append("token", auth.token);

  const response = await fetchWithTimeout("https://upload.imagekit.io/api/v1/files/upload", { method: "POST", body }, UPLOAD_TIMEOUT_MS, "The upload took too long. Check your connection or use a smaller image, then try again.");
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.url) throw new Error(result.message || "Image upload failed.");
  return result.url;
}
