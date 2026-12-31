import JSZip from "jszip";
import type { CVData } from "@/lib/cv";
import { cvSectionHasSubstantiveContent, resolveCvSectionLayout, type CvBodySectionId } from "@/lib/cv-sections";
import {
  formatLanguageLevel,
  formatResumeDateRange,
  getResumeLanguage,
  resumeText,
} from "@/lib/resume-language";
import { getThemeForTemplate } from "@/lib/templates";
import { getDefaultThemeId, templateRegistry } from "@/lib/templates/registry";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toHexColor(value: string | undefined, fallback: string): string {
  const cleaned = (value || "").replace(/^#/, "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return cleaned.toUpperCase();
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return cleaned
      .split("")
      .map((ch) => ch + ch)
      .join("")
      .toUpperCase();
  }
  return fallback;
}

function paragraph(value: string, style?: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const keepWithNext = style === "Heading1" || style === "Heading2" ? "<w:keepNext/>" : "";
  const styleXml = style ? `<w:pPr><w:pStyle w:val="${escapeXml(style)}"/>${keepWithNext}</w:pPr>` : "";
  return `<w:p>${styleXml}<w:r><w:t xml:space="preserve">${escapeXml(trimmed)}</w:t></w:r></w:p>`;
}

function multiLineParagraphs(value: string, style?: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => paragraph(line, style));
}

