'use client';
import TranslatedText from '@/components/TranslatedText';


import { useState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import LanguageSwitcher from './LanguageSwitcher';
import SearchButton from './SearchButton';
import ThemeToggle from './ThemeToggle';
import ExitWizardButton from './ExitWizardButton';
import { useLanguage } from '../lib/i18n';
import { COMMA_REFERRAL_URL, trackReferralClick } from '../lib/analytics';

export default function GlobalControls() {
    const { t } = useLanguage();
    const pathname = usePathname();
    const isWizard = pathname === '/wizard';
    const isDrivingLab = pathname === '/new-sim';
    const [sidebarSticky, setSidebarSticky] = useState(false);
    const [scrolledPastHeader, setScrolledPastHeader] = useState(false);
    const [searchActive, setSearchActive] = useState(false);
    const controlRow = useRef<HTMLDivElement>(null);

    // Let the models filter sit alongside this row, including translated search labels.
    useEffect(() => {
        const row = controlRow.current;
        if (!row) return;
        const update = () => document.documentElement.style.setProperty('--global-controls-right', `${row.getBoundingClientRect().right}px`);
        const observer = new ResizeObserver(update);
        observer.observe(row);
        window.addEventListener('resize', update);
        update();
        return () => { observer.disconnect(); window.removeEventListener('resize', update); document.documentElement.style.removeProperty('--global-controls-right'); };
    }, []);

    // Listen for the sidebar-sticky and data-search-active attributes
    useEffect(() => {
        const observer = new MutationObserver(() => {
            setSidebarSticky(document.documentElement.hasAttribute('data-sidebar-sticky'));
            setSearchActive(document.documentElement.hasAttribute('data-search-active'));
        });
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-sidebar-sticky', 'data-search-active'],
        });
        return () => observer.disconnect();
    }, []);

    // Listen to scroll to determine if user passed the header
    // On mobile (<1024px), fade out earlier (60px) before the filter bar reaches its sticky position (top-16 = 64px)
    // On desktop, fade out once past the header (300px)
    useEffect(() => {
        let rafId = 0;
        const updateScrollState = () => {
            rafId = 0;
            const isMobile = window.innerWidth < 1024;
            const next = window.scrollY > (isMobile ? 60 : 300);
            setScrolledPastHeader(prev => (prev === next ? prev : next));
        };
        const handleScroll = () => {
            if (!rafId) {
                rafId = requestAnimationFrame(updateScrollState);
            }
        };
        updateScrollState();
        window.addEventListener('scroll', handleScroll, { passive: true });
        window.addEventListener('resize', handleScroll, { passive: true });
        return () => {
            window.removeEventListener('scroll', handleScroll);
            window.removeEventListener('resize', handleScroll);
            if (rafId) cancelAnimationFrame(rafId);
        };
    }, []);

    const hideRightControls = scrolledPastHeader || searchActive;

    return (
        // The standalone lab reserves a header area; scroll these controls with it
        // so they never float over the lab title or its scene controls.
        <div className={`${isDrivingLab ? 'absolute' : 'fixed'} inset-x-0 top-0 z-50 pointer-events-none`}>
            {/* Top-Left: Language Switcher, Search, and optional Exit Wizard */}
            {/* Below lg: always visible — floats above the sticky filter bar (top-16)
                so the controls stay reachable while scrolling.
                On lg+: hide when scrolled past the header or when the sidebar is
                sticky (inline version takes over). */}
            <div className={`
                absolute top-3 left-3 sm:top-8 sm:left-8 flex flex-col items-start gap-2 sm:gap-3 pointer-events-auto
                transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]
                ${scrolledPastHeader || sidebarSticky ? 'lg:opacity-0 lg:[transform:translate3d(0,-6px,0)] lg:pointer-events-none motion-reduce:lg:[transform:none]' : '[transform:translate3d(0,0,0)]'}
            `}>
                <div ref={controlRow} className="flex items-center gap-2 sm:gap-3">
                    <LanguageSwitcher />
                    <ThemeToggle />
                    <SearchButton />
                </div>
                {isWizard && <ExitWizardButton />}
            </div>

            {/* Top-Right: Subtle contextual off-site links (keeps wiki navigation primary) */}
            <div className={`
                absolute top-3 right-3 sm:top-8 sm:right-8 flex flex-col items-end pointer-events-auto
                transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]
                ${hideRightControls ? 'opacity-0 [transform:translate3d(0,-6px,0)] pointer-events-none motion-reduce:[transform:none]' : 'opacity-100 [transform:translate3d(0,0,0)]'}
            `}>
                <div className="flex flex-col items-end md:flex-row md:items-center gap-1.5 sm:gap-2 w-[calc(100vw-172px)] max-w-44 sm:w-auto sm:max-w-none">
                    <a
                        href="https://www.sunnylink.ai/dashboard"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="
                            flex items-center justify-center gap-1.5 w-full md:w-auto h-9 sm:h-10 px-2.5 sm:px-3.5
                            bg-slate-800/70 hover:bg-slate-700/80 text-slate-200 hover:text-white
                            border border-slate-700/60 hover:border-indigo-500/50 backdrop-blur-sm
                            rounded-xl font-medium text-[11px] sm:text-xs
                            transition-colors
                        "
                    >
                        <span className="truncate">{t('dashboard.button')}</span>
                        <svg className="w-3 h-3 shrink-0 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                    </a>
                    <a
                        href={COMMA_REFERRAL_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackReferralClick('dashboard')}
                        className="
                            flex items-center justify-center gap-1.5 w-full md:w-auto h-9 sm:h-10 px-2.5 sm:px-3.5
                            bg-slate-800/70 hover:bg-slate-700/80 text-emerald-300 hover:text-emerald-200
                            border border-emerald-500/30 hover:border-emerald-400/50 backdrop-blur-sm
                            rounded-xl font-medium text-[11px] sm:text-xs
                            transition-colors
                        "
                    >
                        <span className="truncate sm:hidden"><TranslatedText text={"Save $50 comma 4"} /></span>
                        <span className="truncate hidden sm:inline"><TranslatedText text={"Save $50 on comma four"} /></span>
                        <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                    </a>
                </div>
            </div>
        </div>
    );
}
