"use client";

import { useState, type FormEvent } from "react";
import { login } from "@/lib/api";
import { loadPage } from "@/lib/navigate";

export function LoginForm() {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(passcode);
      loadPage("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not unlock.");
      setBusy(false);
    }
  }

  return (
    <form className="card" method="post" onSubmit={handleSubmit}>
      <label>
        Passcode
        <input
          type="password"
          name="passcode"
          autoComplete="current-password"
          required
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? "Unlocking…" : "Unlock"}
      </button>
    </form>
  );
}
