import { createHmac, timingSafeEqual } from "crypto";
import { getEditorPathForLanguage, getSuccessPathForLanguage } from "@/lib/editor-path";
import type { ResumeLanguage } from "@/lib/resume-language";
import { CHECKOUT_CANCEL_PARAM, CHECKOUT_CANCEL_VALUE } from "@/lib/checkout-exit";
import { CV_DOWNLOAD_PRODUCT, JOB_PASS_CHECKOUT_PRODUCT } from "@/lib/polar";
import type { CheckoutAddon, CheckoutProduct } from "@/lib/polar";
import { AGENCY_PLAN_CODE, getAgencyPlanMetadata } from "@/lib/agency-plan";
import type { AttributionSnapshot } from "@/lib/attribution";
import { getAgencyAcquisitionRoute } from "@/lib/agency-acquisition";
import { profilePhotoToolAnchor, profilePhotoToolBase, type ProfilePhotoReturnTarget } from "@/lib/profile-photo-cv";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const DODO_API_KEY = process.env.DODO_API_KEY || process.env.DODO_PAYMENTS_API_KEY;
const DODO_PRODUCT_ID = process.env.DODO_PRODUCT_ID;
const DODO_AGENCY_PRODUCT_ID = process.env.DODO_AGENCY_PRODUCT_ID;
// Compleet Sollicitatiepakket / Job Search Pass (€19,95 one-time, 90 days). Unset = not offered.
const DODO_JOB_PASS_PRODUCT_ID = process.env.DODO_JOB_PASS_PRODUCT_ID;
const DODO_ENVIRONMENT =
  process.env.DODO_ENVIRONMENT || process.env.DODO_PAYMENTS_ENVIRONMENT || "live_mode";

function getDodoProfilePhotoProductId(): string | undefined {
  return process.env.DODO_PROFILE_PHOTO_PRODUCT_ID?.trim() || undefined;
}

function getDodoProfilePhotoBumpProductId(): string | undefined {
  return process.env.DODO_PROFILE_PHOTO_BUMP_PRODUCT_ID?.trim() || getDodoProfilePhotoProductId();
}

const DODO_API_BASE =
  DODO_ENVIRONMENT === "test_mode" || DODO_ENVIRONMENT === "test"
    ? "https://test.dodopayments.com"
    : "https://live.dodopayments.com";

type DodoCheckoutResponse = {
  session_id?: string;
  checkout_url?: string;
};

export type DodoCheckoutResult = {
  checkoutUrl: string;
  sessionId: string | null;
  siteHost: string | null;
};

export function isAgencyDodoConfigured(): boolean {
  return Boolean(DODO_API_KEY && DODO_AGENCY_PRODUCT_ID);
}

export function getDodoSiteHost(): string | null {
  try {
    return new URL(APP_URL).host.toLowerCase();
  } catch {
    return null;
  }
}

export function isJobPassOffered(): boolean {
  return Boolean(process.env.PAYMENT_PROVIDER === "dodo" && DODO_API_KEY && DODO_JOB_PASS_PRODUCT_ID);
}

export function isProfilePhotoDodoOffered(): boolean {
  return Boolean(process.env.PAYMENT_PROVIDER === "dodo" && DODO_API_KEY && getDodoProfilePhotoProductId());
}

export function isProfilePhotoBumpOffered(): boolean {
  return Boolean(process.env.PAYMENT_PROVIDER === "dodo" && DODO_API_KEY && getDodoProfilePhotoBumpProductId());
}

export function isProfilePhotoDodoProductId(productId: string | null | undefined): boolean {
  if (!productId) return false;
  const standaloneId = getDodoProfilePhotoProductId();
  const bumpId = getDodoProfilePhotoBumpProductId();
  return Boolean((standaloneId && productId === standaloneId) || (bumpId && productId === bumpId));
}

/** Maps a Dodo product id back to our Order.product, so the webhook does not rely on metadata alone. */
export function checkoutProductForDodoProductId(productId: string | null | undefined): CheckoutProduct | null {
  if (productId && DODO_JOB_PASS_PRODUCT_ID && productId === DODO_JOB_PASS_PRODUCT_ID) return JOB_PASS_CHECKOUT_PRODUCT;
  if (productId && DODO_PRODUCT_ID && productId === DODO_PRODUCT_ID) return CV_DOWNLOAD_PRODUCT;
  return null;
}

