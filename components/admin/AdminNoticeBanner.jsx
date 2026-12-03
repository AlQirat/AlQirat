"use client";

import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import SmartImage from "@/components/SmartImage";
import { DEFAULT_NOTICE_IMAGE } from "@/lib/noticeBanner";
import { uploadImage } from "@/lib/uploadImage";

const slots = [
  { field: "image_url", title: "Desktop banner", hint: "Wide, 12:5 (e.g. 1600 × 666 px).", preview: "aspect-[12/5] w-full max-w-xl" },
  { field: "mobile_image_url", title: "Mobile banner (optional)", hint: "Tall, 3:4 (e.g. 1080 × 1440 px). Without it, phones show the desktop banner and small text is hard to read.", preview: "aspect-[3/4] w-40" },
];

async function request(options) {
  const response = await fetch("/api/admin/notice-banner", { cache: "no-store", ...options });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Unable to load or save the banner.");
  return result.banner;
}

export default function AdminNoticeBanner() {
  const [banner, setBanner] = useState(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    request().then(setBanner).catch((failure) => setError(failure.message));
  }, []);

  async function change(field, getValue, successMessage) {
    setBusy(field);
    setError("");
    setMessage("");
    try {
      const value = await getValue();
      setBanner(await request({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [field]: value }) }));
      setMessage(successMessage);
    } catch (failure) {
      setError(failure.message || "Unable to update the banner.");
    } finally {
      setBusy("");
    }
  }

  function replace(event, slot) {
    const input = event.target;
    const file = input.files[0];
    input.value = "";
    if (file) change(slot.field, () => uploadImage(file, "/al-qirat/notice-banner"), `${slot.title} updated.`);
  }

  return <section className="max-w-3xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
    <div className="border-b px-5 py-5 sm:px-7">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-dark">Storefront content</p>
      <h2 className="mt-1 text-2xl font-bold">Notice Banner</h2>
      <p className="mt-1 text-sm text-stone-500">The scam alert shown on the homepage above “Join the Al Qirat Family”. JPG, PNG or WebP, up to 10 MB. The whole image is shown without cropping.</p>
    </div>
    {error && <p role="alert" className="m-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-7">{error}</p>}
    {message && <p role="status" className="m-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 sm:mx-7">{message}</p>}
    {!banner ? (!error && <p className="p-8 text-sm text-stone-500">Loading...</p>) : <div className="space-y-6 p-5 sm:p-7">
      <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-cream p-4 text-sm font-semibold">
        <input type="checkbox" checked={banner.is_active} disabled={Boolean(busy)} onChange={(event) => { const visible = event.target.checked; change("is_active", async () => visible, visible ? "Banner is now visible." : "Banner is now hidden."); }} className="h-5 w-5 accent-forest" />
        Show banner on homepage
      </label>
      {slots.map((slot) => {
        const custom = banner[slot.field];
        const shown = custom || (slot.field === "image_url" ? DEFAULT_NOTICE_IMAGE : "");
        return <div key={slot.field} className="rounded-2xl border border-stone-200 p-4">
          <h3 className="text-sm font-semibold">{slot.title}</h3>
          <p className="mt-1 text-xs leading-6 text-stone-500">{slot.hint}</p>
          {shown && <SmartImage src={shown} alt={`Current ${slot.title.toLowerCase()}`} className={`mt-3 rounded-xl ${slot.preview}`} imgClassName="h-full w-full object-contain" />}
          <div className="mt-3 flex flex-wrap gap-2">
            <label className={`relative flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold focus-within:border-gold hover:border-gold hover:bg-cream ${busy ? "pointer-events-none opacity-50" : ""}`}>
              <Upload size={14} />{busy === slot.field ? "Saving..." : shown ? "Replace image" : "Upload image"}
              <input type="file" accept="image/*" aria-label={`Upload ${slot.title.toLowerCase()}`} onChange={(event) => replace(event, slot)} disabled={Boolean(busy)} className="sr-only" />
            </label>
            {custom && <button type="button" disabled={Boolean(busy)} onClick={() => change(slot.field, async () => "", `${slot.title} reset.`)} className="rounded-xl border px-3 py-2 text-xs font-semibold hover:border-gold disabled:opacity-50">{slot.field === "image_url" ? "Use default" : "Remove"}</button>}
          </div>
        </div>;
      })}
    </div>}
  </section>;
}
