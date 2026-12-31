"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getStoredAttribution, track } from "@/lib/analytics";
import { normalizeAnalyticsPath } from "@/lib/analytics-paths";
import { readEnglishRoleExampleSourceFromPath } from "@/lib/english-role-examples";
import { resolveLoginContext, sanitizeLoginCodeInput, type LoginContextKind } from "@/lib/login-context";
import { cvDownloadPrice } from "@/lib/site-content";

const RESEND_COOLDOWN_SECONDS = 30;

const loginCopy = {
  nl: {
    eyebrow: "Je cv-editor staat klaar",
    title: "Open je gratis cv-editor",
    intro: "Geen wachtwoord nodig. Vul je e-mailadres in voor een eenmalige inlogcode, zodat je cv veilig bewaard blijft.",
    emailLabel: "E-mailadres",
    emailPlaceholder: "jij@voorbeeld.nl",
    sendCode: "Stuur inlogcode en start gratis",
    sendCodeClaimResume: "Stuur code en open mijn cv",
    sendCodeClaimDownload: "Stuur code en ga naar download",
    sendCodeAgency: "Stuur code en ga verder",
    sending: "Bezig...",
    sentTo: "Code gestuurd naar",
    codeLabel: "6-cijferige code",
    spamHint: "Geen mail ontvangen? Controleer je spammap.",
    resendCode: "Code opnieuw versturen",
    resendWait: (seconds: number) => `Opnieuw versturen over ${seconds}s`,
    resentNotice: "Nieuwe code verstuurd.",
    verify: "Open mijn cv-editor",
    otherEmail: "Ander e-mailadres gebruiken",
    continueWithGoogle: "Doorgaan met Google",
    orWithEmail: "of met e-mailcode",
    googleFailed: "Inloggen met Google is niet gelukt. Probeer opnieuw of gebruik een e-mailcode.",
    requestError: "Kon geen login code versturen.",
    verifyError: "Code is ongeldig of verlopen.",
    rateLimited: "Te veel pogingen. Wacht een paar minuten en probeer het opnieuw.",
    devCode: "Dev code",
    proof: ["Gratis bouwen", "Geen wachtwoord", "Geen abonnement"],
    reassurance: `Gratis starten & bekijken · PDF eenmalig ${cvDownloadPrice.display} · Geen betaalgegevens nu`,
    emailNotice: "We sturen je af en toe een bericht over je cv. Afmelden kan altijd.",
    exampleEyebrow: "Je voorbeeld staat klaar",
    exampleTitle: "Sla dit voorbeeld op en open de editor",
    exampleIntro: "Stuur jezelf een eenmalige code. Daarna zetten we dit voorbeeld direct klaar in jouw cv-editor.",
    editorUploadEyebrow: "Bestaand cv uploaden",
    editorUploadTitle: "Open de editor en upload je cv",
    editorUploadIntro: "Geen wachtwoord nodig. Na deze eenmalige code openen we direct het uploadscherm voor je PDF of Word-cv.",
    editorUploadVerify: "Ga verder met cv uploaden",
    claimResumeEyebrow: "Je geüploade cv staat klaar",
    claimResumeTitle: "Open je geüploade cv in de editor",
    claimResumeIntro: "We hebben je cv al ingelezen. Stuur jezelf een eenmalige code om je ingevulde cv direct te bewerken en templates te vergelijken.",
    claimResumeVerify: "Open mijn ingevulde cv",
    claimDownloadEyebrow: "Je cv staat klaar",
    claimDownloadTitle: "Bevestig je e-mail en ga naar download",
    claimDownloadIntro: "Je concept blijft bewaard in deze browser. Na deze eenmalige code koppelen we je cv aan je account en ga je verder naar je PDF-download.",
    claimDownloadVerify: "Bevestig en ga naar download",
    translatorUploadEyebrow: "Je PDF-upload staat klaar",
    translatorUploadTitle: "Log in en ga verder met je PDF",
    translatorUploadIntro: "Na het inloggen ga je terug naar de vertaler. Selecteer daar je PDF om direct verder te gaan.",
    translatorUploadVerify: "Ga verder met PDF uploaden",
    agencyEyebrow: "MatchPack-werkruimte staat klaar",
    agencyTitle: "Ga verder naar je Agency-werkruimte",
    agencyIntro: "Gebruik hetzelfde e-mailadres als bij je Agency-billing tier. Je persoonlijke cv's en MatchPack-documenten blijven gescheiden.",
    agencyVerify: "Open mijn MatchPack-werkruimte",
    agencyReassurance: "Je komt alleen in de gedeelde Agency-werkruimte waarvoor je toegang hebt.",
  },
  en: {
    eyebrow: "Your CV editor is ready",
    title: "Open your free CV editor",
    intro: "No password needed. Enter your email for a one-time sign-in code so your CV stays saved.",
    emailLabel: "Email address",
    emailPlaceholder: "you@example.com",
    sendCode: "Send code and start free",
    sendCodeClaimResume: "Send code and open my CV",
    sendCodeClaimDownload: "Send code and continue to download",
    sendCodeAgency: "Send code and continue",
    sending: "Working...",
    sentTo: "Code sent to",
    codeLabel: "6-digit code",
    spamHint: "Didn't receive the email? Check your spam folder.",
    resendCode: "Resend code",
    resendWait: (seconds: number) => `Resend available in ${seconds}s`,
    resentNotice: "New code sent.",
    verify: "Open my CV editor",
    otherEmail: "Use a different email address",
    continueWithGoogle: "Continue with Google",
    orWithEmail: "or with email code",
    googleFailed: "Google sign-in did not complete. Please try again or use an email code.",
    requestError: "Could not send the login code.",
    verifyError: "The code is invalid or expired.",
    rateLimited: "Too many attempts. Wait a few minutes and try again.",
    devCode: "Dev code",
    proof: ["Free to build", "No password", "No subscription"],
    reassurance: `Free to build & preview · Final PDF one-time ${cvDownloadPrice.displayEn} · No card needed now`,
    emailNotice: "We occasionally email you about your CV. You can unsubscribe at any time.",
    exampleEyebrow: "Your example is ready",
    exampleTitle: "Save this example and open the editor",
    exampleIntro: "Send yourself a one-time code. Then we will open this example directly in your CV editor.",
    editorUploadEyebrow: "Upload your existing CV",
    editorUploadTitle: "Open the editor and upload your CV",
    editorUploadIntro: "No password needed. After this one-time code, we open the upload screen for your PDF or Word CV right away.",
    editorUploadVerify: "Continue to CV upload",
    claimResumeEyebrow: "Your uploaded CV is ready",
    claimResumeTitle: "Open your uploaded CV in the editor",
    claimResumeIntro: "We already parsed your CV. Send yourself a one-time code to edit it and compare templates right away.",
    claimResumeVerify: "Open my uploaded CV",
    claimDownloadEyebrow: "Your CV is ready",
    claimDownloadTitle: "Confirm your email to download",
    claimDownloadIntro: "Your draft is saved in this browser. After this one-time code, we attach your CV to your account and continue to your PDF download.",
    claimDownloadVerify: "Confirm and continue to download",
    translatorUploadEyebrow: "Your PDF upload is ready",
    translatorUploadTitle: "Sign in and continue with your PDF",
    translatorUploadIntro: "After sign-in, you’ll return to the translator. Select your PDF there to continue immediately.",
    translatorUploadVerify: "Continue PDF upload",
    agencyEyebrow: "Your MatchPack workspace is ready",
    agencyTitle: "Continue to your Agency workspace",
    agencyIntro: "Use the same email address as your Agency billing tier. Your personal CVs and MatchPack documents stay separate.",
    agencyVerify: "Open my MatchPack workspace",
    agencyReassurance: "You will only enter the shared Agency workspace you are entitled to use.",
  },
};

