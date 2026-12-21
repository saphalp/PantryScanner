import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "pantry_session";
const SESSION_SECONDS = 90 * 24 * 60 * 60;

export const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
  maxAge: SESSION_SECONDS,
} as const;

export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Environment variable ${name} is not set`);
  return value;
}

function hmac(message: string): Buffer {
  const secret = requireEnv("SESSION_SECRET");
  if (secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return createHmac("sha256", secret).update(message).digest();
}

/** `<expiry in seconds>.<signature>` */
export function createSession(): string {
  const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  return `${expires}.${hmac(`session:${expires}`).toString("base64url")}`;
}

export function isValidSession(token: string | undefined): boolean {
  const match = /^(\d{1,12})\.([\w-]{43})$/.exec(token ?? "");
  if (!match?.[1] || !match[2]) return false;
  const given = Buffer.from(match[2], "base64url");
  const expected = hmac(`session:${match[1]}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  return Number(match[1]) > Date.now() / 1000;
}

/** Compares fixed-length digests, so timing shows neither the content nor the length. */
export function isCorrectPasscode(given: string): boolean {
  return timingSafeEqual(hmac(`passcode:${given}`), hmac(`passcode:${requireEnv("APP_PASSCODE")}`));
}