export function isDodoEnabledForCheckout(
  checkoutProduct: CheckoutProduct,
  selectedAddons: CheckoutAddon[] = []
): boolean {
  const unsupportedAddons = selectedAddons.filter((addon) => addon !== "profile-photo");
  if (unsupportedAddons.length > 0) return false;
  const wantsPhotoBump = selectedAddons.includes("profile-photo");
  if (wantsPhotoBump && !isProfilePhotoBumpOffered()) return false;

  if (checkoutProduct === JOB_PASS_CHECKOUT_PRODUCT) return isJobPassOffered();
  return (
    process.env.PAYMENT_PROVIDER === "dodo" &&
    checkoutProduct === CV_DOWNLOAD_PRODUCT
  );
}

function normalizeCountryCode(countryCode: string | null | undefined): string | null {
  const normalized = countryCode?.trim().toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(normalized) ? normalized : null;
}

// Local EUR payment methods. Dodo only shows them with EUR billing and a billing address in that
// country (docs.dodopayments.com/features/payment-methods). NL and BE are live by default;
// AT/PT wait for DODO_EU_LOCAL_METHODS=true until verified.
const EU_LOCAL_PAYMENT_METHODS: Record<string, string> = {
  NL: "ideal",
  BE: "bancontact_card",
  AT: "eps",
  PT: "multibanco",
};

