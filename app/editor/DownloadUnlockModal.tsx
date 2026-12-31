"use client";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import CustomerQuote from "@/components/CustomerQuote";
import {
  cvDownloadPrice,
  jobPassPrice,
  profilePhotoBumpPrice,
  profilePhotoPrice,
} from "@/lib/site-content";
import type { CheckoutPlan } from "./CheckoutPlanSheet";

export type DownloadUnlockSelection = {
  plan: CheckoutPlan;
  includeProfilePhoto: boolean;
};

type DownloadUnlockModalProps = {
  uiLanguage: "nl" | "en";
  busy: boolean;
  priceAnchorLine?: string | null;
  jobPassOffered?: boolean;
  profilePhotoBumpOffered?: boolean;
  onContinue: (selection: DownloadUnlockSelection) => void;
  onClose: (reason: "later_button" | "close_button" | "overlay", selection: DownloadUnlockSelection) => void;
};

function formatEur(amountCents: number, en: boolean): string {
  const euros = (amountCents / 100).toFixed(2);
  return en ? `€${euros}` : `€${euros.replace(".", ",")}`;
}

/**
 * Unified pre-checkout unlock modal shown when an authenticated user clicks Download on an unpaid CV.
 * Presents Single CV (€9.95, PDF + Word .docx) alongside the 90-day Complete Application Pack (€19.95,
 * unlimited CVs + Word .docx + matching Cover Letter PDF) and an optional +€6.95 AI Profile Photo bump.
 */
