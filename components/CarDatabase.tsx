'use client';
import TranslatedText from '@/components/TranslatedText';
import { useTextTranslation } from '@/lib/i18n';


import { usePageSearch } from '../hooks/usePageSearch';

import { useState, useMemo, useEffect, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { AnimatePresence } from 'framer-motion';
import Fuse from 'fuse.js';
import { useLanguage } from '../lib/i18n';
import { useTranslatedCars } from '../lib/useTranslatedData';
import { useMyCar } from '../lib/myCar';
import { useViewMode } from '../hooks/useViewMode';
import { useStickySearch } from '../hooks/useStickySearch';
import { useDesktopSidebarSticky } from '../hooks/useDesktopSidebarSticky';
import { useProgressiveList } from '../hooks/useProgressiveList';
import SearchFilter from './SearchFilter';
import CategoryFilter from './CategoryFilter';
import CarDetailView from './CarDetailView';
import CarsMyCarHero from './CarsMyCarHero';
import ViewToggle from './ViewToggle';
import MobileCategorySidebar from './MobileCategorySidebar';
import SidebarInlineControls from './SidebarInlineControls';
import ScrollToTop from './ScrollToTop';
import { BRAND_ICONS, DefaultCarIcon } from './icons/BrandIcons';
import { getModelFleetStat, formatRouteCount, getTopDrivenModels, getFleetAttribution, formatDeviceCount } from '../lib/fleetStats';
import { getCarCutoutImage } from '../lib/carImages';
import { modelNameToSlug } from '../lib/modelSlug';
import ConfidencePill from './ConfidencePill';
import { calculateConfidenceScore, computeGlobalMean } from '@/lib/ranking';
import {
    LATERAL_CONTROLLERS,
    LONGITUDINAL_MODES,
    HARDWARE_TIERS,
    HARDWARE_LABELS,
    LONGITUDINAL_MODE_LABELS,
    ControlStackFilters,
    EMPTY_STACK_FILTERS,
    hasActiveStackFilter,
    classifyCarLateral,
    classifyCarLongitudinal,
    classifyCarHardware,
    LateralController,
    LongitudinalMode,
    HardwareTier,
} from '@/lib/controlStack';

const CategorySidebarButton = dynamic(() => import('./CategorySidebarButton'), { ssr: false });

interface Vehicle {
    id: string;
    make: string;
    model: string;
    years: string;
    hardware: {
        device: string;
        harness: string;
        radar: string;
    };
    bestSettings: {
        drivingModel: string;
        torqueTuning: string;
        lateralControl: string;
        longitudinalControl: string;
        mads: string;
        experimentalMode: string;
    };
    communityConsensus: string;
    forumUrl: string;
    configs?: CarConfig[];
    reviews: {
        user: string;
        rating: number;
        comment: string;
    }[];
    isRecommended?: boolean;
}

interface CarConfig {
    name: string;
    settings: {
        drivingModel: string;
        torqueTuning: string;
        lateralControl: string;
        longitudinalControl: string;
        mads: string;
        experimentalMode: string;
    };
}

interface GroupedVehicle extends Vehicle {
    variants: Vehicle[];
    displayYears: string;
}

const CAR_MAKES = [
    'Acura', 'Audi', 'BMW', 'BYD', 'Chevrolet', 'Chrysler', 'Citroen', 'CUPRA', 'Dodge', 'Ford',
    'Genesis', 'GMC', 'Honda', 'Hyundai', 'Jaguar', 'Jeep', 'Kia', 'Land Rover',
    'Lexus', 'Lincoln', 'MAN', 'Mazda', 'Nissan', 'Opel', 'Peugeot', 'Ram',
    'Rivian', 'SEAT', 'Škoda', 'Subaru', 'Tata', 'Tesla', 'Toyota', 'Volkswagen', 'Volvo'
];

export default function CarDatabase() {
  const tx = useTextTranslation();
    const { t } = useLanguage();
    const carsData = useTranslatedCars();
    const myCar = useMyCar();
    const vehicles = carsData.vehicles as Vehicle[];

    const [searchQuery, setSearchQuery] = useState('');
    const [selectedMake, setSelectedMake] = useState<string>('');
    const [hasManualMakeOverride, setHasManualMakeOverride] = useState(false);
    const [selectedModelFilter, setSelectedModelFilter] = useState<string>('');
    const [showRecommended, setShowRecommended] = useState<boolean>(false);

    // Automatically scope /cars to the user's saved My Car make unless they manually override
    useEffect(() => {
        if (hasManualMakeOverride) return;
        if (myCar?.vehicle.make) {
            setSelectedMake(myCar.vehicle.make);
        } else {
            setSelectedMake('');
        }
    }, [myCar?.vehicle.make, hasManualMakeOverride]);

    const topFleetModels = useMemo(() => getTopDrivenModels(10), []);

    const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
    const { viewMode, setViewMode } = useViewMode('cars_page', 'grid');
    const [sortBy, setSortBy] = useState<string>('confidence-desc');
    const [stackFilters, setStackFilters] = useState<ControlStackFilters>(EMPTY_STACK_FILTERS);

    const globalCarsMean = useMemo(() => {
        const items = vehicles.map(v => {
            const rating = v.reviews.length > 0
                ? v.reviews.reduce((acc, r) => acc + r.rating, 0) / v.reviews.length
                : 0;
            return { rating, reviewCount: v.reviews.length };
        });
        return computeGlobalMean(items);
    }, [vehicles]);

    const getCarConfidence = useCallback((vehicle: Vehicle | GroupedVehicle) => {
        const reviewCount = vehicle.reviews.length;
        const rating = reviewCount > 0
            ? vehicle.reviews.reduce((acc, r) => acc + r.rating, 0) / reviewCount
            : globalCarsMean;
        const routes = getModelFleetStat(vehicle.bestSettings?.drivingModel)?.routes || 0;
        return calculateConfidenceScore(rating, reviewCount, routes, globalCarsMean);
    }, [globalCarsMean]);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    
    const { sentinelRef, isSticky } = useStickySearch();
    const { sidebarSentinelRef, isSidebarSticky } = useDesktopSidebarSticky();
    const searchParams = useSearchParams();

    // Map car makes to category format for CategoryFilter
    const categoryMeta = useMemo(() => {
        const counts = vehicles.reduce((acc, v) => {
            acc[v.make] = (acc[v.make] || 0) + 1;
            return acc;
        }, {} as Record<string, number>);

        return CAR_MAKES
            .filter(make => counts[make] > 0)
            .map(make => {
                const IconComponent = BRAND_ICONS[make.toLowerCase()];
                // The fleet feed counts devices per parent company, so Lexus, Kia,
                // Genesis and friends have no figure of their own to show.
                const attribution = getFleetAttribution(make);
                return {
                    id: make.toLowerCase(),
                    name: make,
                    icon: IconComponent ? (
                        <IconComponent className="w-4 h-4 transition-transform duration-300 group-hover:scale-110" />
                    ) : (
                        <DefaultCarIcon className="w-4 h-4 transition-transform duration-300 group-hover:scale-110" />
                    ),
                    count: counts[make],
                    deviceCount: attribution && !attribution.isGroupTotal ? attribution.stat.totalDevices : undefined,
                    deviceGroup: attribution?.isGroupTotal ? attribution.groupName : undefined
                };
            });
    }, [vehicles]);

    const recommendedCount = useMemo(() => {
        return vehicles.filter(v => v.isRecommended).length;
    }, [vehicles]);

    const activeCategories = useMemo(() => {
        const active = [];
        if (selectedMake) active.push(selectedMake.toLowerCase());
        if (showRecommended) active.push('recommended');
        return active;
    }, [selectedMake, showRecommended]);

    const handleToggleCategory = (id: string) => {
        if (id === 'recommended') {
            setShowRecommended(prev => !prev);
            setSearchQuery('');
            return;
        }

        const make = categoryMeta.find(m => m.id === id)?.name || '';
        setSelectedMake(prev => prev === make ? '' : make);
        setSearchQuery('');
    };

    const groupedVehicles = useMemo(() => {
        const groups: Record<string, GroupedVehicle> = {};

        vehicles.forEach(vehicle => {
            // Normalize model name for grouping (remove parenthetical info like Early Access)
            const normalizedModel = vehicle.model.replace(/\s*\(.*?\)/g, '').trim();
            const key = `${vehicle.make}-${normalizedModel}`;

            if (!groups[key]) {
                groups[key] = {
                    ...vehicle,
                    model: normalizedModel, // Use normalized model name for the parent
                    variants: [vehicle],
                    displayYears: vehicle.years
                };
            } else {
                groups[key].variants.push(vehicle);
                
                // Update combined year range
                if (!groups[key].displayYears.includes(vehicle.years)) {
                    groups[key].displayYears = `${groups[key].displayYears}, ${vehicle.years}`;
                }
                
                // Prefer recommended tag if any variant has it
                if (vehicle.isRecommended) {
                    groups[key].isRecommended = true;
                }
            }
        });

        return Object.values(groups);
    }, [vehicles]);

    const handleOpenVehicle = useCallback((vehicle: Vehicle) => {
        const normalizedModel = vehicle.model.replace(/\s*\(.*?\)/g, '').trim();
        const group = groupedVehicles.find(g =>
            g.make === vehicle.make && g.model === normalizedModel
        );
        setSelectedVehicle((group as unknown as Vehicle) || vehicle);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.set('vehicle', vehicle.id);
            window.history.pushState(null, '', url.pathname + (url.search ? url.search : ''));
        }
    }, [groupedVehicles]);

    const handleCloseVehicle = useCallback(() => {
        setSelectedVehicle(null);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.delete('vehicle');
            window.history.pushState(null, '', url.pathname + (url.search ? url.search : ''));
        }
    }, []);

    // Auto-open modal if vehicle ID is in URL or popstate, with year-range & make/model fallback
    useEffect(() => {
        const matchYearInRange = (yearsStr: string, targetYear: number): boolean => {
            const singleMatches = yearsStr.match(/\b(19|20)\d{2}\b/g)?.map(Number) || [];
            if (singleMatches.includes(targetYear)) return true;
            const rangeRegex = /\b((?:19|20)\d{2})\s*[-–]\s*(\d{2,4})\b/g;
            let m: RegExpExecArray | null;
            while ((m = rangeRegex.exec(yearsStr)) !== null) {
                const start = Number(m[1]);
                const rawEnd = m[2];
                const end = rawEnd.length === 2 ? Math.floor(start / 100) * 100 + Number(rawEnd) : Number(rawEnd);
                if (targetYear >= start && targetYear <= end) return true;
            }
            if (/\bpresent\b|\+/i.test(yearsStr) && singleMatches.length > 0 && targetYear >= Math.min(...singleMatches)) {
                return true;
            }
            return false;
        };

        const resolveVehicle = (rawId: string): Vehicle | undefined => {
            const needle = rawId.trim().toLowerCase();
            const exact = vehicles.find(v => v.id.toLowerCase() === needle);
            if (exact) return exact;

            const yearMatch = needle.match(/-((?:19|20)\d{2})$/);
            const prefix = yearMatch ? needle.slice(0, -yearMatch[0].length) : needle;
            const targetYear = yearMatch ? Number(yearMatch[1]) : null;

            return vehicles.find(v => {
                const baseSlug = `${v.make}-${v.model.replace(/\s*\(.*?\)/g, '').trim()}`
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '');
                if (baseSlug !== prefix && !v.id.toLowerCase().startsWith(`${prefix}-`)) return false;
                return targetYear ? matchYearInRange(v.years || '', targetYear) : true;
            });
        };

        const syncVehicleFromUrl = () => {
            if (typeof window === 'undefined') return;
            const params = new URLSearchParams(window.location.search);
            const vehicleId = params.get('vehicle');
            const makeParam = params.get('make');
            const modelParam = params.get('model');

            if (makeParam) {
                const matchedMake = CAR_MAKES.find(m => m.toLowerCase() === makeParam.toLowerCase());
                if (matchedMake) setSelectedMake(matchedMake);
            }
            if (modelParam && !vehicleId) {
                setSearchQuery(modelParam);
            }

            if (vehicleId && vehicles.length > 0) {
                const vehicle = resolveVehicle(vehicleId);
                if (vehicle) {
                    const normalizedModel = vehicle.model.replace(/\s*\(.*?\)/g, '').trim();
                    const group = groupedVehicles.find(g =>
                        g.make === vehicle.make && g.model === normalizedModel
                    );
                    setSelectedVehicle((group as unknown as Vehicle) || vehicle);
                    return;
                }
            }
            setSelectedVehicle(null);
        };

        syncVehicleFromUrl();
        window.addEventListener('popstate', syncVehicleFromUrl);
        return () => window.removeEventListener('popstate', syncVehicleFromUrl);
    }, [searchParams, vehicles, groupedVehicles]);

    const eligibleVehicles = useMemo(() => {
        let results = [...groupedVehicles];

        if (selectedMake) {
            results = results.filter(v => 
                v.make.toLowerCase() === selectedMake.toLowerCase()
            );
        }

        if (showRecommended) {
            results = results.filter(v => v.isRecommended);
        }



        if (selectedModelFilter) {
            results = results.filter(v => {
                const mainModel = v.bestSettings?.drivingModel || '';
                const mainStat = getModelFleetStat(mainModel);
                const filterStat = getModelFleetStat(selectedModelFilter);
                if (mainStat && filterStat && mainStat.cleanName === filterStat.cleanName) {
                    return true;
                }
                if (mainModel.toLowerCase().includes(selectedModelFilter.toLowerCase())) {
                    return true;
                }
                return v.configs?.some(c => {
                    const cStat = getModelFleetStat(c.settings?.drivingModel);
                    if (cStat && filterStat && cStat.cleanName === filterStat.cleanName) {
                        return true;
                    }
                    return (c.settings?.drivingModel || '').toLowerCase().includes(selectedModelFilter.toLowerCase());
                });
            });
        }

        if (hasActiveStackFilter(stackFilters)) {
            if (stackFilters.lateral) {
                results = results.filter(v => classifyCarLateral(v.bestSettings).includes(stackFilters.lateral!));
            }
            if (stackFilters.longitudinal) {
                results = results.filter(v => classifyCarLongitudinal(v.bestSettings).includes(stackFilters.longitudinal!));
            }
            if (stackFilters.hardware) {
                results = results.filter(v => classifyCarHardware(v.hardware?.device).includes(stackFilters.hardware!));
            }
        }

        return results;
    }, [groupedVehicles, selectedMake, selectedModelFilter, showRecommended, stackFilters]);

    const localVehicles = useMemo(() => {
        let results = [...eligibleVehicles];
        if (searchQuery && searchQuery.trim().length > 0) {
            const q = searchQuery.trim().toLowerCase();
            const qClean = q.replace(/[^a-z0-9]/g, '');

            const fuse = new Fuse(results, {
                keys: ['make', 'model', 'displayYears'],
                threshold: 0.35,
                includeScore: true,
                ignoreLocation: true,
                minMatchCharLength: 1,
            });
            const fuseResults = fuse.search(searchQuery);
            const fuseScoreMap = new Map<string, number>();
            for (const fr of fuseResults) {
                fuseScoreMap.set(fr.item.id, fr.score ?? 0.3);
            }

            const getCarScore = (car: GroupedVehicle) => {
                const makeLower = (car.make || '').toLowerCase();
                const modelLower = (car.model || '').toLowerCase();
                const makeClean = makeLower.replace(/[^a-z0-9]/g, '');
                const modelClean = modelLower.replace(/[^a-z0-9]/g, '');
                const titleLower = `${makeLower} ${modelLower}`;
                const titleClean = titleLower.replace(/[^a-z0-9]/g, '');
                const modelWords = modelLower.split(/[\s\-_/()]+/).filter(Boolean);

                let score = 0;
                if (modelLower === q || (qClean.length > 0 && modelClean === qClean)) {
                    score = Math.max(score, 12000);
                } else if (titleLower === q || (qClean.length > 0 && titleClean === qClean)) {
                    score = Math.max(score, 11000);
                } else if ((qClean.length > 0 && modelClean.startsWith(qClean)) || modelLower.startsWith(q)) {
                    score = Math.max(score, 10000);
                } else if (makeLower === q || (qClean.length > 0 && makeClean === qClean)) {
                    score = Math.max(score, 9200);
                } else if (titleLower.startsWith(q) || (qClean.length > 0 && titleClean.startsWith(qClean))) {
                    score = Math.max(score, 8800);
                } else if (makeLower.startsWith(q) || (qClean.length > 0 && makeClean.startsWith(qClean))) {
                    score = Math.max(score, 8400);
                } else if (modelWords.some(w => w.startsWith(q) || (qClean.length > 0 && w.replace(/[^a-z0-9]/g, '').startsWith(qClean)))) {
                    score = Math.max(score, 7800);
                } else if ((qClean.length >= 2 && modelClean.includes(qClean)) || modelLower.includes(q)) {
                    score = Math.max(score, 7200);
                } else if ((qClean.length >= 2 && titleClean.includes(qClean)) || titleLower.includes(q)) {
                    score = Math.max(score, 6600);
                }

                if (fuseScoreMap.has(car.id)) {
                    const fScore = fuseScoreMap.get(car.id)!;
                    const fuzzyScore = Math.round((1 - fScore) * 4000);
                    score = Math.max(score, fuzzyScore);
                }

                return score;
            };

            results = results.filter(c => getCarScore(c) > 0);

            results.sort((a, b) => {
                const scoreDiff = getCarScore(b) - getCarScore(a);
                if (scoreDiff !== 0) return scoreDiff;

                const ratingA = a.reviews.length > 0 
                    ? a.reviews.reduce((acc, r) => acc + r.rating, 0) / a.reviews.length 
                    : 0;
                const ratingB = b.reviews.length > 0 
                    ? b.reviews.reduce((acc, r) => acc + r.rating, 0) / b.reviews.length 
                    : 0;

                switch (sortBy) {
                    case 'confidence-desc':
                        return getCarConfidence(b) - getCarConfidence(a);
                    case 'confidence-asc':
                        return getCarConfidence(a) - getCarConfidence(b);
                    case 'recommended-first': {
                        if (a.isRecommended && !b.isRecommended) return -1;
                        if (!a.isRecommended && b.isRecommended) return 1;
                        const confDiff = getCarConfidence(b) - getCarConfidence(a);
                        if (confDiff !== 0) return confDiff;
                        return ratingB - ratingA;
                    }
                    case 'fleet-desc': {
                        const routesA = getModelFleetStat(a.bestSettings?.drivingModel)?.routes || 0;
                        const routesB = getModelFleetStat(b.bestSettings?.drivingModel)?.routes || 0;
                        return routesB - routesA;
                    }
                    case 'brand-asc':
                        return `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`);
                    case 'brand-desc':
                        return `${b.make} ${b.model}`.localeCompare(`${a.make} ${a.model}`);
                    case 'model-asc':
                        return a.model.localeCompare(b.model);
                    case 'model-desc':
                        return b.model.localeCompare(a.model);
                    case 'rating-desc':
                        return ratingB - ratingA;
                    case 'rating-asc':
                        return ratingA - ratingB;
                    default:
                        return 0;
                }
            });
        } else {
            // Sorting when no search query
            results.sort((a, b) => {
                const ratingA = a.reviews.length > 0 
                    ? a.reviews.reduce((acc, r) => acc + r.rating, 0) / a.reviews.length 
                    : 0;
                const ratingB = b.reviews.length > 0 
                    ? b.reviews.reduce((acc, r) => acc + r.rating, 0) / b.reviews.length 
                    : 0;

                switch (sortBy) {
                    case 'confidence-desc':
                        return getCarConfidence(b) - getCarConfidence(a);
                    case 'confidence-asc':
                        return getCarConfidence(a) - getCarConfidence(b);
                    case 'recommended-first': {
                        if (a.isRecommended && !b.isRecommended) return -1;
                        if (!a.isRecommended && b.isRecommended) return 1;
                        const confDiff = getCarConfidence(b) - getCarConfidence(a);
                        if (confDiff !== 0) return confDiff;
                        return ratingB - ratingA;
                    }
                    case 'fleet-desc': {
                        const routesA = getModelFleetStat(a.bestSettings?.drivingModel)?.routes || 0;
                        const routesB = getModelFleetStat(b.bestSettings?.drivingModel)?.routes || 0;
                        return routesB - routesA;
                    }
                    case 'brand-asc':
                        return `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`);
                    case 'brand-desc':
                        return `${b.make} ${b.model}`.localeCompare(`${a.make} ${a.model}`);
                    case 'model-asc':
                        return a.model.localeCompare(b.model);
                    case 'model-desc':
                        return b.model.localeCompare(a.model);
                    case 'rating-desc':
                        return ratingB - ratingA;
                    case 'rating-asc':
                        return ratingA - ratingB;
                    default:
                        return 0;
                }
            });
        }

        return results;
    }, [eligibleVehicles, searchQuery, sortBy, getCarConfidence]);

    const [isSearchActive, setIsSearchActive] = useState(false);

    const filteredVehicles = usePageSearch(eligibleVehicles, localVehicles, searchQuery, item => ({
        type: 'car', id: item.id, title: `${item.make} ${item.model}`, make: item.make, model: item.model, aliases: item.variants.map(v => v.id),
    }));

    const targetVehicleId = selectedVehicle?.id || searchParams.get('vehicle');
    const mustIncludeVehicleIndex = useMemo(() => {
        if (!targetVehicleId) return -1;
        const needle = targetVehicleId.toLowerCase();
        return filteredVehicles.findIndex(
            (v) => v.id.toLowerCase() === needle || v.variants.some((variant) => variant.id.toLowerCase() === needle)
        );
    }, [filteredVehicles, targetVehicleId]);

    const carsResetKey = `${searchQuery}|${selectedMake}|${selectedModelFilter}|${showRecommended}|${sortBy}|${stackFilters.lateral ?? ''}|${stackFilters.longitudinal ?? ''}|${stackFilters.hardware ?? ''}`;
    const {
        visibleItems: visibleVehicles,
        hasMore: hasMoreVehicles,
        loadMoreRef,
    } = useProgressiveList(filteredVehicles, {
        initialCount: 18,
        batchSize: 24,
        mustIncludeIndex: mustIncludeVehicleIndex,
        resetKey: carsResetKey,
    });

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
        <>
        <CarsMyCarHero
            myCar={myCar}
            vehicles={vehicles}
            selectedMake={selectedMake}
            onShowAllMakes={() => { setHasManualMakeOverride(true); setSelectedMake(''); }}
            onFilterToMyCar={() => {
                if (myCar?.vehicle.make) {
                    setHasManualMakeOverride(false);
                    setSelectedMake(myCar.vehicle.make);
                }
            }}
            onOpenVehicle={(vehicleId) => {
                const found = vehicles.find(v => v.id === vehicleId);
                if (found) handleOpenVehicle(found);
            }}
        />
        <div className="lg:flex lg:gap-8">
            {/* Mobile Category Sidebar */}
            <MobileCategorySidebar
                isOpen={sidebarOpen}
                onClose={() => setSidebarOpen(false)}
                categories={categoryMeta}
                mode="models" // Using models mode for single-select brand behavior
                activeCategory={selectedMake.toLowerCase() || 'all'}
                activeCategories={activeCategories}
                onToggleCategory={handleToggleCategory}
                onSelectCategory={(id) => {
                    const make = categoryMeta.find(m => m.id === id)?.name || '';
                    setHasManualMakeOverride(true);
                    setSelectedMake(make);
                    setSearchQuery('');
                }}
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
                <div className="sticky top-8 space-y-6 max-h-[calc(100vh-4rem)] overflow-y-auto pr-2 pb-8">
                    {/* Inline GlobalControls — visible when sidebar is sticky */}
                    <SidebarInlineControls visible={isSidebarSticky} />
                    {/* Search */}
                    <div className="bg-slate-800/30 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4">
                        <SearchFilter
                            value={searchQuery}
                            onChange={setSearchQuery}
                            resultCount={filteredVehicles.length}
                            totalCount={vehicles.length}
                            itemLabel="vehicles"
                        />
                    </div>

                    {/* Desktop Setup Wizard */}
                    <Link href="/wizard" className="block">
                        <div className="bg-gradient-to-br from-cyan-500/10 to-blue-500/10 hover:from-cyan-500/20 hover:to-blue-500/20 rounded-2xl border border-cyan-500/20 hover:border-cyan-500/40 p-4 transition-all group relative overflow-hidden">
                            <div className="absolute -top-4 -right-4 text-6xl opacity-10 group-hover:scale-110 group-hover:rotate-12 transition-transform duration-500 pointer-events-none">
                                🧙
                            </div>
                            <div className="relative">
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 text-[10px] font-bold uppercase tracking-wider mb-2 shadow-[0_0_12px_rgba(34,211,238,0.5)] animate-pulse">
                                    <span>✨</span>  <TranslatedText text={"NEW"} /> </div>
                                <h3 className="text-slate-100 font-bold text-sm mb-1 group-hover:text-cyan-300 transition-colors">
                                    {t('wizard.title') || 'Setup Wizard'}
                                </h3>
                                <p className="text-slate-400 text-xs leading-relaxed max-w-[85%] group-hover:text-slate-300 transition-colors">
                                    {t('cars.description') || 'Find the optimized settings and hardware requirements.'}
                                </p>
                            </div>
                        </div>
                    </Link>

                    {/* Brands */}
                    <div className="bg-slate-800/30 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4">
                        <CategoryFilter
                            categories={categoryMeta}
                            activeCategories={activeCategories}
                            onToggleCategory={handleToggleCategory}
                            onClearAll={() => { setHasManualMakeOverride(true); setSelectedMake(''); setShowRecommended(false); }}
                            vertical={true}
                            recommendedCount={recommendedCount}
                        />
                    </div>

                    {/* Fleet Model Adoption (Live Stats) */}
                    <div className="bg-slate-800/30 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4">
                        <div className="flex items-center justify-between mb-3">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                                <span>📊</span> {t('cars.fleetStats.title') || 'Fleet Adoption'}
                            </h3>
                            <Link href="/stats" className="text-[11px] text-cyan-400 hover:text-cyan-300 font-medium">
                                {t('stats.live') || 'Live'} ↗
                            </Link>
                        </div>
                        <p className="text-[11px] text-slate-400 mb-3 leading-relaxed">
                            {t('cars.fleetStats.subtitle') || 'Real-world routes recorded across the Sunnypilot fleet'}
                        </p>
                        <div className="space-y-2.5">
                            {topFleetModels.slice(0, 5).map((m, idx) => {
                                const isSelected = selectedModelFilter.toLowerCase() === m.cleanName.toLowerCase();
                                return (
                                    <button
                                        key={m.slug}
                                        type="button"
                                        onClick={() => setSelectedModelFilter(isSelected ? '' : m.cleanName)}
                                        className={`w-full text-left cursor-pointer group p-1.5 rounded-xl transition-all focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                                            isSelected ? 'bg-cyan-500/10 border border-cyan-500/30' : 'hover:bg-slate-700/30 border border-transparent'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between text-xs mb-1">
                                            <span className={`font-medium truncate max-w-[140px] transition-colors ${
                                                isSelected ? 'text-cyan-300 font-bold' : 'text-slate-300 group-hover:text-cyan-400'
                                            }`}>
                                                #{idx + 1} <TranslatedText text={m.cleanName} />
                                            </span>
                                            <span className="text-[11px] font-mono text-cyan-400 font-semibold">
                                                <TranslatedText text={formatRouteCount(m.routes, true)} />
                                            </span>
                                        </div>
                                        <div className="w-full bg-slate-700/40 rounded-full h-1.5 overflow-hidden">
                                            <div 
                                                className="bg-gradient-to-r from-cyan-500 to-blue-500 h-1.5 rounded-full transition-all duration-500"
                                                style={{ width: `${Math.round((m.routes / topFleetModels[0].routes) * 100)}%` }}
                                            />
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Quick Tip */}
                    <div className="bg-gradient-to-br from-cyan-500/10 to-violet-500/10 rounded-2xl border border-cyan-500/20 p-4">
                        <p className="text-sm font-medium text-slate-100 mb-2">💡 {t('cars.tip.title') || 'Quick Tip'}</p>
                        <p className="text-xs text-slate-400 leading-relaxed">
                            {t('cars.tip.desc') || 'Select your brand to see all tested models and community settings at a glance.'}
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
                        {t('footer.buyMeCoffee') || 'Buy Me a Coffee'}
                    </a>
                </div>
            </aside>

            {/* Main Content Area */}
            <div className="flex-1 min-w-0">
                {/* Sentinel for sticky detection */}
                <div ref={sentinelRef} className="lg:hidden h-0" />

                {/* Mobile Filters - Sticky */}
                {/* Once it sticks, the bar rises into a frosted top-0 band shared with the
                    language, theme and search buttons — the space the referral buttons vacate on scroll. */}
                <div className={`lg:hidden -mx-4 px-4 mb-6 sticky z-20 ${isSticky ? 'top-0 pt-3 sm:pt-8 pb-3 bg-slate-950/90 backdrop-blur-xl border-b border-slate-800/60 shadow-sm' : 'top-16 sm:top-24 pb-4'}`}>
                    <div style={isSticky ? { paddingLeft: 'max(0px, calc(var(--global-controls-right, 148px) - 4px))' } : undefined}>
                        <SearchFilter
                            compact
                            value={searchQuery}
                            onChange={setSearchQuery}
                            resultCount={filteredVehicles.length}
                            totalCount={vehicles.length}
                            itemLabel="vehicles"
                        />
                    </div>
                    <div className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${effectiveIsSticky ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'}`}>
                        <div className="overflow-hidden">
                            <div className="pt-4">
                                <CategoryFilter
                                    categories={categoryMeta}
                                    activeCategories={activeCategories}
                                    onToggleCategory={handleToggleCategory}
                                    onClearAll={() => { setHasManualMakeOverride(true); setSelectedMake(''); setShowRecommended(false); }}
                                    collapsible={true}
                                    vertical={true}
                                    recommendedCount={recommendedCount}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Active Filter / Sort Controls (no duplicated page hero) */}
                <div className="mb-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex-1 min-w-0 pr-2">
                        {searchQuery ? (
                            <>
                                <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                                    <span>🔍</span> {t('settings.searchResults') || 'Search Results'}
                                </h2>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    <TranslatedText text={t('cars.searchFound', { count: filteredVehicles.length, query: searchQuery })} />
                                </p>
                            </>
                        ) : selectedMake ? (
                            <>
                                <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                                    {(() => {
                                        const SelectedIcon = BRAND_ICONS[selectedMake.toLowerCase()];
                                        return (
                                            <>
                                                {SelectedIcon ? (
                                                    <SelectedIcon className="w-5 h-5 text-slate-100 shrink-0" />
                                                ) : (
                                                    <DefaultCarIcon className="w-5 h-5 text-slate-100 shrink-0" />
                                                )}
                                                <TranslatedText text={selectedMake} />
                                            </>
                                        );
                                    })()}
                                </h2>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    <TranslatedText text={t('cars.browseBrandDesc', { make: selectedMake }) || `Browse all community-verified ${selectedMake} configurations.`} />
                                </p>
                            </>
                        ) : (
                            <p className="text-sm text-slate-400">
                                <TranslatedText text="Filter by brand, search your model, or narrow by steering, longitudinal, and comma hardware below." />
                            </p>
                        )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                        <ViewToggle viewMode={viewMode} onChange={setViewMode} id="cars-view" />

                        <div className="relative group flex items-center bg-slate-800/50 border border-slate-700/50 rounded-xl focus-within:border-cyan-500/50 focus-within:ring-1 focus-within:ring-cyan-500/50 transition-all hover:bg-slate-800 cursor-pointer">
                            <label htmlFor="cars-sort" className="pl-3 flex items-center pointer-events-none whitespace-nowrap">
                                <span className="text-slate-400 text-xs uppercase font-bold tracking-wider">{t('settings.sort') || 'Sort'}</span>
                            </label>
                            <select
                                id="cars-sort"
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                className="appearance-none outline-none bg-transparent w-full pl-2 pr-10 py-2.5 text-sm font-medium text-slate-100 cursor-pointer"
                            >
                                <option value="confidence-desc" className="bg-slate-800">{t('cars.sort.confidence') || 'Top Rated (Confidence-Weighted)'}</option>
                                <option value="recommended-first" className="bg-slate-800">{t('cars.sort.recommended') || 'Recommended First'}</option>
                                <option value="fleet-desc" className="bg-slate-800">{t('cars.sort.fleetPopularity') || 'Fleet Popularity (Most Driven)'}</option>
                                <option value="rating-desc" className="bg-slate-800">{t('cars.sort.ratingHighLow') || 'Rating (High-Low)'}</option>
                                <option value="rating-asc" className="bg-slate-800">{t('cars.sort.ratingLowHigh') || 'Rating (Low-High)'}</option>
                                <option value="brand-asc" className="bg-slate-800">{t('cars.sort.brandAZ') || 'Brand (A-Z)'}</option>
                                <option value="brand-desc" className="bg-slate-800">{t('cars.sort.brandZA') || 'Brand (Z-A)'}</option>
                                <option value="model-asc" className="bg-slate-800">{t('cars.sort.modelAZ') || 'Model (A-Z)'}</option>
                                <option value="model-desc" className="bg-slate-800">{t('cars.sort.modelZA') || 'Model (Z-A)'}</option>
                            </select>
                            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                                <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Fleet Telemetry Pill Bar */}
                <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-slate-900/90 via-slate-800/60 to-slate-900/90 border border-slate-700/60 shadow-lg backdrop-blur-md">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                        <div className="flex items-center gap-2">
                            <span className="flex h-2.5 w-2.5 relative">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500"></span>
                            </span>
                            <h3 className="text-xs sm:text-sm font-bold text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
                                <span>📊</span> {t('cars.fleetStats.title') || 'Fleet Model Telemetry'}
                            </h3>
                            <span className="text-[11px] text-slate-400 hidden md:inline">
                                • {t('cars.fleetStats.subtitle') || 'Real-world routes recorded across the Sunnypilot fleet'}
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Link 
                                href="/stats" 
                                className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors inline-flex items-center gap-1 font-medium"
                            >
                                <span>{t('stats.live') || 'Live'} {t('stats.title') || 'Stats'}</span>
                                <span>↗</span>
                            </Link>
                            {selectedModelFilter && (
                                <button
                                    onClick={() => setSelectedModelFilter('')}
                                    className="text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-2 py-0.5 rounded-md border border-slate-700 transition-colors"
                                >
                                    {t('search.clear') || 'Clear ×'}
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Scrollable Model Chips with right-edge fade */}
                    <div className="relative">
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 pr-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        <button
                            onClick={() => setSelectedModelFilter('')}
                            className={`text-xs px-3 py-1.5 rounded-xl font-medium shrink-0 transition-all border ${
                                selectedModelFilter === ''
                                    ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.4)]'
                                    : 'bg-slate-800/60 hover:bg-slate-800 text-slate-300 border-slate-700/60'
                            }`}
                        >
                            {t('cars.fleetStats.allModels') || 'All Models'}
                        </button>

                        {topFleetModels.map(model => {
                            const isSelected = selectedModelFilter.toLowerCase() === model.cleanName.toLowerCase();
                            return (
                                <button
                                    key={model.slug}
                                    onClick={() => setSelectedModelFilter(isSelected ? '' : model.cleanName)}
                                    className={`group text-xs px-3 py-1.5 rounded-xl shrink-0 transition-all border flex items-center gap-2 ${
                                        isSelected
                                            ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold border-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.4)]'
                                            : 'bg-slate-800/50 hover:bg-slate-800 text-slate-300 border-slate-700/50 hover:border-slate-600'
                                    }`}
                                >
                                    <span className="font-semibold"><TranslatedText text={model.cleanName} /></span>
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono ${
                                        isSelected 
                                            ? 'bg-black/30 text-cyan-200' 
                                            : 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 group-hover:bg-cyan-500/20'
                                    }`}>
                                        <TranslatedText text={formatRouteCount(model.routes, true)} />
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <div className="pointer-events-none absolute right-0 top-0 bottom-1 w-10 bg-gradient-to-l from-slate-900/90 to-transparent" aria-hidden="true" />
                    </div>
                </div>

                {/* Control Stack & Hardware Filters for Cars */}
                <div className="mb-6 p-4 rounded-2xl bg-slate-900/60 border border-slate-700/60 backdrop-blur-sm space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
                        <div className="flex items-center gap-2">
                            <span className="text-base">🎛️</span>
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                                <TranslatedText text="Control Stack & Hardware Filter" />
                            </span>
                        </div>
                        {hasActiveStackFilter(stackFilters) && (
                            <button
                                type="button"
                                onClick={() => setStackFilters(EMPTY_STACK_FILTERS)}
                                className="text-xs text-slate-400 hover:text-cyan-300 transition-colors self-start sm:self-auto"
                            >
                                <TranslatedText text="Reset Stack Filters ×" />
                            </button>
                        )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                        {/* Lateral Controller */}
                        <div>
                            <div className="text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center gap-1">
                                <span>🔄</span> <TranslatedText text="Lateral Controller" />
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {LATERAL_CONTROLLERS.map((c: LateralController) => {
                                    const active = stackFilters.lateral === c;
                                    return (
                                        <button
                                            key={c}
                                            type="button"
                                            onClick={() => {
                                                setStackFilters(prev => ({
                                                    ...prev,
                                                    lateral: prev.lateral === c ? null : c,
                                                }));
                                            }}
                                            className={`px-2.5 py-1 text-xs rounded-lg border font-medium transition-all ${
                                                active
                                                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.3)]'
                                                    : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200 hover:border-slate-600'
                                            }`}
                                        >
                                            <TranslatedText text={c} />
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Longitudinal Mode */}
                        <div>
                            <div className="text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center gap-1">
                                <span>🛑</span> <TranslatedText text="Longitudinal Mode" />
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {LONGITUDINAL_MODES.map((m: LongitudinalMode) => {
                                    const active = stackFilters.longitudinal === m;
                                    return (
                                        <button
                                            key={m}
                                            type="button"
                                            onClick={() => {
                                                setStackFilters(prev => ({
                                                    ...prev,
                                                    longitudinal: prev.longitudinal === m ? null : m,
                                                }));
                                            }}
                                            className={`px-2.5 py-1 text-xs rounded-lg border font-medium transition-all ${
                                                active
                                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.3)]'
                                                    : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200 hover:border-slate-600'
                                            }`}
                                        >
                                            <TranslatedText text={LONGITUDINAL_MODE_LABELS[m] || m} />
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Hardware Tier */}
                        <div>
                            <div className="text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center gap-1">
                                <span>📱</span> <TranslatedText text="Hardware" />
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {HARDWARE_TIERS.map((h: HardwareTier) => {
                                    const active = stackFilters.hardware === h;
                                    return (
                                        <button
                                            key={h}
                                            type="button"
                                            onClick={() => {
                                                setStackFilters(prev => ({
                                                    ...prev,
                                                    hardware: prev.hardware === h ? null : h,
                                                }));
                                            }}
                                            className={`px-2.5 py-1 text-xs rounded-lg border font-medium transition-all ${
                                                active
                                                    ? 'bg-violet-500/20 text-violet-300 border-violet-400 shadow-[0_0_10px_rgba(139,92,246,0.3)]'
                                                    : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200 hover:border-slate-600'
                                            }`}
                                        >
                                            <TranslatedText text={HARDWARE_LABELS[h] || h} />
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Vehicle Grid/List */}
                <div className={viewMode === 'grid' ? "grid gap-6 md:grid-cols-2" : "flex flex-col gap-4"}>
                    {/* Mobile Setup Wizard Tile */}
                    <div className="lg:hidden mb-4">
                        <Link href="/wizard" className="block">
                            <div className="bg-gradient-to-br from-cyan-500/10 to-blue-500/10 hover:from-cyan-500/20 hover:to-blue-500/20 rounded-2xl border border-cyan-500/20 hover:border-cyan-500/40 p-4 transition-all group relative overflow-hidden">
                                <div className="absolute -top-4 -right-4 text-6xl opacity-10 group-hover:scale-110 group-hover:rotate-12 transition-transform duration-500 pointer-events-none">
                                    🧙
                                </div>
                                <div className="relative">
                                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 text-[10px] font-bold uppercase tracking-wider mb-2 shadow-[0_0_12px_rgba(34,211,238,0.5)] animate-pulse">
                                        <span>✨</span>  <TranslatedText text={"NEW"} /> </div>
                                    <h3 className="text-slate-100 font-bold text-sm mb-1 group-hover:text-cyan-300 transition-colors">
                                        {t('wizard.title') || 'Setup Wizard'}
                                    </h3>
                                    <p className="text-slate-400 text-xs leading-relaxed max-w-[85%] group-hover:text-slate-300 transition-colors">
                                        {t('cars.description') || 'Find the optimized settings and hardware requirements.'}
                                    </p>
                                </div>
                            </div>
                        </Link>
                    </div>

                    {filteredVehicles.length > 0 && (
                        <>
                            {visibleVehicles.map((vehicle, index) => (
                                <div
                                    key={vehicle.id}
                                    role="button"
                                    tabIndex={0}
                                    aria-haspopup="dialog"
                                    aria-label={tx(`${vehicle.make} ${vehicle.model} — ${t('cars.viewDetails') || 'View Details'}`)}
                                    onClick={() => handleOpenVehicle(vehicle)}
                                    onKeyDown={(e) => {
                                        // A card is the only way into the detail dialog, so it has to
                                        // answer Enter and Space like the button it behaves as.
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            handleOpenVehicle(vehicle);
                                        }
                                    }}
                                    className={`bg-slate-900/80 border border-slate-700/50 rounded-2xl cursor-pointer hover:border-cyan-500/50 hover:-translate-y-1 transition-[transform,border-color] duration-200 group relative overflow-hidden ${
                                        index >= 6 ? 'cv-auto-item' : ''
                                    } ${
                                        viewMode === 'grid' ? 'p-6' : 'p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6'
                                    }`}
                                >
                                    <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />

                                    {/* Car Cutout in Top Right (White Standard Cutout) */}
                                    {viewMode === 'grid' && (
                                        <div className="absolute top-3 right-3 sm:top-4 sm:right-4 w-28 h-16 sm:w-36 sm:h-20 pointer-events-none flex items-center justify-end z-0">
                                            <img
                                                src={getCarCutoutImage(vehicle.make, vehicle.model)}
                                                alt={tx(`${vehicle.make} ${vehicle.model}`)}
                                                className="w-full h-full object-contain filter drop-shadow-[0_4px_14px_rgba(0,0,0,0.65)] opacity-85 group-hover:opacity-100 group-hover:scale-105 transition-all duration-300"
                                                loading="lazy"
                                                decoding="async"
                                            />
                                        </div>
                                    )}

                                    <div className={`relative z-10 ${viewMode === 'list' ? 'flex-1 min-w-0' : 'pr-28 sm:pr-36'}`}>
                                        <div className={viewMode === 'list' ? 'flex flex-col md:flex-row md:items-center gap-4 md:gap-8' : ''}>
                                            <div>
                                                <div className="flex items-center flex-wrap gap-2 mb-1">
                                                    <div className="text-xs font-bold text-cyan-500 uppercase tracking-widest">{vehicle.make}</div>
                                                    {(() => {
                                                        // Counts are reported per parent company. Saying "1.6k fleet"
                                                        // on a Lexus card would read as Lexus's own number, so a
                                                        // group figure is labelled as the group it belongs to.
                                                        const fleet = getFleetAttribution(vehicle.make);
                                                        if (!fleet) return null;
                                                        const total = fleet.stat.totalDevices;
                                                        return (
                                                            <span
                                                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-400 text-[10px] font-mono border border-slate-700/60"
                                                                title={tx(fleet.isGroupTotal
                                                                    ? `${total.toLocaleString()} active Sunnylink devices across the ${fleet.groupName} group (${fleet.coveredMakes.join(', ')}). No ${vehicle.make}-only count is reported.`
                                                                    : `${total.toLocaleString()} active ${vehicle.make} devices recorded in Sunnylink fleet`)}
                                                            >
                                                                <span className="text-cyan-400">⚡</span>
                                                                <TranslatedText text={formatDeviceCount(total, true)} /> <TranslatedText text={fleet.isGroupTotal ? `${fleet.groupName} group` : 'fleet'} />
                                                            </span>
                                                        );
                                                    })()}
                                                    {vehicle.isRecommended && (
                                                        <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-bold uppercase tracking-wider">
                                                            <span>★</span> {t('cars.recommended') || 'Recommended'}
                                                        </div>
                                                    )}
                                                </div>
                                                <h3 className={`font-bold text-slate-100 ${viewMode === 'grid' ? 'text-xl' : 'text-lg md:text-xl'}`}>{vehicle.model}</h3>
                                                <div className="text-sm text-slate-500"><TranslatedText text={vehicle.displayYears} /></div>
                                            </div>

                                            {viewMode === 'list' && (
                                                <div className="flex-1 flex flex-wrap gap-x-8 gap-y-4">
                                                    {(() => {
                                                        const stat = getModelFleetStat(vehicle.bestSettings.drivingModel);
                                                        return (
                                                            <div className="flex items-center gap-2 text-sm text-slate-300">
                                                                <span className="text-slate-500 shrink-0">🧠</span>
                                                                <Link
                                                                    href={`/models?model=${modelNameToSlug(vehicle.bestSettings.drivingModel)}#${modelNameToSlug(vehicle.bestSettings.drivingModel)}`}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    className="truncate max-w-[150px] font-medium hover:text-cyan-300 hover:underline transition-colors"
                                                                    title={tx(`View ${vehicle.bestSettings.drivingModel} specs on models page`)}
                                                                >
                                                                    <TranslatedText text={vehicle.bestSettings.drivingModel} />
                                                                </Link>
                                                                {stat && (
                                                                    <span 
                                                                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 border ${
                                                                            stat.rank <= 5
                                                                                ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                                                                                : 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                                                                        }`}
                                                                        title={tx(`${formatRouteCount(stat.routes)} routes recorded across Sunnypilot fleet (Rank #${stat.rank})`)}
                                                                    >
                                                                        <span><TranslatedText text={stat.rank <= 5 ? '🔥' : '⚡'} /></span>
                                                                        <span><TranslatedText text={formatRouteCount(stat.routes, true)} /> {t('cars.fleetStats.routes') || 'routes'}</span>
                                                                    </span>
                                                                )}
                                                            </div>
                                                        );
                                                    })()}
                                                    <div className="flex items-center gap-2 text-sm text-slate-300">
                                                        <span className="text-slate-500 shrink-0">🛠️</span>
                                                        <span className="truncate max-w-[150px]"><TranslatedText text={vehicle.hardware.harness} /></span>
                                                    </div>
                                                </div>
                                            )}

                                            {viewMode === 'list' && (
                                                <div className="hidden lg:flex shrink-0 w-28 h-16 items-center justify-center pointer-events-none">
                                                    <img
                                                        src={getCarCutoutImage(vehicle.make, vehicle.model)}
                                                        alt={tx(`${vehicle.make} ${vehicle.model}`)}
                                                        className="w-full h-full object-contain filter drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)] opacity-85 group-hover:opacity-100 group-hover:scale-105 transition-all duration-300"
                                                        loading="lazy"
                                                        decoding="async"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {viewMode === 'grid' && (
                                        <div className="space-y-3 mb-6 mt-4 relative">
                                            {(() => {
                                                const stat = getModelFleetStat(vehicle.bestSettings.drivingModel);
                                                return (
                                                    <div className="flex items-center justify-between gap-2 text-sm text-slate-300">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <span className="text-slate-500 shrink-0">🧠</span>
                                                            <Link
                                                                href={`/models?model=${modelNameToSlug(vehicle.bestSettings.drivingModel)}#${modelNameToSlug(vehicle.bestSettings.drivingModel)}`}
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="truncate font-medium hover:text-cyan-300 hover:underline transition-colors"
                                                                title={tx(`View ${vehicle.bestSettings.drivingModel} specs on models page`)}
                                                            >
                                                                <TranslatedText text={vehicle.bestSettings.drivingModel} />
                                                            </Link>
                                                        </div>
                                                        {stat && (
                                                            <span 
                                                                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 border ${
                                                                    stat.rank <= 5
                                                                        ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                                                                        : 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                                                                }`}
                                                                title={tx(`${formatRouteCount(stat.routes)} routes recorded across Sunnypilot fleet (Rank #${stat.rank})`)}
                                                            >
                                                                <span><TranslatedText text={stat.rank <= 5 ? '🔥' : '⚡'} /></span>
                                                                <span><TranslatedText text={formatRouteCount(stat.routes, true)} /> {t('cars.fleetStats.routes') || 'routes'}</span>
                                                            </span>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                            <div className="flex items-center gap-2 text-sm text-slate-300">
                                                <span className="text-slate-500 shrink-0">🛠️</span>
                                                <span className="truncate"><TranslatedText text={vehicle.hardware.harness} /></span>
                                            </div>
                                        </div>
                                    )}

                                    <div className={`relative flex items-center justify-between ${
                                        viewMode === 'grid' ? 'pt-4 border-t border-slate-800/50' : 'sm:border-l sm:border-slate-800/50 sm:pl-8 shrink-0'
                                    }`}>
                                        {(() => {
                                            const average = vehicle.reviews.length > 0
                                                ? (vehicle.reviews.reduce((acc, r) => acc + r.rating, 0) / vehicle.reviews.length).toFixed(1)
                                                : null;
                                            // The star and bare number carry the meaning visually; spell it
                                            // out once for screen readers and hide the decoration.
                                            const label = average
                                                ? `${t('cars.communityRating') || 'Community rating'} ${average} / 5 (${vehicle.reviews.length})`
                                                : t('cars.noRatingsYet') || 'No community ratings yet';
                                            return (
                                                <div className="flex items-center gap-1.5" role="img" aria-label={tx(label)}>
                                                    <span className="text-yellow-500" aria-hidden="true">⭐</span>
                                                    <span className="text-sm font-bold text-slate-100" aria-hidden="true">
                                                        <TranslatedText text={average ?? '--'} />
                                                    </span>
                                                    <span className="text-xs text-slate-500" aria-hidden="true">({vehicle.reviews.length})</span>
                                                    <ConfidencePill
                                                        reviewCount={vehicle.reviews.length}
                                                        routeCount={getModelFleetStat(vehicle.bestSettings?.drivingModel)?.routes || 0}
                                                    />
                                                </div>
                                            );
                                        })()}
                                        <span className="text-xs font-medium text-slate-400 group-hover:text-cyan-400 transition-colors">
                                            {t('cars.viewDetails') || 'View Details'}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </>
                    )}
                </div>

                {hasMoreVehicles && <div ref={loadMoreRef} aria-hidden="true" className="h-1" />}

                {filteredVehicles.length === 0 && (
                    <div className="text-center py-20 bg-slate-800/30 rounded-2xl border border-slate-700/50 mt-6 md:mt-0">
                        <div className="text-5xl mb-4">🔍</div>
                        <h3 className="text-xl font-medium text-slate-100 mb-2">{t('cars.noVehiclesFound') || 'No vehicles found'}</h3>
                        <p className="text-slate-400 mb-6">{t('cars.noVehiclesFoundDesc') || 'Try adjusting your filters or search terms.'}</p>
                        <button
                            onClick={() => {
                                setSearchQuery('');
                                setSelectedMake('');
                                setSelectedModelFilter('');
                                setShowRecommended(false);
                            }}
                            className="px-6 py-2 bg-slate-700 hover:bg-slate-600 text-slate-100 rounded-xl transition-colors"
                        >
                            {t('filter.clearAll') || 'Clear All'}
                        </button>
                    </div>
                )}


            </div>

            {/* Scroll To Top Button */}
            <ScrollToTop />

            {/* Detail View Modal */}
            <AnimatePresence>
                {selectedVehicle && (
                    <CarDetailView
                        key={selectedVehicle.id}
                        vehicle={selectedVehicle as GroupedVehicle}
                        onClose={handleCloseVehicle}
                    />
                )}
            </AnimatePresence>
        </div>
        </>
    );
}
