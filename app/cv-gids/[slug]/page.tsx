import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDutchWavePage, getDutchWavePages } from '@/lib/seo-wave/data';
import CtaExperiment from '@/components/seo/CtaExperiment';
import { Breadcrumbs } from '@/components/seo/Breadcrumbs';
import SectionIntentLinks from '@/components/seo/SectionIntentLinks';
import { normalizeBrandCopy } from '@/lib/seo-branding';
import { getLanguageAlternates } from '@/lib/i18n/route-pairs';
import { UseExampleButton } from '@/components/cv-voorbeelden/UseExampleButton';
import { RoleCvPrefillPanel } from '@/components/cv-voorbeelden/RoleCvPrefillPanel';
import TrackedLandingLink from '@/components/analytics/TrackedLandingLink';
import { getWavePageRoleConversion } from '@/lib/role-cv-conversions';
import { cvDownloadPrice } from '@/lib/site-content';

type PageProps = {
    params: Promise<{ slug: string }>;
};

// These slugs have their own page folder under app/cv-gids; their data entry only feeds the hub and sitemap.
const OWN_ROUTE_SLUGS = new Set(['cv-voorbeeld-zzper']);

export function generateStaticParams() {
    return getDutchWavePages()
        .filter((page) => !OWN_ROUTE_SLUGS.has(page.slug))
        .map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const page = getDutchWavePage(slug);
    if (!page) return { title: 'Pagina niet gevonden | WerkCV' };
    const path = `/cv-gids/${page.slug}`;
    const languageAlternates = getLanguageAlternates(path);
    const imageUrl = `https://werkcv.nl${path}/opengraph-image`;
    const metaTitle = normalizeBrandCopy(page.metaTitle);
    const metaDesc = normalizeBrandCopy(page.metaDesc);

    return {
        title: metaTitle,
        description: metaDesc,
        keywords: page.keywords,
        alternates: {
            canonical: `https://werkcv.nl${path}`,
            ...(languageAlternates ? { languages: languageAlternates } : {}),
        },
        openGraph: {
            title: metaTitle,
            description: metaDesc,
            type: 'article',
            siteName: 'WerkCV',
            locale: 'nl_NL',
            url: `https://werkcv.nl${path}`,
            images: [
                {
                    url: imageUrl,
                    width: 1200,
                    height: 630,
                    alt: page.title,
                },
            ],
        },
        twitter: {
            card: 'summary_large_image',
            site: '@werkcvnl',
            title: metaTitle,
            description: metaDesc,
            images: [imageUrl],
        },
    };
}

