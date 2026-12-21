import { cookies } from "next/headers";
import { SESSION_COOKIE, cookieOptions } from "@/lib/session";

export async function POST() {
  (await cookies()).set(SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  return Response.json({ ok: true });
}
