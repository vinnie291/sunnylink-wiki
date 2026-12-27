'use client';
import TranslatedText from '@/components/TranslatedText';


import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import { useLanguage } from '../lib/i18n';
import { NAV_ITEMS } from '../lib/navItems';

export default function Navigation() {
    const pathname = usePathname();
    const { t } = useLanguage();
    const shouldReduceMotion = useReducedMotion();

    const pillTransition = shouldReduceMotion
        ? { duration: 0.12 }
        : { type: 'spring' as const, stiffness: 450, damping: 36 };

    const isActive = (path: string) => {
        if (path === '/' && pathname === '/') return true;
        if (path !== '/' && pathname === path) return true;
        if (path !== '/' && pathname?.startsWith(path)) return true;
        return false;
    };

    return (
        <div className="hidden md:inline-flex flex-wrap justify-center gap-1 sm:gap-2 p-1 sm:p-1.5 rounded-2xl bg-slate-800/50 border border-slate-700/50 max-w-full">
            {NAV_ITEMS.map((item) => {
                const active = isActive(item.href);
                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        className={`
                    relative px-2.5 sm:px-5 py-1.5 sm:py-2.5 rounded-xl text-xs sm:text-sm font-medium
                    transition-[color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95
                    ${active
                            ? 'text-white'
                            : 'text-slate-400 hover:text-slate-100 hover:bg-slate-700/50'
                        }
                  `}
                    >
                        {active && (
                            <motion.span
                                layoutId="desktop-top-nav-pill"
                                aria-hidden="true"
                                transition={pillTransition}
                                className="absolute inset-0 rounded-xl bg-cyan-700 shadow-lg shadow-cyan-500/30 pointer-events-none"
                            />
                        )}
                        <span className="relative z-10">
                            <span className="hidden sm:inline"><TranslatedText text={item.icon} /> </span>{t(item.labelKey)}
                        </span>
                    </Link>
                );
            })}
        </div>
    );
}
