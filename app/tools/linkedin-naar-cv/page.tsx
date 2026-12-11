import { cvDownloadPrice } from "@/lib/site-content";
import type { Metadata } from "next";
import Link from "next/link";
import Footer from "@/components/Footer";
import { FAQJsonLd } from "@/components/seo/JsonLd";
import { ToolToCvCTA } from "@/components/tools/ToolToCvCTA";
import { buildDutchMetadata } from "@/lib/page-metadata";
import LinkedinToCvTool from "./LinkedinToCvTool";

const faqItems = [
  {
    question: "Kan WerkCV automatisch mijn LinkedIn-profiel ophalen?",
    answer:
      "Nee. Je uploadt zelf de PDF die LinkedIn van je profiel maakt (Bronnen of Meer → Opslaan als PDF), of je plakt je profieltekst. WerkCV vraagt niet om je LinkedIn-login en gebruikt geen LinkedIn API.",
  },
  {
    question: "Is een LinkedIn-profiel hetzelfde als een cv?",
    answer:
      "Nee. LinkedIn is vaak breder en informeler. Een cv moet korter, gerichter en beter scanbaar zijn voor recruiters en ATS-systemen.",
  },
  {
    question: "Kan ik de tekst daarna aanpassen?",
    answer:
      "Ja. Gebruik de gegenereerde structuur als basis en pas je cv daarna verder aan in WerkCV.",
  },
  {
    question: "Is dit gratis?",
    answer:
      `Je kunt gratis starten en je LinkedIn-profiel omzetten en bewerken. Je betaalt alleen eenmalig ${cvDownloadPrice.display} (geen abonnement) als je later je definitieve cv als PDF wilt downloaden.`,
  },
  {
    question: "Werkt dit ook voor een Engels LinkedIn-profiel?",
    answer:
      "Ja, maar voor Nederlandse sollicitaties is het vaak beter om de uiteindelijke cv aan te passen aan de Nederlandse arbeidsmarkt.",
  },
];

export const metadata: Metadata = buildDutchMetadata({
  title: "LinkedIn naar CV maken (2026): profiel omzetten | WerkCV",
  description:
    `Maak direct een Nederlands cv van je LinkedIn-profiel: upload je LinkedIn-PDF of plak je tekst. Gratis aanpassen, PDF eenmalig ${cvDownloadPrice.display}, geen abonnement.`,
  path: "/tools/linkedin-naar-cv",
  keywords: [
    "linkedin naar cv",
    "linkedin cv maken",
    "cv maken van linkedin profiel",
    "cv maken vanuit linkedin",
    "linkedin profiel omzetten naar cv",
    "cv maken van linkedin",
    "linkedin profiel cv",
    "linkedin naar nederlands cv",
  ],
});

