'use client';
import { useTextTranslation } from '@/lib/i18n';


import { useState, useEffect } from 'react';

interface CategorySidebarButtonProps {
    onClick: () => void;
    isSticky: boolean;
    isSidebarOpen: boolean;
}

export default function CategorySidebarButton({ onClick, isSticky, isSidebarOpen }: CategorySidebarButtonProps) {
  const tx = useTextTranslation();
    const [isVisible, setIsVisible] = useState(false);

    // Match ScrollToTop visibility logic (scrollY > 300)
    useEffect(() => {
        let rafId = 0;
        const toggleVisibility = () => {
            rafId = 0;
            const next = window.scrollY > 300;
            setIsVisible(prev => (prev === next ? prev : next));
        };
        const onScroll = () => {
            if (!rafId) rafId = requestAnimationFrame(toggleVisibility);
        };

        // Re-evaluate on mount
        toggleVisibility();

        window.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            window.removeEventListener('scroll', onScroll);
            if (rafId) cancelAnimationFrame(rafId);
        };
    }, []);

    // Always show when sidebar is open, otherwise use scroll-based visibility
    const shouldShow = isSidebarOpen || isVisible;

    return (
        <button
            onClick={onClick}
            className={`
                fixed bottom-[228px] md:bottom-[164px] right-8 p-3 rounded-full shadow-lg border border-slate-700
                bg-slate-800 text-cyan-400 hover:bg-slate-700 hover:text-cyan-300 hover:border-cyan-500/50
                transition-[transform,opacity] duration-[250ms] ease-[cubic-bezier(0.16,1,0.3,1)]
                active:scale-95 motion-reduce:transition-opacity motion-reduce:duration-150
                lg:hidden
                ${isSidebarOpen ? 'z-[80]' : 'z-50'}
                ${shouldShow ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'}
            `}
            aria-label={tx(isSidebarOpen ? 'Close category sidebar' : 'Open category sidebar')}
        >
            <svg
                className={`w-6 h-6 transition-transform duration-[250ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${isSidebarOpen ? 'rotate-90' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
            >
                {isSidebarOpen ? (
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                    />
                ) : (
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M4 6h16M4 12h16M4 18h16"
                    />
                )}
            </svg>
        </button>
    );
}