function bullet(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="60"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXml(trimmed)}</w:t></w:r></w:p>`;
}

function sectionTitle(data: CVData, sectionId: CvBodySectionId | "profile", fallback: string): string {
  const custom = data.sectionTitles?.[sectionId]?.trim();
  return custom || fallback;
}

export function buildConsumerCvDocumentXml(data: CVData, templateId: string): string {
  const lang = getResumeLanguage(data);
  const rt = (key: Parameters<typeof resumeText>[1]) => resumeText(data, key);
  const p = data.personal;

  const paragraphs: string[] = [];

  // Header: Name, Job Title, Contact details
  const fullName = cleanText(p.name) || rt("nameFallback");
  paragraphs.push(paragraph(fullName, "Title"));

  if (cleanText(p.title)) {
    paragraphs.push(paragraph(p.title, "Subtitle"));
  }

  const locationLine = [cleanText(p.address), cleanText(p.postalCode), cleanText(p.location)]
    .filter(Boolean)
    .join(", ");
  const contactParts = [
    cleanText(p.email),
    cleanText(p.phone),
    locationLine,
    cleanText(p.linkedIn),
    cleanText(p.github),
    cleanText(p.website),
  ].filter(Boolean);

  if (contactParts.length > 0) {
    paragraphs.push(paragraph(contactParts.join("  |  "), "ContactLine"));
  }

  // Profile summary
  if (cleanText(p.summary)) {
    paragraphs.push(paragraph(sectionTitle(data, "profile", rt("profile")), "Heading1"));
    paragraphs.push(...multiLineParagraphs(p.summary));
  }

  // Body section builders
  const sectionBuilders: Record<CvBodySectionId, () => string[]> = {
    experience: () => {
      const items = data.experience.filter((item) =>
        [item.role, item.company, item.description, ...(item.highlights ?? [])].some((v) => Boolean(cleanText(v)))
      );
      if (!items.length) return [];
      const out = [paragraph(sectionTitle(data, "experience", rt("experience")), "Heading1")];
      for (const item of items) {
        const dates = formatResumeDateRange(item.start, item.end, data);
        const heading = [cleanText(item.role), cleanText(item.company), cleanText(item.location), dates]
          .filter(Boolean)
          .join(" · ");
        if (heading) out.push(paragraph(heading, "Heading2"));
        if (cleanText(item.description)) out.push(...multiLineParagraphs(item.description));
        for (const h of item.highlights ?? []) {
          if (cleanText(h)) out.push(bullet(h));
        }
      }
      return out;
    },

    internships: () => {
      const items = data.internships.filter((item) =>
        [item.role, item.company, item.description, ...(item.highlights ?? [])].some((v) => Boolean(cleanText(v)))
      );
      if (!items.length) return [];
      const out = [paragraph(sectionTitle(data, "internships", rt("internships")), "Heading1")];
      for (const item of items) {
        const dates = formatResumeDateRange(item.start, item.end, data);
        const heading = [cleanText(item.role), cleanText(item.company), cleanText(item.location), dates]
          .filter(Boolean)
          .join(" · ");
        if (heading) out.push(paragraph(heading, "Heading2"));
        if (cleanText(item.description)) out.push(...multiLineParagraphs(item.description));
        for (const h of item.highlights ?? []) {
          if (cleanText(h)) out.push(bullet(h));
        }
      }
      return out;
    },

    education: () => {
      const items = data.education.filter((item) =>
        [item.degree, item.school, item.description].some((v) => Boolean(cleanText(v)))
      );
      if (!items.length) return [];
      const out = [paragraph(sectionTitle(data, "education", rt("education")), "Heading1")];
      for (const item of items) {
        const dates = formatResumeDateRange(item.start, item.end, data);
        const heading = [cleanText(item.degree), cleanText(item.school), cleanText(item.location), dates]
          .filter(Boolean)
          .join(" · ");
        if (heading) out.push(paragraph(heading, "Heading2"));
        if (cleanText(item.description)) out.push(...multiLineParagraphs(item.description));
      }
      return out;
    },

    skills: () => {
      const names = data.skills.map((s) => cleanText(s.name)).filter(Boolean);
      if (!names.length) return [];
      return [
        paragraph(sectionTitle(data, "skills", rt("skills")), "Heading1"),
        paragraph(names.join(" · ")),
      ];
    },

    languages: () => {
      const items = data.languages.filter((l) => Boolean(cleanText(l.name)));
      if (!items.length) return [];
      const out = [paragraph(sectionTitle(data, "languages", rt("languages")), "Heading1")];
      for (const item of items) {
        const level = formatLanguageLevel(item.level, data);
        out.push(bullet([cleanText(item.name), level].filter(Boolean).join(" — ")));
      }
      return out;
    },

    courses: () => {
      const items = data.courses.filter((c) => Boolean(cleanText(c.name) || cleanText(c.institution)));
      if (!items.length) return [];
      const out = [paragraph(sectionTitle(data, "courses", rt("courses")), "Heading1")];
      for (const item of items) {
        out.push(bullet([cleanText(item.name), cleanText(item.institution), cleanText(item.year)].filter(Boolean).join(" · ")));
      }
      return out;
    },

    awards: () => {
      const items = data.awards.map((a) => cleanText(a)).filter(Boolean);
      if (!items.length) return [];
      return [
        paragraph(sectionTitle(data, "awards", rt("awards")), "Heading1"),
        ...items.map((item) => bullet(item)),
      ];
    },

    interests: () => {
      const items = data.interests.map((i) => cleanText(i)).filter(Boolean);
      if (!items.length) return [];
      return [
        paragraph(sectionTitle(data, "interests", rt("interests")), "Heading1"),
        paragraph(items.join(" · ")),
      ];
    },

    properties: () => {
      const items = (data.properties ?? []).map((prop) => cleanText(prop)).filter(Boolean);
      if (!items.length) return [];
      return [
        paragraph(sectionTitle(data, "properties", rt("properties")), "Heading1"),
        paragraph(items.join(" · ")),
      ];
    },

    sideActivities: () => {
      const items = (data.sideActivities ?? []).filter((a) =>
        [a.title, a.organization, a.description].some((v) => Boolean(cleanText(v)))
      );
      if (!items.length) return [];
      const out = [paragraph(sectionTitle(data, "sideActivities", rt("sideActivities")), "Heading1")];
      for (const item of items) {
        const dates = formatResumeDateRange(item.start, item.end, data);
        const heading = [cleanText(item.title), cleanText(item.organization), dates].filter(Boolean).join(" · ");
        if (heading) out.push(paragraph(heading, "Heading2"));
        if (cleanText(item.description)) out.push(...multiLineParagraphs(item.description));
      }
      return out;
    },

    references: () => {
      const items = (data.references ?? []).filter((r) =>
        [r.name, r.role, r.company, r.email, r.phone].some((v) => Boolean(cleanText(v)))
      );
      if (!items.length) return [];
      const out = [paragraph(sectionTitle(data, "references", rt("references")), "Heading1")];
      for (const item of items) {
        const header = [cleanText(item.name), cleanText(item.role), cleanText(item.company)].filter(Boolean).join(" · ");
        if (header) out.push(paragraph(header, "Heading2"));
        const contact = [cleanText(item.email), cleanText(item.phone)].filter(Boolean).join(" · ");
        if (contact) out.push(paragraph(contact));
      }
      return out;
    },

    customSections: () => {
      const sections = (data.customSections ?? [])
        .map((s) => ({
          title: cleanText(s.title),
          items: s.items.map((item) => cleanText(item)).filter(Boolean),
        }))
        .filter((s) => s.title || s.items.length > 0);
      if (!sections.length) return [];
      const out: string[] = [];
      for (const section of sections) {
        out.push(paragraph(section.title || rt("customSection"), "Heading1"));
        for (const item of section.items) {
          out.push(bullet(item));
        }
      }
      return out;
    },
  };

  // Follow the user's persisted section order (main first, then sidebar sections)
  const layout = resolveCvSectionLayout(data, templateId);
  const orderedIds: CvBodySectionId[] = [];
  const seen = new Set<CvBodySectionId>();
  for (const id of [...layout.main, ...layout.sidebar]) {
    if (!seen.has(id)) {
      seen.add(id);
      orderedIds.push(id);
    }
  }

  for (const sectionId of orderedIds) {
    if (!cvSectionHasSubstantiveContent(data, sectionId)) continue;
    paragraphs.push(...sectionBuilders[sectionId]());
  }

  // Additional Dutch/EU personal metadata (optional)
  const metaItems: string[] = [];
  if (cleanText(p.birthDate)) {
    const birthValue = cleanText(p.birthPlace) ? `${cleanText(p.birthDate)} (${cleanText(p.birthPlace)})` : cleanText(p.birthDate);
    metaItems.push(`${rt("birthDate")}: ${birthValue}`);
  }
  if (cleanText(p.nationality)) metaItems.push(`${rt("nationality")}: ${cleanText(p.nationality)}`);
  if (cleanText(p.driversLicense)) metaItems.push(`${rt("driversLicense")}: ${cleanText(p.driversLicense)}`);
  if (metaItems.length > 0) {
    paragraphs.push(paragraph(rt("personalDetails"), "Heading1"));
    paragraphs.push(paragraph(metaItems.join("  ·  "), "Caption"));
  }

  const langTag = lang === "en" ? "en-GB" : "nl-NL";
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xml:lang="${langTag}">` +
    `<w:body>${paragraphs.join("")}` +
    `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>` +
    `</w:body></w:document>`
  );
}

