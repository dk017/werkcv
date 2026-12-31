import assert from "node:assert/strict";
import test from "node:test";
import { defaultCV, type CVData } from "@/lib/cv";
import { buildCoverLetterHTML } from "./cover-letter-pdf";

function sampleCv(resumeLanguage: "nl" | "en" = "nl"): CVData {
  return {
    ...defaultCV,
    personal: {
      ...defaultCV.personal,
      name: "Daan de Vries",
      title: "Frontend Developer",
      resumeLanguage,
      email: "daan@example.nl",
      phone: "06-99887766",
      location: "Rotterdam",
    },
  };
}

test("buildCoverLetterHTML matches CV theme color, formats Dutch header/subject, and escapes HTML", () => {
  const html = buildCoverLetterHTML({
    cvData: sampleCv("nl"),
    templateId: "professional",
    colorThemeId: "classic-blue",
    coverLetter: "Geachte recruiter,\n\nMet veel enthousiasme solliciteer ik bij <ASML> & Co.\n\nMet vriendelijke groet,\nDaan",
    targetRole: "Senior Frontend Developer",
    companyName: "ASML",
    date: new Date("2026-12-31T10:00:00Z"),
  });

  assert.ok(html.includes('lang="nl"'));
  assert.ok(html.includes("Daan de Vries"));
  assert.ok(html.includes("Senior Frontend Developer"));
  assert.ok(html.includes("Betreft: Sollicitatie Senior Frontend Developer bij ASML"));
  assert.ok(html.includes("Rotterdam, 31 december 2026"));
  assert.ok(html.includes("&lt;ASML&gt; &amp; Co."));
  assert.ok(html.includes("Met vriendelijke groet,<br/>Daan"));
});

test("buildCoverLetterHTML localizes subject and date for English CVs", () => {
  const html = buildCoverLetterHTML({
    cvData: sampleCv("en"),
    templateId: "modern",
    coverLetter: "Dear Hiring Team,\n\nI am excited to apply.",
    targetRole: "Data Engineer",
    companyName: "Adyen",
    date: new Date("2026-12-31T10:00:00Z"),
  });

  assert.ok(html.includes('lang="en"'));
  assert.ok(html.includes("Subject: Application for Data Engineer at Adyen"));
  assert.ok(html.includes("Rotterdam, 31 December 2026"));
});
