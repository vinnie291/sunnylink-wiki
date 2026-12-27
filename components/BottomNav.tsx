'use client';
import TranslatedText from '@/components/TranslatedText';


import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import { useLanguage } from '../lib/i18n';
import { useScrollDirection } from '../hooks/useScrollDirection';
import { NAV_ITEMS } from '../lib/navItems';

export default function BottomNav() {
    const pathname = usePathname();
    const { t } = useLanguage();
    const shouldReduceMotion = useReducedMotion();
    const [isSearchActive, setIsSearchActive] = useState(false);
    const scrollDirection = useScrollDirection();
    const navRef = useRef<HTMLElement>(null);

    const isHidden = isSearchActive || scrollDirection === 'down';
    const prevHiddenRef = useRef(isHidden);

    // Watch for data-search-active attribute on document element
    useEffect(() => {
        const observer = new MutationObserver(() => {
            setIsSearchActive(document.documentElement.hasAttribute('data-search-active'));
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-search-active'] });
        return () => observer.disconnect();
    }, []);

    // Promote BottomNav to its own GPU layer only while hiding/showing
    useEffect(() => {
        const nav = navRef.current;
        if (!nav || prevHiddenRef.current === isHidden) return;
        prevHiddenRef.current = isHidden;
        if (shouldReduceMotion) {
            nav.style.willChange = 'auto';
            return;
        }
        nav.style.willChange = 'transform';
        const clear = () => {
            nav.style.willChange = 'auto';
        };
        const onEnd = (e: TransitionEvent) => {
            if (e.propertyName === 'transform') clear();
        };
        nav.addEventListener('transitionend', onEnd);
        const timer = window.setTimeout(clear, 320);
        return () => {
            nav.removeEventListener('transitionend', onEnd);
            window.clearTimeout(timer);
            nav.style.willChange = 'auto';
        };
    }, [isHidden, shouldReduceMotion]);

    if (pathname === '/wizard') return null;

    const springTransition = shouldReduceMotion
        ? { duration: 0.12 }
        : { type: 'spring' as const, stiffness: 450, damping: 36 };

    const isTabActive = (href: string) =>
        href === '/' ? pathname === '/' : pathname === href || Boolean(pathname?.startsWith(`${href}/`));

    return (
        <nav
            ref={navRef}
            className={`fixed bottom-0 left-0 right-0 z-50 md:hidden ${
                shouldReduceMotion
                    ? `transition-opacity duration-150 ${isHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'}`
                    : `transition-transform duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${isHidden ? 'translate-y-full pointer-events-none' : 'translate-y-0'}`
            }`}
        >
            {/* Glassmorphic background */}
            <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xl border-t border-slate-700/50" />

            <div className="relative flex items-end justify-around px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                {NAV_ITEMS.map((item) => {
                    const isActive = isTabActive(item.href);

                    if (item.isCenter) {
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                aria-current={isActive ? 'page' : undefined}
                                className={`
                  relative flex flex-col items-center justify-center -mt-4
                  w-14 h-14 rounded-2xl
                  transition-[transform,background-color,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]
                  active:scale-95
                  ${isActive
                                        ? 'bg-gradient-to-br from-cyan-500 to-violet-500 shadow-lg shadow-cyan-500/30 scale-105'
                                        : 'bg-slate-800/80 border border-slate-700/50 hover:bg-slate-700/80'
                                    }
                `}
                            >
                                <span className="relative z-10 text-xl leading-none"><TranslatedText text={item.icon} /></span>
                                <span className={`relative z-10 text-[9px] font-medium mt-0.5 leading-tight ${isActive ? 'text-slate-100' : 'text-slate-400'}`}>
                                    {t(item.labelKey)}
                                </span>
                                <span className="relative z-10 h-1 mt-0.5 flex items-center justify-center" aria-hidden="true">
                                    {isActive && (
                                        <motion.span
                                            layoutId="mobile-bottom-nav-dot"
                                            transition={springTransition}
                                            className="block w-1 h-1 rounded-full bg-cyan-100/90"
                                        />
                                    )}
                                </span>
                            </Link>
                        );
                    }

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={isActive ? 'page' : undefined}
                            className={`
                relative flex flex-col items-center justify-center py-1.5 px-3
                rounded-xl transition-[transform,color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]
                active:scale-95
                ${isActive
                                    ? 'text-cyan-400'
                                    : 'text-slate-400 hover:text-slate-300'
                                }
              `}
                        >
                            {isActive && (
                                <motion.span
                                    layoutId="mobile-bottom-nav-pill"
                                    aria-hidden="true"
                                    transition={springTransition}
                                    className="absolute inset-0 rounded-xl bg-cyan-500/12 border border-cyan-500/20 pointer-events-none"
                                />
                            )}
                            <span className="relative z-10 text-lg leading-none"><TranslatedText text={item.icon} /></span>
                            <span className={`relative z-10 text-[10px] font-medium mt-0.5 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`}>
                                {t(item.labelKey)}
                            </span>
                            <span className="relative z-10 h-1 mt-0.5 flex items-center justify-center" aria-hidden="true">
                                {isActive && (
                                    <motion.span
                                        layoutId="mobile-bottom-nav-dot"
                                        transition={springTransition}
                                        className="block w-1 h-1 rounded-full bg-cyan-400"
                                    />
                                )}
                            </span>
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
}
