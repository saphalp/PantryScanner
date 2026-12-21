import "server-only";

// In memory, so each server instance counts for itself and a restart forgets.
const FREE_ATTEMPTS = 5;
const MAX_WAIT_MS = 15 * 60_000;
const FORGET_MS = 60 * 60_000;
const MAX_CLIENTS = 1000;

const failures = new Map<string, { count: number; last: number }>();

function waitAfter(count: number): number {
  return count < FREE_ATTEMPTS ? 0 : Math.min(2 ** (count - FREE_ATTEMPTS) * 5_000, MAX_WAIT_MS);
}

/** Seconds this client must still wait before trying again, or 0. */
export function secondsToWait(client: string): number {
  const entry = failures.get(client);
  if (!entry) return 0;
  return Math.max(0, Math.ceil((entry.last + waitAfter(entry.count) - Date.now()) / 1000));
}

export function recordFailure(client: string): void {
  const now = Date.now();
  const entry = failures.get(client);
  const count = entry && now - entry.last < FORGET_MS ? entry.count + 1 : 1;
  // Re-inserting keeps the map ordered by age, so the first key is the oldest.
  failures.delete(client);
  failures.set(client, { count, last: now });
  if (failures.size > MAX_CLIENTS) {
    const oldest = failures.keys().next().value;
    if (oldest !== undefined) failures.delete(oldest);
  }
}

export function clearFailures(client: string): void {
  failures.delete(client);
}
