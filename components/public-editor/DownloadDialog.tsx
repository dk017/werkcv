"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { getStoredAttribution, track } from "@/lib/analytics";
import { sanitizeLoginCodeInput } from "@/lib/login-context";
import { cvDownloadPrice } from "@/lib/site-content";

// Download without an account (CV-check improve flow): the email and login code are asked here, next
// to the CV, instead of on a separate login page; then straight to the claim page, which saves the CV
// to the new account and opens checkout. Payment details stay on the payment provider's page.

export type CheckSummary = { first: number; current: number; doneCount: number; total: number };

const COPY = {
  nl: {
    eyebrow: "Klaar om te downloaden",
    improvedTitle: "Je cijfer ging omhoog",
    title: "Download je cv",
    fixed: (done: number, total: number) => `${done} van ${total} verbeterpunten opgelost`,
    emailLabel: "Je e-mailadres",
    emailHint: "We mailen je een code, zo bewaar je je cv.",
    continueWithGoogle: "Doorgaan met Google",
    orWithEmail: "of met e-mailcode",
    continue: `Verder naar betalen · ${cvDownloadPrice.display}`,
    sentTo: (email: string) => `We hebben een code gestuurd naar ${email}.`,
    codeLabel: "6-cijferige code",
    confirm: "Bevestig en ga naar betalen",
    otherEmail: "Ander e-mailadres",
    working: "Bezig…",
    priceLine: "Eenmalig, geen abonnement · daarna onbeperkt aanpassen en opnieuw downloaden",
    notice: "We sturen je af en toe een bericht over je cv. Afmelden kan altijd.",
    back: "Terug naar je cv",
    requestError: "Kon geen code versturen. Controleer je e-mailadres.",
    verifyError: "De code is ongeldig of verlopen.",
    rateLimited: "Te veel pogingen. Wacht een paar minuten en probeer het opnieuw.",
    devCode: "Dev code",
  },
  en: {
    eyebrow: "Ready to download",
    improvedTitle: "Your grade went up",
    title: "Download your CV",
    fixed: (done: number, total: number) => `${done} of ${total} points fixed`,
    emailLabel: "Your email address",
    emailHint: "We email you a code, so your CV is saved.",
    continueWithGoogle: "Continue with Google",
    orWithEmail: "or with email code",
    continue: `Continue to payment · ${cvDownloadPrice.displayEn}`,
    sentTo: (email: string) => `We sent a code to ${email}.`,
    codeLabel: "6-digit code",
    confirm: "Confirm and continue to payment",
    otherEmail: "Use a different email",
    working: "Working…",
    priceLine: "One-time, no subscription · then edit and download again as often as you like",
    notice: "We occasionally email you about your CV. You can unsubscribe at any time.",
    back: "Back to your CV",
    requestError: "Could not send a code. Check your email address.",
    verifyError: "The code is invalid or expired.",
    rateLimited: "Too many attempts. Wait a few minutes and try again.",
    devCode: "Dev code",
  },
} as const;

