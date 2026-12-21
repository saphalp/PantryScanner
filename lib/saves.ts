import { ApiError, NetworkError, SessionError, save, type SaveAction, type SaveRequest } from "./api";
import { createStoredList } from "./stored-list";

export interface QueuedSave {
  id: string;
  request: SaveRequest;
  label: string;
  /** Set when the server refused it. It then waits for a manual retry or discard. */
  error?: string;
}

export interface LogEntry {
  id: string;
  barcode: string;
  action: SaveAction;
  item: string;
  /** Grams added for `add`; grams left for `remove` and `set`. */
  grams: number;
  needsReview: boolean;
}

export type SaveOutcome = { id: string; queued: true } | { id: string; queued: false; entry: LogEntry };

export const queue = createStoredList<QueuedSave>("pantry_queue", "localStorage");
export const sessionLog = createStoredList<LogEntry>("pantry_log", "sessionStorage");

/** One save at a time, across tabs too: order matters, and nothing may be sent twice. */
function locked<T>(task: () => Promise<T>): Promise<T> {
  return navigator.locks.request("pantry-saves", task) as Promise<T>;
}

const without = (id: string) => (items: readonly QueuedSave[]) => items.filter((item) => item.id !== id);
const isWaiting = (item: QueuedSave) => !item.error;

async function send({ id, request }: QueuedSave): Promise<LogEntry> {
  const reply = await save(request);
  const entry: LogEntry = {
    id,
    barcode: request.barcode,
    action: request.action,
    item: reply.ingredient,
    grams: reply.quantity_g,
    needsReview: reply.needs_review,
  };
  sessionLog.update((entries) => [entry, ...entries]);
  return entry;
}

/** Sends waiting saves, oldest first. Stops at the first one that gets no answer. */
async function flushLocked(): Promise<void> {
  for (const item of queue.get().filter(isWaiting)) {
    try {
      await send(item);
      queue.update(without(item.id));
    } catch (error) {
      if (error instanceof NetworkError) return;
      if (!(error instanceof ApiError)) throw error;
      queue.update((items) => items.map((i) => (i.id === item.id ? { ...i, error: error.message } : i)));
    }
  }
}

async function submitLocked(request: SaveRequest, label: string): Promise<SaveOutcome> {
  const item: QueuedSave = { id: crypto.randomUUID(), request, label };
  const enqueue = () => queue.update((items) => [...items, item]);
  try {
    await flushLocked();
    if (!queue.get().some(isWaiting)) return { id: item.id, queued: false, entry: await send(item) };
  } catch (error) {
    if (error instanceof SessionError) enqueue(); // sent after the next login
    if (!(error instanceof NetworkError)) throw error;
  }
  enqueue();
  return { id: item.id, queued: true };
}

/** Saves now, or queues the save if there is no connection. Throws if the server refuses it. */
export function submit(request: SaveRequest, label: string): Promise<SaveOutcome> {
  return locked(() => submitLocked(request, label));
}

export function flush(): Promise<void> {
  return locked(flushLocked);
}

/** Takes back an add: drops it if it is still queued, otherwise removes the same amount. */
export function undoAdd(id: string): Promise<void> {
  return locked(async () => {
    if (queue.get().some((item) => item.id === id)) return queue.update(without(id));
    const entry = sessionLog.get().find((e) => e.id === id);
    // Without an amount, `remove` would empty the item, including what was there before.
    if (!entry || !(entry.grams > 0)) throw new ApiError("the amount added is unknown");
    await submitLocked({ barcode: entry.barcode, action: "remove", quantity_g: entry.grams }, `Undo ${entry.item}`);
  });
}

export function retry(id: string): Promise<void> {
  return locked(async () => {
    queue.update((items) =>
      items.map((item) => (item.id === id ? { id: item.id, request: item.request, label: item.label } : item)),
    );
    await flushLocked();
  });
}

export function discard(id: string): Promise<void> {
  return locked(async () => queue.update(without(id)));
}
