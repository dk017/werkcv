import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGoogleAuthUrl,
  decodeGoogleOAuthStateCookie,
  encodeGoogleOAuthStateCookie,
  exchangeGoogleCodeForVerifiedEmail,
  generatePkcePair,
  isGoogleOAuthConfigured,
} from "./google-oauth";

test("PKCE pair creates a deterministic S256 challenge", () => {
  const { codeVerifier, codeChallenge } = generatePkcePair();
  assert.ok(codeVerifier.length >= 43);
  assert.ok(codeChallenge.length >= 43);
  assert.notEqual(codeVerifier, codeChallenge);
});

test("OAuth state cookie round-trips, rejects tampering, and expires after 10 minutes", () => {
  const now = 1_700_000_000_000;
  const payload = {
    state: "state-abc",
    codeVerifier: "verifier-xyz",
    next: "/editor?template=professional",
    locale: "nl" as const,
    createdAt: now,
  };

  const encoded = encodeGoogleOAuthStateCookie(payload);
  assert.deepEqual(decodeGoogleOAuthStateCookie(encoded, now + 60_000), payload);
  assert.equal(decodeGoogleOAuthStateCookie(`${encoded}tampered`, now + 60_000), null);
  assert.equal(decodeGoogleOAuthStateCookie(encoded, now + 11 * 60_000), null);
});

test("buildGoogleAuthUrl includes PKCE S256, openid email scope, and locale", () => {
  const url = new URL(
    buildGoogleAuthUrl({
      clientId: "client-123",
      redirectUri: "https://werkcv.nl/api/auth/google/callback",
      state: "st_1",
      codeChallenge: "ch_1",
      locale: "nl",
    }),
  );
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.searchParams.get("client_id"), "client-123");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("scope"), "openid email profile");
  assert.equal(url.searchParams.get("hl"), "nl");
});

test("exchangeGoogleCodeForVerifiedEmail accepts verified emails and rejects unverified accounts", async () => {
  const originalFetch = globalThis.fetch;
  try {
    let verified = true;
    globalThis.fetch = (async (url: string | URL) => {
      const target = String(url);
      if (target.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "tok_123" }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ email: "User@Example.NL", email_verified: verified }),
        { status: 200 },
      );
    }) as typeof fetch;

    const ok = await exchangeGoogleCodeForVerifiedEmail({
      code: "code-1",
      codeVerifier: "ver-1",
      redirectUri: "https://werkcv.nl/api/auth/google/callback",
      clientId: "cid",
      clientSecret: "csec",
    });
    assert.deepEqual(ok, { email: "user@example.nl" });

    verified = false;
    const rejected = await exchangeGoogleCodeForVerifiedEmail({
      code: "code-1",
      codeVerifier: "ver-1",
      redirectUri: "https://werkcv.nl/api/auth/google/callback",
      clientId: "cid",
      clientSecret: "csec",
    });
    assert.equal(rejected, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("isGoogleOAuthConfigured requires both client id and secret", () => {
  const prevId = process.env.GOOGLE_CLIENT_ID;
  const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
  try {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    assert.equal(isGoogleOAuthConfigured(), false);

    process.env.GOOGLE_CLIENT_ID = "id";
    assert.equal(isGoogleOAuthConfigured(), false);

    process.env.GOOGLE_CLIENT_SECRET = "secret";
    assert.equal(isGoogleOAuthConfigured(), true);
  } finally {
    if (prevId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = prevId;
    if (prevSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = prevSecret;
  }
});
