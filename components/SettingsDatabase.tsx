'use client';
import TranslatedText from '@/components/TranslatedText';
import { useTextTranslation } from '@/lib/i18n';


import { useState, useMemo, useEffect, Fragment } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import ToggleCard from './ToggleCard';
import LazyReveal from './LazyReveal';
import SearchFilter from './SearchFilter';
import CategoryFilter from './CategoryFilter';
import EmptyState from './EmptyState';
import ViewToggle from './ViewToggle';
import MobileCategorySidebar from './MobileCategorySidebar';
import SidebarInlineControls from './SidebarInlineControls';
import MyCarSelector from './MyCarSelector';
import { useViewMode } from '../hooks/useViewMode';
import { useStickySearch } from '../hooks/useStickySearch';
import { useDesktopSidebarSticky } from '../hooks/useDesktopSidebarSticky';
import { useProgressiveList } from '../hooks/useProgressiveList';
import { useLanguage } from '../lib/i18n';
import { SYMPTOM_SEARCH_EXAMPLES } from '../lib/symptomSearch';

const CategorySidebarButton = dynamic(() => import('./CategorySidebarButton'), { ssr: false });

interface ToggleSetting {
    key: string;
    label: string;
    type: string;
    options?: string[];
    default: boolean | string | number;
    description: string;
    recommended?: boolean | string;
    warning?: string;
    userNote?: string;
    safetyLevel?: 'safe' | 'critical';
    categoryId?: string;
    categoryName?: string;
    categoryIcon?: string;
    branchStatus?: string;
    sourceUrl?: string;
    sourceLabel?: string;
    lastHumanVerified?: string;
}

interface SettingsDatabaseProps {
    allSettings: ToggleSetting[];
    filteredSettings: ToggleSetting[];
    searchQuery: string;
    setSearchQuery: (q: string) => void;
    activeCategories: string[];
    onToggleCategory: (id: string) => void;
    onClearCategories: () => void;
    categoryMeta: { id: string; name: string; icon: string; description?: string; count: number }[];
    highlightedKey: string | null;
    onSelectSetting?: (key: string, shouldScroll?: boolean) => void;
    selectedVehicle: string | null;
}

/**
 * A default of `''` is as absent as `null` — text settings such as GSM APN and
 * GitHub Username ship empty — so both render as N/A rather than a blank cell.
 */
export function hasDefaultValue(value: boolean | string | number | null | undefined): boolean {
    if (value === undefined || value === null) return false;
    return typeof value !== 'string' || value.trim() !== '';
}

export function formatDefaultValue(value: boolean | string | number | null | undefined): string {
    return hasDefaultValue(value) ? String(value) : 'N/A';
}