function buildStylesXml(primaryHex: string, secondaryHex: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal">` +
    `<w:name w:val="Normal"/>` +
    `<w:pPr><w:spacing w:after="100" w:line="264" w:lineRule="auto"/></w:pPr>` +
    `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:color w:val="1E293B"/></w:rPr>` +
    `</w:style>` +
    `<w:style w:type="paragraph" w:styleId="Title">` +
    `<w:name w:val="Title"/><w:basedOn w:val="Normal"/>` +
    `<w:pPr><w:spacing w:before="0" w:after="40"/></w:pPr>` +
    `<w:rPr><w:b/><w:sz w:val="40"/><w:szCs w:val="40"/><w:color w:val="0F172A"/></w:rPr>` +
    `</w:style>` +
    `<w:style w:type="paragraph" w:styleId="Subtitle">` +
    `<w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/>` +
    `<w:pPr><w:spacing w:before="0" w:after="80"/></w:pPr>` +
    `<w:rPr><w:b/><w:sz w:val="24"/><w:szCs w:val="24"/><w:color w:val="${primaryHex}"/></w:rPr>` +
    `</w:style>` +
    `<w:style w:type="paragraph" w:styleId="ContactLine">` +
    `<w:name w:val="ContactLine"/><w:basedOn w:val="Normal"/>` +
    `<w:pPr><w:spacing w:before="0" w:after="180"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="6" w:color="${primaryHex}"/></w:pBdr></w:pPr>` +
    `<w:rPr><w:sz w:val="19"/><w:szCs w:val="19"/><w:color w:val="475569"/></w:rPr>` +
    `</w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading1">` +
    `<w:name w:val="heading 1"/><w:basedOn w:val="Normal"/>` +
    `<w:pPr><w:spacing w:before="200" w:after="80"/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="3" w:color="CBD5E1"/></w:pBdr></w:pPr>` +
    `<w:rPr><w:b/><w:caps/><w:sz w:val="22"/><w:szCs w:val="22"/><w:color w:val="${primaryHex}"/></w:rPr>` +
    `</w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading2">` +
    `<w:name w:val="heading 2"/><w:basedOn w:val="Normal"/>` +
    `<w:pPr><w:spacing w:before="120" w:after="40"/></w:pPr>` +
    `<w:rPr><w:b/><w:sz w:val="22"/><w:szCs w:val="22"/><w:color w:val="${secondaryHex}"/></w:rPr>` +
    `</w:style>` +
    `<w:style w:type="paragraph" w:styleId="Caption">` +
    `<w:name w:val="Caption"/><w:basedOn w:val="Normal"/>` +
    `<w:rPr><w:sz w:val="19"/><w:szCs w:val="19"/><w:color w:val="475569"/></w:rPr>` +
    `</w:style>` +
    `</w:styles>`
  );
}

function buildNumberingXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:abstractNum w:abstractNumId="0">` +
    `<w:multiLevelType w:val="singleLevel"/>` +
    `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/>` +
    `<w:pPr><w:tabs><w:tab w:val="num" w:pos="540"/></w:tabs><w:ind w:left="540" w:hanging="270"/></w:pPr>` +
    `<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr></w:lvl>` +
    `</w:abstractNum>` +
    `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>` +
    `</w:numbering>`
  );
}

export async function generateConsumerCvDOCX(
  data: CVData,
  templateId = "professional",
  colorThemeId?: string,
): Promise<Buffer> {
  const theme = getThemeForTemplate(
    templateRegistry,
    templateId,
    colorThemeId || getDefaultThemeId(templateId),
  );
  const primaryHex = toHexColor(theme.primary, "0F766E");
  const secondaryHex = toHexColor(theme.text, "0F172A");

  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
      `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
      `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>` +
      `</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
      `</Relationships>`,
  );
  zip.file("word/document.xml", buildConsumerCvDocumentXml(data, templateId));
  zip.file("word/styles.xml", buildStylesXml(primaryHex, secondaryHex));
  zip.file("word/numbering.xml", buildNumberingXml());
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>` +
      `</Relationships>`,
  );

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
