// Next.js 16 renamed the `middleware.ts` convention to `proxy.ts`.
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_ERROR_CODE } from "@/lib/api";
import { SESSION_COOKIE, isValidSession } from "@/lib/session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/api/login") return NextResponse.next();

  const unlocked = isValidSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (pathname === "/login") {
    return unlocked ? NextResponse.redirect(new URL("/", request.url)) : NextResponse.next();
  }
  if (unlocked) return NextResponse.next();
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return NextResponse.json({ ok: false, error: "Locked", code: SESSION_ERROR_CODE }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // Everything except build assets, and the manifest and icons, which iOS fetches without cookies.
  matcher: ["/((?!_next/|manifest\\.webmanifest$|icon-\\d+\\.png$|apple-icon|favicon\\.ico$).*)"],
};
