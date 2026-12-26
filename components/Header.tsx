'use client';

import Navigation from './Navigation';
import TranslatedText from '@/components/TranslatedText';
import { useLanguage } from '../lib/i18n';

interface HeaderProps {
    /**
     * Pages that carry their own <h1> render the site title as plain text, so a
     * document never exposes two primary headings.
     */
    asPrimaryHeading?: boolean;
}

export default function Header({ asPrimaryHeading = true }: HeaderProps) {
    const { t } = useLanguage();
    const Title = asPrimaryHeading ? 'h1' : 'p';

    return (
        <header className={`text-center pt-2 sm:pt-4 ${asPrimaryHeading ? 'mb-6' : 'mb-4'}`}>
            <Title className={`font-bold tracking-tight animate-gradient-text ${asPrimaryHeading ? 'text-3xl sm:text-4xl md:text-5xl mb-3' : 'text-2xl sm:text-3xl md:text-4xl mb-3'}`}>
                {t('header.title')}
            </Title>
            {asPrimaryHeading && (
                <p className="text-slate-300 text-sm sm:text-base max-w-2xl mx-auto mb-5 leading-relaxed">
                    <TranslatedText text="Car-, device-, and branch-aware reference for Sunnypilot settings, driving models, and hardware compatibility. Check what applies to your vehicle before changing settings." />
                </p>
            )}
            <div className={asPrimaryHeading ? 'mb-4' : 'mb-2.5'}>
                <Navigation />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-400">
                <a
                    href="https://community.sunnypilot.ai/c/documentation/114/none"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-9 py-1.5 text-cyan-400 hover:text-cyan-300 transition-colors"
                >
                    <span>{t('header.officialDocs')}</span>
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                </a>
                <span className="text-slate-700" aria-hidden="true">•</span>
                <a
                    href="https://github.com/vinnie291/sunnylink-wiki"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-9 py-1.5 text-slate-400 hover:text-slate-200 transition-colors"
                >
                    <span>{t('header.contributeGithub')}</span>
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                </a>
            </div>
        </header>
    );
}
