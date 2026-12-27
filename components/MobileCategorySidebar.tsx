'use client';
import TranslatedText from '@/components/TranslatedText';
import { useTextTranslation } from '@/lib/i18n';


import { useEffect, useRef, ReactNode, type TouchEvent } from 'react';
import { useLanguage } from '../lib/i18n';
import { getFilterButtonClasses, getFilterBadgeClasses, type FilterVariant } from '../lib/filterStyles';

const SWIPE_CLOSE_THRESHOLD = 56;
const SWIPE_SLOP = 8;

interface Category {
    id: string;
    name: string;
    icon: ReactNode;
    count?: number;
    description?: string;
    models?: unknown[];
}

interface MobileCategorySidebarProps {
    isOpen: boolean;
    onClose: () => void;
    categories: Category[];
    // Settings mode: multi-select with activeCategories[]
    // Models mode: single-select with activeCategory string
    mode: 'settings' | 'models';
    // Settings mode props
    activeCategories?: string[];
    onToggleCategory?: (id: string) => void;
    onClearAll?: () => void;
    // Models mode props
    activeCategory?: string;
    onSelectCategory?: (id: string) => void;
    searchQuery?: string;
}

/** Reusable sidebar filter button */
function SidebarButton({
    isActive,
    variant = 'cyan',
    icon,
    label,
    count,
    onClick,
}: {
    isActive: boolean;
    variant?: FilterVariant;
    icon: React.ReactNode;
    label: string;
    count?: number;
    onClick: () => void;
}) {
    return (
        <button
            onClick={onClick}
            className={`w-full ${getFilterButtonClasses({ isActive, variant, wide: true })}`}
        >
            <span className={`shrink-0 text-lg ${variant === 'emerald' ? 'text-emerald-400' : ''}`}>{icon}</span>
            <span className="flex-1"><TranslatedText text={label} /></span>
            {count !== undefined && (
                <span className={getFilterBadgeClasses(isActive, variant)}>
                    {count}
                </span>
            )}
        </button>
    );
}

/** Resolves the item count from the Category object */
function getCategoryCount(cat: Category): number {
    return cat.count ?? cat.models?.length ?? 0;
}

