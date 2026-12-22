import { Metadata } from 'next';
import TranslatedText from '@/components/TranslatedText';
import { fetchAllDiscourseContent } from '../lib/discourse-sync';
import { mapDiscourseContent } from '../lib/discourse-mapper';
import HomeClient from '../components/HomeClient';
import togglesData from '@/data/toggles.json';
import { safeJsonLd } from '@/lib/safeJsonLd';
import {
  SITE_URL,
  TOGGLES_LAST_UPDATED,
  TOTAL_SETTINGS,
  featuredSettings,
  buildSettingsFaq,
} from '@/lib/settingsCatalog';
import {
  LAST_AUTOMATED_SYNC,
  LAST_HUMAN_VERIFICATION,
  RECENT_REVIEWED_CHANGES,
} from '@/lib/reviewStatus';

export const revalidate = 3600;

const TITLE = 'Sunnylink Wiki — Sunnypilot Settings & Compatibility Reference';
const DESCRIPTION =
  `Car-, device-, and branch-aware reference for ${TOTAL_SETTINGS} Sunnypilot and Sunnylink settings, toggles, defaults, and compatibility notes — including Adjust Camera Offset, Driving Models, MADS, NNLC, and Speed Limit Assist.`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    'sunnylink camera offset',
    'adjust camera offset',
    'sunnypilot camera offset',
    'openpilot camera offset',
    'openpilot lane hugging',
    'sunnypilot lane hugging fix',
    'comma 4 camera offset',
    'comma 3x camera offset',
    'sunnylink settings',
    'sunnypilot settings',
    'sunnypilot toggles',
    'sunnylink wiki',
    'MADS sunnypilot',
    'NNLC sunnypilot',
    'Neural Network Lateral Control',
    'Dynamic Experimental Control',
    'DEC sunnypilot',
    'Smart Cruise Control Vision',
    'Speed Limit Assist sunnypilot',
  ],
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: 'Sunnylink Wiki',
    type: 'website',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sunnypilot & Sunnylink Settings Database | Sunnylink Wiki',
    description: DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
};

const SETTINGS_FAQ = buildSettingsFaq();

const POPULAR_HEADING = 'Popular Sunnylink & Sunnypilot Settings';
const POPULAR_SUBTITLE = 'Direct deep links to the most searched configuration parameters, including Adjust Camera Offset, MADS, NNLC, and Speed Limit Assist.';
const FAQ_HEADING = 'Sunnylink & Sunnypilot Settings FAQ';
const FAQ_SUBTITLE = 'Answers derived from our setting records covering Camera Offset, MADS, NNLC, legacy DEC status, and comma device controls.';

const settingsJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  '@id': `${SITE_URL}/#settings-list`,
  name: 'Sunnypilot & Sunnylink Settings and Toggles',
  description: DESCRIPTION,
  numberOfItems: TOTAL_SETTINGS,
  itemListElement: togglesData.categories.flatMap((cat, catIdx) =>
    cat.settings.map((s, idx) => ({
      '@type': 'ListItem',
      position: catIdx * 100 + idx + 1,
      name: s.key === 'AdjustCameraOffset' ? `${s.label} (Sunnylink Camera Offset)` : s.label,
      description: s.description ?? s.label,
      url: `${SITE_URL}/settings/${encodeURIComponent(s.key)}`,
    }))
  ),
};

const definedTermsJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'DefinedTermSet',
  '@id': `${SITE_URL}/#defined-terms`,
  name: 'Sunnylink & Sunnypilot Configuration Parameters',
  description: 'Canonical glossary of Sunnypilot and Sunnylink ADAS configuration parameters, keys, and defaults.',
  url: SITE_URL,
  hasDefinedTerm: featuredSettings.map((s) => ({
    '@type': 'DefinedTerm',
    name: s.key === 'AdjustCameraOffset' ? 'Adjust Camera Offset (Sunnylink Camera Offset)' : s.label,
    termCode: s.key,
    description: [s.description, s.userNote].filter(Boolean).join(' '),
    url: `${SITE_URL}/?setting=${encodeURIComponent(s.key)}#${encodeURIComponent(s.key)}`,
  })),
};

const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: SETTINGS_FAQ.map((f) => ({
    '@type': 'Question',
    name: f.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: f.a,
    },
  })),
};

const webPageJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  '@id': SITE_URL,
  url: SITE_URL,
  name: TITLE,
  description: DESCRIPTION,
  inLanguage: 'en',
  dateModified: TOGGLES_LAST_UPDATED,
  isPartOf: { '@type': 'WebSite', name: 'Sunnylink Wiki', url: SITE_URL },
};

