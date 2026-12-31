export const siteUrl = "https://werkcv.nl";
export const siteName = "WerkCV";

// One CV: unlimited edits and re-downloads of that CV. The Dodo product (DODO_PRODUCT_ID) must be
// set to the same amount before this is deployed; Dodo decides what is actually charged.
// €4,99 until 2026-09, €7,95 until 2026-12; €9,95 from 2026-12-31 (includes PDF + editable Word .docx).
export const cvDownloadPrice = {
  display: "€9,95",
  displayEn: "€9.95",
  value: "9.95",
  amountCents: 995,
  currency: "EUR",
};

// Date the CV download price was last confirmed on the live /prijzen page. Shown next to
// price statements so search engines and AI assistants can tell current facts from old copies.
export const cvDownloadPriceCheckedAt = {
  iso: "2026-12-31",
  display: "31 december 2026",
  displayEn: "31 December 2026",
};

export const profilePhotoPrice = {
  display: "€9,99",
  displayEn: "€9.99",
  value: "9.99",
  amountCents: 999,
  currency: "EUR",
};

// Order-bump price when added during CV / Compleet Sollicitatiepakket checkout.
export const profilePhotoBumpPrice = {
  display: "€6,95",
  displayEn: "€6.95",
  value: "6.95",
  amountCents: 695,
  currency: "EUR",
};

// Compleet Sollicitatiepakket (90-day Job Search Pass): one payment, never renews.
// Every CV created within `days` of payment can be downloaded (PDF + Word .docx + matching cover letter PDF),
// also after the pass ends (rules in lib/job-pass.ts).
export const jobPassPrice = {
  display: "€19,95",
  displayEn: "€19.95",
  value: "19.95",
  amountCents: 1995,
  currency: "EUR",
  days: 90,
};

export const applicationBundlePrice = {
  display: "€14,99",
  value: "14.99",
  amountCents: 1499,
  savingsDisplay: "",
  currency: "EUR",
};

export const coverLetterPackagePrice = {
  display: "€9,99",
  value: "9.99",
  amountCents: 999,
  currency: "EUR",
};

export const homepageFaqItems = [
  {
    question: "Kan ik gratis beginnen met WerkCV?",
    answer:
      `Ja. Je kunt gratis een account maken, je CV invullen of uploaden, templates vergelijken en het volledige resultaat bekijken. Je betaalt pas ${cvDownloadPrice.display} inclusief btw wanneer je de PDF wilt downloaden.`,
  },
  {
    question: "Is WerkCV een abonnement?",
    answer:
      `Nee. Een PDF-download kost eenmalig ${cvDownloadPrice.display} inclusief btw. Er is geen proefabonnement, automatische verlenging of maandelijkse afschrijving.`,
  },
  {
    question: "Voor wie is WerkCV geschikt?",
    answer:
      "WerkCV is bedoeld voor sollicitanten die snel een verzorgd Nederlands of Engelstalig CV willen maken en vooraf het volledige voorbeeld willen zien. Wil je uitsluitend een volledig gratis bestand en vind je handmatige opmaak geen probleem, dan kunnen Word, Google Docs of Europass beter passen.",
  },
  {
    question: "Kan ik mijn bestaande CV uploaden?",
    answer:
      "Ja. Je kunt een PDF- of Word-bestand uploaden om de editor automatisch te vullen. Controleer daarna altijd namen, datums en bullets in de live preview; complexe kolommen, tabellen en gescande documenten kunnen minder nauwkeurig worden overgenomen.",
  },
  // From the former /cv-maken guide (now redirected to the homepage).
  {
    question: "Wat moet er minimaal in een cv staan?",
    answer:
      "Je naam en contactgegevens, een korte profieltekst of doelrol, relevante werkervaring, opleiding en vaardigheden. Talen met niveau, certificaten, projecten of vrijwilligerswerk voeg je toe wanneer ze bewijs leveren voor de functie waarop je solliciteert.",
  },
  {
    question: "Hoe lang mag een cv zijn in Nederland?",
    answer:
      "Een starter komt vaak uit op één pagina; met relevante ervaring zijn één tot twee pagina's gebruikelijk. Schrap liever oude of irrelevante details dan het lettertype te verkleinen: relevantie en scanbaarheid zijn belangrijker dan een vaste paginalimiet.",
  },
  {
    question: "In welke volgorde zet je onderdelen op een cv?",
    answer:
      "Bovenaan je contactgegevens en profiel, daarna je werkervaring met de meest recente functie eerst, gevolgd door opleiding en vaardigheden. Is je opleiding sterker dan je ervaring, zoals bij starters, dan mag opleiding eerder komen.",
  },
];

export type SiteAggregateRating = {
  ratingValue: number;
  reviewCount: number;
  bestRating?: number;
  worstRating?: number;
};

// Keep this null until WerkCV has a real, publicly visible rating source with a
// defensible review count. Do not invent aggregate-review data for schema.
export const siteAggregateRating: SiteAggregateRating | null = null;
