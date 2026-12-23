"use client";

import { useEffect, useState } from "react";
import { Plus, Save, Trash2, Upload } from "lucide-react";
import SmartImage from "@/components/SmartImage";
import { uploadImage } from "@/lib/uploadImage";
import { notifyStorefrontUpdate } from "@/lib/storefrontSync";

const inputClass = "mt-2 h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm font-normal outline-none focus:border-gold focus:ring-4 focus:ring-gold/10";

function toForm(offer) {
  return {
    id: offer.id,
    size_label: offer.size_label || "",
    title: offer.title || "",
    subtitle: offer.subtitle || "",
    description: offer.description || "",
    hero_eyebrow: offer.hero_eyebrow || "",
    hero_button_label: offer.hero_button_label || "",
    banner_image_url: offer.banner_image_url || "",
    mobile_banner_image_url: offer.mobile_banner_image_url || "",
    combo_price: String(offer.combo_price ?? ""),
    bundle_quantity: String(offer.bundle_quantity ?? 3),
    max_sets: String(Math.max(1, Math.round(Number(offer.max_quantity || 0) / Math.max(1, Number(offer.bundle_quantity) || 1)))),
    is_active: Boolean(offer.is_active),
  };
}

async function request(options = {}, query = "") {
  const response = await fetch(`/api/admin/attar-combo${query}`, { cache: "no-store", ...options });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Unable to complete this request.");
  return result;
}