/**
 * Server component that fetches Discourse documentation data
 * and passes it to the client-side HomeClient component.
 * Uses ISR with 1-hour revalidation.
 */
export default async function Home() {
  let discourseSettings: Record<string, string> = {};

  try {
    const contentMap = await fetchAllDiscourseContent();
    const mapped = mapDiscourseContent(contentMap);
    discourseSettings = Object.fromEntries(mapped.settings);
  } catch (err) {
    console.error('[page] Failed to fetch Discourse content:', err);
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(webPageJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(settingsJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(definedTermsJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqJsonLd) }}
      />
      <HomeClient discourseSettings={discourseSettings} />

      {/* Server-rendered crawlable quick-jump index, reviewed changes, & FAQ */}
      <div className="bg-slate-950 border-t border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 py-12 sm:py-16 space-y-12">
          <section aria-labelledby="reviewed-changes-heading" className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 id="reviewed-changes-heading" className="text-lg md:text-xl font-bold text-slate-100">
                  <TranslatedText text="Recent Human-Reviewed Changes" />
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  <TranslatedText text="Automated data syncs refresh models and polls separately from human safety verification." />
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300 font-medium">
                  <TranslatedText text="Last human verification:" /> <span className="font-mono">{LAST_HUMAN_VERIFICATION}</span>
                </span>
                <span className="rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-slate-300 font-medium">
                  <TranslatedText text="Last automated sync:" /> <span className="font-mono">{LAST_AUTOMATED_SYNC}</span>
                </span>
              </div>
            </div>
            <ul className="space-y-2.5">
              {RECENT_REVIEWED_CHANGES.map((item) => (
                <li key={`${item.date}-${item.scope}`} className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3 text-xs sm:text-sm border-t border-slate-800/60 pt-2.5 first:border-t-0 first:pt-0">
                  <span className="font-mono text-slate-500 shrink-0">{item.date}</span>
                  {item.href ? (
                    <a href={item.href} className="font-semibold text-cyan-400 hover:text-cyan-300 shrink-0">
                      <TranslatedText text={item.scope} />
                    </a>
                  ) : (
                    <span className="font-semibold text-slate-200 shrink-0"><TranslatedText text={item.scope} /></span>
                  )}
                  <span className="text-slate-400"><TranslatedText text={item.summary} /></span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="popular-settings-heading">
            <h2 id="popular-settings-heading" className="text-xl md:text-2xl font-bold text-slate-100 mb-2">
              <TranslatedText text={POPULAR_HEADING} />
            </h2>
            <p className="text-slate-400 text-xs sm:text-sm mb-6">
              <TranslatedText text={POPULAR_SUBTITLE} />
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {featuredSettings.map((s) => (
                <a
                  key={s.key}
                  href={`/settings/${encodeURIComponent(s.key)}`}
                  className="group rounded-xl border border-slate-800 bg-slate-900/60 hover:bg-slate-900 hover:border-cyan-500/40 p-4 transition-colors block"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-semibold text-sm text-slate-100 group-hover:text-cyan-400 transition-colors">
                      <TranslatedText text={s.label} />
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 shrink-0">{s.key}</span>
                  </div>
                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    <TranslatedText text={s.description} />
                  </p>
                </a>
              ))}
            </div>
          </section>

          <section aria-labelledby="settings-faq-heading" className="max-w-4xl border-t border-slate-800/80 pt-10">
            <h2 id="settings-faq-heading" className="text-xl md:text-2xl font-bold text-slate-100 mb-2">
              <TranslatedText text={FAQ_HEADING} />
            </h2>
            <p className="text-slate-400 text-xs sm:text-sm mb-8">
              <TranslatedText text={FAQ_SUBTITLE} />
            </p>
            <div className="space-y-6">
              {SETTINGS_FAQ.map((item) => (
                <article key={item.q} className="rounded-xl border border-slate-800/60 bg-slate-900/30 p-4 sm:p-5">
                  <h3 className="text-sm md:text-base font-semibold text-slate-100 mb-2">
                    {item.key ? (
                      <a
                        href={`/?setting=${encodeURIComponent(item.key)}#${encodeURIComponent(item.key)}`}
                        className="hover:text-cyan-400 transition-colors"
                      >
                        <TranslatedText text={item.q} />
                      </a>
                    ) : (
                      <TranslatedText text={item.q} />
                    )}
                  </h3>
                  <p className="text-slate-400 text-sm leading-relaxed">
                    <TranslatedText text={item.a} />
                  </p>
                </article>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
