"use client";

import type { SaveAction } from "@/lib/api";
import type { LogEntry, QueuedSave } from "@/lib/saves";

const ACTION_LABEL: Record<SaveAction, string> = { add: "Added", remove: "Used", set: "Set" };

export function describeGrams({ action, grams }: Pick<LogEntry, "action" | "grams">): string {
  const amount = `${Math.round(grams * 10) / 10} g`;
  return action === "add" ? amount : `now ${amount}`;
}

interface PendingSavesProps {
  items: readonly QueuedSave[];
  onSync: () => void;
  onRetry: (id: string) => void;
  onDiscard: (id: string) => void;
}

export function PendingSaves({ items, onSync, onRetry, onDiscard }: PendingSavesProps) {
  if (items.length === 0) return null;
  const waiting = items.filter((item) => !item.error).length;
  return (
    <section className="pending" aria-label="Pending saves">
      <div className="pending-head">
        <h2>{items.length === 1 ? "1 save pending" : `${items.length} saves pending`}</h2>
        {waiting > 0 && (
          <button type="button" className="secondary" onClick={onSync}>
            Send now
          </button>
        )}
      </div>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <span className="item">
              {item.label}
              {item.error && <span className="error">{item.error}</span>}
            </span>
            {item.error && (
              <button type="button" className="secondary" onClick={() => onRetry(item.id)}>
                Retry
              </button>
            )}
            <button type="button" className="secondary" onClick={() => onDiscard(item.id)}>
              Discard
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SessionLog({ entries }: { entries: readonly LogEntry[] }) {
  return (
    <section className="log" aria-label="Session log">
      <h2>This session</h2>
      {entries.length === 0 ? (
        <p className="hint">Nothing saved yet.</p>
      ) : (
        <ul>
          {entries.map((entry) => (
            <li key={entry.id}>
              <span className={`tag ${entry.action}`}>{ACTION_LABEL[entry.action]}</span>
              <span className="item">
                {entry.item}
                {entry.needsReview && <span className="badge">no macros</span>}
              </span>
              <span className="grams">{describeGrams(entry)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
