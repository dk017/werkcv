import type { CVData } from "@/lib/cv";
import { getResumeLanguage } from "@/lib/resume-language";
import { getThemeForTemplate } from "@/lib/templates";
import { getDefaultThemeId, templateRegistry } from "@/lib/templates/registry";
import { escapeHtml } from "@/lib/templates/html/utils";
import { generatePDFFromHTML } from "@/lib/pdf";

export type CoverLetterPdfInput = {
  cvData: CVData;
  templateId: string;
  colorThemeId?: string | null;
  coverLetter: string;
  targetRole?: string;
  companyName?: string;
  date?: Date;
};

export function buildCoverLetterHTML({
  cvData,
  templateId,
  colorThemeId,
  coverLetter,
  targetRole,
  companyName,
  date = new Date(),
}: CoverLetterPdfInput): string {
  const lang = getResumeLanguage(cvData);
  const en = lang === "en";
  const theme = getThemeForTemplate(
    templateRegistry,
    templateId,
    colorThemeId || getDefaultThemeId(templateId),
  );
  const p = cvData.personal;
  const fullName = p.name?.trim() || (en ? "Applicant" : "Sollicitant");
  const subtitle = targetRole?.trim() || p.title?.trim() || "";
  const contactItems = [p.email, p.phone, p.location, p.linkedIn, p.website]
    .map((v) => v?.trim())
    .filter((v): v is string => Boolean(v));

  const formattedDate = date.toLocaleDateString(en ? "en-GB" : "nl-NL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const dateLine = p.location?.trim() ? `${p.location.trim()}, ${formattedDate}` : formattedDate;

  const subjectParts = [
    en ? "Application" : "Sollicitatie",
    subtitle ? (en ? `for ${subtitle}` : subtitle) : "",
    companyName?.trim() ? (en ? `at ${companyName.trim()}` : `bij ${companyName.trim()}`) : "",
  ].filter(Boolean);
  const subjectLine = subjectParts.length > 1 ? subjectParts.join(" ") : "";

  const paragraphs = coverLetter
    .trim()
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p class="cl-paragraph">${escapeHtml(block).replace(/\n/g, "<br/>")}</p>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="${en ? "en" : "nl"}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(fullName)} — ${en ? "Cover Letter" : "Sollicitatiebrief"}</title>
  <style>
    @page {
      size: A4;
      margin: 20mm 22mm 20mm 22mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: ${theme.text || "#1e293b"};
      background: #ffffff;
      font-size: 11pt;
      line-height: 1.6;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .cl-accent-bar {
      height: 5px;
      width: 100%;
      background-color: ${theme.primary};
      border-radius: 2px;
      margin-bottom: 18px;
    }
    .cl-header {
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 16px;
      margin-bottom: 24px;
    }
    .cl-name {
      margin: 0;
      font-size: 22pt;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #0f172a;
      line-height: 1.15;
    }
    .cl-role {
      margin: 4px 0 0 0;
      font-size: 11.5pt;
      font-weight: 600;
      color: ${theme.primary};
    }
    .cl-contact {
      margin-top: 10px;
      display: flex;
      flex-wrap: wrap;
      gap: 6px 14px;
      font-size: 9.5pt;
      color: ${theme.textMuted || "#475569"};
    }
    .cl-meta {
      margin-bottom: 20px;
      font-size: 10pt;
      color: ${theme.textMuted || "#475569"};
    }
    .cl-company {
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 4px;
    }
    .cl-subject {
      margin: 0 0 18px 0;
      font-size: 11pt;
      font-weight: 700;
      color: ${theme.primary};
    }
    .cl-paragraph {
      margin: 0 0 12px 0;
      white-space: normal;
      orphans: 3;
      widows: 3;
    }
  </style>
</head>
<body>
  <div class="cl-accent-bar"></div>
  <header class="cl-header">
    <h1 class="cl-name">${escapeHtml(fullName)}</h1>
    ${subtitle ? `<p class="cl-role">${escapeHtml(subtitle)}</p>` : ""}
    ${contactItems.length > 0 ? `<div class="cl-contact">${contactItems.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>` : ""}
  </header>
  <div class="cl-meta">
    ${companyName?.trim() ? `<div class="cl-company">${escapeHtml(companyName.trim())}</div>` : ""}
    <div>${escapeHtml(dateLine)}</div>
  </div>
  ${subjectLine ? `<p class="cl-subject">${en ? "Subject" : "Betreft"}: ${escapeHtml(subjectLine)}</p>` : ""}
  <main>
    ${paragraphs}
  </main>
</body>
</html>`;
}

export async function generateCoverLetterPdf(input: CoverLetterPdfInput): Promise<Buffer> {
  const html = buildCoverLetterHTML(input);
  return generatePDFFromHTML(html);
}