const jsonRequest = (method, body) => request({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// Active attars that have this combo's size option (the database links them to the combo automatically).
function eligibleAttars(attars, size) {
  const wanted = String(size || "").trim().toLowerCase();
  return attars.filter((attar) => attar.is_active && (!wanted || (Array.isArray(attar.variants) ? attar.variants : []).some((variant) => String(variant?.size || "").trim().toLowerCase() === wanted)));
}

function OfferCard({ offer, attars, onChange, onError, onMessage }) {
  const [form, setForm] = useState(() => toForm(offer));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState("");
  const update = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  const eligible = eligibleAttars(attars, form.size_label);
  const bundle = Number(form.bundle_quantity) || 0;
  const price = Number(form.combo_price) || 0;
  const name = form.size_label || "Attar";

  async function uploadBanner(event, field) {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    setUploading(field);
    onError("");
    try { update(field, await uploadImage(file, "/al-qirat/attar-combo")); }
    catch (failure) { onError(failure.message || "Unable to upload this image."); }
    finally { setUploading(""); input.value = ""; }
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    onError("");
    onMessage("");
    try {
      const result = await jsonRequest("PUT", { offer: { ...form, combo_price: Number(form.combo_price), bundle_quantity: Number(form.bundle_quantity), max_sets: Number(form.max_sets) } });
      onChange(result);
      notifyStorefrontUpdate("content");
      onMessage(`${name} combo saved.`);
    } catch (failure) {
      onError(failure.message);
      onChange(null); // The server may have saved part of it (for example kept it off): show the real state.
    } finally { setSaving(false); }
  }

  async function remove() {
    if (!window.confirm(`Delete the ${name} combo? Customers will no longer see it.`)) return;
    setSaving(true);
    onError("");
    onMessage("");
    try {
      onChange(await request({ method: "DELETE" }, `?id=${encodeURIComponent(offer.id)}`));
      notifyStorefrontUpdate("content");
      onMessage(`${name} combo removed.`);
    } catch (failure) { onError(failure.message); }
    finally { setSaving(false); }
  }

  return <form onSubmit={save} className="grid gap-4 rounded-2xl border border-stone-200 p-4 sm:grid-cols-2 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3 sm:col-span-2">
      <div className="min-w-0">
        <h3 className="text-lg font-bold">{form.size_label || "All sizes"} combo</h3>
        <p className="mt-0.5 text-xs text-stone-500">Customers see “Any {bundle || "?"} attars{form.size_label ? ` in ${form.size_label}` : ""} for ₹{price.toLocaleString("en-IN")}” · {eligible.length} attar{eligible.length === 1 ? "" : "s"} can be chosen · fewer than {bundle || "?"} sell at each attar's own price</p>
      </div>
      <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${offer.is_active ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-500"}`}>{offer.is_active ? "Live" : "Off"}</span>
    </div>
    <label className="text-sm font-semibold">Bottle size<input maxLength={30} value={form.size_label} onChange={(event) => update("size_label", event.target.value)} className={inputClass} placeholder="6ml" /></label>
    <label className="text-sm font-semibold">Combo price (₹)<input type="number" min="1" max="1000000" step="0.01" required value={form.combo_price} onChange={(event) => update("combo_price", event.target.value)} className={inputClass} /></label>
    <label className="text-sm font-semibold">Attars per combo<input type="number" min="2" max="12" step="1" required value={form.bundle_quantity} onChange={(event) => update("bundle_quantity", event.target.value)} className={inputClass} /></label>
    <label className="text-sm font-semibold">Max combo sets per order<input type="number" min="1" max="20" step="1" required value={form.max_sets} onChange={(event) => update("max_sets", event.target.value)} className={inputClass} /></label>
    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-stone-200 p-3 text-sm font-semibold sm:col-span-2"><input type="checkbox" checked={form.is_active} onChange={(event) => update("is_active", event.target.checked)} className="h-5 w-5 accent-gold" />Combo is live on the storefront</label>
    <label className="text-sm font-semibold sm:col-span-2">Page title<input required maxLength={160} value={form.title} onChange={(event) => update("title", event.target.value)} className={inputClass} placeholder="6ml: Any 3 Attars for ₹799" /></label>
    <label className="text-sm font-semibold sm:col-span-2">Subtitle<input maxLength={300} value={form.subtitle} onChange={(event) => update("subtitle", event.target.value)} className={inputClass} /></label>
    <label className="text-sm font-semibold sm:col-span-2">Small heading line (above the title)<input maxLength={160} value={form.hero_eyebrow} onChange={(event) => update("hero_eyebrow", event.target.value)} className={inputClass} placeholder={`Build Your Own Luxury Set · ${form.size_label ? `${form.size_label} · ` : ""}Any ${bundle || 3} For ₹${price || 799}`} /></label>
    <label className="text-sm font-semibold sm:col-span-2">Button text<input maxLength={60} value={form.hero_button_label} onChange={(event) => update("hero_button_label", event.target.value)} className={inputClass} placeholder="Start Building Your Set" /></label>
    <label className="text-sm font-semibold sm:col-span-2">Description (used when the subtitle is empty)<textarea maxLength={1000} rows={2} value={form.description} onChange={(event) => update("description", event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 p-3 text-sm font-normal outline-none focus:border-gold" /></label>
    {[["banner_image_url", "Desktop banner", "12:5 · 1920 × 800 px"], ["mobile_banner_image_url", "Mobile banner", "3:4 · 1080 × 1440 px (optional, uses the desktop banner if empty)"]].map(([field, label, hint]) => <div key={field} className="sm:col-span-2">
      <p className="text-sm font-semibold">{label}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <SmartImage src={form[field] || "/images/home/category-attars.jpg"} alt="" className="h-16 w-24 shrink-0 rounded-lg" imgClassName="h-full w-full object-cover" />
        <label htmlFor={`attar-${offer.id}-${field}`} className={`relative flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold hover:border-gold hover:bg-cream ${uploading ? "pointer-events-none opacity-50" : ""}`}><Upload size={15} />{uploading === field ? "Uploading..." : "Replace"}<input id={`attar-${offer.id}-${field}`} type="file" accept="image/*" onChange={(event) => uploadBanner(event, field)} disabled={Boolean(uploading)} className="sr-only" /></label>
        {form[field] && <button type="button" onClick={() => update(field, "")} className="whitespace-nowrap text-xs font-semibold text-stone-500 hover:text-red-600">Use default</button>}
      </div>
      <p className="mt-2 text-xs text-stone-500">{hint}</p>
    </div>)}
    <div className="flex flex-wrap gap-3 sm:col-span-2">
      <button disabled={saving || Boolean(uploading)} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"><Save size={16} />{saving ? "Saving..." : `Save ${name} combo`}</button>
      <button type="button" disabled={saving} onClick={remove} aria-label={`Delete ${name} combo`} className="flex items-center gap-2 rounded-xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 size={15} /> Delete</button>
    </div>
  </form>;
}

export default function AdminAttarCombo() {
  const [data, setData] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [newCombo, setNewCombo] = useState({ size_label: "", combo_price: "", bundle_quantity: "3" });
  const [busy, setBusy] = useState(false);

  useEffect(() => { request().then(setData).catch((failure) => setError(failure.message)); }, []);

  async function reload() {
    try { setData(await request()); } catch (failure) { setError(failure.message); }
  }

  async function addCombo(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await jsonRequest("POST", { offer: { ...newCombo, combo_price: Number(newCombo.combo_price), bundle_quantity: Number(newCombo.bundle_quantity) } });
      setData(result);
      setAdding(false);
      setNewCombo({ size_label: "", combo_price: "", bundle_quantity: "3" });
      setMessage("Combo added but switched off. Check its details below, then turn it on.");
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  if (!data) return error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p> : <p className="p-8 text-sm text-stone-500">Loading attar combos...</p>;

  return <section className="min-w-0 overflow-hidden rounded-2xl border bg-white shadow-sm">
    <div className="border-b px-5 py-5 sm:px-7">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-dark">Attars</p>
      <h2 className="mt-1 text-2xl font-bold">Attar Combos</h2>
      <p className="mt-1 text-sm text-stone-500">Customers can buy a single attar at its own price (set on the product), and get the combo price on every complete set. There is one combo per bottle size (for example <strong>6ml × 3</strong> and <strong>12ml × 3</strong>). Customers choose on <a href="/attars" target="_blank" rel="noreferrer" className="font-semibold text-gold-dark underline underline-offset-4">/attars</a>. An attar appears in a size's combo when it has that size option with a price and stock.</p>
    </div>
    <div className="space-y-5 p-5 sm:p-7">
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</p>}
      {data.offers.length === 0 && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">No attar combo yet. Add one below (if you expected one, the latest database migrations may not have been run).</p>}
      {data.offers.map((offer) => <OfferCard key={`${offer.id}-${offer.updated_at}`} offer={offer} attars={data.attars} onError={setError} onMessage={setMessage} onChange={(result) => (result ? setData(result) : reload())} />)}
      {adding ? <form onSubmit={addCombo} className="grid gap-4 rounded-2xl border border-dashed border-gold p-4 sm:grid-cols-3 sm:p-5">
        <label className="text-sm font-semibold">Bottle size<input required maxLength={30} value={newCombo.size_label} onChange={(event) => setNewCombo((current) => ({ ...current, size_label: event.target.value }))} className={inputClass} placeholder="12ml" /></label>
        <label className="text-sm font-semibold">Combo price (₹)<input required type="number" min="1" step="0.01" value={newCombo.combo_price} onChange={(event) => setNewCombo((current) => ({ ...current, combo_price: event.target.value }))} className={inputClass} placeholder="1299" /></label>
        <label className="text-sm font-semibold">Attars per combo<input required type="number" min="2" max="12" value={newCombo.bundle_quantity} onChange={(event) => setNewCombo((current) => ({ ...current, bundle_quantity: event.target.value }))} className={inputClass} /></label>
        <div className="flex gap-3 sm:col-span-3"><button disabled={busy} className="rounded-xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Adding..." : "Add combo"}</button><button type="button" onClick={() => setAdding(false)} className="rounded-xl border px-5 py-3 text-sm font-semibold">Cancel</button></div>
      </form> : <button type="button" onClick={() => setAdding(true)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-gold px-5 py-3 text-sm font-semibold text-gold-dark hover:bg-cream"><Plus size={16} /> Add combo for another size</button>}
    </div>
  </section>;
}