export default function MobileCategorySidebar({
    isOpen,
    onClose,
    categories,
    mode,
    activeCategories = [],
    onToggleCategory,
    onClearAll,
    activeCategory = '',
    onSelectCategory,
    searchQuery = '',
}: MobileCategorySidebarProps) {
  const tx = useTextTranslation();
    const { t } = useLanguage();
    const sidebarRef = useRef<HTMLDivElement>(null);
    const backdropRef = useRef<HTMLDivElement>(null);
    const touchRef = useRef<{
        startX: number;
        startY: number;
        currentX: number;
        isHorizontal: boolean | null;
        active: boolean;
    }>({
        startX: 0,
        startY: 0,
        currentX: 0,
        isHorizontal: null,
        active: false,
    });

    const resetDragStyles = () => {
        if (sidebarRef.current) {
            sidebarRef.current.style.transform = '';
            sidebarRef.current.style.transition = '';
            sidebarRef.current.style.willChange = '';
        }
        if (backdropRef.current) {
            backdropRef.current.style.opacity = '';
            backdropRef.current.style.transition = '';
        }
    };

    // Lock body scroll when sidebar is open, preserving prior overflow value
    useEffect(() => {
        if (!isOpen) {
            resetDragStyles();
            touchRef.current.active = false;
            touchRef.current.isHorizontal = null;
            return;
        }
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = prevOverflow;
        };
    }, [isOpen]);

    // Close on Escape key
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        if (isOpen) {
            window.addEventListener('keydown', handleKeyDown);
        }
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
        if (!isOpen || e.touches.length !== 1) return;
        const touch = e.touches[0];
        touchRef.current = {
            startX: touch.clientX,
            startY: touch.clientY,
            currentX: touch.clientX,
            isHorizontal: null,
            active: true,
        };
    };

    const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
        const state = touchRef.current;
        if (!state.active || e.touches.length !== 1) return;
        const touch = e.touches[0];
        const dx = touch.clientX - state.startX;
        const dy = touch.clientY - state.startY;

        if (state.isHorizontal === null) {
            if (Math.abs(dx) < SWIPE_SLOP && Math.abs(dy) < SWIPE_SLOP) return;
            state.isHorizontal = Math.abs(dx) > Math.abs(dy) && dx < 0;
            if (state.isHorizontal && sidebarRef.current) {
                sidebarRef.current.style.transition = 'none';
                sidebarRef.current.style.willChange = 'transform';
                if (backdropRef.current) {
                    backdropRef.current.style.transition = 'none';
                }
            }
        }

        if (!state.isHorizontal) return;
        state.currentX = touch.clientX;
        const clampedDx = Math.min(0, dx);
        if (sidebarRef.current) {
            sidebarRef.current.style.transform = `translate3d(${clampedDx}px, 0, 0)`;
        }
        if (backdropRef.current) {
            const width = sidebarRef.current?.offsetWidth || 288;
            backdropRef.current.style.opacity = String(Math.max(0, 1 + clampedDx / width));
        }
    };

    const finishTouch = (shouldCloseOnSwipe: boolean) => {
        const state = touchRef.current;
        if (!state.active) return;
        const dx = state.currentX - state.startX;
        const wasHorizontal = state.isHorizontal === true;
        touchRef.current.active = false;
        touchRef.current.isHorizontal = null;
        resetDragStyles();
        if (shouldCloseOnSwipe && wasHorizontal && dx < -SWIPE_CLOSE_THRESHOLD) {
            onClose();
        }
    };

    const isAllActive = mode === 'settings'
        ? activeCategories.length === 0
        : activeCategory === 'all' || activeCategory === 'favorites';

    const totalCount = categories.reduce((sum, cat) => sum + getCategoryCount(cat), 0);

    return (
        <div
            className={`lg:hidden ${!isOpen ? 'invisible pointer-events-none' : ''}`}
            aria-hidden={!isOpen}
            inert={!isOpen}
        >
            {/* Backdrop */}
            <div
                ref={backdropRef}
                className={`fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm transition-opacity duration-[250ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:duration-150 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                onClick={onClose}
            />

            {/* Sidebar drawer */}
            <div
                ref={sidebarRef}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={() => finishTouch(true)}
                onTouchCancel={() => finishTouch(false)}
                className={`
                    fixed top-0 left-0 bottom-0 z-[70] w-72 flex flex-col
                    bg-slate-950/95 backdrop-blur-xl border-r border-slate-700/50
                    shadow-2xl shadow-black/50
                    transition-transform duration-[250ms] ease-[cubic-bezier(0.16,1,0.3,1)]
                    motion-reduce:transition-none
                    ${isOpen ? 'translate-x-0' : '-translate-x-full'}
                `}
            >
                {/* Header */}
                <div className="flex items-center justify-between p-4 pt-16 border-b border-slate-800/50">
                    <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">
                        {t('filter.categories')}
                    </h2>
                    <button
                        onClick={onClose}
                        className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-[color,background-color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95"
                        aria-label={tx("Close sidebar")}
                    >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                {/* Category list */}
                <div className="overflow-y-auto overscroll-contain flex-1 p-4 pb-24 space-y-2">
                    {mode === 'settings' ? (
                        /* Settings: multi-select category pills */
                        <>
                            {/* All button */}
                            <SidebarButton
                                isActive={isAllActive}
                                icon="🏠"
                                label={t('filter.all')}
                                count={totalCount}
                                onClick={() => {
                                    onClearAll?.();
                                    onClose();
                                }}
                            />

                            {/* Recommended filter */}
                            <SidebarButton
                                isActive={activeCategories.includes('recommended')}
                                variant="emerald"
                                icon="★"
                                label={t('filter.recommended')}
                                onClick={() => onToggleCategory?.('recommended')}
                            />

                            {/* Category buttons */}
                            {categories.map((category) => (
                                <SidebarButton
                                    key={category.id}
                                    isActive={activeCategories.includes(category.id)}
                                    icon={category.icon}
                                    label={tx(category.name)}
                                    count={getCategoryCount(category)}
                                    onClick={() => onToggleCategory?.(category.id)}
                                />
                            ))}
                        </>
                    ) : (
                        /* Models: single-select category list */
                        <>
                            {/* Recommended filter */}
                            <SidebarButton
                                isActive={activeCategories.includes('recommended')}
                                variant="emerald"
                                icon="★"
                                label={t('filter.recommended')}
                                onClick={() => {
                                    onToggleCategory?.('recommended');
                                    onClose();
                                }}
                            />



                            {categories.map((cat) => (
                                <SidebarButton
                                    key={cat.id}
                                    isActive={activeCategory === cat.id && !searchQuery}
                                    icon={cat.icon}
                                    label={tx(cat.name)}
                                    count={getCategoryCount(cat)}
                                    onClick={() => {
                                        onSelectCategory?.(cat.id);
                                        onClose();
                                    }}
                                />
                            ))}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
