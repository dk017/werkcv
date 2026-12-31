import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { sanitizeInternalReturnPath } from "@/lib/auth/safe-return-path";
import {
  buildGoogleAuthUrl,
  encodeGoogleOAuthStateCookie,
  generatePkcePair,
  getGoogleCallbackUrl,
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_COOKIE_NAME,
} from "@/lib/google-oauth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const config = getGoogleOAuthConfig();
  const rawNext = request.nextUrl.searchParams.get("next");
  const next = sanitizeInternalReturnPath(rawNext, "/editor?template=professional");
  const rawLocale = request.nextUrl.searchParams.get("locale");
  const locale: "nl" | "en" = rawLocale === "en" || next.startsWith("/en") ? "en" : "nl";

  if (!config) {
    const loginUrl = new URL("/login", request.nextUrl.origin);
    loginUrl.searchParams.set("next", next);
    if (locale === "en") loginUrl.searchParams.set("locale", "en");
    return NextResponse.redirect(loginUrl);
  }

  const state = crypto.randomBytes(24).toString("base64url");
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const redirectUri = getGoogleCallbackUrl(request.nextUrl.origin);
  const authUrl = buildGoogleAuthUrl({
    clientId: config.clientId,
    redirectUri,
    state,
    codeChallenge,
    locale,
  });

  const cookieValue = encodeGoogleOAuthStateCookie({
    state,
    codeVerifier,
    next,
    locale,
    createdAt: Date.now(),
  });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set({
    name: GOOGLE_OAUTH_COOKIE_NAME,
    value: cookieValue,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: 10 * 60,
  });
  return response;
}
