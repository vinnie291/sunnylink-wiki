import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import PageShell from '@/components/PageShell';
import TranslatedText from '@/components/TranslatedText';
import { safeJsonLd } from '@/lib/safeJsonLd';
import {
  SITE_URL,
  allFlatSettings,
  getSettingByKey,
} from '@/lib/settingsCatalog';

export const dynamicParams = false;

export function generateStaticParams() {
  return allFlatSettings.map((setting) => ({ key: setting.key }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ key: string }>;
}): Promise<Metadata> {
  const { key } = await params;
  const setting = getSettingByKey(key);
  if (!setting) {
    return { title: 'Setting Not Found' };
  }

  const canonicalUrl = `${SITE_URL}/settings/${encodeURIComponent(setting.key)}`;
  const title = `${setting.label} (${setting.key})`;
  const description = [
    setting.description,
    setting.branchStatus ? `Branch: ${setting.branchStatus}.` : null,
    setting.helpText ? `${setting.helpText}.` : null,
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, 160);

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${title} | Sunnylink Wiki`,
      description,
      url: canonicalUrl,
      siteName: 'Sunnylink Wiki',
      type: 'article',
      locale: 'en_US',
    },
    twitter: {
      card: 'summary',
      title: `${title} | Sunnylink Wiki`,
      description,
    },
  };
}

function getSunnylinkUrl(categoryId: string, key: string): string {
  const baseUrl = 'https://www.sunnylink.ai/dashboard';
  if (categoryId === 'models') return `${baseUrl}/models#${key}`;
  return `${baseUrl}/settings/${categoryId}#${key}`;
}

