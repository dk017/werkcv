import assert from "node:assert/strict";
import { test } from "node:test";
import { consumerCvPricingFactsById } from "./commercial/consumer-cv-pricing";
import { PRICE_COPY_VARIANTS, getPriceCopy, isPriceCopyVariant } from "./pricing-copy-experiment";
import { cvDownloadPrice } from "./site-content";

const DAY_MS = 24 * 60 * 60 * 1000;
const CV_NL_CHECKED_AT_MS = new Date(`${consumerCvPricingFactsById.cv_nl.checkedAt}T12:00:00Z`).getTime();
const FRESH = new Date(CV_NL_CHECKED_AT_MS + DAY_MS);
const STALE = new Date(CV_NL_CHECKED_AT_MS + 46 * DAY_MS);

test("every arm uses a clean download button label while keeping the price in preview copy", () => {
  for (const variant of PRICE_COPY_VARIANTS) {
    const nlCopy = getPriceCopy(variant, "nl", FRESH);
    const enCopy = getPriceCopy(variant, "en", FRESH);
    assert.equal(nlCopy.downloadLabel, "PDF downloaden");
    assert.equal(enCopy.downloadLabel, "Download PDF");
    assert.ok(nlCopy.previewLine.includes(cvDownloadPrice.display));
    assert.ok(enCopy.previewLine.includes(cvDownloadPrice.displayEn));
  }
});

test("plain arm has no anchor caption and names the price in the preview", () => {
  const copy = getPriceCopy("plain", "nl", FRESH);
  assert.equal(copy.toolbarCaption, null);
  assert.equal(copy.pricingLead, null);
  assert.ok(copy.previewLine.startsWith(cvDownloadPrice.display));
});

test("pizza arm only claims 'less than a pizza' while the price is below a Margherita (€10,99)", () => {
  assert.ok(cvDownloadPrice.amountCents < 1099, "update the pizza copy: the price is no longer below a Margherita");
  assert.match(getPriceCopy("pizza", "nl", FRESH).toolbarCaption ?? "", /minder dan een pizza/);
});

test("competitor arm uses the verified CV.nl price while fresh and generic copy once stale", () => {
  assert.match(getPriceCopy("competitor", "nl", FRESH).toolbarCaption ?? "", /CV\.nl kost €19,99 per maand/);
  const stale = getPriceCopy("competitor", "nl", STALE);
  assert.doesNotMatch(`${stale.toolbarCaption} ${stale.previewLine} ${stale.pricingLead}`, /CV\.nl|19,99/);
});

test("English copy uses decimal points and the guard rejects unknown arms", () => {
  for (const variant of PRICE_COPY_VARIANTS) {
    const copy = getPriceCopy(variant, "en", FRESH);
    assert.doesNotMatch(`${copy.previewLine} ${copy.toolbarCaption ?? ""}`, /€\d+,\d{2}/);
  }
  assert.equal(isPriceCopyVariant("pizza"), true);
  assert.equal(isPriceCopyVariant("control"), false);
});
