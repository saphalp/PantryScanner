import { cookies } from "next/headers";
import { SESSION_ERROR_CODE } from "@/lib/api";
import { pantryRequestSchema } from "@/lib/schema";
import { SESSION_COOKIE, isValidSession, requireEnv } from "@/lib/session";

export const maxDuration = 30;
const UPSTREAM_TIMEOUT_MS = 25_000;

function fail(status: number, error: string, extra?: object) {
  return Response.json({ ok: false, error, ...extra }, { status });
}

export async function POST(request: Request) {
  // Checked here as well as in proxy.ts, so this route is safe on its own.
  if (!isValidSession((await cookies()).get(SESSION_COOKIE)?.value)) {
    return fail(401, "Locked", { code: SESSION_ERROR_CODE });
  }

  const parsed = pantryRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail(400, `Invalid request: ${[issue?.path.join("."), issue?.message].filter(Boolean).join(" ")}`);
  }

  const url = requireEnv("PANTRY_FUNCTION_URL");
  const secret = requireEnv("PANTRY_INGEST_SECRET");

  let status: number;
  let text: string;
  try {
    const reply = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-ingest-secret": secret },
      body: JSON.stringify(parsed.data),
      cache: "no-store",
      redirect: "error", // never carry the secret to another address
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    status = reply.status;
    text = await reply.text();
  } catch (error) {
    // Only the error's name: its message could contain the function URL.
    const name = error instanceof Error ? error.name : "unknown";
    console.error(`ingest-pantry request failed: ${name}`);
    return name === "TimeoutError"
      ? fail(504, "The pantry took too long to answer. Check whether this was saved before you try again.")
      : fail(502, "Could not reach the pantry. Try again.");
  }

  try {
    JSON.parse(text);
  } catch {
    console.error(`ingest-pantry sent a reply that is not JSON (HTTP ${status})`);
    return fail(status >= 400 ? status : 502, `The pantry sent an unreadable reply (HTTP ${status})`);
  }
  return new Response(text, { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
