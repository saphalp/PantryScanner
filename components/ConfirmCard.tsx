"use client";

import { useState, type FormEvent } from "react";
import { CATEGORIES, LOCATIONS, type LookupReply, type Nutrients, type SaveAction, type SaveRequest } from "@/lib/api";

interface ConfirmCardProps {
  barcode: string;
  action: SaveAction;
  /** null when the lookup itself failed. */
  product: LookupReply | null;
  notice: string | null;
  /** Rejects with the reason when the save is refused. */
  onSave: (request: SaveRequest, label: string) => Promise<void>;
  onCancel: () => void;
}

const GRAMS_HINT: Record<SaveAction, string> = { add: "Whole package", remove: "All of it", set: "Grams left" };

/** The value if it is one we know, else "" (shown as Auto). */
function known<T extends string>(options: readonly T[], value: string | null | undefined): T | "" {
  return options.find((option) => option === value) ?? "";
}

function macros(n: Nutrients): string {
  const show = (value: number | null) => (value == null ? "–" : String(Math.round(value * 10) / 10));
  return `${show(n.kcal)} kcal · P ${show(n.protein_g)} · C ${show(n.carbs_g)} · F ${show(n.fat_g)}`;
}

function localDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function inDays(days: number): string {
  const now = new Date();
  return localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
}

function inOneMonth(): string {
  const now = new Date();
  // Day 0 of the month after next is the last day of next month: 31 Jan gives 28 Feb, not 3 Mar.
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
  return localDate(new Date(now.getFullYear(), now.getMonth() + 1, Math.min(now.getDate(), lastDay)));
}

const EXPIRY_SHORTCUTS = [
  { label: "+3 days", date: () => inDays(3) },
  { label: "+1 week", date: () => inDays(7) },
  { label: "+1 month", date: inOneMonth },
];

export function ConfirmCard({ barcode, action, product, notice, onSave, onCancel }: ConfirmCardProps) {
  const ingredient = product?.known_ingredient;
  const food = product?.food;
  const nutrients = food?.nutrients_per_100g;

  const [name, setName] = useState(ingredient?.name ?? food?.name ?? "");
  // null until edited, so the prefill follows the Add / Use up / Set left toggle.
  const [typedGrams, setTypedGrams] = useState<string | null>(null);
  const [location, setLocation] = useState(known(LOCATIONS, ingredient?.location));
  const [category, setCategory] = useState(known(CATEGORIES, ingredient?.category ?? food?.category_guess));
  const [expires, setExpires] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const grams = typedGrams ?? (action === "add" && food?.package_g ? String(food.package_g) : "");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const text = grams.trim().replace(",", ".");
    const amount = text === "" ? undefined : Number(text);
    if (action === "set" && amount === undefined) return setError("Enter how many grams are left.");
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0 || (amount === 0 && action !== "set"))) {
      return setError("Enter the grams as a number above 0.");
    }

    const request: SaveRequest = { barcode, action };
    if (amount !== undefined) request.quantity_g = amount;
    if (location) request.location = location;
    if (category) request.category = category;
    if (name.trim()) request.name = name.trim();
    if (expires) request.expires_on = expires;

    setError(null);
    setSaving(true);
    try {
      await onSave(request, name.trim() || barcode);
    } catch (cause) {
      setError(`Not saved: ${cause instanceof Error ? cause.message : "unknown error"}`);
      setSaving(false);
    }
  }

  return (
    <form className="card" onSubmit={handleSubmit} aria-label="Confirm item">
      {notice && <p className="warning">{notice}</p>}
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoComplete="off" />
      </label>
      <p className="code">{barcode}</p>
      {nutrients ? (
        <p className="macros">
          {macros(nutrients)} <span>per 100 g</span>
        </p>
      ) : (
        product && <p className="warning">No nutrition found, so this item will have no macros.</p>
      )}

      <label>
        {action === "set" ? "Grams left" : "Grams"}
        <input
          value={grams}
          onChange={(e) => setTypedGrams(e.target.value)}
          inputMode="decimal"
          placeholder={GRAMS_HINT[action]}
          autoComplete="off"
        />
      </label>

      <div className="row">
        <label>
          Location
          <select value={location} onChange={(e) => setLocation(known(LOCATIONS, e.target.value))}>
            <option value="">auto</option>
            {LOCATIONS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(known(CATEGORIES, e.target.value))}>
            <option value="">auto</option>
            {CATEGORIES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      </div>

      <label>
        Expires
        <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </label>
      <div className="row">
        {EXPIRY_SHORTCUTS.map(({ label, date }) => (
          <button key={label} type="button" className="secondary" onClick={() => setExpires(date())}>
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row actions">
        <button type="button" className="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
