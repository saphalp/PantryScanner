import { cookies } from "next/headers";
import { z } from "zod";
import { clearFailures, recordFailure, secondsToWait } from "@/lib/rate-limit";
import { SESSION_COOKIE, cookieOptions, createSession, isCorrectPasscode } from "@/lib/session";

const bodySchema = z.object({ passcode: z.string().min(1).max(500) });

export async function POST(request: Request) {
  // Vercel sets this header itself, so a caller cannot fake it there.
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "Enter the passcode." }, { status: 400 });

  // No `await` from here to recordFailure, so parallel guesses cannot slip past the limit.
  const wait = secondsToWait(client);
  if (wait > 0) {
    return Response.json(
      { ok: false, error: `Too many attempts. Try again in ${wait < 60 ? `${wait} s` : `${Math.ceil(wait / 60)} min`}.` },
      { status: 429, headers: { "Retry-After": String(wait) } },
    );
  }
  if (!isCorrectPasscode(parsed.data.passcode)) {
    recordFailure(client);
    // Not a session error: the caller is already on the login page.
    return Response.json({ ok: false, error: "Wrong passcode." }, { status: 401 });
  }

  clearFailures(client);
  (await cookies()).set(SESSION_COOKIE, createSession(), cookieOptions);
  return Response.json({ ok: true });
}