export default async function SettingDetailPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  const setting = getSettingByKey(key);
  if (!setting) notFound();

  const canonicalUrl = `${SITE_URL}/settings/${encodeURIComponent(setting.key)}`;
  const interactiveUrl = `/?setting=${encodeURIComponent(setting.key)}#${encodeURIComponent(setting.key)}`;
  const related = allFlatSettings
    .filter((s) => s.categoryId === setting.categoryId && s.key !== setting.key)
    .slice(0, 6);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Sunnylink Wiki', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: setting.categoryName, item: `${SITE_URL}/?category=${encodeURIComponent(setting.categoryId)}` },
          { '@type': 'ListItem', position: 3, name: setting.label, item: canonicalUrl },
        ],
      },
      {
        '@type': 'DefinedTerm',
        '@id': `${canonicalUrl}#term`,
        name: setting.label,
        termCode: setting.key,
        description: setting.description,
        url: canonicalUrl,
        inDefinedTermSet: `${SITE_URL}/#defined-terms`,
      },
    ],
  };

  return (
    <PageShell pageHasOwnHeading>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <article className="max-w-4xl mx-auto space-y-6">
        <nav aria-label="Breadcrumb" className="text-xs text-slate-400 flex items-center gap-2 flex-wrap">
          <Link href="/" className="hover:text-cyan-400 transition-colors">
            <TranslatedText text="Settings Database" />
          </Link>
          <span aria-hidden="true">/</span>
          <Link href={`/?category=${encodeURIComponent(setting.categoryId)}`} className="hover:text-cyan-400 transition-colors">
            <TranslatedText text={setting.categoryName} />
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-mono text-slate-300">{setting.key}</span>
        </nav>

        <header className="rounded-2xl border border-slate-700/60 bg-slate-900/60 p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-0.5 rounded-full border border-cyan-500/30 bg-cyan-500/15 text-cyan-300 font-semibold">
              <TranslatedText text={setting.type} />
            </span>
            <span className="font-mono text-slate-400">{setting.key}</span>
            {setting.deviceAvailability === 'config-hidden' && (
              <span className="px-2.5 py-0.5 rounded-full border border-sky-500/30 bg-sky-500/15 text-sky-300 font-medium">
                <TranslatedText text="comma four via sunnylink" />
              </span>
            )}
            {setting.deviceAvailability === 'comma-3x-only' && (
              <span className="px-2.5 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/15 text-amber-300 font-medium">
                <TranslatedText text="comma 3X/3 only" />
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold text-slate-100 leading-tight">
            <TranslatedText text={setting.label} />
          </h1>

          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            <TranslatedText text={setting.description} />
          </p>

          {/* Provenance Strip */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-slate-700/50 bg-slate-950/50 px-3.5 py-2.5 text-xs text-slate-400">
            <span>
              <strong className="text-slate-500 font-medium"><TranslatedText text="Branch:" /></strong>{' '}
              <span className={setting.branchStatus ? 'text-slate-200' : 'text-amber-400/90'}>
                <TranslatedText text={setting.branchStatus || 'Unverified — check your build'} />
              </span>
            </span>
            <span className="text-slate-700" aria-hidden="true">•</span>
            <span>
              <strong className="text-slate-500 font-medium"><TranslatedText text="Source:" /></strong>{' '}
              {setting.sourceUrl ? (
                <a
                  href={setting.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-400 hover:text-cyan-300 underline underline-offset-2"
                >
                  <TranslatedText text={setting.sourceLabel || 'Upstream source'} />
                </a>
              ) : (
                <span className="text-slate-500"><TranslatedText text="Upstream source unlinked" /></span>
              )}
            </span>
            <span className="text-slate-700" aria-hidden="true">•</span>
            <span>
              <strong className="text-slate-500 font-medium"><TranslatedText text="Verified:" /></strong>{' '}
              <span className={setting.lastHumanVerified ? 'text-emerald-400 font-mono' : 'text-amber-400/90'}>
                {setting.lastHumanVerified ? setting.lastHumanVerified : <TranslatedText text="Unverified" />}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href={interactiveUrl}
              className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-2 text-sm font-semibold text-white transition-colors"
            >
              <TranslatedText text="Open in Interactive Settings Explorer" />
            </Link>
            <a
              href={getSunnylinkUrl(setting.categoryId, setting.key)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/70 hover:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 transition-colors"
            >
              <TranslatedText text="View in sunnylink" />
              <span aria-hidden="true">↗</span>
            </a>
            <a
              href={`https://github.com/vinnie291/sunnylink-wiki/issues/new?title=${encodeURIComponent(`Issue with ${setting.label} (${setting.key})`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/60 px-3.5 py-2 text-xs font-medium text-slate-400 hover:text-amber-300 hover:border-amber-500/40 transition-colors"
            >
              <TranslatedText text="Report inaccuracy" />
            </a>
          </div>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5 space-y-2">
            <h2 className="text-sm font-bold text-slate-100">
              <TranslatedText text="Configuration Details" />
            </h2>
            <dl className="text-sm space-y-1.5 text-slate-300">
              {typeof setting.default !== 'undefined' && String(setting.default) !== '' && (
                <div>
                  <dt className="inline text-slate-500"><TranslatedText text="Default:" /> </dt>
                  <dd className="inline font-mono text-slate-200">{String(setting.default)}</dd>
                </div>
              )}
              {setting.helpText && (
                <div>
                  <dt className="inline text-slate-500"><TranslatedText text="Range:" /> </dt>
                  <dd className="inline text-slate-200"><TranslatedText text={setting.helpText} /></dd>
                </div>
              )}
              {setting.options && setting.options.length > 0 && (
                <div>
                  <dt className="text-slate-500 mb-1"><TranslatedText text="Options:" /></dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {setting.options.map((opt) => (
                      <span key={opt} className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-xs text-slate-200">
                        <TranslatedText text={opt} />
                      </span>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {setting.useCase && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5 space-y-2">
              <h2 className="text-sm font-bold text-slate-100">
                <TranslatedText text="When to use" />
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                <TranslatedText text={setting.useCase} />
              </p>
            </div>
          )}
        </section>

        {setting.tradeoffs && setting.tradeoffs.length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5 space-y-2.5">
            <h2 className="text-sm font-bold text-slate-100">
              <TranslatedText text="Tradeoffs & Safety Considerations" />
            </h2>
            <ul className="space-y-1.5 text-sm text-slate-300 list-disc pl-5">
              {setting.tradeoffs.map((item, idx) => (
                <li key={idx}><TranslatedText text={item} /></li>
              ))}
            </ul>
          </section>
        )}

        {setting.userNote && (
          <section className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-5 space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-amber-300">
                <TranslatedText text="Community & Editorial Note" />
              </h2>
              <span className="text-xs text-slate-400">
                <TranslatedText text="Separate from upstream docs" />
              </span>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              <TranslatedText text={setting.userNote} />
            </p>
          </section>
        )}

        {setting.deepDive && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5 space-y-2">
            <h2 className="text-sm font-bold text-slate-100">
              <TranslatedText text="Technical Deep Dive" />
            </h2>
            <p className="text-sm font-mono text-slate-400 leading-relaxed break-words">
              <TranslatedText text={setting.deepDive} />
            </p>
          </section>
        )}

        {related.length > 0 && (
          <section className="pt-4 border-t border-slate-800/80 space-y-3">
            <h2 className="text-sm font-bold text-slate-200">
              <TranslatedText text="Related Settings" />
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {related.map((item) => (
                <Link
                  key={item.key}
                  href={`/settings/${encodeURIComponent(item.key)}`}
                  className="rounded-xl border border-slate-800 bg-slate-900/50 hover:border-cyan-500/40 p-3.5 transition-colors block"
                >
                  <div className="text-sm font-semibold text-slate-100"><TranslatedText text={item.label} /></div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">{item.key}</div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </article>
    </PageShell>
  );
}
