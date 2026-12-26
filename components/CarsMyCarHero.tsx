'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CarFront, Cpu, Cable, Activity, Sparkles, ArrowRight, Filter } from 'lucide-react';
import MyCarSelector from './MyCarSelector';
import TranslatedText from './TranslatedText';
import { useLanguage, useTextTranslation } from '@/lib/i18n';
import { getCarCutoutImage } from '@/lib/carImages';
import { formatDeviceCount, formatRouteCount, getFleetAttribution, getModelFleetStat } from '@/lib/fleetStats';
import { modelNameToSlug } from '@/lib/modelSlug';
import { normalizeVehicleToken, type ResolvedMyCar } from '@/lib/myCarSync';
import { vehicleModelLabel } from '@/lib/vehicleDisplay';

export interface CarsHeroVehicle {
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
}

interface CarsMyCarHeroProps {
    myCar: ResolvedMyCar | null;
    vehicles: CarsHeroVehicle[];
    selectedMake: string;
    onShowAllMakes: () => void;
    onFilterToMyCar: () => void;
    onOpenVehicle: (vehicleId: string) => void;
}

export default function CarsMyCarHero({
    myCar,
    vehicles,
    selectedMake,
    onShowAllMakes,
    onFilterToMyCar,
    onOpenVehicle,
}: CarsMyCarHeroProps) {
    const { t } = useLanguage();
    const tx = useTextTranslation();

    const matchedVehicle = useMemo(() => {
        if (!myCar) return null;
        const targetMake = myCar.vehicle.make.toLowerCase();
        const targetModel = normalizeVehicleToken(myCar.vehicle.model);
        const sameMake = vehicles.filter(v => v.make.toLowerCase() === targetMake);
        if (!sameMake.length) return null;

        const exact = sameMake.find(v => normalizeVehicleToken(v.model) === targetModel);
        if (exact) return exact;

        return (
            sameMake.find(v => {
                const norm = normalizeVehicleToken(v.model);
                return Boolean(targetModel) && (norm.includes(targetModel) || targetModel.includes(norm));
            }) ?? null
        );
    }, [myCar, vehicles]);

    const preferredCutout = myCar
        ? getCarCutoutImage(matchedVehicle?.make ?? myCar.vehicle.make, matchedVehicle?.model ?? myCar.vehicle.model)
        : '/cars/default-car.png';

    const [cutoutSrc, setCutoutSrc] = useState(preferredCutout);
    useEffect(() => {
        setCutoutSrc(preferredCutout);
    }, [preferredCutout]);

    if (!myCar) {
        return (
            <section
                aria-label={t('cars.myCar.badge')}
                className="relative mb-6 overflow-hidden rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-slate-900/95 via-slate-900/85 to-cyan-950/40 p-5 sm:p-6 shadow-xl shadow-cyan-950/20"
            >
                <div className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-cyan-500/15 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-indigo-500/10 blur-3xl" />

                <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
                    <div className="flex-1 min-w-0">
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300 mb-2.5">
                            <CarFront className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('cars.myCar.badge')}</span>
                        </div>
                        <h2 className="text-lg sm:text-xl font-bold text-slate-100 leading-snug">
                            {t('cars.myCar.emptyTitle')}
                        </h2>
                        <p className="mt-1.5 text-xs sm:text-sm text-slate-300/90 leading-relaxed max-w-2xl">
                            {t('cars.myCar.emptyDesc')}
                        </p>
                        <div className="mt-4 flex flex-wrap items-center gap-3">
                            <MyCarSelector
                                triggerLabel={t('cars.myCar.addCta')}
                                triggerClassName="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-cyan-500/25 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
                            />
                            <span className="text-[11px] sm:text-xs text-slate-400">
                                {t('cars.myCar.savedNote')}
                            </span>
                        </div>
                    </div>

                    <div className="relative flex items-center justify-center md:w-64 lg:w-72 shrink-0">
                        <div className="pointer-events-none absolute inset-x-4 bottom-1 h-8 rounded-full bg-cyan-400/20 blur-xl" />
                        <img
                            src="/cars/default-car.png"
                            alt={t('cars.myCar.badge')}
                            className="relative w-48 sm:w-56 md:w-64 h-28 sm:h-32 object-contain opacity-85 filter drop-shadow-[0_10px_24px_rgba(0,0,0,0.75)]"
                        />
                    </div>
                </div>
            </section>
        );
    }

    const fleet = getFleetAttribution(myCar.vehicle.make);
    const modelName = matchedVehicle?.bestSettings.drivingModel;
    const modelStat = modelName ? getModelFleetStat(modelName) : null;
    const displayModel = vehicleModelLabel(myCar.vehicle.model, tx);

    return (
        <section
            aria-label={t('cars.myCar.badge')}
            className="relative mb-6 overflow-hidden rounded-2xl border border-cyan-500/35 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-cyan-950/45 p-5 sm:p-6 shadow-xl shadow-cyan-950/25"
        >
            <div className="pointer-events-none absolute -top-24 -right-12 h-72 w-72 rounded-full bg-cyan-500/15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 right-1/4 h-56 w-56 rounded-full bg-indigo-500/10 blur-3xl" />

            <div className="relative z-10 flex flex-col-reverse lg:flex-row lg:items-center gap-6">
                {/* Left: Car Identity, Comma Stats & Actions */}
                <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
                            <span>{t('cars.myCar.badge')}</span>
                        </span>
                        {myCar.device && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                                <Cpu className="w-3 h-3" aria-hidden="true" />
                                <span>{myCar.device}</span>
                            </span>
                        )}
                    </div>

                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                        {myCar.year} {myCar.vehicle.make} {displayModel}
                    </h2>

                    {myCar.vehicle.requiredPackage && (
                        <p className="mt-1 text-xs sm:text-sm text-slate-400">
                            <span className="text-slate-500">{t('cars.myCar.statPackage')}:</span>{' '}
                            <span className="text-slate-200">
                                <TranslatedText text={myCar.vehicle.requiredPackage} />
                            </span>
                        </p>
                    )}

                    {/* Comma-related stats grid */}
                    <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {/* 1. Comma Device */}
                        <div className="rounded-xl border border-slate-700/60 bg-slate-950/50 px-3 py-2.5">
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                <Cpu className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                                <span className="truncate">{t('cars.myCar.statDevice')}</span>
                            </div>
                            <div className="mt-1 text-xs sm:text-sm font-bold text-slate-100 truncate">
                                {myCar.device ?? t('cars.myCar.deviceNotSet')}
                            </div>
                        </div>

                        {/* 2. Active Sunnylink Fleet */}
                        <div className="rounded-xl border border-slate-700/60 bg-slate-950/50 px-3 py-2.5">
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                                <span className="truncate">{t('cars.myCar.statFleet')}</span>
                            </div>
                            <div className="mt-1 text-xs sm:text-sm font-bold text-emerald-300 truncate">
                                {fleet
                                    ? fleet.isGroupTotal
                                        ? t('cars.myCar.groupDevices', {
                                              count: formatDeviceCount(fleet.stat.totalDevices, true),
                                              group: fleet.groupName,
                                          })
                                        : t('cars.myCar.activeDevices', {
                                              count: formatDeviceCount(fleet.stat.totalDevices, true),
                                          })
                                    : `${myCar.vehicle.startYear}–${myCar.vehicle.endYear}`}
                            </div>
                        </div>

                        {/* 3. Required Harness */}
                        <div className="rounded-xl border border-slate-700/60 bg-slate-950/50 px-3 py-2.5">
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                <Cable className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                                <span className="truncate">{t('cars.myCar.statHarness')}</span>
                            </div>
                            <div
                                className="mt-1 text-xs sm:text-sm font-bold text-slate-100 truncate"
                                title={matchedVehicle?.hardware.harness}
                            >
                                {matchedVehicle?.hardware.harness ? (
                                    <TranslatedText text={matchedVehicle.hardware.harness} />
                                ) : (
                                    <TranslatedText text={myCar.vehicle.requiredPackage} />
                                )}
                            </div>
                        </div>

                        {/* 4. Top Driving Model + Live Routes */}
                        <div className="rounded-xl border border-slate-700/60 bg-slate-950/50 px-3 py-2.5">
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                                <span className="truncate">{t('cars.myCar.statModel')}</span>
                            </div>
                            {modelName ? (
                                <div className="mt-1 flex items-center gap-1.5 min-w-0">
                                    <Link
                                        href={`/models?model=${modelNameToSlug(modelName)}#${modelNameToSlug(modelName)}`}
                                        className="text-xs sm:text-sm font-bold text-cyan-300 hover:text-cyan-200 hover:underline truncate"
                                    >
                                        <TranslatedText text={modelName} />
                                    </Link>
                                    {modelStat && (
                                        <span className="shrink-0 rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-cyan-300">
                                            {t('cars.myCar.modelRoutes', { count: formatRouteCount(modelStat.routes, true) })}
                                        </span>
                                    )}
                                </div>
                            ) : (
                                <div className="mt-1 text-xs sm:text-sm font-bold text-slate-100 truncate">
                                    {matchedVehicle?.hardware.radar ? (
                                        <TranslatedText text={matchedVehicle.hardware.radar} />
                                    ) : (
                                        `${myCar.vehicle.startYear}–${myCar.vehicle.endYear}`
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Action Bar */}
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                        {matchedVehicle && (
                            <button
                                type="button"
                                onClick={() => onOpenVehicle(matchedVehicle.id)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-cyan-600/25 transition-colors cursor-pointer"
                            >
                                <span>{t('cars.myCar.viewGuide')}</span>
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        )}
                        <Link
                            href="/wizard"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-800/70 hover:bg-slate-700/80 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors"
                        >
                            <span>{t('cars.myCar.openWizard')}</span>
                        </Link>
                        {selectedMake ? (
                            <button
                                type="button"
                                onClick={onShowAllMakes}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-slate-900/70 hover:bg-slate-800 px-3 py-2 text-xs font-medium text-cyan-200 transition-colors cursor-pointer"
                            >
                                <Filter className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t('cars.myCar.showAllMakes')}</span>
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={onFilterToMyCar}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-slate-900/70 hover:bg-slate-800 px-3 py-2 text-xs font-medium text-cyan-200 transition-colors cursor-pointer"
                            >
                                <Filter className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t('cars.myCar.filterToMyCar')}</span>
                            </button>
                        )}
                        <MyCarSelector
                            triggerLabel={t('cars.myCar.changeCta')}
                            triggerClassName="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-800/50 hover:bg-slate-700/70 hover:border-cyan-500/40 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                        />
                    </div>
                </div>

                {/* Right (Top on mobile): Studio Car Cutout */}
                <div className="relative flex items-center justify-center lg:w-72 xl:w-80 shrink-0 py-2">
                    <div className="pointer-events-none absolute inset-x-6 bottom-1 h-10 rounded-full bg-cyan-400/20 blur-2xl" />
                    <img
                        src={cutoutSrc}
                        alt={`${myCar.year} ${myCar.vehicle.make} ${myCar.vehicle.model}`}
                        onError={() => {
                            if (cutoutSrc !== '/cars/default-car.png') {
                                setCutoutSrc('/cars/default-car.png');
                            }
                        }}
                        className="relative w-56 sm:w-64 lg:w-72 xl:w-80 h-32 sm:h-36 lg:h-40 object-contain filter drop-shadow-[0_14px_28px_rgba(0,0,0,0.8)] transition-transform duration-300 hover:scale-[1.03]"
                    />
                </div>
            </div>
        </section>
    );
}