export default function DownloadUnlockModal({
  uiLanguage,
  busy,
  priceAnchorLine,
  jobPassOffered = false,
  profilePhotoBumpOffered = false,
  onContinue,
  onClose,
}: DownloadUnlockModalProps) {
  const titleId = useId();
  const en = uiLanguage === "en";
  const [plan, setPlan] = useState<CheckoutPlan>("cv-download");
  const [includeProfilePhoto, setIncludeProfilePhoto] = useState(false);

  const singlePrice = en ? cvDownloadPrice.displayEn : cvDownloadPrice.display;
  const passPrice = en ? jobPassPrice.displayEn : jobPassPrice.display;
  const bumpPrice = en ? profilePhotoBumpPrice.displayEn : profilePhotoBumpPrice.display;
  const regularPhotoPrice = en ? profilePhotoPrice.displayEn : profilePhotoPrice.display;

  const baseAmountCents = plan === "job-pass" && jobPassOffered
    ? jobPassPrice.amountCents
    : cvDownloadPrice.amountCents;
  const totalAmountCents = baseAmountCents + (includeProfilePhoto && profilePhotoBumpOffered ? profilePhotoBumpPrice.amountCents : 0);
  const totalFormatted = formatEur(totalAmountCents, en);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        onClose("close_button", { plan, includeProfilePhoto });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, includeProfilePhoto, onClose, plan]);

  const singleBenefits = en
    ? [
        "Clean, Dutch-market ATS PDF + editable Word (.docx) without watermark",
        "Switch templates, edit, and re-download this CV anytime",
        "One-time payment — never a monthly subscription or auto-renewal",
      ]
    : [
        "Strakke, ATS-vriendelijke PDF + bewerkbaar Word (.docx)",
        "Pas dit cv daarna onbeperkt aan en download opnieuw",
        "Eenmalig betalen — geen abonnement of automatische verlenging",
      ];

  const paymentMethods = en
    ? "Card · Apple Pay · Google Pay · iDEAL · Bancontact"
    : "iDEAL · Bancontact · Apple Pay · Google Pay · Creditcard";

  const providerNote = en
    ? "Secure checkout via Dodo Payments (shown as DODO on your statement)."
    : "Veilig afrekenen via Dodo Payments (ook zichtbaar op je bankafschrift).";

  const selection: DownloadUnlockSelection = {
    plan: jobPassOffered ? plan : "cv-download",
    includeProfilePhoto: profilePhotoBumpOffered && includeProfilePhoto,
  };

  const modalContent = (
    <div
      className="fixed inset-0 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-5"
      style={{ zIndex: 9999 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose("overlay", selection);
      }}
    >
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-emerald-700">
              {en ? "Ready to download · No subscription" : "Klaar om te downloaden · Geen abonnement"}
            </p>
            <h2 id={titleId} className="mt-1 text-xl font-extrabold text-slate-900">
              {jobPassOffered
                ? en ? "Choose your one-time download" : "Kies je eenmalige download"
                : en ? "Download your ATS-ready CV" : "Download je ATS-vriendelijke CV"}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onClose("close_button", selection)}
            disabled={busy}
            aria-label={en ? "Close" : "Sluiten"}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
          >
            ×
          </button>
        </div>

        {jobPassOffered ? (
          <fieldset className="mt-4 space-y-3">
            <legend className="sr-only">
              {en ? "Choose what to pay for" : "Kies waarvoor je betaalt"}
            </legend>

            {/* Tier 1: Single CV */}
            <label
              className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors ${
                plan === "cv-download"
                  ? "border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <input
                type="radio"
                name="checkout-plan"
                value="cv-download"
                checked={plan === "cv-download"}
                onChange={() => setPlan("cv-download")}
                className="mt-1 h-4 w-4 accent-emerald-600"
              />
              <span className="flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-extrabold text-slate-900">
                    {en ? "Single CV" : "Enkel CV"}
                  </span>
                  <span className="text-lg font-extrabold text-slate-950">{singlePrice}</span>
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                  {en
                    ? "PDF + editable Word (.docx) for this CV. Unlimited future edits & re-downloads. One-time."
                    : "PDF + bewerkbaar Word (.docx) voor dit cv. Later onbeperkt aanpassen en opnieuw downloaden. Eenmalig."}
                </span>
              </span>
            </label>

            {/* Tier 2: 90-day Complete Application Pack */}
            <label
              className={`relative flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors ${
                plan === "job-pass"
                  ? "border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <span className="absolute -top-2.5 right-3 rounded-full bg-amber-300 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-950">
                {en ? "Best value · 90 days" : "Beste keuze · 90 dagen"}
              </span>
              <input
                type="radio"
                name="checkout-plan"
                value="job-pass"
                checked={plan === "job-pass"}
                onChange={() => setPlan("job-pass")}
                className="mt-1 h-4 w-4 accent-emerald-600"
              />
              <span className="flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-extrabold text-slate-900">
                    {en ? "Complete Application Pack" : "Compleet Sollicitatiepakket"}
                  </span>
                  <span className="text-lg font-extrabold text-slate-950">{passPrice}</span>
                </span>
                <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                  <li className="flex items-start gap-1.5">
                    <span aria-hidden="true" className="font-extrabold text-emerald-600">✓</span>
                    <span>
                      {en
                        ? `Unlimited tailored CVs for ${jobPassPrice.days} days (PDF + Word .docx)`
                        : `${jobPassPrice.days} dagen onbeperkt CV's op maat per vacature (PDF + Word .docx)`}
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span aria-hidden="true" className="font-extrabold text-emerald-600">✓</span>
                    <span>
                      {en
                        ? "Matching Cover Letter PDF in the same CV design"
                        : "Bijpassende sollicitatiebrief als PDF in dezelfde CV-stijl"}
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span aria-hidden="true" className="font-extrabold text-emerald-600">✓</span>
                    <span>
                      {en
                        ? "One-time payment — automatically stops, never renews"
                        : "Eenmalige betaling — stopt automatisch, verlengt nooit"}
                    </span>
                  </li>
                </ul>
              </span>
            </label>
          </fieldset>
        ) : (
          <>
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-bold text-slate-800">
                  {en ? "One-time download (PDF + Word)" : "Eenmalige download (PDF + Word)"}
                </span>
                <span className="text-2xl font-extrabold text-slate-950">{singlePrice}</span>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-600">
                {priceAnchorLine || (en ? "No subscription · Instant PDF & Word download" : "Geen abonnement · Direct je PDF & Word downloaden")}
              </p>
            </div>

            <ul className="mt-4 space-y-2 text-sm text-slate-700">
              {singleBenefits.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-0.5 font-extrabold text-emerald-600">✓</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        {/* Order Bump: +€6.95 AI Profile Photo */}
        {profilePhotoBumpOffered ? (
          <label
            className={`mt-3.5 flex cursor-pointer items-start gap-3 rounded-xl border-2 border-dashed p-3.5 transition-colors ${
              includeProfilePhoto
                ? "border-teal-600 bg-teal-50/80"
                : "border-teal-300 bg-teal-50/40 hover:border-teal-400"
            }`}
          >
            <input
              type="checkbox"
              checked={includeProfilePhoto}
              onChange={(event) => setIncludeProfilePhoto(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-teal-700"
            />
            <span className="flex-1">
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wide text-teal-900">
                  {en ? "+ Add AI Studio Headshot" : "+ Voeg AI Profielfoto toe"}
                </span>
                <span className="text-sm font-extrabold text-teal-950">
                  +{bumpPrice}{" "}
                  <span className="text-xs font-medium text-slate-500 line-through">{regularPhotoPrice}</span>
                </span>
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-slate-700">
                {en
                  ? "Turn a normal selfie into 4 studio-quality CV & LinkedIn portraits. Apply straight to this CV in 1 click."
                  : "Maak van een gewone selfie 4 studio-kwaliteit portretten voor je CV & LinkedIn. Met 1 klik in dit CV."}
              </span>
            </span>
          </label>
        ) : null}

        <CustomerQuote locale={uiLanguage} variant="compact" className="mt-4" />

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onContinue(selection)}
            disabled={busy}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-lg border border-emerald-700 bg-emerald-600 px-4 text-sm font-extrabold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy
              ? en ? "Opening secure checkout..." : "Veilige betaling openen..."
              : en ? `Continue to payment · ${totalFormatted}` : `Verder naar betalen · ${totalFormatted}`}
          </button>
          <p className="text-center text-[11px] font-medium text-slate-500">{paymentMethods}</p>
          <p className="text-center text-[11px] text-slate-500">{providerNote}</p>
          <button
            type="button"
            onClick={() => onClose("later_button", selection)}
            disabled={busy}
            className="mt-1 rounded-md px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
          >
            {en ? "Back to editor" : "Terug naar editor"}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
}