export default async function DutchWavePage({ params }: PageProps) {
    const { slug } = await params;
    const page = getDutchWavePage(slug);
    if (!page) notFound();
    const metaDesc = normalizeBrandCopy(page.metaDesc);
    const roleConversion = getWavePageRoleConversion(page.slug);
    // Comparison pages (WerkCV vs X, builder choice): straight into the editor, with the price on the
    // first screen. Visitors comparing builders mostly want to know what it costs.
    const isComparison = page.slug.startsWith('werkcv-vs-') || page.slug === 'welke-cv-builder-past-bij-jou-in-nederland';
    const heroProofPoints = [
        roleConversion
            ? 'Vooraf ingevuld CV-voorbeeld'
            : isComparison
                ? 'Upload bestaand CV of start nieuw'
                : 'Maak dit CV in 5 minuten',
        'ATS-vriendelijke templates',
        'Eenmalig betalen, geen abonnement',
    ];
    const heroWorkflow = roleConversion
        ? [
            `Open het vooraf ingevulde ${roleConversion.roleLabel} CV.`,
            'Vervang alle voorbeeldgegevens en resultaten door je eigen controleerbare bewijs.',
            'Pas profieltekst en trefwoorden aan op de vacature voordat je de PDF exporteert.',
        ]
        : isComparison
            ? [
                'Start gratis met een nieuw CV of upload direct je bestaande PDF- of Word-CV.',
                'Kies een rustige, ATS-vriendelijke template en werk je inhoud direct bij.',
                `Tevreden met het resultaat? Betaal eenmalig ${cvDownloadPrice.display} voor de PDF — zonder abonnement.`,
            ]
            : [
                'Kies een rustige template die past bij jouw rol.',
                'Neem de beste zinnen uit dit voorbeeld direct over in de editor.',
                'Pas je CV per vacature aan en exporteer daarna als PDF.',
            ];

    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: page.title,
        description: metaDesc,
        url: `https://werkcv.nl/cv-gids/${page.slug}`,
        image: [`https://werkcv.nl/cv-gids/${page.slug}/opengraph-image`],
        inLanguage: 'nl-NL',
        mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': `https://werkcv.nl/cv-gids/${page.slug}`,
        },
        author: { "@id": "https://werkcv.nl/#organization" },
        publisher: { "@id": "https://werkcv.nl/#organization" },
        // TODO(seo): Add real publishedAt/updatedAt fields to SeoGuidePage.
        // Dates are intentionally omitted until the content source stores them.
    };
    const faqItems = page.priceAnswer
        ? [{ question: page.priceAnswer.question, answer: page.priceAnswer.answer }, ...page.faq]
        : page.faq;
    const faqJsonLd = faqItems.length
        ? {
              '@context': 'https://schema.org',
              '@type': 'FAQPage',
              mainEntity: faqItems.map((item) => ({
                  '@type': 'Question',
                  name: item.question,
                  acceptedAnswer: {
                      '@type': 'Answer',
                      text: item.answer,
                  },
              })),
          }
        : null;

    const breadcrumbItems = [
        { label: 'Home', href: '/' },
        { label: 'CV Gidsen', href: '/cv-gids' },
        { label: page.title, href: `/cv-gids/${page.slug}` },
    ];

    return (
        <main className="wk-editorial-article">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            {faqJsonLd && (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
                />
            )}

            {/* Breadcrumbs */}
            <div className="wk-editorial-breadcrumbs">
                <div className="wk-editorial-container py-3">
                    <Breadcrumbs items={breadcrumbItems} />
                </div>
            </div>

            <section className="wk-editorial-hero mx-auto max-w-[1200px] p-6 sm:p-8 lg:p-10">
                <div>
                    <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
                        <div>
                            <span className="wk-editorial-kicker mb-4">
                                CV Gids
                            </span>
                            <h1 className="max-w-4xl text-balance text-4xl font-extrabold leading-tight tracking-[-0.045em] text-[var(--wk-ink)] md:text-5xl">{page.title}</h1>
                            <p className="mt-5 max-w-3xl text-lg font-medium leading-relaxed text-[var(--wk-ink-muted)]">{page.intro}</p>

                            {page.priceAnswer ? (
                                <div id="kosten" className="mt-6 max-w-3xl rounded-2xl border border-[var(--wk-border)] bg-[var(--wk-surface)] p-5">
                                    <h2 className="text-xl font-extrabold tracking-[-0.02em] text-[var(--wk-ink)]">{page.priceAnswer.question}</h2>
                                    <p className="mt-2 leading-relaxed text-[var(--wk-ink)]">{page.priceAnswer.answer}</p>
                                    <dl className="mt-4 grid gap-2 text-sm">
                                        {page.priceAnswer.facts.map((fact) => (
                                            <div key={fact.label} className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                                                <dt className="font-bold text-[var(--wk-ink)]">{fact.label}</dt>
                                                <dd className="text-[var(--wk-ink-muted)]">{fact.value}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                    <p className="mt-3 text-xs text-[var(--wk-ink-muted)]">Gecontroleerd op {page.priceAnswer.checkedOn} op de officiële sites.</p>
                                </div>
                            ) : null}

                            <div className="mt-7 flex flex-wrap items-center gap-3">
                                {roleConversion ? (
                                    <UseExampleButton
                                        templateId={roleConversion.templateId}
                                        colorThemeId={roleConversion.colorThemeId}
                                        sampleCV={roleConversion.sampleCV}
                                        label={`Open ingevuld ${roleConversion.roleLabel} CV`}
                                        startSource="role_example_page"
                                    />
                                ) : isComparison ? (
                                    <>
                                        <TrackedLandingLink
                                            href={`/editor?template=professional&startSource=vs_${page.slug}`}
                                            trackingLocation={`vs_${page.slug}:hero_primary`}
                                            trackingLabel="Maak je cv, gratis beginnen"
                                            className="wk-button wk-button-primary"
                                        >
                                            Maak je cv, gratis beginnen
                                        </TrackedLandingLink>
                                        <TrackedLandingLink
                                            href={`/editor?upload=1&startSource=vs_${page.slug}_upload`}
                                            trackingLocation={`vs_${page.slug}:hero_upload`}
                                            trackingLabel="Upload bestaand cv"
                                            className="wk-button wk-button-secondary"
                                        >
                                            Upload bestaand cv
                                        </TrackedLandingLink>
                                    </>
                                ) : (
                                    <Link
                                        href={`${page.ctaHref}#quick-start`}
                                        className="wk-button wk-button-primary"
                                    >
                                        Maak dit CV in 5 minuten
                                    </Link>
                                )}
                                <Link
                                    href="/cv-tips/cv-template-kiezen"
                                    className={
                                        isComparison
                                            ? 'text-sm font-bold text-[var(--wk-ink-muted)] underline underline-offset-4 hover:text-[var(--wk-ink)]'
                                            : 'wk-button wk-button-secondary'
                                    }
                                >
                                    Kies de juiste template
                                </Link>
                            </div>
                            {isComparison ? (
                                <p className="mt-3 text-sm font-semibold text-[var(--wk-ink)]">
                                    Gratis bouwen en bekijken. Pas bij downloaden betaal je {cvDownloadPrice.display} eenmalig, geen abonnement.
                                </p>
                            ) : null}

                            <div className="mt-8 grid gap-3 sm:grid-cols-3">
                                {heroProofPoints.map((item) => (
                                    <div
                                        key={item}
                                        className="wk-trust-pill justify-center px-4 py-3 text-center normal-case tracking-normal"
                                    >
                                        {item}
                                    </div>
                                ))}
                            </div>
                        </div>

                        <aside className="wk-editorial-card h-fit p-6">
                            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[var(--wk-ink-muted)]">
                                Direct toepassen
                            </p>
                            <h2 className="mt-2 text-2xl font-extrabold tracking-[-0.03em] text-[var(--wk-ink)]">{page.ctaTitle}</h2>
                            <p className="mt-3 text-sm leading-relaxed text-[var(--wk-ink-muted)]">{page.ctaText}</p>

                            <div className="mt-5 space-y-3">
                                {heroWorkflow.map((item, index) => (
                                    <div key={item} className="flex gap-3">
                                        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-[var(--wk-border)] bg-[var(--wk-highlight-soft)] text-sm font-extrabold text-[var(--wk-primary)]">
                                            {index + 1}
                                        </span>
                                        <p className="text-sm leading-relaxed text-[var(--wk-ink-muted)]">{item}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="mt-6 flex flex-wrap gap-3">
                                {roleConversion ? (
                                    <>
                                        <Link
                                            href="#prefilled-role-cv"
                                            className="wk-button wk-button-primary"
                                        >
                                            Bekijk wat al is ingevuld
                                        </Link>
                                        <Link
                                            href="/"
                                            className="wk-button wk-button-secondary"
                                        >
                                            Hoe maak je een CV?
                                        </Link>
                                    </>
                                ) : isComparison ? (
                                    <>
                                        <TrackedLandingLink
                                            href={`/editor?template=professional&startSource=vs_${page.slug}_aside`}
                                            trackingLocation={`vs_${page.slug}:aside_primary`}
                                            trackingLabel="Start met je CV"
                                            className="wk-button wk-button-primary"
                                        >
                                            Start met je CV
                                        </TrackedLandingLink>
                                        <TrackedLandingLink
                                            href={`/editor?upload=1&startSource=vs_${page.slug}_aside_upload`}
                                            trackingLocation={`vs_${page.slug}:aside_upload`}
                                            trackingLabel="Upload bestaand cv"
                                            className="wk-button wk-button-secondary"
                                        >
                                            Upload bestaand cv
                                        </TrackedLandingLink>
                                    </>
                                ) : (
                                    <>
                                        <Link
                                            href={`${page.ctaHref}#quick-start`}
                                            className="wk-button wk-button-primary"
                                        >
                                            Start met je CV
                                        </Link>
                                        <Link
                                            href="/"
                                            className="wk-button wk-button-secondary"
                                        >
                                            Hoe maak je een CV?
                                        </Link>
                                    </>
                                )}
                            </div>
                        </aside>
                    </div>
                </div>
            </section>

            {roleConversion ? (
                <RoleCvPrefillPanel
                    roleLabel={roleConversion.roleLabel}
                    templateId={roleConversion.templateId}
                    colorThemeId={roleConversion.colorThemeId}
                    sampleCV={roleConversion.sampleCV}
                    proofItems={roleConversion.proofItems}
                    motivationHref={roleConversion.motivationHref}
                    startSource={roleConversion.startSource}
                    canonicalPath={roleConversion.canonicalPath}
                />
            ) : null}

            <article className="max-w-4xl mx-auto px-6 py-10">
                <div className="space-y-10">
                    {page.sections.map((section) => (
                        <section key={section.id} id={section.id}>
                            <h2 className="text-2xl md:text-3xl font-black mb-4 text-gray-900">
                                {section.title}
                            </h2>
                            <div className="space-y-4">
                                {section.paragraphs.map((paragraph, idx) => (
                                    <p key={idx} className="text-lg leading-relaxed text-gray-700">
                                        {paragraph}
                                    </p>
                                ))}
                                {section.comparisonTable && (
                                    <div className="overflow-hidden rounded-sm border-3 border-black bg-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]">
                                        <div className="grid grid-cols-[1.15fr_1fr_1fr] border-b-3 border-black bg-[#FFF4D6] text-sm font-black text-gray-900">
                                            {section.comparisonTable.columns.map((column) => (
                                                <div key={column} className="border-r-3 border-black px-4 py-3 last:border-r-0">
                                                    {column}
                                                </div>
                                            ))}
                                        </div>
                                        <div className="divide-y-2 divide-black">
                                            {section.comparisonTable.rows.map((row) => (
                                                <div
                                                    key={row.label}
                                                    className="grid grid-cols-[1.15fr_1fr_1fr] text-sm leading-relaxed text-gray-700"
                                                >
                                                    <div className="border-r-2 border-black bg-[#FFFEF9] px-4 py-3 font-black text-gray-900">
                                                        {row.label}
                                                    </div>
                                                    <div className="border-r-2 border-black px-4 py-3">{row.primary}</div>
                                                    <div className="px-4 py-3">{row.secondary}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                {section.bullets && section.bullets.length > 0 && (
                                    <ul className="space-y-2 pl-1">
                                        {section.bullets.map((bullet, idx) => (
                                            <li key={idx} className="flex items-start gap-3 text-gray-700">
                                                <span className="mt-2 h-2 w-2 bg-[#4ECDC4] border border-black rounded-full flex-shrink-0" />
                                                <span className="leading-relaxed">{bullet}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {section.exampleTitle && section.exampleItems && section.exampleItems.length > 0 && (
                                    <div className="mt-4 bg-white border-3 border-black p-4 shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]">
                                        <h3 className="text-base font-black mb-2 text-gray-900">{section.exampleTitle}</h3>
                                        <ul className="space-y-2">
                                            {section.exampleItems.map((item, idx) => (
                                                <li key={idx} className="text-gray-700 leading-relaxed">
                                                    {item}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                                <SectionIntentLinks links={section.intentLinks} locale="nl" />
                            </div>
                        </section>
                    ))}
                </div>

                <section className="mt-12">
                    <h2 className="text-2xl font-black mb-4 text-gray-900">Snelle checklist</h2>
                    <ul className="space-y-3">
                        {page.checklist.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-3 text-gray-700">
                                <span className="w-6 h-6 bg-[#4ECDC4] border-2 border-black flex items-center justify-center text-sm font-black">
                                    ✓
                                </span>
                                <span>{item}</span>
                            </li>
                        ))}
                    </ul>
                </section>

                <section className="mt-12">
                    <h2 className="text-2xl font-black mb-4 text-gray-900">Veelgestelde vragen</h2>
                    <div className="space-y-4">
                        {page.faq.map((item, idx) => (
                            <details key={idx} className="group bg-white border-3 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]">
                                <summary className="cursor-pointer p-4 font-bold flex items-center justify-between">
                                    {item.question}
                                    <span className="group-open:rotate-45 transition-transform text-xl">+</span>
                                </summary>
                                <p className="px-4 pb-4 text-gray-700">{item.answer}</p>
                            </details>
                        ))}
                    </div>
                </section>

                <section className="mt-12">
                    <h2 className="text-2xl font-black mb-4 text-gray-900">Gerelateerde bronnen</h2>
                    <div className="grid gap-4 md:grid-cols-3">
                        {page.relatedLinks.map((link) => (
                            <Link
                                key={link.href}
                                href={link.href}
                                className="block bg-white border-3 border-black p-4 shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform"
                            >
                                <h3 className="font-black text-sm text-gray-900 mb-1">{link.title}</h3>
                                <p className="text-sm text-gray-700">{link.description}</p>
                            </Link>
                        ))}
                    </div>
                </section>

                {page.sources && page.sources.length > 0 && (
                    <section className="mt-12">
                        <h2 className="text-2xl font-black mb-4 text-gray-900">Bronnen</h2>
                        <div className="space-y-4">
                            {page.sources.map((source) => (
                                <a
                                    key={source.href}
                                    href={source.href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block bg-white border-3 border-black p-4 shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform"
                                >
                                    <h3 className="font-black text-sm text-gray-900 mb-1">{source.label}</h3>
                                    {source.note && (
                                        <p className="text-sm text-gray-700">{source.note}</p>
                                    )}
                                </a>
                            ))}
                        </div>
                    </section>
                )}

                <CtaExperiment
                    locale="nl"
                    slug={page.slug}
                    href={page.ctaHref}
                    defaultTitle={page.ctaTitle}
                    defaultText={page.ctaText}
                    defaultButtonLabel="Start met je CV"
                />
            </article>
        </main>
    );
}
