"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { downloadPdfResponse } from "@/lib/pdf-download";

export default function PdfDownloadButton({
  cvId,
  language,
  className,
  autoDownload = false,
}: {
  cvId: string;
  language: "nl" | "en";
  className: string;
  autoDownload?: boolean;
}) {
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [error, setError] = useState(false);

  const download = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(false);
    const properties = { cvId, uiLanguage: language, source: "payment_success" };
    track("pdf_download_started", properties);
    try {
      const response = await fetch(`/api/pdf?cvId=${encodeURIComponent(cvId)}`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      await downloadPdfResponse(response);
      setDownloaded(true);
      track("pdf_download_completed", properties);
    } catch {
      setError(true);
      track("pdf_download_failed", properties);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [cvId, language]);

  useEffect(() => {
    if (!autoDownload) return;
    const key = `werkcv_auto_dl_${cvId}`;
    try {
      if (window.sessionStorage.getItem(key) === "1") return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Proceed once if sessionStorage is blocked.
    }
    void download();
  }, [autoDownload, cvId, download]);

  return (
    <>
      <button type="button" className={className} disabled={loading} onClick={() => void download()}>
        {loading
          ? (language === "en" ? "Preparing PDF…" : "PDF voorbereiden…")
          : downloaded
            ? (language === "en" ? "Download PDF again" : "PDF opnieuw downloaden")
            : (language === "en" ? "Download PDF" : "PDF downloaden")}
      </button>
      {downloaded && !error && (
        <p className="mt-2 text-xs font-medium text-emerald-700" role="status">
          {language === "en"
            ? "Your PDF download has started."
            : "Je PDF-download is gestart."}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {language === "en"
            ? "Your PDF could not be downloaded. Please try again or return to the editor. You do not need to pay again."
            : "Je PDF kon niet worden gedownload. Probeer opnieuw of ga terug naar de editor. Je hoeft niet opnieuw te betalen."}
        </p>
      )}
    </>
  );
}