function getContextCopy(context: LoginContextKind, copy: (typeof loginCopy)["nl"] | (typeof loginCopy)["en"]) {
  switch (context) {
    case "agency":
      return {
        eyebrow: copy.agencyEyebrow,
        title: copy.agencyTitle,
        intro: copy.agencyIntro,
        sendCode: copy.sendCodeAgency,
        verify: copy.agencyVerify,
        reassurance: copy.agencyReassurance,
      };
    case "claim_download":
      return {
        eyebrow: copy.claimDownloadEyebrow,
        title: copy.claimDownloadTitle,
        intro: copy.claimDownloadIntro,
        sendCode: copy.sendCodeClaimDownload,
        verify: copy.claimDownloadVerify,
        reassurance: copy.reassurance,
      };
    case "claim_resume":
      return {
        eyebrow: copy.claimResumeEyebrow,
        title: copy.claimResumeTitle,
        intro: copy.claimResumeIntro,
        sendCode: copy.sendCodeClaimResume,
        verify: copy.claimResumeVerify,
        reassurance: copy.reassurance,
      };
    case "translator_upload":
      return {
        eyebrow: copy.translatorUploadEyebrow,
        title: copy.translatorUploadTitle,
        intro: copy.translatorUploadIntro,
        sendCode: copy.sendCode,
        verify: copy.translatorUploadVerify,
        reassurance: copy.reassurance,
      };
    case "editor_upload":
      return {
        eyebrow: copy.editorUploadEyebrow,
        title: copy.editorUploadTitle,
        intro: copy.editorUploadIntro,
        sendCode: copy.sendCode,
        verify: copy.editorUploadVerify,
        reassurance: copy.reassurance,
      };
    case "example":
      return {
        eyebrow: copy.exampleEyebrow,
        title: copy.exampleTitle,
        intro: copy.exampleIntro,
        sendCode: copy.sendCode,
        verify: copy.verify,
        reassurance: copy.reassurance,
      };
    default:
      return {
        eyebrow: copy.eyebrow,
        title: copy.title,
        intro: copy.intro,
        sendCode: copy.sendCode,
        verify: copy.verify,
        reassurance: copy.reassurance,
      };
  }
}

