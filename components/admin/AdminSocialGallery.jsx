"use client";

import { useEffect, useState } from "react";
import { Plus, Upload } from "lucide-react";
import SmartImage from "@/components/SmartImage";
import { DEFAULT_SOCIAL_TILES, MAX_SOCIAL_TILES } from "@/lib/socialTiles";
import { uploadImage } from "@/lib/uploadImage";

async function request(options) {
  const response = await fetch("/api/admin/social-gallery", { cache: "no-store", ...options });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Unable to load or save the gallery.");
  return result.tiles;
}

export default function AdminSocialGallery() {
  const [tiles, setTiles] = useState(null);
  const [busy, setBusy] = useState(0);
  const [notice, setNotice] = useState(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    request().then(setTiles).catch((failure) => setLoadError(failure.message));
  }, []);

  async function change(position, getChanges, successMessage) {
    setBusy(position);
    setNotice(null);
    try {
      const changes = await getChanges();
      setTiles(await request({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ position, ...changes }) }));
      setNotice({ position, text: successMessage });
    } catch (failure) {
      setNotice({ position, text: failure.message || "Unable to update this image.", failed: true });
    } finally {
      setBusy(0);
    }
  }

  function saveLink(event, tile, number) {
    event.preventDefault();
    const link_url = String(new FormData(event.currentTarget).get("link_url") || "").trim();
    change(tile.position, async () => ({ link_url }), link_url ? `Link for image ${number} saved.` : `Link for image ${number} removed.`);
  }

  function upload(event, position, successMessage) {
    const input = event.target;
    const file = input.files[0];
    input.value = "";
    if (file) change(position, async () => ({ image_url: await uploadImage(file, "/al-qirat/social-gallery") }), successMessage);
  }

  // New photos go after the last one; once the last slot is used, fill any gap left by a removal.
  function nextPosition() {
    const used = new Set((tiles || []).map((tile) => tile.position));
    const after = Math.max(DEFAULT_SOCIAL_TILES.length, ...used) + 1;
    if (after <= MAX_SOCIAL_TILES) return after;
    for (let position = DEFAULT_SOCIAL_TILES.length + 1; position <= MAX_SOCIAL_TILES; position += 1) {
      if (!used.has(position)) return position;
    }
    return 0;
  }
  const addAt = tiles ? nextPosition() : 0;

  // Results show on the card that was acted on, so they are visible without scrolling to the top.
  const noticeFor = (position) => notice?.position === position && <p role={notice.failed ? "alert" : "status"} className={`mt-2 rounded-xl px-3 py-2 text-xs font-semibold ${notice.failed ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{notice.text}</p>;
  const orphanNotice = notice && notice.position !== addAt && !tiles?.some((tile) => tile.position === notice.position);

  return <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
    <div className="border-b px-5 py-5 sm:px-7">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-dark">Storefront content</p>
      <h2 className="mt-1 text-2xl font-bold">Instagram Gallery</h2>
      <p className="mt-1 text-sm text-stone-500">Photos under “Join the Al Qirat Family” on the homepage. Phones show two per line. With more than six, larger screens get a swipeable row (up to {MAX_SOCIAL_TILES}). Use square images (e.g. 1080 × 1080 px), JPG, PNG or WebP, up to 10 MB. Other shapes are cropped from the centre.</p>
    </div>
    {loadError && <p role="alert" className="m-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-7">{loadError}</p>}
    {orphanNotice && <div className="px-5 sm:px-7">{noticeFor(notice.position)}</div>}
    {!tiles ? (!loadError && <p className="p-8 text-sm text-stone-500">Loading...</p>) : <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-7 xl:grid-cols-3">
      {tiles.map((tile, index) => {
        const number = index + 1;
        const added = tile.position > DEFAULT_SOCIAL_TILES.length;
        return <article key={tile.position} className="rounded-2xl border border-stone-200 p-3">
          <SmartImage src={tile.src} alt={tile.alt} className="aspect-square rounded-xl" imgClassName="h-full w-full object-cover" />
          <h3 className="mt-3 text-sm font-semibold">Image {number} <span className="font-normal text-stone-500">· {added ? "Added" : tile.custom ? "Custom" : "Default"}</span></h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <label className={`relative flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold focus-within:border-gold hover:border-gold hover:bg-cream ${busy ? "pointer-events-none opacity-50" : ""}`}>
              <Upload size={14} />{busy === tile.position ? "Saving..." : "Replace image"}
              <input type="file" accept="image/*" aria-label={`Replace image ${number}`} onChange={(event) => upload(event, tile.position, `Image ${number} updated.`)} disabled={Boolean(busy)} className="sr-only" />
            </label>
            {(added || tile.custom) && <button type="button" disabled={Boolean(busy)} onClick={() => change(tile.position, async () => ({ image_url: "", ...(tile.link && { link_url: "" }) }), added ? `Image ${number} removed.` : `Image ${number} restored to default.`)} className={`rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-50 ${added ? "border-red-200 text-red-600 hover:bg-red-50" : "hover:border-gold"}`}>{added ? "Remove" : "Use default"}</button>}
          </div>
          <form key={`${tile.src}|${tile.link}`} onSubmit={(event) => saveLink(event, tile, number)} className="mt-3">
            <label htmlFor={`link-${tile.position}`} className="text-xs font-semibold">Instagram post link <span className="font-normal text-stone-500">(empty = profile)</span></label>
            <div className="mt-1 flex gap-2">
              <input id={`link-${tile.position}`} name="link_url" type="url" maxLength={500} defaultValue={tile.link} disabled={Boolean(busy)} placeholder="https://www.instagram.com/p/..." className="h-9 min-w-0 flex-1 rounded-xl border border-stone-200 px-3 text-xs outline-none focus:border-gold" />
              <button type="submit" disabled={Boolean(busy)} className="rounded-xl bg-ink px-3 text-xs font-semibold text-white disabled:opacity-50">Save</button>
            </div>
          </form>
          {noticeFor(tile.position)}
        </article>;
      })}
      {addAt > 0 && <div className="flex flex-col"><label className={`relative flex min-h-48 flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-3 text-sm font-semibold focus-within:border-gold hover:border-gold hover:bg-cream ${busy ? "pointer-events-none opacity-50" : ""}`}>
        <Plus size={22} />{busy === addAt ? "Saving..." : "Add image"}
        <input type="file" accept="image/*" aria-label="Add image" onChange={(event) => upload(event, addAt, "Image added.")} disabled={Boolean(busy)} className="sr-only" />
      </label>{noticeFor(addAt)}</div>}
    </div>}
  </section>;
}
