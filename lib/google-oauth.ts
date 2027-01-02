import crypto from "crypto";

export const GOOGLE_OAUTH_COOKIE_NAME = "werkcv_google_oauth";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export type GoogleOAuthStatePayload = {
  state: string;
  codeVerifier: string;
  next: string;
  locale: "nl" | "en";
  createdAt: number;
};

function getAuthSecret(): string {
  return process.env.AUTH_SESSION_SECRET || "dev-auth-secret-change-me";
}

export function getGoogleOAuthConfig(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isGoogleOAuthConfigured(): boolean {
  return getGoogleOAuthConfig() !== null;
}

export function getPublicAppOrigin(
  requestOrigin: string,
  headers?: Pick<Headers, "get">,
): string {
  const configuredBase = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (process.env.NODE_ENV === "production" && configuredBase) {
    return configuredBase;
  }

  const forwardedHost = headers?.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || headers?.get("host")?.split(",")[0]?.trim();
  if (host && !host.startsWith("0.0.0.0") && !host.startsWith("[::]")) {
    const forwardedProto = headers?.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const proto = forwardedProto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  }

  if (configuredBase) {
    return configuredBase;
  }
  return requestOrigin.replace(/\/+$/, "");
}

export function getGoogleCallbackUrl(
  requestOrigin: string,
  headers?: Pick<Headers, "get">,
): string {
  return `${getPublicAppOrigin(requestOrigin, headers)}/api/auth/google/callback`;
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", `${getAuthSecret()}:google-oauth`)
    .update(encodedPayload)
    .digest("base64url");
}

export function encodeGoogleOAuthStateCookie(payload: GoogleOAuthStatePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function decodeGoogleOAuthStateCookie(
  rawCookie: string | undefined,
  nowMs: number = Date.now(),
): GoogleOAuthStatePayload | null {
  if (!rawCookie) return null;
  const dotIndex = rawCookie.indexOf(".");
  if (dotIndex <= 0 || dotIndex === rawCookie.length - 1) return null;

  const encoded = rawCookie.slice(0, dotIndex);
  const sig = rawCookie.slice(dotIndex + 1);
  const expectedSig = signPayload(encoded);

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<GoogleOAuthStatePayload>;
    if (
      typeof parsed.state !== "string" ||
      !parsed.state ||
      typeof parsed.codeVerifier !== "string" ||
      !parsed.codeVerifier ||
      typeof parsed.next !== "string" ||
      (parsed.locale !== "nl" && parsed.locale !== "en") ||
      typeof parsed.createdAt !== "number"
    ) {
      return null;
    }
    if (nowMs - parsed.createdAt > OAUTH_STATE_TTL_MS || parsed.createdAt > nowMs + 60_000) {
      return null;
    }
    return parsed as GoogleOAuthStatePayload;
  } catch {
    return null;
  }
}

export function buildGoogleAuthUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  locale: "nl" | "en";
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  url.searchParams.set("hl", input.locale);
  return url.toString();
}

export async function exchangeGoogleCodeForVerifiedEmail(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ email: string } | null> {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: input.code,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: "authorization_code",
      code_verifier: input.codeVerifier,
    }).toString(),
  });

  if (!tokenRes.ok) {
    return null;
  }

  const tokenData = (await tokenRes.json().catch(() => null)) as { access_token?: string } | null;
  if (!tokenData?.access_token) {
    return null;
  }

  const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userInfoRes.ok) {
    return null;
  }

  const userInfo = (await userInfoRes.json().catch(() => null)) as {
    email?: string;
    email_verified?: boolean;
  } | null;

  if (!userInfo?.email || userInfo.email_verified !== true) {
    return null;
  }

  return { email: userInfo.email.trim().toLowerCase() };
}