export default function DownloadDialog({
  locale,
  claimPath,
  summary,
  onClose,
}: {
  locale: "nl" | "en";
  claimPath: string;
  summary: CheckSummary | null;
  onClose: () => void;
}) {
  const copy = COPY[locale];
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" })
      .then((res) => res.json().catch(() => null))
      .then((data: { googleOAuthEnabled?: boolean } | null) => {
        if (active && data?.googleOAuthEnabled === true) setGoogleEnabled(true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const format = (value: number) => new Intl.NumberFormat(locale === "en" ? "en-GB" : "nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
  const improved = summary && summary.current > summary.first;

  // The parent passes a new onClose on every render; a ref keeps this effect to one run per opening
  // (one login_view, focus returned once).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const viewTrackedRef = useRef(false);
  useEffect(() => {
    // Once per opening, also when React runs effects twice in development (as LoginForm does).
    if (!viewTrackedRef.current) track("login_view", { locale, nextPath: "/editor/claim" });
    viewTrackedRef.current = true;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [locale]);

  useEffect(() => {
    firstFieldRef.current?.focus();
  }, [step]);

  const requestCode = async (event: FormEvent) => {
    event.preventDefault();
    const normalizedEmail = email.trim();
    if (!normalizedEmail) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/request-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, locale }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        track("login_failed", { locale, nextPath: "/editor/claim", stage: "request_code", reason: data?.code === "INVALID_EMAIL" ? "invalid_email" : data?.code === "RATE_LIMITED" ? "rate_limited" : "server_error" });
        setError(data?.code === "RATE_LIMITED" ? copy.rateLimited : data?.error || copy.requestError);
        return;
      }
      if (data?.devCode) setDevCode(data.devCode);
      setEmail(normalizedEmail);
      track("login_code_requested", { locale, nextPath: "/editor/claim" });
      setStep("code");
    } catch {
      track("login_failed", { locale, nextPath: "/editor/claim", stage: "request_code", reason: "network_error" });
      setError(copy.requestError);
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async (event: FormEvent) => {
    event.preventDefault();
    const cleanedCode = sanitizeLoginCodeInput(code);
    setCode(cleanedCode);
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code: cleanedCode, next: claimPath, locale, attribution: getStoredAttribution() }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        track("login_failed", { locale, nextPath: "/editor/claim", stage: "verify_code", reason: data?.code === "INVALID_CODE" ? "invalid_code" : data?.code === "RATE_LIMITED" ? "rate_limited" : "server_error" });
        setError(data?.code === "RATE_LIMITED" ? copy.rateLimited : data?.error || copy.verifyError);
        setLoading(false);
        return;
      }
      track("login_verified", { locale, nextPath: "/editor/claim", isNewUser: data?.isNewUser === true });
      window.location.assign(typeof data?.redirectTo === "string" ? data.redirectTo : claimPath);
    } catch {
      track("login_failed", { locale, nextPath: "/editor/claim", stage: "verify_code", reason: "network_error" });
      setError(copy.verifyError);
      setLoading(false);
    }
  };

  return (
    <div className="werkcv-brand fixed inset-0 z-[80] flex items-center justify-center bg-[rgb(16_32_29/0.45)] p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="download-dialog-title"
        className="w-full max-w-[480px] rounded-[var(--wk-radius-lg)] bg-[var(--wk-surface)] p-6 shadow-[var(--wk-shadow-md)]"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[var(--wk-success)]">{copy.eyebrow}</p>
        <h2 id="download-dialog-title" className="mt-1 text-2xl font-extrabold text-[var(--wk-ink)]">
          {improved ? copy.improvedTitle : copy.title}
        </h2>
        {improved && summary && (
          <p className="mt-3 flex items-center gap-3">
            <span className="text-3xl font-extrabold text-[var(--wk-ink-muted)]">{format(summary.first)}</span>
            <span aria-hidden="true" className="text-xl text-[var(--wk-ink-muted)]">→</span>
            <span className="text-4xl font-extrabold text-[var(--wk-success)]">{format(summary.current)}</span>
          </p>
        )}
        {summary && summary.doneCount > 0 && <p className="mt-2 text-sm font-semibold text-[var(--wk-ink)]">✓ {copy.fixed(summary.doneCount, summary.total)}</p>}

        {step === "email" ? (
          <div className="mt-5">
            {googleEnabled ? (
              <>
                <a
                  href={`/api/auth/google/start?next=${encodeURIComponent(claimPath)}&locale=${locale}`}
                  onClick={() => track("cta_clicked", { location: "download_dialog", label: "google_oauth_start" })}
                  className="flex w-full items-center justify-center gap-2.5 rounded-[10px] border border-[var(--wk-border-strong)] bg-white px-4 py-3 text-sm font-bold text-[var(--wk-ink)] transition-colors hover:bg-[var(--wk-surface-subtle)]"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.65Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.1A12 12 0 0 0 12 24Z" />
                    <path fill="#FBBC05" d="M5.27 14.28A7.21 7.21 0 0 1 4.9 12c0-.79.14-1.56.37-2.28v-3.1H1.26A12 12 0 0 0 0 12c0 1.94.46 3.77 1.26 5.38l4.01-3.1Z" />
                    <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.26 6.62l4.01 3.1c.95-2.85 3.6-4.96 6.73-4.96Z" />
                  </svg>
                  <span>{copy.continueWithGoogle}</span>
                </a>
                <div className="my-3 flex items-center">
                  <div className="flex-grow border-t border-[var(--wk-border)]" />
                  <span className="mx-3 shrink-0 text-xs font-medium text-[var(--wk-ink-muted)]">{copy.orWithEmail}</span>
                  <div className="flex-grow border-t border-[var(--wk-border)]" />
                </div>
              </>
            ) : null}
            <form onSubmit={requestCode}>
              <label className="block text-sm font-bold text-[var(--wk-ink)]" htmlFor="download-dialog-email">
                {copy.emailLabel}
              </label>
              <p className="text-xs text-[var(--wk-ink-muted)]">{copy.emailHint}</p>
              <input
                ref={firstFieldRef}
                id="download-dialog-email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={locale === "en" ? "you@example.com" : "jij@voorbeeld.nl"}
                className="wk-input mt-2 w-full"
              />
              {error && <p role="alert" className="mt-2 text-sm text-[var(--wk-danger)]">{error}</p>}
              <button type="submit" disabled={loading} className="wk-button wk-button-primary mt-3 w-full justify-center py-3 text-base">
                {loading ? copy.working : copy.continue}
              </button>
            </form>
          </div>
        ) : (
          <form onSubmit={verifyCode} className="mt-5">
            <p className="text-sm text-[var(--wk-ink)]">{copy.sentTo(email)}</p>
            <label className="mt-3 block text-sm font-bold text-[var(--wk-ink)]" htmlFor="download-dialog-code">
              {copy.codeLabel}
            </label>
            <input
              ref={firstFieldRef}
              id="download-dialog-code"
              required
              pattern="\d{6}"
              maxLength={6}
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(event) => setCode(sanitizeLoginCodeInput(event.target.value))}
              placeholder="123456"
              className="wk-input mt-2 w-full tracking-[0.3em]"
            />
            {devCode && <p className="mt-1 text-xs text-[var(--wk-ink-muted)]">{copy.devCode}: {devCode}</p>}
            {error && <p role="alert" className="mt-2 text-sm text-[var(--wk-danger)]">{error}</p>}
            <button type="submit" disabled={loading} className="wk-button wk-button-primary mt-3 w-full justify-center py-3 text-base">
              {loading ? copy.working : copy.confirm}
            </button>
            <button type="button" className="mt-2 text-sm font-semibold text-[var(--wk-ink-muted)] underline underline-offset-4" onClick={() => { setStep("email"); setCode(""); setError(null); }}>
              {copy.otherEmail}
            </button>
          </form>
        )}

        <p className="mt-3 text-center text-xs text-[var(--wk-ink-muted)]">{copy.priceLine}</p>
        <p className="mt-1 text-center text-xs text-[var(--wk-ink-muted)]">{copy.notice}</p>
        <p className="mt-4 text-center">
          <button type="button" className="wk-button wk-button-secondary wk-button-small" onClick={onClose}>
            {copy.back}
          </button>
        </p>
      </div>
    </div>
  );
}