export default function SettingsDatabase({
    allSettings,
    filteredSettings,
    searchQuery,
    setSearchQuery,
    activeCategories,
    onToggleCategory,
    onClearCategories,
    categoryMeta,
    highlightedKey,
    onSelectSetting,
    selectedVehicle
}: SettingsDatabaseProps) {
  const tx = useTextTranslation();
    const { viewMode, setViewMode } = useViewMode('settings_page', 'grid');
    const { sentinelRef, isSticky } = useStickySearch();
    const { sidebarSentinelRef, isSidebarSticky } = useDesktopSidebarSticky();
    const { t } = useLanguage();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [sortBy, setSortBy] = useState<string>('name-asc');
    const [expandedListKey, setExpandedListKey] = useState<string | null>(highlightedKey);
    const [prevHighlightedKey, setPrevHighlightedKey] = useState<string | null>(highlightedKey);

    if (highlightedKey !== prevHighlightedKey) {
        setPrevHighlightedKey(highlightedKey);
        if (highlightedKey) {
            setExpandedListKey(highlightedKey);
        }
    }

    const sortedSettings = useMemo(() => {
        // If there is a search query, we want to maintain the relevance-based sorting
        // from the fuzzy search hook (which includes acronym prioritization).
        if (searchQuery) {
            return filteredSettings;
        }

        return [...filteredSettings].sort((a, b) => {
            let diff = 0;
            switch (sortBy) {
                case 'name-asc':
                    diff = a.label.localeCompare(b.label);
                    break;
                case 'name-desc':
                    diff = b.label.localeCompare(a.label);
                    break;
                case 'category-asc':
                    diff = (a.categoryName || '').localeCompare(b.categoryName || '');
                    break;
                case 'category-desc':
                    diff = (b.categoryName || '').localeCompare(a.categoryName || '');
                    break;
                default: diff = 0;
            }
            return diff;
        });
    }, [filteredSettings, sortBy, searchQuery]);


    const highlightedIndex = useMemo(() => {
        if (!highlightedKey) return -1;
        return sortedSettings.findIndex((s) => s.key === highlightedKey);
    }, [sortedSettings, highlightedKey]);

    const listResetKey = `${searchQuery}|${activeCategories.join(',')}|${sortBy}|${selectedVehicle ?? ''}`;
    const {
        visibleItems: visibleSettings,
        hasMore: hasMoreSettings,
        loadMoreRef,
    } = useProgressiveList(sortedSettings, {
        initialCount: 18,
        batchSize: 24,
        mustIncludeIndex: highlightedIndex,
        resetKey: listResetKey,
    });

    const handleSort = (key: 'name' | 'category') => {
        // Toggle logic for table headers
        if (key === 'name') {
            setSortBy(prev => prev === 'name-asc' ? 'name-desc' : 'name-asc');
        } else if (key === 'category') {
            setSortBy(prev => prev === 'category-asc' ? 'category-desc' : 'category-asc');
        }
    };

    const [isSearchActive, setIsSearchActive] = useState(false);

    // Watch for data-search-active attribute to force sticky behavior when typing
    useEffect(() => {
        const observer = new MutationObserver(() => {
            setIsSearchActive(document.documentElement.hasAttribute('data-search-active'));
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-search-active'] });
        return () => observer.disconnect();
    }, []);

    const effectiveIsSticky = isSticky || isSearchActive;

    return (
        <div className="lg:flex lg:gap-8">
            {/* Mobile Category Sidebar */}
            <MobileCategorySidebar
                isOpen={sidebarOpen}
                onClose={() => setSidebarOpen(false)}
                categories={categoryMeta}
                mode="settings"
                activeCategories={activeCategories}
                onToggleCategory={onToggleCategory}
                onClearAll={onClearCategories}
            />
            <CategorySidebarButton
                onClick={() => setSidebarOpen(!sidebarOpen)}
                isSticky={effectiveIsSticky}
                isSidebarOpen={sidebarOpen}
            />
            {/* Sidebar - Desktop Only */}
            <aside className="hidden lg:block lg:w-72 lg:shrink-0">
                {/* Sentinel: detects when sidebar becomes sticky */}
                <div ref={sidebarSentinelRef} className="h-0" />
                <div className="sticky top-8 space-y-6">
                    {/* Inline GlobalControls — visible when sidebar is sticky */}
                    <SidebarInlineControls visible={isSidebarSticky} />
                    {/* Search & Inline Car Picker */}
                    <div className="bg-slate-800/30 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4 space-y-3">
                        <SearchFilter
                            value={searchQuery}
                            onChange={setSearchQuery}
                            resultCount={sortedSettings.length}
                            totalCount={allSettings.length}
                            itemLabel="toggles"
                        />
                        <div>
                            <p className="text-[11px] font-medium text-slate-400 mb-1.5">
                                <TranslatedText text="Optional: filter for your vehicle" />
                            </p>
                            <MyCarSelector stretch showFirstVisitTip={false} />
                        </div>
                    </div>

                    {/* Categories */}
                    <div className="bg-slate-800/30 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4">
                        <CategoryFilter
                            categories={categoryMeta}
                            activeCategories={activeCategories}
                            onToggleCategory={onToggleCategory}
                            onClearAll={onClearCategories}
                        />
                    </div>

                    {/* Help Card */}
                    <div className="bg-gradient-to-br from-cyan-500/10 to-violet-500/10 rounded-2xl border border-cyan-500/20 p-4">
                        <p className="text-sm font-medium text-slate-100 mb-2">💡 {t('settings.quickTip')}</p>
                        <p className="text-xs text-slate-400 leading-relaxed">
                            {t('settings.quickTipDesc')}
                        </p>
                    </div>

                    {/* Buy Me a Coffee */}
                    <a
                        href="https://buymeacoffee.com/vinhle.co"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-coffee"
                    >
                        <span className="text-lg">☕</span>
                        {t('footer.buyMeCoffee')}
                    </a>

                    {/* Footer Links */}
                    <div className="space-y-2 pt-2 border-t border-slate-800/50">
                        <a
                            href="https://www.sunnypilot.ai/terms"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block text-xs text-slate-400 hover:text-cyan-400 transition-colors"
                        >
                            {t('footer.terms')}
                        </a>
                        <a
                            href="https://github.com/sunnypilot/sunnypilot"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block text-xs text-slate-400 hover:text-cyan-400 transition-colors"
                        >
                            {t('footer.github')}
                        </a>
                    </div>
                </div>
            </aside >

            {/* Main Content Area */}
            < div className="flex-1 min-w-0" >
                {selectedVehicle && (
                    <p role="status" className="mb-4 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-3 text-sm font-medium text-cyan-200">
                         <TranslatedText text={"Showing settings relevant to"} /> <TranslatedText text={selectedVehicle} /><TranslatedText text={". Hardware and software availability is confirmed by your connected sunnypilot device."} /> </p>
                )}
                {/* Sentinel: marks the search bar's natural position */}
                <div ref={sentinelRef} className="lg:hidden h-0" />

                {/* Mobile Filters - Sticky only after scrolling past natural position */}
                {/* Once it sticks, the bar rises into a frosted top-0 band shared with the
                    language, theme and search buttons — the space the referral buttons vacate on scroll. */}
                <div className={`lg:hidden -mx-4 px-4 mb-6 sticky z-20 ${isSticky ? 'top-0 pt-3 sm:pt-8 pb-3 bg-slate-950/90 backdrop-blur-xl border-b border-slate-800/60 shadow-sm' : 'top-16 sm:top-24 pb-4'}`}>
                    <div className="flex items-center gap-2" style={isSticky ? { paddingLeft: 'max(0px, calc(var(--global-controls-right, 148px) - 4px))' } : undefined}>
                        <div className="flex-1 min-w-0">
                            <SearchFilter
                                compact
                                value={searchQuery}
                                onChange={setSearchQuery}
                                resultCount={sortedSettings.length}
                                totalCount={allSettings.length}
                                itemLabel="toggles"
                            />
                        </div>
                        {!effectiveIsSticky && (
                            <div className="shrink-0">
                                <MyCarSelector showFirstVisitTip={false} />
                            </div>
                        )}
                    </div>
                    <div className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${effectiveIsSticky ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'}`}>
                        <div className="overflow-hidden">
                            <div className="pt-3">
                                <CategoryFilter
                                    categories={categoryMeta}
                                    activeCategories={activeCategories}
                                    onToggleCategory={onToggleCategory}
                                    onClearAll={onClearCategories}
                                    collapsible={true}
                                />
                            </div>
                        </div>
                    </div>
                </div >
                {/* Car-First Tools Strip (horizontal scroll on mobile so settings stay above the fold) */}
                <div className="mb-3 sm:mb-4 flex sm:grid sm:grid-cols-3 gap-2 overflow-x-auto sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden -mx-4 px-4 sm:mx-0 sm:px-0">
                    <Link
                        href="/models"
                        className="shrink-0 min-w-[164px] sm:min-w-0 rounded-xl border border-slate-700/50 bg-slate-800/40 hover:bg-slate-800/80 hover:border-cyan-500/40 px-3 py-2.5 transition-colors block"
                    >
                        <div className="text-xs font-semibold text-slate-100"><TranslatedText text="Model Explorer" /></div>
                        <div className="text-[11px] text-cyan-300/90 mt-0.5"><TranslatedText text="Community polls & feedback" /></div>
                    </Link>
                    <Link
                        href="/wizard"
                        className="shrink-0 min-w-[164px] sm:min-w-0 rounded-xl border border-slate-700/50 bg-slate-800/40 hover:bg-slate-800/80 hover:border-cyan-500/40 px-3 py-2.5 transition-colors block"
                    >
                        <div className="text-xs font-semibold text-slate-100"><TranslatedText text="Setup Wizard" /></div>
                        <div className="text-[11px] text-slate-400 mt-0.5"><TranslatedText text="Car-first build sheet" /></div>
                    </Link>
                    <Link
                        href="/new-sim"
                        className="shrink-0 min-w-[164px] sm:min-w-0 rounded-xl border border-slate-700/50 bg-slate-800/40 hover:bg-slate-800/80 hover:border-amber-500/40 px-3 py-2.5 transition-colors block"
                    >
                        <div className="text-xs font-semibold text-slate-100"><TranslatedText text="3D Driving Lab" /></div>
                        <div className="text-[11px] text-amber-300/90 mt-0.5"><TranslatedText text="Simulated output" /></div>
                    </Link>
                </div>

                {/* Symptom-based quick search examples (single scrollable row on mobile with 36px+ touch targets) */}
                {!searchQuery && (
                    <div className="mb-4 sm:mb-5 flex sm:flex-wrap items-center gap-2 overflow-x-auto sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden -mx-4 px-4 sm:mx-0 sm:px-0" aria-label={tx('Common driving symptoms')}>
                        <span className="shrink-0 text-xs font-medium text-slate-400 mr-0.5">
                            <TranslatedText text="Try by symptom:" />
                        </span>
                        {SYMPTOM_SEARCH_EXAMPLES.map((example) => (
                            <button
                                key={example.query}
                                type="button"
                                onClick={() => setSearchQuery(example.query)}
                                className="shrink-0 whitespace-nowrap min-h-9 rounded-full border border-slate-700/60 bg-slate-800/60 hover:bg-slate-700/80 hover:border-cyan-500/40 px-3.5 py-1.5 text-xs text-slate-300 hover:text-cyan-200 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
                            >
                                <TranslatedText text={example.query} />
                            </button>
                        ))}
                    </div>
                )}
                {/* Header Controls */}
                <div className="mb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div className="flex-1 min-w-0 pr-2">
                        <h2 className="text-2xl font-bold text-slate-100 mb-2 flex items-center gap-3">
                            {searchQuery ? (
                                <>
                                    <span>🔍</span> {t('settings.searchResults')}
                                </>
                            ) : activeCategories.length === 1 ? (
                                <>
                                    <span><TranslatedText text={categoryMeta.find(c => c.id === activeCategories[0])?.icon} /></span>
                                    <TranslatedText text={categoryMeta.find(c => c.id === activeCategories[0])?.name} />
                                </>
                            ) : activeCategories.length > 1 ? (
                                <><span>⚖️</span> {t('settings.multipleCategories')}</>
                            ) : (
                                <><span>⚙️</span> {t('settings.allSettings')}</>
                            )}
                        </h2>
                        <p className="text-slate-400 text-sm">
                            <TranslatedText text={searchQuery
                                ? t('settings.searchFoundSettings', { count: sortedSettings.length, query: searchQuery })
                                : activeCategories.length === 1
                                    ? categoryMeta.find(c => c.id === activeCategories[0])?.description
                                    : t('settings.browseSettings')} />
                        </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                        <ViewToggle viewMode={viewMode} onChange={setViewMode} id="settings-view" />

                        <div className="relative group flex items-center bg-slate-800/50 border border-slate-700/50 rounded-xl focus-within:border-cyan-500/50 focus-within:ring-1 focus-within:ring-cyan-500/50 transition-all hover:bg-slate-800">
                            <label htmlFor="settings-sort" className="pl-3 flex items-center pointer-events-none whitespace-nowrap">
                                <span className="text-slate-400 text-xs uppercase font-bold tracking-wider">{t('settings.sort')}</span>
                            </label>
                            <select
                                id="settings-sort"
                                aria-label={tx("Sort settings by")}
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                className="
                                    appearance-none outline-none bg-transparent w-full
                                    pl-2 pr-10 py-2.5 text-sm font-medium text-slate-100
                                    cursor-pointer
                                "
                            >
                                <option value="name-asc" className="bg-slate-800">{t('settings.sortNameAZ')}</option>
                                <option value="name-desc" className="bg-slate-800">{t('settings.sortNameZA')}</option>
                                <option value="category-asc" className="bg-slate-800">{t('settings.sortCategoryAZ')}</option>
                                <option value="category-desc" className="bg-slate-800">{t('settings.sortCategoryZA')}</option>
                            </select>
                            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                                <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </div>
                        </div>
                    </div>
                </div >

                {
                    sortedSettings.length > 0 ? (
                        <>
                            {viewMode === 'list' ? (
                            <>
                                {/* List view - desktop only */}
                                <div className="hidden md:block bg-slate-900/50 rounded-2xl border border-slate-800 overflow-hidden">
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left border-collapse">
                                            <thead>
                                                <tr className="bg-slate-800/80 text-slate-400 text-sm uppercase tracking-wider">
                                                    <th className="p-4 font-medium cursor-pointer hover:text-slate-100" onClick={() => handleSort('name')}><TranslatedText text={"Setting Name"} /></th>
                                                    <th className="p-4 font-medium"><TranslatedText text={"Default Value"} /></th>
                                                    <th className="p-4 font-medium cursor-pointer hover:text-slate-100" onClick={() => handleSort('category')}><TranslatedText text={"Category"} /></th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-800">
                                                {visibleSettings.map((setting) => {
                                                    const isExpanded = expandedListKey === setting.key;
                                                    return (
                                                        <Fragment key={setting.key}>
                                                            <tr
                                                                id={isExpanded ? undefined : setting.key}
                                                                role="button"
                                                                tabIndex={0}
                                                                aria-expanded={isExpanded}
                                                                onClick={() => {
                                                                    const next = isExpanded ? null : setting.key;
                                                                    setExpandedListKey(next);
                                                                    if (next) onSelectSetting?.(setting.key, false);
                                                                }}
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                                        e.preventDefault();
                                                                        const next = isExpanded ? null : setting.key;
                                                                        setExpandedListKey(next);
                                                                        if (next) onSelectSetting?.(setting.key, false);
                                                                    }
                                                                }}
                                                                className={`group cursor-pointer hover:bg-slate-800/50 transition-colors scroll-mt-32 ${highlightedKey === setting.key || isExpanded ? 'bg-cyan-500/10' : ''}`}
                                                            >
                                                                <td className="p-4">
                                                                    <div className="flex items-center gap-2">
                                                                        <svg
                                                                            className={`w-4 h-4 text-slate-400 group-hover:text-cyan-400 transition-transform shrink-0 ${isExpanded ? 'rotate-90 text-cyan-400' : ''}`}
                                                                            fill="none"
                                                                            stroke="currentColor"
                                                                            viewBox="0 0 24 24"
                                                                            aria-hidden="true"
                                                                        >
                                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                                                        </svg>
                                                                        <div>
                                                                            <div className="font-medium text-slate-100 group-hover:text-cyan-400 transition-colors"><TranslatedText text={setting.label} /></div>
                                                                            <div className="text-xs text-slate-400 font-mono mt-0.5"><TranslatedText text={setting.key} /></div>
                                                                        </div>
                                                                    </div>
                                                                </td>
                                                                <td className="p-4">
                                                                    <span className={`text-sm font-medium ${hasDefaultValue(setting.default) ? 'text-emerald-400' : 'text-slate-400'}`}>
                                                                        <TranslatedText text={formatDefaultValue(setting.default)} />
                                                                    </span>
                                                                </td>
                                                                <td className="p-4">
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            if (setting.categoryId) onToggleCategory(setting.categoryId);
                                                                        }}
                                                                        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-cyan-400 transition-colors cursor-pointer"
                                                                        title={tx(setting.categoryName || 'Filter')}
                                                                    >
                                                                        <span><TranslatedText text={setting.categoryIcon} /></span>
                                                                        <span className="hidden sm:inline"><TranslatedText text={setting.categoryName} /></span>
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                            {isExpanded && (
                                                                <tr className="bg-slate-950/60">
                                                                    <td colSpan={3} className="p-4">
                                                                        <ToggleCard
                                                                            setting={setting}
                                                                            categoryName={setting.categoryName || ''}
                                                                            categoryIcon={setting.categoryIcon || ''}
                                                                            categoryId={setting.categoryId || ''}
                                                                            isHighlighted={highlightedKey === setting.key}
                                                                            onFilterCategory={onToggleCategory}
                                                                            onSelectSetting={onSelectSetting}
                                                                        />
                                                                    </td>
                                                                </tr>
                                                            )}
                                                        </Fragment>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>

                                {/* Card view fallback - mobile only when list mode is selected */}
                                <div className="md:hidden grid gap-4">
                                    {visibleSettings.map((setting, index) => {
                                        const isTarget = setting.key === highlightedKey;
                                        const card = (
                                            <ToggleCard
                                                setting={setting}
                                                categoryName={setting.categoryName || ''}
                                                categoryIcon={setting.categoryIcon || ''}
                                                categoryId={setting.categoryId || ''}
                                                isHighlighted={isTarget}
                                                onFilterCategory={onToggleCategory}
                                                onSelectSetting={onSelectSetting}
                                            />
                                        );
                                        return (
                                            <div key={setting.key} className={index >= 4 && !highlightedKey ? 'cv-auto-item' : undefined}>
                                                {highlightedKey ? card : <LazyReveal>{card}</LazyReveal>}
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                        ) : (
                            <div className="grid gap-4">
                                {visibleSettings.map((setting, index) => {
                                    const isTarget = setting.key === highlightedKey;
                                    const card = (
                                        <ToggleCard
                                            setting={setting}
                                            categoryName={setting.categoryName || ''}
                                            categoryIcon={setting.categoryIcon || ''}
                                            categoryId={setting.categoryId || ''}
                                            isHighlighted={isTarget}
                                            onFilterCategory={onToggleCategory}
                                            onSelectSetting={onSelectSetting}
                                        />
                                    );
                                    return (
                                        <div key={setting.key} className={index >= 4 && !highlightedKey ? 'cv-auto-item' : undefined}>
                                            {highlightedKey ? card : <LazyReveal>{card}</LazyReveal>}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                        {hasMoreSettings && <div ref={loadMoreRef} aria-hidden="true" className="h-1" />}
                        </>
                    ) : (
                        <EmptyState
                            searchQuery={searchQuery}
                            onClearSearch={onClearCategories}
                        />
                    )
                }
            </div >
        </div >
    );
}