// Euro-area countries: charge in EUR with the visitor's country filled in, so the checkout shows the
// same euro price as the site and skips the country step. English checkouts outside NL started 2026-10:
// 49 of 61 sessions ended without a payment attempt (most from outside NL).
const EURO_AREA = new Set(["AT", "BE", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK"]);

function euroCheckoutCountry(visitorCountry: string | null, resumeLanguage: ResumeLanguage): string | null {
  if (!visitorCountry) return resumeLanguage === "nl" ? "NL" : null;
  if (visitorCountry === "NL" || visitorCountry === "BE") return visitorCountry;
  return process.env.DODO_EU_LOCAL_METHODS === "true" && EU_LOCAL_PAYMENT_METHODS[visitorCountry] ? visitorCountry : null;
}

// Billing follows where the buyer is, not the CV language: expats in NL writing
// an English CV still expect EUR + iDEAL. Language is only the fallback when the
// visitor country is unknown.
export function buildDodoCheckoutBody(
  cvId: string,
  email: string | undefined,
  resumeLanguage: ResumeLanguage = "nl",
  visitorCountryCode?: string | null,
  checkoutProduct: CheckoutProduct = CV_DOWNLOAD_PRODUCT,
  includeProfilePhotoBump = false
): Record<string, unknown> {
  const isJobPass = checkoutProduct === JOB_PASS_CHECKOUT_PRODUCT;
  const productId = isJobPass ? DODO_JOB_PASS_PRODUCT_ID : DODO_PRODUCT_ID;
  if (!productId) {
    throw new Error(isJobPass ? "DODO_JOB_PASS_PRODUCT_ID is not configured" : "DODO_PRODUCT_ID is not configured");
  }

  const bumpProductId = includeProfilePhotoBump ? getDodoProfilePhotoBumpProductId() : undefined;
  if (includeProfilePhotoBump && !bumpProductId) {
    throw new Error("DODO_PROFILE_PHOTO_BUMP_PRODUCT_ID is not configured");
  }

  const productCart: Array<{ product_id: string; quantity: number }> = [{ product_id: productId, quantity: 1 }];
  if (bumpProductId) {
    productCart.push({ product_id: bumpProductId, quantity: 1 });
  }

  const visitorCountry = normalizeCountryCode(visitorCountryCode);
  const euroCountry = euroCheckoutCountry(visitorCountry, resumeLanguage);
  const chargeInEuro = Boolean(euroCountry) || Boolean(visitorCountry && EURO_AREA.has(visitorCountry));
  const localMethod = euroCountry ? EU_LOCAL_PAYMENT_METHODS[euroCountry] : null;
  const allowedPaymentMethodTypes = [
    ...new Set([
      localMethod ?? "ideal",
      "ideal",
      "credit",
      "debit",
      "apple_pay",
      "google_pay",
      ...(chargeInEuro ? [] : ["upi_collect"]),
    ]),
  ];
  const baseSuccessPath = getSuccessPathForLanguage(resumeLanguage, cvId);
  const returnUrl = bumpProductId
    ? `${APP_URL}${baseSuccessPath}${baseSuccessPath.includes("?") ? "&" : "?"}bundle=profile-photo`
    : `${APP_URL}${baseSuccessPath}`;

  const metadata: Record<string, string | null> = {
    cv_id: cvId,
    product: isJobPass ? JOB_PASS_CHECKOUT_PRODUCT : CV_DOWNLOAD_PRODUCT,
    provider: "dodo",
    site_host: getDodoSiteHost(),
  };
  if (bumpProductId) {
    metadata.addons_csv = "profile-photo";
    metadata.includes_profile_photo = "true";
  }

  const body: Record<string, unknown> = {
    product_cart: productCart,
    allowed_payment_method_types: allowedPaymentMethodTypes,
    return_url: returnUrl,
    // The marker lets the editor ask "what held you back?" (lib/checkout-exit.ts).
    cancel_url: `${APP_URL}${getEditorPathForLanguage(resumeLanguage, cvId)}&${CHECKOUT_CANCEL_PARAM}=${CHECKOUT_CANCEL_VALUE}`,
    metadata,
    customization: {
      show_order_details: true,
      theme: "light",
      force_language: resumeLanguage,
    },
    feature_flags: {
      allow_currency_selection: !chargeInEuro,
      allow_discount_code: true,
      allow_phone_number_collection: false,
    },
    minimal_address: true,
  };

  // Never fill in a zipcode: Dodo locks pre-filled address fields and prints them on the invoice,
  // so a placeholder ended up as the buyer's address on business invoices (2026-11).
  if (euroCountry) {
    body.billing_currency = "EUR";
    body.billing_address = { country: euroCountry };
  } else if (visitorCountry && EURO_AREA.has(visitorCountry)) {
    body.billing_currency = "EUR";
    body.billing_address = { country: visitorCountry };
  } else if (visitorCountry) {
    // Outside the euro area: the country is filled in (one step less); the currency follows it.
    body.billing_address = { country: visitorCountry };
  }

  if (email) {
    body.customer = { email };
  }

  return body;
}

export async function buildDodoCheckoutURL(
  cvId: string,
  email: string | undefined,
  resumeLanguage: ResumeLanguage = "nl",
  visitorCountryCode?: string | null,
  checkoutProduct: CheckoutProduct = CV_DOWNLOAD_PRODUCT,
  includeProfilePhotoBump = false
): Promise<DodoCheckoutResult> {
  if (!DODO_API_KEY) {
    throw new Error("DODO_API_KEY is not configured");
  }
  const body = buildDodoCheckoutBody(
    cvId,
    email,
    resumeLanguage,
    visitorCountryCode,
    checkoutProduct,
    includeProfilePhotoBump
  );
  const create = (payload: Record<string, unknown>) =>
    fetch(`${DODO_API_BASE}/checkouts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${DODO_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

  let res = await create(body);
  // If Dodo rejects the filled-in country or currency, retry once with neither (the buyer picks them
  // on the checkout page), so a preset can never leave someone without a checkout.
  if (!res.ok && res.status < 500 && (body.billing_address || body.billing_currency)) {
    const firstError = await res.text();
    console.error("dodo_checkout_preset_rejected", { status: res.status, country: (body.billing_address as { country?: string } | undefined)?.country, error: firstError.slice(0, 300) });
    const plain: Record<string, unknown> = { ...body, feature_flags: { ...(body.feature_flags as Record<string, unknown>), allow_currency_selection: true } };
    delete plain.billing_address;
    delete plain.billing_currency;
    res = await create(plain);
  }

  if (!res.ok) {
    const error = await res.text();
    throw new Error(`Dodo checkout failed (${res.status}): ${error}`);
  }

  const checkout = (await res.json()) as DodoCheckoutResponse;
  if (!checkout.checkout_url) {
    throw new Error("Dodo checkout URL is missing from response");
  }

  return {
    checkoutUrl: checkout.checkout_url,
    sessionId: checkout.session_id || null,
    siteHost: getDodoSiteHost(),
  };
}

export function buildProfilePhotoDodoCheckoutBody(
  projectId: string,
  email: string,
  returnTarget: ProfilePhotoReturnTarget = "public_nl",
  visitorCountryCode?: string | null
): Record<string, unknown> {
  const productId = getDodoProfilePhotoProductId();
  if (!productId) {
    throw new Error("DODO_PROFILE_PHOTO_PRODUCT_ID is not configured");
  }

  const locale: ResumeLanguage = returnTarget === "public_en" || returnTarget === "app_en" ? "en" : "nl";
  const visitorCountry = normalizeCountryCode(visitorCountryCode);
  const euroCountry = euroCheckoutCountry(visitorCountry, locale);
  const chargeInEuro = Boolean(euroCountry) || Boolean(visitorCountry && EURO_AREA.has(visitorCountry));
  const localMethod = euroCountry ? EU_LOCAL_PAYMENT_METHODS[euroCountry] : null;
  const allowedPaymentMethodTypes = [
    ...new Set([
      localMethod ?? "ideal",
      "ideal",
      "credit",
      "debit",
      "apple_pay",
      "google_pay",
      ...(chargeInEuro ? [] : ["upi_collect"]),
    ]),
  ];

  const body: Record<string, unknown> = {
    product_cart: [{ product_id: productId, quantity: 1 }],
    allowed_payment_method_types: allowedPaymentMethodTypes,
    return_url: `${APP_URL}${profilePhotoToolBase(returnTarget)}?project=${encodeURIComponent(projectId)}&paid=1${profilePhotoToolAnchor(returnTarget)}`,
    cancel_url: `${APP_URL}${profilePhotoToolBase(returnTarget)}${profilePhotoToolAnchor(returnTarget)}`,
    customer: { email },
    metadata: {
      product: "profile-photo",
      project_id: projectId,
      provider: "dodo",
      site_host: getDodoSiteHost(),
    },
    customization: {
      show_order_details: true,
      theme: "light",
      force_language: locale,
    },
    feature_flags: {
      allow_currency_selection: !chargeInEuro,
      allow_discount_code: true,
      allow_phone_number_collection: false,
    },
    minimal_address: true,
  };

  if (euroCountry) {
    body.billing_currency = "EUR";
    body.billing_address = { country: euroCountry };
  } else if (visitorCountry && EURO_AREA.has(visitorCountry)) {
    body.billing_currency = "EUR";
    body.billing_address = { country: visitorCountry };
  } else if (visitorCountry) {
    body.billing_address = { country: visitorCountry };
  }

  return body;
}

export async function buildProfilePhotoDodoCheckoutURL(
  projectId: string,
  email: string,
  returnTarget: ProfilePhotoReturnTarget = "public_nl",
  visitorCountryCode?: string | null
): Promise<DodoCheckoutResult> {
  if (!DODO_API_KEY) {
    throw new Error("DODO_API_KEY is not configured");
  }
  const body = buildProfilePhotoDodoCheckoutBody(projectId, email, returnTarget, visitorCountryCode);
  const create = (payload: Record<string, unknown>) =>
    fetch(`${DODO_API_BASE}/checkouts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${DODO_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

  let res = await create(body);
  if (!res.ok && res.status < 500 && (body.billing_address || body.billing_currency)) {
    const plain: Record<string, unknown> = { ...body, feature_flags: { ...(body.feature_flags as Record<string, unknown>), allow_currency_selection: true } };
    delete plain.billing_address;
    delete plain.billing_currency;
    res = await create(plain);
  }

  if (!res.ok) {
    const error = await res.text();
    throw new Error(`Dodo profile photo checkout failed (${res.status}): ${error}`);
  }

  const checkout = (await res.json()) as DodoCheckoutResponse;
  if (!checkout.checkout_url) {
    throw new Error("Dodo profile photo checkout URL is missing from response");
  }

  return {
    checkoutUrl: checkout.checkout_url,
    sessionId: checkout.session_id || null,
    siteHost: getDodoSiteHost(),
  };
}

export async function buildAgencyDodoCheckoutURL(
  email?: string,
  locale: "nl" | "en" = "nl",
  attribution: AttributionSnapshot | null = null,
): Promise<DodoCheckoutResult> {
  if (!DODO_API_KEY) {
    throw new Error("DODO_API_KEY is not configured");
  }
  if (!DODO_AGENCY_PRODUCT_ID) {
    throw new Error("DODO_AGENCY_PRODUCT_ID is not configured");
  }

  const body = buildAgencyDodoCheckoutBody(email, locale, attribution);

  const res = await fetch(`${DODO_API_BASE}/checkouts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${DODO_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const error = await res.text();
    throw new Error(`Dodo agency checkout failed (${res.status}): ${error}`);
  }

  const checkout = (await res.json()) as DodoCheckoutResponse;
  if (!checkout.checkout_url) {
    throw new Error("Dodo agency checkout URL is missing from response");
  }

  return {
    checkoutUrl: checkout.checkout_url,
    sessionId: checkout.session_id || null,
    siteHost: getDodoSiteHost(),
  };
}

export function buildAgencyDodoCheckoutBody(
  email?: string,
  locale: "nl" | "en" = "nl",
  attribution: AttributionSnapshot | null = null,
): Record<string, unknown> {
  if (!DODO_AGENCY_PRODUCT_ID) {
    throw new Error("DODO_AGENCY_PRODUCT_ID is not configured");
  }

  const plan = getAgencyPlanMetadata();

  const body: Record<string, unknown> = {
    product_cart: [{ product_id: DODO_AGENCY_PRODUCT_ID, quantity: 1 }],
    allowed_payment_method_types: [
      "ideal",
      "credit",
      "debit",
      "apple_pay",
      "google_pay",
    ],
    billing_currency: plan.currency,
    return_url: `${APP_URL}/agency/account?status=success&locale=${locale}`,
    cancel_url: `${APP_URL}${locale === "en" ? "/en/agency" : "/agency"}?checkout=cancelled`,
    metadata: {
      product: AGENCY_PLAN_CODE,
      plan_code: AGENCY_PLAN_CODE,
      plan_version: plan.planVersion,
      credit_limit: String(plan.creditLimit),
      display_price_cents: String(plan.priceCents),
      currency: plan.currency,
      site_host: getDodoSiteHost(),
      ...buildAgencyAcquisitionMetadata(attribution, locale),
    },
    customization: {
      show_order_details: true,
      theme: "light",
      force_language: locale,
    },
    feature_flags: {
      allow_currency_selection: false,
      allow_discount_code: false,
      allow_phone_number_collection: true,
      allow_tax_id: true,
      allow_customer_editing_business_name: true,
    },
    minimal_address: false,
  };

  if (email) {
    body.customer = { email };
  }
  return body;
}

function buildAgencyAcquisitionMetadata(
  attribution: AttributionSnapshot | null,
  locale: "nl" | "en",
): Record<string, string> {
  const route = attribution ? getAgencyAcquisitionRoute(attribution.firstTouchPath) : undefined;
  const compact = (value: string | undefined): string => (value || "").slice(0, 120);
  return {
    agency_route_id: route?.id || "unknown",
    agency_locale: route?.locale || attribution?.locale || locale,
    agency_source_cluster: compact(attribution?.firstTouchCluster),
    agency_utm_source: compact(attribution?.utmSource),
    agency_utm_medium: compact(attribution?.utmMedium),
    agency_utm_campaign: compact(attribution?.utmCampaign),
  };
}

function decodeWebhookSecret(secret: string): Buffer {
  if (secret.startsWith("whsec_")) {
    return Buffer.from(secret.slice("whsec_".length), "base64");
  }

  return Buffer.from(secret, "utf8");
}

function extractSignatures(signatureHeader: string): string[] {
  return signatureHeader
    .split(" ")
    .flatMap((part) => part.split(","))
    .map((part) => part.trim())
    .filter((part) => part && part !== "v1");
}

export function verifyDodoWebhookSignature(input: {
  rawBody: string;
  webhookId: string | null;
  webhookTimestamp: string | null;
  webhookSignature: string | null;
  secret: string;
}): boolean {
  const { rawBody, webhookId, webhookTimestamp, webhookSignature, secret } = input;
  if (!webhookId || !webhookTimestamp || !webhookSignature || !secret) return false;

  const timestampSeconds = Number(webhookTimestamp);
  if (!Number.isFinite(timestampSeconds)) return false;

  const ageSeconds = Math.abs(Date.now() / 1000 - timestampSeconds);
  if (ageSeconds > 5 * 60) return false;

  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const expected = createHmac("sha256", decodeWebhookSecret(secret))
    .update(signedContent)
    .digest("base64");
  const expectedBuffer = Buffer.from(expected);

  return extractSignatures(webhookSignature).some((signature) => {
    const signatureBuffer = Buffer.from(signature);
    return (
      signatureBuffer.length === expectedBuffer.length &&
      timingSafeEqual(signatureBuffer, expectedBuffer)
    );
  });
}
