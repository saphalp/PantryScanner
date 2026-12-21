// Types for the ingest-pantry contract, and the only place the browser calls our API.

export const ACTIONS = ["lookup", "add", "remove", "set"] as const;
export const CATEGORIES = ["produce", "protein", "dairy", "grains", "frozen", "pantry", "spices"] as const;
export const LOCATIONS = ["pantry", "fridge", "freezer"] as const;

export type Action = (typeof ACTIONS)[number];
export type SaveAction = Exclude<Action, "lookup">;
export type Category = (typeof CATEGORIES)[number];
export type Location = (typeof LOCATIONS)[number];

export interface PantryRequest {
  barcode: string;
  action: Action;
  /** Left out: add = whole package, remove = everything left. Required for `set`. */
  quantity_g?: number | undefined;
  location?: Location | undefined;
  category?: Category | undefined;
  name?: string | undefined;
  /** YYYY-MM-DD */
  expires_on?: string | undefined;
  note?: string | undefined;
}

export type SaveRequest = PantryRequest & { action: SaveAction };

export interface Nutrients {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sodium_mg: number;
}

export interface LookupReply {
  ok: true;
  found: boolean;
  known_ingredient: { name: string; category: Category | null; location: Location | null } | null;
  food: {
    name: string;
    source: "off" | "usda" | "manual";
    package_g: number | null;
    serving_g: number | null;
    category_guess: Category | null;
    nutrients_per_100g: Nutrients | null;
  } | null;
}

export interface SaveReply {
  ok: true;
  action: SaveAction;
  ingredient: string;
  /** Grams added for `add`; grams left for `remove` and `set`. */
  quantity_g: number;
  needs_review: boolean;
  lot_id?: string | number;
}

/** The request never got an answer: no signal, or it timed out. */
export class NetworkError extends Error {}
/** The session cookie is missing or has expired. */
export class SessionError extends Error {}
/** The server answered, and the answer was an error. */
export class ApiError extends Error {}

/** Set on our own 401s, so a 401 passed on from the function is not mistaken for a logout. */
export const SESSION_ERROR_CODE = "session";

async function post(path: string, body: unknown, timeoutMs: number): Promise<unknown> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    text = await response.text();
  } catch {
    throw new NetworkError("No connection");
  }

  let data: { ok?: unknown; error?: unknown; code?: unknown } | null = null;
  try {
    data = JSON.parse(text);
  } catch {
    // Handled below: a reply that is not JSON is an error.
  }
  if (response.status === 401 && data?.code === SESSION_ERROR_CODE) throw new SessionError("Locked");
  if (!response.ok || data?.ok !== true) {
    throw new ApiError(typeof data?.error === "string" ? data.error : `Server error (HTTP ${response.status})`);
  }
  return data;
}

export async function lookup(barcode: string): Promise<LookupReply> {
  return (await post("/api/pantry", { barcode, action: "lookup" }, 30_000)) as LookupReply;
}

export async function save(request: SaveRequest): Promise<SaveReply> {
  return (await post("/api/pantry", request, 30_000)) as SaveReply;
}

export async function login(passcode: string): Promise<void> {
  await post("/api/login", { passcode }, 15_000);
}

export async function logout(): Promise<void> {
  await post("/api/logout", {}, 15_000);
}
