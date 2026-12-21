"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { NetworkError, SessionError, logout, lookup, type LookupReply, type SaveAction, type SaveRequest } from "@/lib/api";
import { isBarcode, normalizeBarcode } from "@/lib/barcode";
import { loadPage } from "@/lib/navigate";
import { discard, flush, queue, retry, sessionLog, submit, undoAdd, type SaveOutcome } from "@/lib/saves";
import { useStoredList } from "@/lib/stored-list";
import { ConfirmCard } from "./ConfirmCard";
import { PendingSaves, SessionLog, describeGrams } from "./SaveLists";
import { Scanner } from "./Scanner";

const MODES: { action: SaveAction; label: string }[] = [
  { action: "add", label: "Add" },
  { action: "remove", label: "Use up" },
  { action: "set", label: "Set left" },
];

const TOAST_MS = 4000;
const UNDO_TOAST_MS = 8000;

type Stage =
  | { name: "scan" }
  | { name: "busy"; text: string; canCancel: boolean }
  | { name: "confirm"; barcode: string; product: LookupReply | null; notice: string | null };

interface Toast {
  text: string;
  bad?: boolean;
  /** Id of the add that the Undo button takes back. */
  undoId?: string;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "unknown error");

/** Goes to the login page if that is what the error calls for. */
function leftForLogin(error: unknown): boolean {
  if (!(error instanceof SessionError)) return false;
  loadPage("/login");
  return true;
}

function describeOutcome(outcome: SaveOutcome, label: string): string {
  if (outcome.queued) return `No connection. ${label} will be saved later.`;
  const { entry } = outcome;
  const verb = entry.action === "add" ? "Added" : "Saved";
  return `${verb} ${entry.item}, ${describeGrams(entry)}${entry.needsReview ? " (no macros)" : ""}`;
}

export function PantryApp() {
  const [action, setAction] = useState<SaveAction>("add");
  const [quick, setQuick] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [stage, setStage] = useState<Stage>({ name: "scan" });
  const [lastCode, setLastCode] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);
  const pending = useStoredList(queue);
  const entries = useStoredList(sessionLog);
  // Goes up when a lookup starts or is cancelled, so that a late reply is ignored.
  const latestLookup = useRef(0);

  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === "visible" && queue.get().length > 0) flush().catch(leftForLogin);
    };
    sync();
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undoId ? UNDO_TOAST_MS : TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  /** Runs a background task and shows a toast if it fails. */
  function run(task: Promise<unknown>, failure: string) {
    task.catch((error: unknown) => {
      if (!leftForLogin(error)) setToast({ text: `${failure}: ${messageOf(error)}`, bad: true });
    });
  }

  async function handleCode(barcode: string) {
    const id = ++latestLookup.current;
    setLastCode(barcode);
    setTyped("");
    setStage({ name: "busy", text: "Looking up product…", canCancel: true });

    let product: LookupReply;
    try {
      product = await lookup(barcode);
    } catch (error) {
      if (id !== latestLookup.current || leftForLogin(error)) return;
      const notice =
        error instanceof NetworkError
          ? "No connection, so the product could not be looked up. Type a name and save: it will be sent later."
          : `Lookup failed: ${messageOf(error)}. Type a name, then save.`;
      return setStage({ name: "confirm", barcode, product: null, notice });
    }
    if (id !== latestLookup.current) return;

    const label = product.known_ingredient?.name ?? product.food?.name;
    if (!quick || action !== "add" || !label) {
      const notice = label ? null : "Product not found. Type a name, then save.";
      return setStage({ name: "confirm", barcode, product, notice });
    }

    setStage({ name: "busy", text: `Saving ${label}…`, canCancel: false });
    try {
      const outcome = await submit({ barcode, action }, label);
      setToast({ text: describeOutcome(outcome, label), undoId: outcome.id });
      setStage({ name: "scan" });
    } catch (error) {
      if (leftForLogin(error)) return;
      setStage({ name: "confirm", barcode, product, notice: `Not saved: ${messageOf(error)}` });
    }
  }

  function handleScan(barcode: string) {
    navigator.vibrate?.(80); // iPhones have no web vibration; there the screen change is the signal
    void handleCode(barcode);
  }

  function handleTyped(event: FormEvent) {
    event.preventDefault();
    const barcode = normalizeBarcode(typed);
    if (isBarcode(barcode)) void handleCode(barcode);
    else setToast({ text: "Enter the digits under the barcode.", bad: true });
  }

  async function handleSave(request: SaveRequest, label: string) {
    try {
      const outcome = await submit(request, label);
      setToast({ text: describeOutcome(outcome, label) });
      setStage({ name: "scan" });
    } catch (error) {
      if (!leftForLogin(error)) throw error;
    }
  }

  function backToScan() {
    latestLookup.current++;
    setStage({ name: "scan" });
  }

  async function handleLock() {
    try {
      await logout();
    } catch (error) {
      if (!leftForLogin(error)) setToast({ text: `Still unlocked: ${messageOf(error)}`, bad: true });
      return;
    }
    sessionLog.update(() => []);
    loadPage("/login");
  }

  const busy = stage.name === "busy";

  return (
    <main>
      <header>
        <h1>Pantry scanner</h1>
        <button type="button" className="secondary" onClick={handleLock}>
          Lock
        </button>
      </header>

      <div className="segments" role="group" aria-label="Action">
        {MODES.map((mode) => (
          <button
            key={mode.action}
            type="button"
            aria-pressed={action === mode.action}
            disabled={busy}
            onClick={() => setAction(mode.action)}
          >
            {mode.label}
          </button>
        ))}
      </div>

      {action === "add" && stage.name !== "confirm" && (
        <label className="switch">
          <span>
            Quick mode
            <small>Save known products without asking</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={quick}
            disabled={busy}
            onChange={(e) => setQuick(e.target.checked)}
          />
        </label>
      )}

      {stage.name === "scan" && (
        <>
          <Scanner on={cameraOn} onToggle={setCameraOn} lastCode={lastCode} onCode={handleScan} />
          <form className="typed" onSubmit={handleTyped}>
            <label>
              Or type the barcode
              <input value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="numeric" autoComplete="off" />
            </label>
            <button type="submit">Look up</button>
          </form>
        </>
      )}

      {stage.name === "busy" && (
        <div className="busy" role="status">
          <p>{stage.text}</p>
          {stage.canCancel && (
            <button type="button" className="secondary" onClick={backToScan}>
              Cancel
            </button>
          )}
        </div>
      )}

      {stage.name === "confirm" && (
        <ConfirmCard
          barcode={stage.barcode}
          action={action}
          product={stage.product}
          notice={stage.notice}
          onSave={handleSave}
          onCancel={backToScan}
        />
      )}

      <PendingSaves
        items={pending}
        onSync={() => run(flush(), "Not sent")}
        onRetry={(id) => run(retry(id), "Not sent")}
        onDiscard={(id) => run(discard(id), "Not discarded")}
      />
      <SessionLog entries={entries} />

      <div className="toast-area" role="status">
        {toast && (
          <div className={toast.bad ? "toast bad" : "toast"}>
            <span>{toast.text}</span>
            {toast.undoId && (
              <button
                type="button"
                onClick={() => {
                  const id = toast.undoId;
                  setToast(null);
                  if (id) run(undoAdd(id).then(() => setToast({ text: "Undone." })), "Not undone");
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