type LoginFormProps = {
  initialNext: string;
  initialLocale?: keyof typeof loginCopy;
  googleEnabled?: boolean;
  initialError?: "google_failed";
};

export default function LoginForm({
  initialNext,
  initialLocale,
  googleEnabled = false,
  initialError,
}: LoginFormProps) {
  const router = useRouter();
  const [next] = useState(initialNext);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resentNotice, setResentNotice] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    if (initialError !== "google_failed") return null;
    const resolvedLocale = initialLocale || (normalizeAnalyticsPath(initialNext).startsWith("/en") ? "en" : "nl");
    return loginCopy[resolvedLocale].googleFailed;
  });
  const [devCode, setDevCode] = useState<string | null>(null);
  const loginViewTrackedRef = useRef(false);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const nextPath = normalizeAnalyticsPath(next);
  const locale = initialLocale || (nextPath.startsWith("/en") ? "en" : "nl");
  const copy = loginCopy[locale];
  const englishRoleExampleSource = readEnglishRoleExampleSourceFromPath(next);
  const roleSlug = englishRoleExampleSource?.roleSlug;
  const entryMethod = englishRoleExampleSource?.entryMethod;
  const roleExampleAnalytics = roleSlug && entryMethod
    ? { roleSlug, entryMethod }
    : {};
  const loginContext = resolveLoginContext({
    next,
    nextPath,
    entryMethod: entryMethod ?? null,
  });
  const contextCopy = getContextCopy(loginContext, copy);

  useEffect(() => {
    if (loginViewTrackedRef.current) return;
    track("login_view", {
      locale,
      nextPath,
      ...(roleSlug && entryMethod ? { roleSlug, entryMethod } : {}),
    });
    loginViewTrackedRef.current = true;
  }, [entryMethod, locale, nextPath, roleSlug]);

  useEffect(() => {
    if (step === "code") {
      codeInputRef.current?.focus();
    }
  }, [step]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const sendLoginCode = async (isResend: boolean) => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail) return;
    if (isResend) {
      setResending(true);
    } else {
      setLoading(true);
    }
    setError(null);
    setResentNotice(false);
    setDevCode(null);
    try {
      const response = await fetch("/api/auth/request-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, locale }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        track("login_failed", {
          locale,
          nextPath,
          stage: "request_code",
          reason: data?.code === "INVALID_EMAIL" ? "invalid_email" : data?.code === "RATE_LIMITED" ? "rate_limited" : "server_error",
        });
        setError(data?.code === "RATE_LIMITED" ? copy.rateLimited : data?.error || copy.requestError);
        return;
      }
      if (data?.devCode) {
        setDevCode(data.devCode);
      }
      setEmail(normalizedEmail);
      track("login_code_requested", { locale, nextPath, ...roleExampleAnalytics });
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      if (isResend) {
        setResentNotice(true);
        codeInputRef.current?.focus();
      } else {
        setStep("code");
      }
    } catch {
      track("login_failed", { locale, nextPath, stage: "request_code", reason: "network_error" });
      setError(copy.requestError);
    } finally {
      setLoading(false);
      setResending(false);
    }
  };

  const requestCode = async (e: FormEvent) => {
    e.preventDefault();
    await sendLoginCode(false);
  };

  const verifyCode = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedCode = sanitizeLoginCodeInput(code);
    setCode(cleanedCode);
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          code: cleanedCode,
          next,
          locale,
          attribution: getStoredAttribution(),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        track("login_failed", {
          locale,
          nextPath,
          stage: "verify_code",
          reason: data?.code === "INVALID_CODE" ? "invalid_code" : data?.code === "RATE_LIMITED" ? "rate_limited" : "server_error",
        });
        setError(data?.code === "RATE_LIMITED" ? copy.rateLimited : data?.error || copy.verifyError);
        return;
      }
      track("login_verified", {
        locale,
        nextPath,
        isNewUser: data?.isNewUser === true,
        ...roleExampleAnalytics,
      });
      router.replace(typeof data?.redirectTo === "string" ? data.redirectTo : nextPath);
    } catch {
      track("login_failed", { locale, nextPath, stage: "verify_code", reason: "network_error" });
      setError(copy.verifyError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#eef3f1] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-6">
        <div className="mb-5">
          <Link href={locale === "en" ? "/en" : "/"} className="font-semibold text-lg text-slate-900">
            Werk<span className="bg-emerald-200 px-1 rounded-sm">CV</span>.nl
          </Link>
          <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700">
            {contextCopy.eyebrow}
          </p>
          <h1 className="text-xl font-semibold text-slate-900 mt-2">
            {contextCopy.title}
          </h1>
          <p className="text-sm text-slate-600 mt-1.5">
            {contextCopy.intro}
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {copy.proof.map((item) => (
              <div key={item} className="rounded-md border border-slate-200 bg-slate-50 px-2 py-2 text-center text-[11px] font-semibold text-slate-700">
                {item}
              </div>
            ))}
          </div>
          <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-950">
            {contextCopy.reassurance}
          </p>
        </div>

        {step === "email" ? (
          <div className="space-y-4">
            {googleEnabled ? (
              <>
                <a
                  href={`/api/auth/google/start?next=${encodeURIComponent(next)}&locale=${locale}`}
                  onClick={() => track("cta_clicked", { location: "login_form", label: "google_oauth_start" })}
                  className="flex w-full items-center justify-center gap-2.5 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs transition-colors hover:bg-slate-50"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.65Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.1A12 12 0 0 0 12 24Z" />
                    <path fill="#FBBC05" d="M5.27 14.28A7.21 7.21 0 0 1 4.9 12c0-.79.14-1.56.37-2.28v-3.1H1.26A12 12 0 0 0 0 12c0 1.94.46 3.77 1.26 5.38l4.01-3.1Z" />
                    <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.26 6.62l4.01 3.1c.95-2.85 3.6-4.96 6.73-4.96Z" />
                  </svg>
                  <span>{copy.continueWithGoogle}</span>
                </a>
                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="mx-3 shrink-0 text-xs font-medium text-slate-400">{copy.orWithEmail}</span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>
              </>
            ) : null}
            <form onSubmit={requestCode} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                  {copy.emailLabel}
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                  placeholder={copy.emailPlaceholder}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-emerald-600 text-white py-2.5 rounded-md font-semibold border border-emerald-700 hover:bg-emerald-700 transition-colors disabled:opacity-60"
              >
                {loading ? copy.sending : contextCopy.sendCode}
              </button>
              <p className="text-xs text-slate-500">{copy.emailNotice}</p>
            </form>
          </div>
        ) : (
          <form onSubmit={verifyCode} className="space-y-4">
            <div data-clarity-mask="true" className="text-sm text-slate-600">
              {copy.sentTo} <strong>{email}</strong>.
            </div>
            <div>
              <label htmlFor="login-code" className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                {copy.codeLabel}
              </label>
              <input
                ref={codeInputRef}
                id="login-code"
                value={code}
                onChange={(e) => setCode(sanitizeLoginCodeInput(e.target.value))}
                required
                pattern="\d{6}"
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm tracking-[0.25em] outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                placeholder="123456"
              />
              <p className="mt-1.5 text-xs text-slate-500">{copy.spamHint}</p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-emerald-600 text-white py-2.5 rounded-md font-semibold border border-emerald-700 hover:bg-emerald-700 transition-colors disabled:opacity-60"
            >
              {loading ? copy.sending : contextCopy.verify}
            </button>
            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => void sendLoginCode(true)}
                disabled={resending || resendCooldown > 0}
                className="font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-900 disabled:text-slate-400 disabled:no-underline"
              >
                {resending
                  ? copy.sending
                  : resendCooldown > 0
                    ? copy.resendWait(resendCooldown)
                    : copy.resendCode}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setError(null);
                  setResentNotice(false);
                  setResendCooldown(0);
                }}
                className="font-semibold text-slate-600 underline underline-offset-2 hover:text-slate-900"
              >
                {copy.otherEmail}
              </button>
            </div>
            {resentNotice && (
              <div role="status" aria-live="polite" className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
                {copy.resentNotice}
              </div>
            )}
            {devCode && (
              <div className="text-xs text-amber-900 bg-amber-100 border border-amber-300 rounded-md px-3 py-2">
                {copy.devCode}: <strong>{devCode}</strong>
              </div>
            )}
          </form>
        )}

        {error && (
          <div role="alert" className="mt-4 text-sm text-rose-800 bg-rose-100 border border-rose-300 rounded-md px-3 py-2">
            {error}
          </div>
        )}
      </div>
    </main>
  );
}
