import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { defaultCV, type CVData } from "@/lib/cv";
import { generateConsumerCvDOCX } from "./consumer-docx";

function sampleCv(resumeLanguage: "nl" | "en" = "nl"): CVData {
  return {
    ...defaultCV,
    personal: {
      ...defaultCV.personal,
      name: "Sanne van Dijk",
      title: "Product Manager & Analist",
      resumeLanguage,
      email: "sanne@example.nl",
      phone: "06-12345678",
      location: "Utrecht",
      summary: "Ervaren product manager met focus op B2B & SaaS.\nSterk in stakeholdermanagement.",
      driversLicense: "B",
    },
    experience: [
      {
        role: "Senior Product Manager",
        company: "Acme B.V.",
        location: "Amsterdam",
        start: "2022",
        end: "heden",
        description: "Verantwoordelijk voor roadmap & groei.",
        highlights: ["Verhoogde conversie met 24%", "Begeleidde team van 6 engineers"],
      },
    ],
    education: [
      {
        degree: "MSc Bedrijfskunde",
        school: "Universiteit Utrecht",
        location: "Utrecht",
        start: "2016",
        end: "2018",
        description: "",
      },
    ],
    skills: [
      { name: "SQL", level: 5 },
      { name: "Stakeholdermanagement", level: 4 },
    ],
    languages: [{ name: "Nederlands", level: "Moedertaal" }],
    customSections: [{ title: "Publicaties", items: ["Artikel over <ATS> & SEO"] }],
  };
}

test("generateConsumerCvDOCX returns a valid OOXML archive with escaped XML and theme styling", async () => {
  const buffer = await generateConsumerCvDOCX(sampleCv("nl"), "professional", "classic-blue");
  assert.ok(buffer.length > 500);
  assert.equal(buffer.subarray(0, 2).toString("utf8"), "PK");

  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file("word/document.xml")?.async("string");
  const stylesXml = await zip.file("word/styles.xml")?.async("string");

  assert.ok(docXml && stylesXml);
  assert.ok(docXml.includes("Sanne van Dijk"));
  assert.ok(docXml.includes("Product Manager &amp; Analist"));
  assert.ok(docXml.includes("Werkervaring"));
  assert.ok(docXml.includes("Verhoogde conversie met 24%"));
  assert.ok(docXml.includes("Artikel over &lt;ATS&gt; &amp; SEO"));
  assert.ok(docXml.includes("Rijbewijs: B"));
  assert.ok(stylesXml.includes("Heading1"));
});

test("generateConsumerCvDOCX localizes section headings for English CVs", async () => {
  const buffer = await generateConsumerCvDOCX(sampleCv("en"), "modern");
  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file("word/document.xml")?.async("string");

  assert.ok(docXml);
  assert.ok(docXml.includes('xml:lang="en-GB"'));
  assert.ok(docXml.includes("Experience"));
  assert.ok(docXml.includes("Education"));
  assert.ok(docXml.includes("Driver&apos;s License: B"));
});
