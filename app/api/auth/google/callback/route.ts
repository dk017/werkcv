import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { applySessionCookie, createSessionForVerifiedEmail } from "@/lib/auth";
import { sanitizeInternalReturnPath } from "@/lib/auth/safe-return-path";
import { prisma } from "@/lib/prisma";
import { isAppV2Active } from "@/lib/app-v2";
import { appEntryLocale, appPostLoginPath } from "@/lib/app-v2-entry";
import {
  decodeGoogleOAuthStateCookie,
  exchangeGoogleCodeForVerifiedEmail,
  getGoogleCallbackUrl,
  getGoogleOAuthConfig,
  getPublicAppOrigin,
  GOOGLE_OAUTH_COOKIE_NAME,
} from "@/lib/google-oauth";

export const runtime = "nodejs";

function clearOAuthCookie(response: NextResponse) {
  response.cookies.set({
    name: GOOGLE_OAUTH_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: 0,
  });
}

function redirectToLoginError(origin: string, next: string, locale: "nl" | "en") {
  const loginUrl = new URL("/login", origin);
  loginUrl.searchParams.set("next", next);
  if (locale === "en") loginUrl.searchParams.set("locale", "en");
  loginUrl.searchParams.set("error", "google_failed");
  const response = NextResponse.redirect(loginUrl);
  clearOAuthCookie(response);
  return response;
}

export async function GET(request: NextRequest) {
  const origin = getPublicAppOrigin(request.nextUrl.origin, request.headers);
  const config = getGoogleOAuthConfig();
  const stateCookie = decodeGoogleOAuthStateCookie(
    request.cookies.get(GOOGLE_OAUTH_COOKIE_NAME)?.value,
  );
  const fallbackNext = sanitizeInternalReturnPath(stateCookie?.next, "/editor?template=professional");
  const locale: "nl" | "en" = stateCookie?.locale ?? (fallbackNext.startsWith("/en") ? "en" : "nl");

  if (!config || !stateCookie) {
    return redirectToLoginError(origin, fallbackNext, locale);
  }

  const returnedState = request.nextUrl.searchParams.get("state") || "";
  const code = request.nextUrl.searchParams.get("code") || "";
  const oauthError = request.nextUrl.searchParams.get("error");

  const stateBuf = Buffer.from(returnedState, "utf8");
  const expectedStateBuf = Buffer.from(stateCookie.state, "utf8");
  const stateMatches =
    stateBuf.length === expectedStateBuf.length &&
    crypto.timingSafeEqual(stateBuf, expectedStateBuf);

  if (oauthError || !code || !stateMatches) {
    return redirectToLoginError(origin, fallbackNext, locale);
  }

  try {
    const redirectUri = getGoogleCallbackUrl(request.nextUrl.origin, request.headers);
    const verified = await exchangeGoogleCodeForVerifiedEmail({
      code,
      codeVerifier: stateCookie.codeVerifier,
      redirectUri,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
    });

    if (!verified) {
      return redirectToLoginError(origin, fallbackNext, locale);
    }

    const session = await createSessionForVerifiedEmail(verified.email, null);
    const nextPath = sanitizeInternalReturnPath(stateCookie.next, "/templates");
    const redirectTo = (await isAppV2Active())
      ? appPostLoginPath(nextPath, appEntryLocale({ next: nextPath, locale }))
      : nextPath;

    if (session.isNewUser) {
      try {
        await prisma.analyticsEvent.create({
          data: {
            event: "signup_completed",
            path: nextPath,
            properties: {
              userId: session.userId,
              method: "google",
              nextPath,
              redirectTo,
              sourceLocale: locale,
            } as Prisma.InputJsonValue,
          },
        });
      } catch (error) {
        console.error("google_signup_completed_event_persist_failed", error);
      }
    }

    try {
      await prisma.analyticsEvent.create({
        data: {
          event: "login_verified",
          path: "/login",
          properties: {
            locale,
            nextPath,
            isNewUser: session.isNewUser,
            method: "google",
          } as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      console.error("google_login_verified_event_persist_failed", error);
    }

    const destination = new URL(redirectTo, origin);
    const response = NextResponse.redirect(destination);
    applySessionCookie(response, session.token);
    clearOAuthCookie(response);
    return response;
  } catch (error) {
    console.error("google_oauth_callback_failed", error);
    return redirectToLoginError(origin, fallbackNext, locale);
  }
}