export default function LinkedinNaarCvPage() {
  return (
    <div className="min-h-screen bg-[#FFFEF9]">
      <FAQJsonLd questions={faqItems} />

      <header className="border-b-4 border-black bg-white">
        <div className="max-w-5xl mx-auto flex items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="text-2xl font-black tracking-tight text-black">
              Werk<span className="bg-[#4ECDC4] px-1">CV</span>.nl
            </span>
          </Link>
          <Link href="/tools" className="text-sm font-bold text-slate-600 transition-colors hover:text-slate-900">
            ← Alle tools
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-12">
        <section className="mb-10">
          <span className="inline-block rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-black uppercase tracking-widest text-teal-700">
            AI tool — Gratis
          </span>
          <h1 className="mt-4 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">
            LinkedIn naar CV omzetten
          </h1>
          <p className="mt-4 max-w-3xl text-lg font-medium text-slate-600">
            Upload de PDF van je LinkedIn-profiel of plak je profieltekst en zet je ervaring, profieltekst, vaardigheden en opleidingen om naar een duidelijke Nederlandse cv-structuur. Daarna kun je je cv direct verder bewerken in WerkCV.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="#linkedin-tool"
              className="border-4 border-black bg-[#4ECDC4] px-5 py-3 text-sm font-black text-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]"
            >
              LinkedIn-profiel omzetten naar cv
            </Link>
            <Link
              href="/"
              className="border-4 border-black bg-white px-5 py-3 text-sm font-black text-black"
            >
              Maak direct een nieuw cv
            </Link>
          </div>
          <p className="mt-3 text-sm font-medium text-slate-700">
            Gratis starten. Betaal alleen als je later je cv als PDF downloadt.
          </p>
        </section>

        <section id="linkedin-tool" className="mb-12">
          <LinkedinToCvTool />
        </section>

        <section className="mb-10 rounded-3xl border-2 border-slate-200 bg-white p-6">
          <h2 className="text-2xl font-black text-slate-900">Hoe werkt LinkedIn naar CV omzetten?</h2>
          <ol className="mt-4 space-y-3 text-sm font-medium leading-relaxed text-slate-700">
            <li>1. Sla je LinkedIn-profiel op als PDF, of kopieer de tekst uit je profiel.</li>
            <li>2. Upload de PDF of plak de tekst in de tool.</li>
            <li>3. Zet de inhoud om naar een duidelijke cv-structuur.</li>
          </ol>
        </section>

        <section className="mb-10 rounded-3xl border-2 border-slate-200 bg-white p-6">
          <h2 className="text-2xl font-black text-slate-900">Waarom je LinkedIn-profiel niet hetzelfde is als je cv</h2>
          <ul className="mt-4 list-disc space-y-3 pl-5 text-sm font-medium leading-relaxed text-slate-700 marker:text-black">
            <li>LinkedIn is vaak uitgebreider en informeler.</li>
            <li>Een cv moet sneller scanbaar zijn.</li>
            <li>Werkervaring moet concreet en relevant zijn.</li>
            <li>Een cv moet goed leesbaar zijn voor ATS-systemen.</li>
            <li>Niet alle LinkedIn-secties horen op je cv.</li>
          </ul>
        </section>

        <section className="mb-10 rounded-3xl border-2 border-slate-200 bg-white p-6">
          <h2 className="text-2xl font-black text-slate-900">Wat moet je aanpassen na het omzetten?</h2>
          <ul className="mt-4 list-disc space-y-3 pl-5 text-sm font-medium leading-relaxed text-slate-700 marker:text-black">
            <li>Maak je profieltekst korter en functiegericht.</li>
            <li>Zet werkervaring om naar concrete bullets.</li>
            <li>Verwijder irrelevante details.</li>
            <li>Voeg keywords uit de vacature toe.</li>
            <li>Controleer of je cv ATS-vriendelijk blijft.</li>
          </ul>
        </section>

        <section className="mb-10 rounded-3xl border-2 border-slate-200 bg-white p-6">
          <h2 className="text-2xl font-black text-slate-900">LinkedIn-profiel exporteren: PDF of tekst</h2>
          <p className="mt-4 text-sm font-medium leading-relaxed text-slate-700">
            Het snelst is de PDF die LinkedIn zelf maakt: open je profiel op een computer, klik onder je naam op
            <span className="font-black"> Bronnen</span> (of <span className="font-black">Meer</span>) en kies
            <span className="font-black"> Opslaan als PDF</span>. Upload dat bestand in de tool. WerkCV gebruikt geen LinkedIn scraping of automatische login.
          </p>
          <p className="mt-3 text-sm font-medium leading-relaxed text-slate-600">
            Volgens LinkedIn is die PDF-functie niet voor iedereen beschikbaar en werkt zij het best bij een
            Engelstalig profiel. Zie je de optie niet, of werk je op je telefoon? Kopieer dan je headline, info-sectie,
            werkervaring, opleiding en vaardigheden en plak die in de tool.
          </p>
        </section>

        <section className="mb-10 rounded-3xl border-2 border-slate-200 bg-white p-6">
          <h2 className="text-2xl font-black text-slate-900">Van LinkedIn-profiel naar Nederlandse cv</h2>
          <p className="mt-4 text-sm font-medium leading-relaxed text-slate-700">
            WerkCV helpt om LinkedIn-informatie om te zetten naar een Nederlandse cv-opbouw met contactgegevens, profiel, werkervaring, opleiding, vaardigheden, talen en certificaten. Gebruik daarna de{" "}
            <Link href="/cv-check" className="font-black underline decoration-2 underline-offset-4">
              gratis cv-check
            </Link>
            {" "}om je eindversie scherper te maken: je ziet wat een ATS eruit leest en wat je als eerste verbetert.
          </p>
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {[
              { href: "/", label: "Maak een nieuw cv" },
              { href: "/cv-maken-zonder-abonnement", label: "CV maken zonder abonnement" },
              { href: "/cv-optimaliseren", label: "CV optimaliseren" },
              { href: "/cv-check", label: "CV-check en ATS checker" },
              { href: "/tools/profieltekst-generator", label: "Profieltekst generator" },
              { href: "/tools/werkervaring-bullets", label: "Werkervaring bullets" },
              { href: "/tools/vaardigheden-generator", label: "Vaardigheden generator" },
              { href: "/profielfoto-cv-maken", label: "Profielfoto voor cv en LinkedIn" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-2xl border-2 border-black bg-[#FFFEF9] px-4 py-3 text-sm font-black text-black transition-colors hover:bg-[#E9FFFC]"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border-2 border-slate-200 bg-white p-6">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-500">FAQ</p>
          <h2 className="mt-2 text-2xl font-black text-slate-900">Veelgestelde vragen</h2>
          <div className="mt-5 space-y-4">
            {faqItems.map((item) => (
              <div key={item.question} className="rounded-2xl border border-slate-200 p-4">
                <h3 className="text-sm font-black text-slate-900">{item.question}</h3>
                <p className="mt-2 text-sm font-medium leading-relaxed text-slate-700">{item.answer}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-10 border-4 border-black bg-[#FFF7E8] p-6">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-500">Bronnen en methode</p>
          <h2 className="mt-2 text-2xl font-black text-slate-900">Wat de tool wel en niet doet</h2>
          <p className="mt-3 text-sm font-medium leading-relaxed text-slate-700">
            WerkCV vraagt niet om je LinkedIn-login en haalt je profiel niet automatisch op. Jij kiest welke
            PDF of profieltekst je aanlevert. De tool structureert die invoer als CV en verzint geen ontbrekende werkgevers,
            periodes of resultaten. Controleer de gegenereerde versie altijd voordat je haar gebruikt.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <a
              href="https://www.linkedin.com/help/linkedin/answer/a541960/save-a-profile-as-a-pdf?lang=en"
              target="_blank"
              rel="noreferrer"
              className="border-2 border-black bg-white px-4 py-2 text-sm font-black text-black"
            >
              LinkedIn: profiel opslaan als PDF
            </a>
            <a
              href="https://www.linkedin.com/help/linkedin/answer/a553140/editing-the-about-section-in-your-profile?lang=en"
              target="_blank"
              rel="noreferrer"
              className="border-2 border-black bg-white px-4 py-2 text-sm font-black text-black"
            >
              LinkedIn: About-sectie bewerken
            </a>
          </div>
          <p className="mt-4 text-xs font-medium text-slate-500">Officiële LinkedIn-bronnen gecontroleerd op 14 juli 2026.</p>
        </section>

        <ToolToCvCTA
          toolName="linkedin-naar-cv"
          title="Maak van je LinkedIn-tekst een cv zonder abonnement"
          description="Gebruik je LinkedIn-profiel als basis, scherp de tekst aan en download pas wanneer je cv klaar is om te versturen."
          primaryLabel="Maak je cv zonder abonnement"
          secondaryHref="/cv-check"
          secondaryLabel="Check daarna je ATS-score"
          intent="cv_content"
          insightText="Je kunt gratis starten en alles aanpassen. Je betaalt alleen eenmalig als je de definitieve cv als PDF wilt downloaden."
          proofItems={["LinkedIn-tekst als basis", "Gratis bewerken", `Eenmalig ${cvDownloadPrice.display}`, "Geen abonnement"]}
        />
      </main>

      <Footer />
    </div>
  );
}
