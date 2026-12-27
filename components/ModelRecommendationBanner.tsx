'use client';

import { useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import {
    CarFront,
    Check,
    CheckCircle2,
    ChevronRight,
    Database,
    Eye,
    EyeOff,
    HelpCircle,
    MessageSquareQuote,
    Play,
    RefreshCw,
    Search,
    Sparkles,
    ThumbsUp,
    X,
} from 'lucide-react';
import TranslatedText from '@/components/TranslatedText';
import ModelSvgPreview from '@/components/ModelSvgPreview';
import ConfidencePill from '@/components/ConfidencePill';
import CommaDeviceToggle from '@/components/CommaDeviceToggle';
import { useLanguage, useTextTranslation } from '@/lib/i18n';
import { saveMyCar, supportedCars, useMyCar, type CommaDevice } from '@/lib/myCar';
import { searchSupportedCars, type CarQuickSearchMatch } from '@/lib/carQuickSearch';
import type { SupportedCarRecord } from '@/lib/myCarSync';
import { vehicleModelLabel } from '@/lib/vehicleDisplay';
import { getModelFleetStat } from '@/lib/fleetStats';
import type { ModelRecommendationResult, EvidenceItem } from '@/lib/jevModelRecommender';
import type { VehicleCommunityPicksSummary } from '@/lib/recommendationDb';

export interface BannerModelSummary {
    name: string;
    date: string;
    tags?: string[];
    consensus?: string;
    vibe?: string;
    badge?: string;
    communityScore?: number;
    totalVotes?: number;
    bestFor?: string;
    steeringFeel?: string;
    note?: string;
    forumUrl?: string;
}

interface ModelRecommendationBannerProps {
    allModels: BannerModelSummary[];
    onOpenModelDetails: (model: BannerModelSummary) => void;
    onOpenVisualizer: (modelName: string) => void;
    onJumpToModel: (modelName: string) => void;
}

const HIDE_STORAGE_KEY = 'sunnylink-hide-model-recommendation-v1';
const HIDE_CHANGE_EVENT = 'sunnylink-hide-model-recommendation-changed';
let memoryHidden = false;

function subscribeHidden(callback: () => void) {
    const onStorage = (event: StorageEvent) => {
        if (event.key === HIDE_STORAGE_KEY || event.key === null) callback();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(HIDE_CHANGE_EVENT, callback);
    return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener(HIDE_CHANGE_EVENT, callback);
    };
}

function getHiddenSnapshot(): boolean {
    try {
        return window.localStorage.getItem(HIDE_STORAGE_KEY) === 'true';
    } catch {
        return memoryHidden;
    }
}

function setHiddenPreference(hidden: boolean) {
    memoryHidden = hidden;
    try {
        if (hidden) window.localStorage.setItem(HIDE_STORAGE_KEY, 'true');
        else window.localStorage.removeItem(HIDE_STORAGE_KEY);
    } catch {
        // Keep in-memory fallback when localStorage is unavailable.
    }
    window.dispatchEvent(new Event(HIDE_CHANGE_EVENT));
}

const ALL_YEARS = [
    ...new Set(
        supportedCars.vehicles.flatMap((car) =>
            Array.from({ length: car.endYear - car.startYear + 1 }, (_, i) => car.startYear + i),
        ),
    ),
].sort((a, b) => b - a);

function evidenceSourceLabelKey(source: EvidenceItem['source']): string {
    switch (source) {
        case 'driver_review':
            return 'models.recSourceReview';
        case 'discord_comment':
            return 'models.recSourceDiscord';
        case 'community_consensus':
            return 'models.recSourceConsensus';
        case 'tested_on':
            return 'models.recSourceTested';
        case 'community_db':
            return 'models.recSourceDb';
        default:
            return 'models.recSourceReview';
    }
}

export default function ModelRecommendationBanner({
    allModels,
    onOpenModelDetails,
    onOpenVisualizer,
    onJumpToModel,
}: ModelRecommendationBannerProps) {
    const { t } = useLanguage();
    const tx = useTextTranslation();
    const myCar = useMyCar();
    const isHidden = useSyncExternalStore(subscribeHidden, getHiddenSnapshot, () => false);
    const id = useId();

    const [editingCar, setEditingCar] = useState(false);
    const [year, setYear] = useState('');
    const [make, setMake] = useState('');
    const [vehicleId, setVehicleId] = useState('');
    const [device, setDevice] = useState<CommaDevice | ''>('');
    const [quickQuery, setQuickQuery] = useState('');
    const [suggestionsOpen, setSuggestionsOpen] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(0);

    const allSupportedVehicles = supportedCars.vehicles as SupportedCarRecord[];
    const quickResults = useMemo(
        () => searchSupportedCars(allSupportedVehicles, quickQuery, 8),
        [allSupportedVehicles, quickQuery],
    );

    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [recommendation, setRecommendation] = useState<ModelRecommendationResult | null>(null);

    // Fallback user submission state
    const [userSelectedModel, setUserSelectedModel] = useState('');
    const [submittingPick, setSubmittingPick] = useState(false);
    const [pickError, setPickError] = useState<string | null>(null);
    const [pickSuccessMsg, setPickSuccessMsg] = useState<string | null>(null);
    const [showCustomPickForm, setShowCustomPickForm] = useState(false);

    const carsForYear = useMemo(
        () =>
            supportedCars.vehicles.filter(
                (car) => Number(year) >= car.startYear && Number(year) <= car.endYear,
            ),
        [year],
    );
    const makes = useMemo(() => [...new Set(carsForYear.map((car) => car.make))].sort(), [carsForYear]);
    const carModels = useMemo(
        () =>
            carsForYear
                .filter((car) => car.make === make)
                .sort((a, b) => a.model.localeCompare(b.model)),
        [carsForYear, make],
    );
    const pickedVehicle = useMemo(
        () => carModels.find((car) => car.id === vehicleId),
        [carModels, vehicleId],
    );

    const modelByName = useMemo(() => {
        const map = new Map<string, BannerModelSummary>();
        for (const m of allModels) {
            map.set(m.name.toLowerCase(), m);
        }
        return map;
    }, [allModels]);

    const sortedModelNames = useMemo(
        () =>
            [...allModels]
                .sort((a, b) => (b.communityScore ?? 0) - (a.communityScore ?? 0) || a.name.localeCompare(b.name))
                .map((m) => m.name),
        [allModels],
    );

    const openCarEditor = useCallback(() => {
        setYear(myCar ? String(myCar.year) : '');
        setMake(myCar?.vehicle.make ?? '');
        setVehicleId(myCar?.vehicleId ?? '');
        setDevice(myCar?.device ?? '');
        setQuickQuery('');
        setSuggestionsOpen(false);
        setHighlightedIndex(0);
        setEditingCar(true);
    }, [myCar]);

    const applyQuickMatch = useCallback((match: CarQuickSearchMatch) => {
        setYear(String(match.suggestedYear));
        setMake(match.car.make);
        setVehicleId(match.car.id);
        setQuickQuery(`${match.suggestedYear} ${match.car.make} ${match.car.model}`);
        setSuggestionsOpen(false);
        setHighlightedIndex(0);
    }, []);

    const fetchRecommendation = useCallback(
        async (
            carSelection: NonNullable<typeof myCar>,
            signal?: AbortSignal,
        ) => {
            setLoading(true);
            setErrorMsg(null);
            setPickError(null);
            setPickSuccessMsg(null);
            setShowCustomPickForm(false);

            try {
                const res = await fetch('/api/models/recommend', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    signal,
                    body: JSON.stringify({
                        year: carSelection.year,
                        vehicleId: carSelection.vehicleId,
                        device: carSelection.device,
                    }),
                });
                const json = (await res.json()) as {
                    success?: boolean;
                    recommendation?: ModelRecommendationResult;
                    error?: string;
                };
                if (!res.ok || !json.success || !json.recommendation) {
                    throw new Error(json.error || 'Failed to load recommendation');
                }
                setRecommendation(json.recommendation);
                const existingPick = json.recommendation.communityPicks?.userPick;
                if (existingPick && !existingPick.isUnknown && existingPick.selectedModel) {
                    setUserSelectedModel(existingPick.selectedModel);
                } else {
                    setUserSelectedModel('');
                }
            } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                setErrorMsg(
                    err instanceof Error ? err.message : 'Unable to evaluate driving model recommendation.',
                );
            } finally {
                setLoading(false);
            }
        },
        [],
    );

    useEffect(() => {
        if (!myCar || isHidden) {
            if (!myCar) setRecommendation(null);
            return;
        }
        const controller = new AbortController();
        fetchRecommendation(myCar, controller.signal);
        return () => controller.abort();
    }, [myCar, isHidden, fetchRecommendation]);

    const handleCarSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!pickedVehicle || !year) return;
        saveMyCar({
            year: Number(year),
            vehicleId: pickedVehicle.id,
            device: device || undefined,
        });
        setEditingCar(false);
    };

    const handleUserPickSubmit = async (isUnknown: boolean) => {
        if (!myCar) return;
        if (!isUnknown && !userSelectedModel) return;

        setSubmittingPick(true);
        setPickError(null);
        setPickSuccessMsg(null);

        try {
            const res = await fetch('/api/models/user-pick', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    year: myCar.year,
                    vehicleId: myCar.vehicleId,
                    device: myCar.device,
                    selectedModel: isUnknown ? null : userSelectedModel,
                    isUnknown,
                }),
            });
            const json = (await res.json()) as {
                success?: boolean;
                communityPicks?: VehicleCommunityPicksSummary;
                error?: string;
            };
            if (!res.ok || !json.success || !json.communityPicks) {
                throw new Error(json.error || 'Failed to save model pick');
            }

            setRecommendation((prev) =>
                prev
                    ? {
                          ...prev,
                          communityPicks: json.communityPicks!,
                      }
                    : prev,
            );
            setPickSuccessMsg(
                isUnknown
                    ? t('models.recSavedIdk')
                    : t('models.recSavedPick').replace('{{model}}', userSelectedModel),
            );
            setShowCustomPickForm(false);
        } catch (err) {
            setPickError(err instanceof Error ? err.message : 'Could not save selection.');
        } finally {
            setSubmittingPick(false);
        }
    };

    if (isHidden) {
        return (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700/50 bg-slate-900/50 px-4 py-3 backdrop-blur-sm">
                <div className="flex items-center gap-2.5 text-xs text-slate-400">
                    <Sparkles className="h-4 w-4 text-cyan-400 shrink-0" aria-hidden="true" />
                    <span>
                        {myCar ? (
                            <>
                                {t('models.recHiddenForCar')}{' '}
                                <span className="font-semibold text-slate-200">
                                    {myCar.year} {myCar.vehicle.make} {vehicleModelLabel(myCar.vehicle.model, tx)}
                                </span>
                            </>
                        ) : (
                            t('models.recHiddenNoCar')
                        )}
                    </span>
                </div>
                <button
                    type="button"
                    onClick={() => setHiddenPreference(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition-colors"
                >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('models.recShow')}
                </button>
            </div>
        );
    }

    const showPickerForm = !myCar || editingCar;
    const recommendedEntry =
        recommendation?.status === 'recommended' && recommendation.recommendedModel
            ? modelByName.get(recommendation.recommendedModel.toLowerCase())
            : undefined;
    const recRouteCount = recommendedEntry ? getModelFleetStat(recommendedEntry.name)?.routes || 0 : 0;
    const matchPercent =
        recommendation?.jevProbability !== undefined
            ? Math.round(recommendation.jevProbability * 100)
            : recommendation?.confidence !== undefined
              ? Math.round(recommendation.confidence * 100)
              : null;

    return (
        <section
            aria-label={t('models.recSectionLabel')}
            className="mb-8 rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-slate-900/90 via-slate-900/75 to-cyan-950/30 p-5 sm:p-6 shadow-xl shadow-cyan-950/15 backdrop-blur-md"
        >
            {/* Card Top Bar */}
            {myCar && !showPickerForm ? (
                <div className="flex flex-wrap items-center justify-between gap-2.5 pb-4 mb-5 border-b border-slate-700/50">
                    <div className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 max-w-full rounded-2xl sm:rounded-full border border-slate-700/60 bg-slate-800/70 px-3 py-1.5 sm:py-1 text-xs text-slate-200">
                        <CarFront className="h-3.5 w-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                        <span className="font-semibold">
                            {myCar.year} {myCar.vehicle.make} {vehicleModelLabel(myCar.vehicle.model, tx)}
                        </span>
                        {myCar.device && (
                            <span className="text-slate-400 whitespace-nowrap">
                                <TranslatedText text={`· ${myCar.device}`} />
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={openCarEditor}
                            className="ml-0.5 text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 underline underline-offset-2 whitespace-nowrap"
                        >
                            {t('models.recChangeCar')}
                        </button>
                    </div>

                    <div className="flex items-center gap-2 ml-auto">
                        {recommendation?.status === 'recommended' && matchPercent !== null && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                {matchPercent}% {t('models.recMatchScore')}
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={() => setHiddenPreference(true)}
                            title={t('models.recHide')}
                            aria-label={t('models.recHide')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/60 bg-slate-800/60 px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-slate-700/60 transition-colors"
                        >
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t('models.recHideShort')}</span>
                        </button>
                    </div>
                </div>
            ) : (
                <div className="flex items-center justify-between gap-3 mb-3">
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/20">
                        <CarFront className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <button
                        type="button"
                        onClick={() => setHiddenPreference(true)}
                        title={t('models.recHide')}
                        aria-label={t('models.recHide')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/60 bg-slate-800/60 px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-slate-700/60 transition-colors"
                    >
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('models.recHideShort')}</span>
                    </button>
                </div>
            )}

            {/* 2-Column Wide Card Body */}
            {showPickerForm ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                    {/* Left Column: Explanation */}
                    <div className="space-y-3">
                        <h2 className="text-xl sm:text-2xl font-bold text-slate-100 leading-snug">
                            {editingCar ? t('models.recSwitchTitle') : t('models.recPickerTitle')}
                        </h2>
                        <p className="text-sm text-slate-300 leading-relaxed">
                            {t('models.recPickerDesc')}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/60 border border-slate-700/50 px-2.5 py-1 text-xs text-slate-300">
                                <MessageSquareQuote className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                                {t('models.recFeatureReviews')}
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/60 border border-slate-700/50 px-2.5 py-1 text-xs text-slate-300">
                                <Sparkles className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                                {t('models.recFeatureJev')}
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/60 border border-slate-700/50 px-2.5 py-1 text-xs text-slate-300">
                                <Database className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                                {t('models.recFeatureCommunity')}
                            </span>
                        </div>
                    </div>

                    {/* Right Column: Inline Car Picker */}
                    <form
                        onSubmit={handleCarSubmit}
                        className="rounded-xl border border-slate-700/60 bg-slate-950/50 p-4 sm:p-5 space-y-3"
                    >
                        {/* Quick-find auto-fill input with fuzzy search fallback */}
                        <div className="relative">
                            <label htmlFor={`${id}-quick-find`} className="block text-xs font-medium text-slate-300 mb-1.5">
                                {t('myCar.quickFindLabel')}
                            </label>
                            <div className="relative">
                                <Search className="w-4 h-4 text-slate-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 z-10" aria-hidden="true" />
                                <input
                                    id={`${id}-quick-find`}
                                    type="text"
                                    role="combobox"
                                    aria-expanded={suggestionsOpen && quickQuery.trim().length > 0}
                                    aria-controls={`${id}-quick-listbox`}
                                    aria-autocomplete="list"
                                    value={quickQuery}
                                    onFocus={() => setSuggestionsOpen(true)}
                                    onChange={(e) => {
                                        setQuickQuery(e.target.value);
                                        setSuggestionsOpen(true);
                                        setHighlightedIndex(0);
                                    }}
                                    onKeyDown={(e) => {
                                        if (!suggestionsOpen || quickResults.matches.length === 0) return;
                                        if (e.key === 'ArrowDown') {
                                            e.preventDefault();
                                            setHighlightedIndex((i) => (i + 1) % quickResults.matches.length);
                                        } else if (e.key === 'ArrowUp') {
                                            e.preventDefault();
                                            setHighlightedIndex((i) => (i - 1 + quickResults.matches.length) % quickResults.matches.length);
                                        } else if (e.key === 'Enter') {
                                            e.preventDefault();
                                            const picked = quickResults.matches[highlightedIndex] ?? quickResults.matches[0];
                                            if (picked) applyQuickMatch(picked);
                                        } else if (e.key === 'Escape') {
                                            setSuggestionsOpen(false);
                                        }
                                    }}
                                    placeholder={t('myCar.quickFindPlaceholder')}
                                    className="w-full rounded-xl border border-slate-700 bg-slate-800/80 pl-10 pr-9 py-2.5 text-sm text-slate-100 placeholder-slate-400 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                                />
                                {quickQuery && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setQuickQuery('');
                                            setSuggestionsOpen(false);
                                        }}
                                        aria-label={t('myCar.clearSearch')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-700/60"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>

                            {suggestionsOpen && quickQuery.trim().length > 0 && (
                                <div
                                    id={`${id}-quick-listbox`}
                                    role="listbox"
                                    className="absolute left-0 right-0 mt-1.5 z-30 max-h-60 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/60 divide-y divide-slate-800/80"
                                >
                                    {quickResults.usedFuzzyFallback && quickResults.matches.length > 0 && (
                                        <div className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-amber-300 bg-amber-500/10">
                                            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                            <span>{t('myCar.fuzzyFallback')}</span>
                                        </div>
                                    )}
                                    {quickResults.matches.length > 0 ? (
                                        quickResults.matches.map((match, idx) => {
                                            const isActive = idx === highlightedIndex;
                                            return (
                                                <button
                                                    key={match.car.id}
                                                    type="button"
                                                    role="option"
                                                    aria-selected={isActive}
                                                    onMouseEnter={() => setHighlightedIndex(idx)}
                                                    onClick={() => applyQuickMatch(match)}
                                                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                                        isActive ? 'bg-cyan-500/15 text-white' : 'text-slate-200 hover:bg-slate-800/80'
                                                    }`}
                                                >
                                                    <div className="min-w-0">
                                                        <div className="text-sm font-semibold truncate">
                                                            {match.suggestedYear} {match.car.make} {vehicleModelLabel(match.car.model, tx)}
                                                        </div>
                                                        <div className="text-[11px] text-slate-400 truncate">
                                                            {match.car.startYear === match.car.endYear
                                                                ? `${match.car.startYear}`
                                                                : `${match.car.startYear}–${match.car.endYear}`}
                                                            {' · '}
                                                            <TranslatedText text={match.car.requiredPackage} />
                                                        </div>
                                                    </div>
                                                    <Check className={`w-4 h-4 shrink-0 ${vehicleId === match.car.id ? 'text-cyan-400 opacity-100' : 'opacity-0'}`} aria-hidden="true" />
                                                </button>
                                            );
                                        })
                                    ) : (
                                        <div className="px-3.5 py-3 text-xs text-slate-400">
                                            {t('myCar.noMatches')}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="relative flex items-center gap-3">
                            <div className="h-px flex-1 bg-slate-800" />
                            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{t('myCar.orSelectManually')}</span>
                            <div className="h-px flex-1 bg-slate-800" />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="text-xs font-medium text-slate-300" htmlFor={`${id}-year`}>
                                {t('models.recYearLabel')}
                                <select
                                    id={`${id}-year`}
                                    required
                                    value={year}
                                    onChange={(e) => {
                                        setYear(e.target.value);
                                        setMake('');
                                        setVehicleId('');
                                    }}
                                    className="my-car-select mt-1.5 !text-sm !pr-9"
                                >
                                    <option value="">{tx('Select year')}</option>
                                    {ALL_YEARS.map((y) => (
                                        <option key={y} value={y}>
                                            {y}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="text-xs font-medium text-slate-300" htmlFor={`${id}-make`}>
                                {t('models.recMakeLabel')}
                                <select
                                    id={`${id}-make`}
                                    required
                                    disabled={!year}
                                    value={make}
                                    onChange={(e) => {
                                        setMake(e.target.value);
                                        setVehicleId('');
                                    }}
                                    className="my-car-select mt-1.5 !text-sm !pr-9"
                                >
                                    <option value="">{tx(year ? 'Select make' : 'Choose year first')}</option>
                                    {makes.map((m) => (
                                        <option key={m} value={m}>
                                            {tx(m)}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="sm:col-span-2 text-xs font-medium text-slate-300" htmlFor={`${id}-model`}>
                                {t('models.recVehicleModelLabel')}
                                <select
                                    id={`${id}-model`}
                                    required
                                    disabled={!make}
                                    value={vehicleId}
                                    onChange={(e) => setVehicleId(e.target.value)}
                                    className="my-car-select mt-1.5 !text-sm !pr-9"
                                >
                                    <option value="">{tx(make ? 'Select model' : 'Choose manufacturer first')}</option>
                                    {carModels.map((car) => (
                                        <option key={car.id} value={car.id}>
                                            {vehicleModelLabel(car.model, tx)}
                                            {carModels.filter((o) => o.model === car.model).length > 1
                                                ? ` — ${tx(car.requiredPackage)}`
                                                : ''}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <div className="sm:col-span-2 text-xs font-medium text-slate-300">
                                <span id={`${id}-device-label`} className="block">
                                    {t('models.recDeviceOptionalLabel')}
                                </span>
                                <CommaDeviceToggle
                                    value={device}
                                    onChange={setDevice}
                                    labelId={`${id}-device-label`}
                                    allowDeselect
                                    className="mt-1.5"
                                />
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            {editingCar && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setEditingCar(false)}
                                        className="rounded-xl border border-slate-700 px-3 py-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
                                    >
                                        {t('models.recCancel')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            saveMyCar(null);
                                            setEditingCar(false);
                                        }}
                                        className="inline-flex items-center gap-1 rounded-xl px-3 py-2.5 text-xs font-medium text-slate-400 hover:text-red-300 transition-colors"
                                    >
                                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                                        {t('models.recClearCar')}
                                    </button>
                                </>
                            )}
                            <button
                                type="submit"
                                disabled={!pickedVehicle}
                                className="ml-auto inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-lg shadow-cyan-600/20"
                            >
                                <Sparkles className="h-4 w-4" aria-hidden="true" />
                                {t('models.recFindButton')}
                            </button>
                        </div>
                    </form>
                </div>
            ) : loading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center animate-pulse">
                    <div className="aspect-video rounded-xl bg-slate-800/70 border border-slate-700/50 flex items-center justify-center">
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                            <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" aria-hidden="true" />
                            <span>{t('models.recLoadingPreview')}</span>
                        </div>
                    </div>
                    <div className="space-y-3">
                        <div className="h-6 w-2/3 rounded bg-slate-800" />
                        <div className="h-4 w-full rounded bg-slate-800/70" />
                        <div className="h-4 w-5/6 rounded bg-slate-800/70" />
                        <div className="h-16 w-full rounded-xl bg-slate-800/50" />
                    </div>
                </div>
            ) : errorMsg ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                    <div className="space-y-2">
                        <h2 className="text-lg font-bold text-slate-100">{t('models.recErrorTitle')}</h2>
                        <p className="text-sm text-slate-400">{errorMsg}</p>
                    </div>
                    <div className="flex justify-start md:justify-end">
                        <button
                            type="button"
                            onClick={() => myCar && fetchRecommendation(myCar)}
                            className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
                        >
                            <RefreshCw className="h-4 w-4" aria-hidden="true" />
                            {t('models.recRetry')}
                        </button>
                    </div>
                </div>
            ) : recommendation?.status === 'recommended' && recommendedEntry ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                    {/* Left Column: Interactive Model Preview + Quick Actions */}
                    <div className="space-y-3">
                        <div className="relative rounded-xl overflow-hidden border border-slate-700/60 bg-slate-950/60">
                            <ModelSvgPreview modelName={recommendedEntry.name} />
                            <button
                                type="button"
                                onClick={() => onOpenVisualizer(recommendedEntry.name)}
                                className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/65 hover:bg-black/85 px-2.5 py-1 text-[11px] font-medium text-white transition-colors"
                            >
                                <Play className="h-3 w-3" aria-hidden="true" />
                                {t('models.recTrySimulator')}
                            </button>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                onClick={() => onOpenModelDetails(recommendedEntry)}
                                className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition-colors shadow-lg shadow-cyan-600/20"
                            >
                                <span>{t('models.recViewDetails')}</span>
                                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={() => onJumpToModel(recommendedEntry.name)}
                                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/70 hover:bg-slate-700/70 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-200 transition-colors"
                            >
                                <span>{t('models.recJumpToCard')}</span>
                            </button>
                        </div>
                    </div>

                    {/* Right Column: Recommendation Breakdown, Driver Reviews & Comments */}
                    <div className="space-y-4">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400 mb-1">
                                    {t('models.recBestMatchForCar')}
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="text-xl sm:text-2xl font-bold text-slate-100">
                                        {recommendedEntry.name}
                                    </h2>
                                    {recommendedEntry.badge && (
                                        <span className="rounded-full border border-emerald-500/30 bg-emerald-900/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                            <TranslatedText text={recommendedEntry.badge} />
                                        </span>
                                    )}
                                    <ConfidencePill
                                        reviewCount={recommendedEntry.totalVotes || 0}
                                        routeCount={recRouteCount}
                                    />
                                </div>
                            </div>
                            {typeof recommendedEntry.communityScore === 'number' && (
                                <div className="text-right shrink-0">
                                    <span className="block text-2xl font-bold text-emerald-400">
                                        {recommendedEntry.communityScore}%
                                    </span>
                                    <span className="text-[10px] text-slate-400">
                                        {recommendedEntry.totalVotes || 0} {t('models.votes')}
                                    </span>
                                </div>
                            )}
                        </div>

                        <p className="text-sm text-slate-300 leading-relaxed">
                            <TranslatedText text={recommendation.reasonSummary} />
                        </p>

                        {recommendation.deviceNote && (
                            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                                <TranslatedText text={recommendation.deviceNote} />
                            </div>
                        )}

                        {/* Driver Reviews & Discord Comments */}
                        {recommendation.evidence.length > 0 && (
                            <div className="space-y-2">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                                    {t('models.recEvidenceHeading')}
                                </h3>
                                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                                    {recommendation.evidence.slice(0, 3).map((item, idx) => (
                                        <div
                                            key={`${item.source}-${idx}`}
                                            className="rounded-xl border border-slate-700/50 bg-slate-950/45 p-3 text-xs"
                                        >
                                            <div className="flex items-center justify-between gap-2 mb-1">
                                                <span className="font-semibold text-cyan-300">
                                                    {t(evidenceSourceLabelKey(item.source))}
                                                    {item.author ? ` · ${item.author}` : ''}
                                                </span>
                                                {typeof item.rating === 'number' && (
                                                    <span className="text-amber-400 font-semibold">
                                                        {item.rating}/5 ★
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-slate-300 leading-relaxed line-clamp-3">
                                                <TranslatedText text={item.text} />
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Runner-Up Alternatives */}
                        {recommendation.alternatives.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                                <span className="text-xs text-slate-400">{t('models.recAlternativesLabel')}</span>
                                {recommendation.alternatives.map((alt) => {
                                    const entry = modelByName.get(alt.name.toLowerCase());
                                    return (
                                        <button
                                            key={alt.name}
                                            type="button"
                                            onClick={() => (entry ? onOpenModelDetails(entry) : onJumpToModel(alt.name))}
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/60 bg-slate-800/60 hover:border-cyan-500/40 hover:bg-slate-800 px-2.5 py-1 text-xs text-slate-200 transition-colors"
                                        >
                                            <span>{alt.name}</span>
                                            <span className="text-cyan-400 font-semibold">
                                                {Math.round(alt.probability * 100)}%
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {/* Optional custom pick contribution */}
                        <div className="pt-2 border-t border-slate-800/80">
                            {!showCustomPickForm ? (
                                <button
                                    type="button"
                                    onClick={() => setShowCustomPickForm(true)}
                                    className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-300 transition-colors"
                                >
                                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{t('models.recLogOwnPickLink')}</span>
                                </button>
                            ) : (
                                <div className="space-y-2 rounded-xl border border-slate-700/50 bg-slate-950/50 p-3">
                                    <label className="block text-xs font-medium text-slate-300" htmlFor={`${id}-custom-pick`}>
                                        {t('models.recSelectBestModelLabel')}
                                    </label>
                                    <div className="flex flex-wrap gap-2">
                                        <select
                                            id={`${id}-custom-pick`}
                                            value={userSelectedModel}
                                            onChange={(e) => setUserSelectedModel(e.target.value)}
                                            className="my-car-select flex-1 min-w-[180px]"
                                        >
                                            <option value="">{t('models.recSelectModelPlaceholder')}</option>
                                            {sortedModelNames.map((name) => (
                                                <option key={name} value={name}>
                                                    {name}
                                                </option>
                                            ))}
                                        </select>
                                        <button
                                            type="button"
                                            disabled={!userSelectedModel || submittingPick}
                                            onClick={() => handleUserPickSubmit(false)}
                                            className="rounded-xl bg-cyan-600 hover:bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40 transition-colors"
                                        >
                                            {t('models.recSavePickButton')}
                                        </button>
                                    </div>
                                    {pickError && <p className="text-xs text-red-400">{pickError}</p>}
                                </div>
                            )}
                            {pickSuccessMsg && (
                                <p className="mt-2 text-xs text-emerald-400 font-medium">{pickSuccessMsg}</p>
                            )}
                        </div>
                    </div>
                </div>
            ) : (
                /* Unconfirmed / No Confirmed Model Fallback — Ask User & Save to Database */
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                    {/* Left Column: Why Unconfirmed + Any Community DB Picks */}
                    <div className="space-y-4">
                        <div className="flex items-start gap-3">
                            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/25">
                                <HelpCircle className="h-5 w-5" aria-hidden="true" />
                            </div>
                            <div>
                                <h2 className="text-lg sm:text-xl font-bold text-slate-100">
                                    {t('models.recUnconfirmedTitle')}
                                </h2>
                                <p className="mt-1 text-sm text-slate-300 leading-relaxed">
                                    {recommendation?.reasonSummary
                                        ? tx(recommendation.reasonSummary)
                                        : t('models.recUnconfirmedDesc')}
                                </p>
                            </div>
                        </div>

                        {recommendation && recommendation.communityPicks.confirmedPickCount > 0 && (
                            <div className="rounded-xl border border-slate-700/60 bg-slate-950/45 p-3.5 space-y-2">
                                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                    <Database className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                                    {t('models.recCommunityDbHeading')}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {recommendation.communityPicks.topModels.map((item) => (
                                        <button
                                            key={item.modelName}
                                            type="button"
                                            onClick={() => {
                                                const entry = modelByName.get(item.modelName.toLowerCase());
                                                if (entry) onOpenModelDetails(entry);
                                            }}
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                                        >
                                            <span className="font-semibold">{item.modelName}</span>
                                            <span className="text-emerald-400/80">({item.count})</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {recommendation && recommendation.evidence.length > 0 && (
                            <div className="rounded-xl border border-slate-700/50 bg-slate-950/40 p-3 text-xs text-slate-400 space-y-1">
                                <p className="font-semibold text-slate-300">{t('models.recPartialNotes')}</p>
                                <p className="line-clamp-3">
                                    <TranslatedText text={recommendation.evidence[0].text} />
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Right Column: User Model Selection / "I don't know" -> SQLite DB */}
                    <div className="rounded-xl border border-slate-700/60 bg-slate-950/55 p-4 sm:p-5 space-y-4">
                        <div>
                            <h3 className="text-sm sm:text-base font-bold text-slate-100">
                                {t('models.recAskUserTitle')}
                            </h3>
                            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                                {t('models.recAskUserDesc')}
                            </p>
                        </div>

                        <div className="space-y-3">
                            <label className="block text-xs font-medium text-slate-300" htmlFor={`${id}-fallback-model`}>
                                {t('models.recSelectBestModelLabel')}
                                <select
                                    id={`${id}-fallback-model`}
                                    value={userSelectedModel}
                                    onChange={(e) => setUserSelectedModel(e.target.value)}
                                    className="my-car-select mt-1.5 !text-sm !pr-9"
                                >
                                    <option value="">{t('models.recSelectModelPlaceholder')}</option>
                                    {sortedModelNames.map((name) => (
                                        <option key={name} value={name}>
                                            {name}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <div className="flex flex-wrap items-center gap-2.5">
                                <button
                                    type="button"
                                    disabled={!userSelectedModel || submittingPick}
                                    onClick={() => handleUserPickSubmit(false)}
                                    className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                >
                                    <Database className="h-4 w-4" aria-hidden="true" />
                                    {t('models.recSavePickButton')}
                                </button>

                                <button
                                    type="button"
                                    disabled={submittingPick}
                                    onClick={() => handleUserPickSubmit(true)}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800/80 hover:bg-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 disabled:opacity-40 transition-colors"
                                >
                                    <HelpCircle className="h-4 w-4 text-slate-400" aria-hidden="true" />
                                    {t('models.recIdkButton')}
                                </button>
                            </div>
                        </div>

                        {pickError && (
                            <p className="text-xs text-red-400" role="alert">
                                {pickError}
                            </p>
                        )}

                        {pickSuccessMsg ? (
                            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 flex items-center gap-2">
                                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>{pickSuccessMsg}</span>
                            </div>
                        ) : recommendation?.communityPicks.userPick ? (
                            <p className="text-xs text-slate-400">
                                {recommendation.communityPicks.userPick.isUnknown
                                    ? t('models.recPreviousIdk')
                                    : t('models.recPreviousPick').replace(
                                          '{{model}}',
                                          recommendation.communityPicks.userPick.selectedModel || '',
                                      )}
                            </p>
                        ) : null}
                    </div>
                </div>
            )}
        </section>
    );
}
