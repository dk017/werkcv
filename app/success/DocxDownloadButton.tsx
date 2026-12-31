"use client";

import { useState } from "react";
import { downloadDocxResponse } from "@/lib/pdf-download";

type Props = {
  cvId: string;
  language: "nl" | "en";
  className?: string;
};

export default function DocxDownloadButton({ cvId, language, className }: Props) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const tr = (dutch: string, english: string) => (language === "en" ? english : dutch);

  const handleDownload = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/cv/docx?cvId=${encodeURIComponent(cvId)}`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      await downloadDocxResponse(response);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={handleDownload}
        disabled={busy}
        className={className}
      >
        {busy
          ? tr("Word-bestand maken…", "Preparing Word file…")
          : tr("Download als Word (.docx)", "Download as Word (.docx)")}
      </button>
      {failed ? (
        <p role="alert" className="mt-2 text-xs font-medium text-red-700">
          {tr(
            "Word-download mislukt. Probeer opnieuw of open je CV in de editor.",
            "Word download failed. Please try again or open your CV in the editor.",
          )}
        </p>
      ) : null}
    </div>
  );
}
