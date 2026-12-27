'use client';
import { vehicleModelLabel } from '@/lib/vehicleDisplay';
import TranslatedText from '@/components/TranslatedText';
import { useTextTranslation } from '@/lib/i18n';


import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useLanguage } from '../lib/i18n';
import { buildSunnylinkExport } from '../lib/wizardExport';
import { RefreshCw, X, CheckCircle2, Download, SlidersHorizontal, CarFront, ListChecks, FileJson, ShieldAlert } from 'lucide-react';
import './ConfigWizard.css';

import { useTranslatedToggles, useTranslatedCars, useTranslatedModels } from '../lib/useTranslatedData';
import { getFleetAttribution, formatDeviceCount } from '../lib/fleetStats';
import { AUTOMATIC_VEHICLE_CAPABILITIES, SUBARU_MANUAL_BRAKE_DESCRIPTION, isSettingApplicableToMake, resetInapplicableVehicleSettings } from '../lib/vehicleSettings';
import { saveMyCar, useMyCar } from '../lib/myCar';
import { buildMyCarFromWizard, resolveWizardCarFromMyCar } from '../lib/myCarSync';

// ─── Types ───

export type WizardStepId = 'welcome' | 'car' | 'expert' | 'driving' | 'steering' | 'speed' | 'visuals' | 'review' | 'export';

export interface ConfigValues {
    // Vehicle
    make: string;
    model: string;
    year: number;
    device: string;
    // Expert / System
    UseMetricUnits: string;
    QuietMode: string;
    Language: string;
    OnroadUploads: string;
    AlwaysOnDriverMonitor: string;
    RecordUploadDriverCamera: string;
    RecordUploadMicAudio: string;
    GsmApn: string;
    GsmRoaming: string;
    QuickBoot: string;
    DisablePowerDown: string;
    AlphaLongitudinal: string;
    DisableUpdates: string;
    EnableSsh: string;
    EnableAdb: string;
    [key: string]: string | number;
}

interface CarMatch {
    id: string;
    make: string;
    model: string;
    years: string;
    bestSettings: Record<string, string>;
    communityConsensus: string;
    hardware: { device: string; harness: string; radar: string };
}

export interface SettingMeta {
    key: string;
    label: string;
    type: string;
    default?: string | number | boolean;
    description?: string;
    options?: string[];
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    helpText?: string;
    recommended?: string | boolean;
    userNote?: string;
    warning?: string;
    tradeoffs?: string[];
    dependencies?: { key: string; label: string }[];
    isAdvanced?: boolean;
}

// ─── Default config values ───
const DEFAULT_CONFIG: ConfigValues = {
    make: '', model: '', year: 2024, device: 'comma 3X',
    // Expert
    UseMetricUnits: 'False',
    QuietMode: 'False',
    Language: 'en',
    OnroadUploads: 'True',
    AlwaysOnDriverMonitor: 'False',
    RecordUploadDriverCamera: 'False',
    RecordUploadMicAudio: 'False',
    GsmApn: '',
    GsmRoaming: 'False',
    QuickBoot: 'False',
    DisablePowerDown: 'False',
    AlphaLongitudinal: 'False',
    DisableUpdates: 'False',
    // Driving
    DrivingModel: 'Default',
    ExperimentalMode: 'False',
    DrivingPersonality: 'Standard',
    DisengageOnAccelerator: 'True',
    LaneDepartureWarnings: 'False',
    GsmMetered: 'True',
    MadsEnabled: 'False',
    MadsSteeringMode: 'Remain Active',
    MadsMainCruiseAllowed: 'True',
    NeuralNetworkLateralControl: 'False',
    SelfTune: 'True',
    AdjustCameraOffset: 0,
    AutoLaneChangeTimer: 'Nudge',
    AutoLaneChangeBsmDelay: 'True',
    HyundaiLongitudinalTuning: 'Off',
    TorqueControlTuneVersion: 'Default',
    TeslaCoopSteering: 'False',
    VisionBasedTurnSpeedControl: 'True',
    SmartCruiseControlMap: 'False',
    SpeedLimitAssistMode: 'Information',
    SpeedLimitSource: 'Car First',
    SpeedLimitOffsetType: 'Fixed',
    SpeedLimitOffsetValue: 0,
    MapAdvisorySpeedLimit: 'True',
    CustomAccIncrements: 'False',
    CustomAccShortPressIncrement: 1,
    CustomAccLongPressIncrement: 5,
    GreenLightAlert: 'True',
    LeadDepartAlert: 'True',
    BlindSpotDetection: 'True',
    ShowTurnSignals: 'False',
    DisplayRoadName: 'True',
    ScreenBrightness: 'Auto',
    StandstillTimer: 'False',
    DisplayRocketFuelBar: 'False',
    SteeringArc: 'False',
    ChevronInfo: 'Off',
    DeveloperUIInfo: 'Off',
    RainbowMode: 'False',
    ToyotaEnforceFactoryLongitudinalControl: 'False',
    SubaruStopAndGo: 'False',
    SubaruStopAndGoManualParkingBrake: 'False',
    ToyotaStopAndGoHack: 'False',
    EnableSsh: 'False',
    EnableAdb: 'False',
    ShowAdvancedControls: 'False',
};

// ─── Step definitions ───
const STEPS: { id: WizardStepId; icon: string; label: string }[] = [
    { id: 'welcome', icon: '👋', label: 'Welcome' },
    { id: 'car', icon: '🚗', label: 'Your Car' },
    { id: 'expert', icon: '⚙️', label: 'Expert Mode' },
    { id: 'driving', icon: '🛞', label: 'Core Driving' },
    { id: 'steering', icon: '🎯', label: 'Steering & MADS' },
    { id: 'speed', icon: '⚡', label: 'Speed & Cruise' },
    { id: 'visuals', icon: '🎨', label: 'Visuals & HUD' },
    { id: 'review', icon: '📋', label: 'Review' },
    { id: 'export', icon: '📦', label: 'Export Config' },
];

// ─── Resolve settings metadata from toggles.json ───
function getSettingMeta(togglesData: any, modelsData: any, key: string): SettingMeta | null {
    if (!togglesData?.categories) return null;
    for (const cat of togglesData.categories) {
        for (const s of cat.settings) {
            if (s.key === key) {
                const meta = { ...s } as SettingMeta;
                if (AUTOMATIC_VEHICLE_CAPABILITIES.has(key)) return null;
                if (key === 'SubaruStopAndGoManualParkingBrake') {
                    meta.description = SUBARU_MANUAL_BRAKE_DESCRIPTION;
                    meta.userNote = SUBARU_MANUAL_BRAKE_DESCRIPTION;
                }
                if (key === 'DrivingModel' && !meta.options) {
                    const allModels = (modelsData?.categories as Array<{ models: Array<{ name: string }> }> || []).flatMap(c => c.models.map((m) => m.name));
                    meta.options = ['Default', ...allModels];
                }
                return meta;
            }
        }
    }
    return null;
}

// ─── Find car match from cars.json ───
function findCarMatch(carsData: any, make: string, model: string): CarMatch | null {
    if (!make || !model || !carsData?.vehicles) return null;
    const vehicles = (carsData as { vehicles: CarMatch[] }).vehicles;
    return vehicles.find(v =>
        v.make.toLowerCase() === make.toLowerCase() &&
        v.model.toLowerCase().includes(model.toLowerCase())
    ) || null;
}

// ─── Get unique car makes from cars.json ───
function getUniqueMakes(carsData: any): string[] {
    if (!carsData?.vehicles) return [];
    const vehicles = (carsData as { vehicles: CarMatch[] }).vehicles;
    const makes = [...new Set(vehicles.map(v => v.make))];
    return makes.sort();
}

function getModelsForMake(carsData: any, make: string): string[] {
    if (!carsData?.vehicles) return [];
    const vehicles = (carsData as { vehicles: CarMatch[] }).vehicles;
    return vehicles
        .filter(v => v.make.toLowerCase() === make.toLowerCase())
        .map(v => v.model);
}

// ─── Reusable UI Components ───

function WizardToggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
    return (
        <button
            type="button"
            className={`cw-toggle ${value ? 'active' : ''} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            onClick={() => !disabled && onChange(!value)}
            aria-pressed={value}
        />
    );
}

function WizardDropdown({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
    return (
        <select
            value={value}
            onChange={e => onChange(e.target.value)}
            className="cw-select w-full sm:w-auto sm:min-w-[160px] sm:max-w-[240px] min-w-0 bg-slate-800/40 border border-slate-700/50 rounded-lg px-3 py-2.5 sm:py-2 text-sm text-slate-200 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/30 outline-none transition-all hover:bg-slate-800/60"
        >
            {options.map(opt => (
                <option key={opt} value={opt}><TranslatedText text={opt} /></option>
            ))}
        </select>
    );
}

function WizardSlider({ value, min, max, step, unit, onChange }: { value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
    return (
        <div className="flex items-center gap-3 w-full">
            <input
                type="range"
                min={min} max={max} step={step || 1}
                value={value}
                onChange={e => onChange(Number(e.target.value))}
                className="cw-slider flex-1"
            />
            <span className="text-sm font-mono text-cyan-400 min-w-[48px] text-right">{value}<TranslatedText text={unit ? ` ${unit}` : ''} /></span>
        </div>
    );
}

function SettingCard({ settingKey, meta, value, onChange, config, isCommunityDefault, isAdvanced }: {
    settingKey: string;
    meta: SettingMeta | null;
    value: string | number;
    onChange: (key: string, value: string | number) => void;
    config: ConfigValues;
    isCommunityDefault?: boolean;
    isAdvanced?: boolean;
}) {
    const { t } = useLanguage();
    const [expanded, setExpanded] = useState(false);
    if (!meta) return null;

    const label = meta.label;
    const desc = meta.description || '';
    const isBool = meta.type === 'toggle';
    const isDropdown = meta.type === 'dropdown';
    const isSlider = meta.type === 'slider';
    const boolVal = String(value) === 'True' || String(value) === 'true';

    // Check dependencies
    if (meta.dependencies) {
        for (const dep of meta.dependencies) {
            const depVal = config[dep.key];
            if (depVal === 'False' || depVal === 'false' || depVal === 'Off' || depVal === undefined) {
                return null; // Hide if dependency not met
            }
        }
    }

    const sliderStep = meta.step ?? (meta.min !== undefined && meta.max !== undefined && (meta.max - meta.min) <= 2 ? 0.01 : 1);
    const stacksOnMobile = isDropdown || isSlider;
    const rawCommunityBadge = t('cw.badge.community') || 'Community';
    const communityBadgeLabel = rawCommunityBadge.startsWith('★') ? rawCommunityBadge : `★ ${rawCommunityBadge}`;

    return (
        <div className={`cw-setting-card rounded-xl border border-slate-700/50 bg-slate-800/40 p-4 ${isAdvanced ? 'border-l-2 border-l-purple-500/50' : ''}`}>
            <div className={`flex justify-between gap-3 ${stacksOnMobile ? 'flex-col sm:flex-row sm:items-start' : 'items-start'}`}>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-semibold text-slate-100"><TranslatedText text={label} /></h4>
                        {isCommunityDefault && (
                            <span className="cw-badge-community text-[10px] px-1.5 py-0.5 rounded-full font-medium whitespace-nowrap">{communityBadgeLabel}</span>
                        )}
                        {isAdvanced && (
                            <span className="cw-badge-advanced text-[10px] px-1.5 py-0.5 rounded-full font-medium whitespace-nowrap">{t('cw.badge.advanced') || 'Expert'}</span>
                        )}
                        {meta.warning && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full font-medium bg-red-500/20 border border-red-500/30 text-red-400 whitespace-nowrap">⚠ {t('toggles.warning') || 'Warning'}</span>
                        )}
                    </div>
                    {desc && (
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed line-clamp-2"><TranslatedText text={desc} /></p>
                    )}

                    {expanded && (
                        <div className="mt-3 space-y-2 animate-fade-in">
                            {meta.userNote && (
                                <div className="text-xs text-cyan-400/80 bg-cyan-500/5 rounded-lg px-3 py-2 border border-cyan-500/10">
                                    💡 <TranslatedText text={meta.userNote} />
                                </div>
                            )}
                            {meta.tradeoffs && meta.tradeoffs.length > 0 && (
                                <div className="text-xs text-slate-400 space-y-1">
                                    <span className="text-slate-300 font-medium"><TranslatedText text={"Tradeoffs:"} /></span>
                                    {meta.tradeoffs.map((t, i) => <p key={i} className="ml-2">• <TranslatedText text={t} /></p>)}
                                </div>
                            )}
                            {meta.warning && (
                                <div className="text-xs text-red-400/80 bg-red-500/5 rounded-lg px-3 py-2 border border-red-500/10">
                                    ⚠️ <TranslatedText text={meta.warning} />
                                </div>
                            )}
                        </div>
                    )}

                    <button
                        type="button"
                        onClick={() => setExpanded(!expanded)}
                        className="text-[11px] text-cyan-500 hover:text-cyan-400 mt-1.5 py-1 whitespace-nowrap transition-colors cursor-pointer"
                    >
                        <TranslatedText text={expanded ? (t('cw.lessInfo') || '▲ Less info') : (t('cw.moreInfo') || '▼ More info')} />
                    </button>
                </div>

                <div className={stacksOnMobile ? 'w-full sm:w-auto sm:flex-shrink-0' : 'flex-shrink-0'}>
                    {isBool && (
                        <WizardToggle value={boolVal} onChange={v => onChange(settingKey, v ? 'True' : 'False')} />
                    )}
                    {isDropdown && meta.options && (
                        <WizardDropdown value={String(value)} options={meta.options} onChange={v => onChange(settingKey, v)} />
                    )}
                    {isSlider && (
                        <div className="w-full sm:w-[180px]">
                            <WizardSlider
                                value={Number(value)}
                                min={meta.min ?? 0} max={meta.max ?? 100}
                                step={sliderStep}
                                unit={meta.unit}
                                onChange={v => onChange(settingKey, v)}
                            />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// ─── Step Components ───

function WelcomeStep({ onNext, syncedCarSummary }: { onNext: () => void; syncedCarSummary?: string | null }) {
    const { t } = useLanguage();

    return (
        <div className="cw-step-enter space-y-4 sm:space-y-6">
            <div className="text-center space-y-2 sm:space-y-3">
                <div className="inline-flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
                    <SlidersHorizontal className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                </div>
                <h1 className="text-2xl md:text-3xl font-bold text-slate-100 tracking-tight">
                    {t('cw.welcome.title') === 'cw.welcome.title' ? 'Config Wizard' : t('cw.welcome.title')}
                </h1>
                <p className="text-sm sm:text-base text-slate-400 max-w-lg mx-auto leading-relaxed">
                     <TranslatedText text={"Build a complete, device-ready sunnypilot configuration file in minutes. We'll guide you through every setting with community-tested recommendations for your specific vehicle."} /> </p>
                {syncedCarSummary && (
                    <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-4 py-1.5 text-xs font-medium text-cyan-200">
                        <CarFront className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                        <span><TranslatedText text="Pre-loaded from My Car:" /></span>
                        <strong className="text-white">{syncedCarSummary}</strong>
                    </div>
                )}
            </div>

            {/* Compact non-interactive value strip (avoids dead-click card look and keeps CTA above the fold on mobile) */}
            <ul className="max-w-2xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-5 border-y border-slate-800/80 py-2.5 sm:py-3.5">
                {[
                    { Icon: CarFront, title: 'Car-Aware Defaults', desc: 'Auto-loads community-tested settings for your vehicle' },
                    { Icon: ListChecks, title: 'Step-by-Step', desc: 'Every setting explained in plain English with context' },
                    { Icon: FileJson, title: 'Ready-to-Use JSON', desc: 'Download a file that works directly on your device' },
                ].map(({ Icon, title, desc }, i) => (
                    <li key={i} className="flex sm:flex-col items-start sm:items-center gap-3 sm:gap-1.5 text-left sm:text-center">
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800/70 text-cyan-400 shrink-0">
                            <Icon className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-200 leading-snug"><TranslatedText text={title} /></div>
                            <div className="text-xs text-slate-400 mt-0.5 leading-relaxed"><TranslatedText text={desc} /></div>
                        </div>
                    </li>
                ))}
            </ul>

            {/* Disclaimer */}
            <div className="max-w-2xl mx-auto rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 sm:p-4 space-y-2.5 text-left">
                <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                        <h3 className="text-sm font-semibold text-amber-300"><TranslatedText text={"Important Safety Disclaimer"} /></h3>
                        <p className="text-xs text-slate-300/90 mt-1 leading-relaxed">
                             <TranslatedText text={"sunnypilot is an open-source driver assistance system. It does NOT make your car autonomous. You must always keep your hands on the wheel and eyes on the road. Settings generated by this wizard are community recommendations — not guarantees. Always start with conservative settings and test in safe conditions."} /> </p>
                    </div>
                </div>
                <p className="pl-6.5 text-xs font-medium text-amber-300/90 pt-2 border-t border-amber-500/20">
                    <TranslatedText text={"By using this builder you accept the safety terms above."} />
                </p>
            </div>

            <div className="flex justify-center">
                <button
                    type="button"
                    onClick={onNext}
                    className="w-full sm:w-auto min-h-12 px-8 py-3 rounded-xl font-semibold text-sm active:scale-[0.98] transition-[color,background-color,transform] inline-flex items-center justify-center gap-2 bg-cyan-600 hover:bg-cyan-500 text-white shadow-lg shadow-cyan-950/40 cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
                >
                    <span><TranslatedText text={"Get Started →"} /></span>
                </button>
            </div>
        </div>
    );
}

function CarStep({ 
    config, 
    onChange, 
    onNext, 
    onBack,
    carsData,
}: { 
    config: ConfigValues; 
    onChange: (key: string, value: string | number) => void; 
    onNext: () => void; 
    onBack: () => void;
    carsData: any;
}) {
  const tx = useTextTranslation();
    const { t } = useLanguage();
    const makes = useMemo(() => {
        const base = getUniqueMakes(carsData);
        const currentMake = String(config.make || '').trim();
        if (currentMake && currentMake !== 'Other' && !base.some(m => m.toLowerCase() === currentMake.toLowerCase())) {
            return [...base, currentMake].sort().concat('Other');
        }
        return [...base, 'Other'];
    }, [carsData, config.make]);
    const models = useMemo(() => {
        if (!config.make) return [];
        const base = getModelsForMake(carsData, config.make as string);
        const currentModel = String(config.model || '').trim();
        if (currentModel && !base.some(m => m.toLowerCase() === currentModel.toLowerCase())) {
            return [currentModel, ...base];
        }
        return base;
    }, [config.make, config.model, carsData]);
    const carMatch = useMemo(() => findCarMatch(carsData, config.make as string, config.model as string), [carsData, config.make, config.model]);

    return (
        <div className="cw-step-enter space-y-6">
            <div className="text-center space-y-2">
                <div className="text-4xl">🚗</div>
                <h2 className="text-xl md:text-2xl font-bold text-slate-100">{t('cw.step.car.yourVehicle') || 'Your Vehicle'}</h2>
                <p className="text-sm text-slate-400">{t('cw.step.car.selectToLoad') || 'Select your vehicle to load community-recommended settings'}</p>
            </div>

            <div className="max-w-xl mx-auto space-y-4">
                {/* Make */}
                <div className="space-y-1.5">
                    <label className="text-sm font-medium text-slate-300">{t('cw.step.car.makeLabel') || 'Car Make'}</label>
                    <select
                        value={config.make}
                        onChange={e => { onChange('make', e.target.value); onChange('model', ''); }}
                        className="cw-select w-full bg-slate-800/40 border border-slate-700/50 rounded-lg px-3 py-2.5 text-sm text-slate-200 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/30 outline-none transition-all hover:bg-slate-800/60"
                    >
                        <option value="">{t('cw.step.car.selectMakePlaceholder') || 'Select make...'}</option>
                        {makes.map(m => {
                            // Only a make that owns its count gets a device figure; the rest
                            // would be showing their parent company's number.
                            const fleet = getFleetAttribution(m);
                            const suffix = !fleet ? ''
                                : fleet.isGroupTotal
                                    ? `(${fleet.groupName} group)`
                                    : `(${formatDeviceCount(fleet.stat.totalDevices, true)} active devices)`;
                            return (
                                <option key={m} value={m}>
                                    <TranslatedText text={m} /> <TranslatedText text={suffix} />
                                </option>
                            );
                        })}
                    </select>

                    {/* Brand Fleet Insight */}
                    {(() => {
                        const fleet = getFleetAttribution(config.make as string);
                        if (!fleet) return null;
                        const bStat = fleet.stat;
                        const topBranch = Object.entries(bStat.branches).sort((a, b) => b[1] - a[1])[0];
                        return (
                            <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-between text-xs text-slate-300 mt-2">
                                <span className="flex items-center gap-1.5 font-medium">
                                    <span>⚡</span> {t('cw.step.car.activeDevicesInFleet', { count: formatDeviceCount(bStat.totalDevices), brand: fleet.isGroupTotal ? `${fleet.groupName} group` : fleet.groupName }) || `${formatDeviceCount(bStat.totalDevices)} active ${fleet.groupName}${fleet.isGroupTotal ? ' group' : ''} devices in fleet`}
                                </span>
                                {topBranch && (
                                    <span className="text-[11px] text-cyan-300 font-mono">
                                        {t('cw.step.car.popularBranch') || 'Popular branch:'} <strong><TranslatedText text={topBranch[0]} /></strong>
                                    </span>
                                )}
                            </div>
                        );
                    })()}
                </div>

                {/* Model */}
                {config.make && config.make !== 'Other' && models.length > 0 && (
                    <div className="space-y-1.5 animate-fade-in">
                        <label className="text-sm font-medium text-slate-300">{t('cw.car.model') || 'Model'}</label>
                        <select
                            value={config.model}
                            onChange={e => onChange('model', e.target.value)}
                            className="cw-select w-full bg-slate-800/40 border border-slate-700/50 rounded-lg px-3 py-2.5 text-sm text-slate-200 focus:border-cyan-500 outline-none transition-all hover:bg-slate-800/60"
                        >
                            <option value="">{t('cw.step.car.selectModelPlaceholder') || 'Select model...'}</option>
                            {models.map(m => <option key={m} value={m}>{vehicleModelLabel(m, tx)}</option>)}
                        </select>
                    </div>
                )}

                {/* Manual model input for Other or custom */}
                {(config.make === 'Other' || (config.make && models.length === 0)) && (
                    <div className="space-y-1.5 animate-fade-in">
                        <label className="text-sm font-medium text-slate-300">{t('cw.step.car.modelManual') || 'Model (manual)'}</label>
                        <input
                            type="text"
                            value={config.model}
                            onChange={e => onChange('model', e.target.value)}
                            placeholder={tx("e.g. Corolla")}
                            className="w-full bg-slate-800/40 border border-slate-700/50 rounded-lg px-3 py-2.5 text-sm text-slate-200 focus:border-cyan-500 outline-none transition-all hover:bg-slate-800/60"
                        />
                    </div>
                )}

                {/* Year */}
                <div className="space-y-1.5">
                    <label className="text-sm font-medium text-slate-300">{t('cw.car.year') || 'Year'}</label>
                    <input
                        type="number"
                        value={config.year}
                        onChange={e => onChange('year', Number(e.target.value))}
                        min={2015} max={2027}
                        className="w-full bg-slate-800/40 border border-slate-700/50 rounded-lg px-3 py-2.5 text-sm text-slate-200 focus:border-cyan-500 outline-none transition-all hover:bg-slate-800/60"
                    />
                </div>

                {/* Device */}
                <div className="space-y-1.5">
                    <label className="text-sm font-medium text-slate-300">{t('cw.step.car.deviceLabel') || 'Comma Device'}</label>
                    <div className="cw-segmented">
                        <div className="cw-segmented-indicator" data-index={['comma 3', 'comma 3X', 'comma 4'].indexOf(config.device as string)} />
                        {[
                            { value: 'comma 3', label: 'comma 3', sub: 'Legacy' },
                            { value: 'comma 3X', label: 'comma 3X', sub: 'Popular' },
                            { value: 'comma 4', label: 'comma 4', sub: 'Latest' },
                        ].map(d => (
                            <button
                                key={d.value}
                                type="button"
                                className={`cw-segmented-btn active:scale-[0.98] transition-transform ${config.device === d.value ? 'active' : ''}`}
                                onClick={() => onChange('device', d.value)}
                            >
                                <span><TranslatedText text={d.label} /></span>
                                <span className="cw-seg-sub"><TranslatedText text={d.sub} /></span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Car match banner */}
                {carMatch && (
                    <div className="animate-fade-in rounded-xl border border-green-500/30 bg-green-500/5 p-4 space-y-2">
                        <div className="flex items-center gap-2">
                            <span className="text-lg">✅</span>
                            <span className="text-sm font-semibold text-green-400">{t('cw.car.found') || 'Vehicle found in community database!'}</span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed"><TranslatedText text={carMatch.communityConsensus} /></p>
                        <p className="text-xs text-cyan-400">{t('cw.step.car.preloaded') || 'Community settings have been pre-loaded into your config.'}</p>
                    </div>
                )}
            </div>

            <div className="flex justify-between max-w-xl mx-auto">
                <button onClick={onBack} className="px-6 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:text-slate-100 border border-slate-700 hover:border-slate-500 active:scale-[0.98] transition-all">
                    {t('cw.nav.back') || '← Back'}
                </button>
                <button 
                    onClick={onNext}
                    disabled={!config.make || !String(config.model || '').trim()}
                    className={`px-8 py-2.5 rounded-xl font-semibold text-sm transition-all ${
                        !config.make || !String(config.model || '').trim()
                        ? 'bg-slate-700 text-slate-400 cursor-not-allowed opacity-50'
                        : 'bg-gradient-to-r from-cyan-500 to-cyan-600 text-white hover:from-cyan-400 hover:to-cyan-500 shadow-lg shadow-cyan-500/20 active:scale-[0.98]'
                    }`}
                >
                    {t('cw.nav.next') || 'Next →'}
                </button>
            </div>
        </div>
    );
}

function SettingsStep({ 
    title, 
    icon, 
    description, 
    settingKeys, 
    config, 
    onChange, 
    onNext, 
    onBack, 
    isAdvancedMode, 
    communityKeys,
    togglesData,
    modelsData,
    vehicleMake,
}: {
    title: string; icon: string; description: string;
    settingKeys: string[];
    config: ConfigValues;
    onChange: (key: string, value: string | number) => void;
    onNext: () => void; onBack: () => void;
    isAdvancedMode: boolean;
    communityKeys: Set<string>;
    togglesData: any;
    modelsData: any;
    vehicleMake: string;
}) {
    const { t } = useLanguage();
    // Split settings into beginner/advanced
    const advancedSettingKeys = useMemo(() => new Set([
        'NeuralNetworkLateralControl', 'SelfTune', 'AdjustCameraOffset',
        'HyundaiLongitudinalTuning', 'TorqueControlTuneVersion', 'TeslaCoopSteering',
        'SmartCruiseControlMap', 'SpeedLimitSource', 'SpeedLimitOffsetType', 'SpeedLimitOffsetValue',
        'CustomAccIncrements', 'CustomAccShortPressIncrement', 'CustomAccLongPressIncrement',
        'DeveloperUIInfo', 'ChevronInfo', 'StandstillTimer', 'DisplayRocketFuelBar', 'SteeringArc',
        'RainbowMode', 'AutoLaneChangeBsmDelay', 'MapAdvisorySpeedLimit',
        'ToyotaEnforceFactoryLongitudinalControl', 'ToyotaStopAndGoHack', 'SubaruStopAndGo', 'SubaruStopAndGoManualParkingBrake',
        'GsmMetered',
        'UseMetricUnits', 'QuietMode', 'Language', 'OnroadUploads',
        'AlwaysOnDriverMonitor', 'RecordUploadDriverCamera', 'RecordUploadMicAudio',
        'GsmApn', 'GsmRoaming', 'QuickBoot', 'DisablePowerDown',
        'AlphaLongitudinal', 'DisableUpdates', 'EnableSsh', 'EnableAdb',
    ]), []);

    const visibleSettings = settingKeys.filter(key => {
        if (!isSettingApplicableToMake(key, vehicleMake)) return false;
        if (!isAdvancedMode && advancedSettingKeys.has(key)) return false;
        return true;
    });

    return (
        <div className="cw-step-enter space-y-5">
            <div className="text-center space-y-2">
                <div className="text-4xl"><TranslatedText text={icon} /></div>
                <h2 className="text-xl md:text-2xl font-bold text-slate-100"><TranslatedText text={title} /></h2>
                <p className="text-sm text-slate-400"><TranslatedText text={description} /></p>
            </div>

            <div className="max-w-2xl mx-auto space-y-3">
                {visibleSettings.map(key => {
                    const meta = getSettingMeta(togglesData, modelsData, key);
                    return (
                        <SettingCard
                            key={key}
                            settingKey={key}
                            meta={meta}
                            value={config[key]}
                            onChange={onChange}
                            config={config}
                            isCommunityDefault={communityKeys.has(key)}
                            isAdvanced={advancedSettingKeys.has(key)}
                        />
                    );
                })}
                {visibleSettings.length === 0 && (
                    <div className="text-center text-sm text-slate-500 py-8"><TranslatedText text={"No settings in this category match your current configuration."} /></div>
                )}
            </div>

            <div className="flex justify-between max-w-2xl mx-auto">
                <button onClick={onBack} className="px-6 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:text-slate-100 border border-slate-700 hover:border-slate-500 active:scale-[0.98] transition-all">
                    {t('cw.nav.back') || '← Back'}
                </button>
                <button onClick={onNext}
                    className="px-8 py-2.5 rounded-xl font-semibold text-sm bg-gradient-to-r from-cyan-500 to-cyan-600 text-white hover:from-cyan-400 hover:to-cyan-500 shadow-lg shadow-cyan-500/20 active:scale-[0.98] transition-all">
                    {t('cw.nav.next') || 'Next →'}
                </button>
            </div>
        </div>
    );
}

function ReviewStep({
    config,
    onBack,
    onNext,
    onChange,
    togglesData,
    modelsData,
}: {
    config: ConfigValues;
    onBack: () => void;
    onNext: () => void;
    onChange: (key: string, value: string | number) => void;
    togglesData: any;
    modelsData: any;
}) {
    const { t } = useLanguage();
    const groupedSettings: { name: string; settings: { key: string; val: string | number | boolean | undefined; meta: SettingMeta | null }[] }[] = [];
    const excludeKeys = new Set(['make', 'model', 'year', 'device']);
    
    if (togglesData?.categories) {
        for (const cat of togglesData.categories) {
            const catSettings = [];
            for (const rawMeta of cat.settings) {
                const meta = getSettingMeta(togglesData, modelsData, rawMeta.key);
                if (meta && meta.key in config && !excludeKeys.has(meta.key) && isSettingApplicableToMake(meta.key, config.make)) {
                    catSettings.push({ key: meta.key, val: config[meta.key as keyof ConfigValues], meta });
                }
            }
            if (catSettings.length > 0) {
                groupedSettings.push({ name: cat.name, settings: catSettings });
            }
        }
    }
    
    const matchedKeys = new Set(groupedSettings.flatMap(g => g.settings.map(s => s.key)));
    const orphans = [];
    for (const [k, v] of Object.entries(config)) {
        if (!excludeKeys.has(k) && !matchedKeys.has(k) && isSettingApplicableToMake(k, config.make)) {
            orphans.push({ key: k, val: v, meta: null });
        }
    }
    if (orphans.length > 0) {
        groupedSettings.push({ name: "OTHER", settings: orphans });
    }

    const renderControl = (key: string, value: string | number | boolean | undefined, meta: SettingMeta | null) => {
        if (meta?.type === 'toggle' || value === 'True' || value === 'False' || value === 'true' || value === 'false') {
            const isOn = String(value).toLowerCase() === 'true';
            return (
                <button 
                    onClick={() => onChange(key, isOn ? 'False' : 'True')}
                    className="flex items-center justify-between w-full text-xs font-sans font-medium hover:opacity-80 transition-opacity text-left"
                >
                    <span className={isOn ? 'text-slate-100' : 'text-slate-500'}><TranslatedText text={isOn ? '✓ ON' : '✗ OFF'} /></span>
                </button>
            );
        }
        if (meta?.type === 'dropdown' && meta.options) {
            return (
                <select 
                    value={String(value)} 
                    onChange={e => onChange(key, e.target.value)}
                    className="bg-transparent text-xs font-sans font-medium text-slate-200 outline-none w-full cursor-pointer hover:text-cyan-400"
                >
                    {meta.options.map(opt => (
                        <option key={opt} value={opt} className="bg-slate-800 text-slate-100"><TranslatedText text={opt} /></option>
                    ))}
                </select>
            );
        }
        if (meta?.type === 'slider' || typeof value === 'number') {
            return (
                <div className="flex items-center gap-1 w-full">
                    <input 
                        type="number"
                        value={value === undefined ? '' : Number(value)}
                        onChange={e => onChange(key, Number(e.target.value))}
                        className="bg-transparent text-xs font-sans font-medium text-slate-200 outline-none w-full hover:text-cyan-400 focus:text-cyan-400"
                        step={meta?.step ?? (meta?.min !== undefined && meta?.max !== undefined && (meta.max - meta.min) <= 2 ? 0.01 : 1)}
                        min={meta?.min}
                        max={meta?.max}
                    />
                    {meta?.unit && <span className="text-xs text-slate-500"><TranslatedText text={meta.unit} /></span>}
                </div>
            );
        }
        return (
            <input 
                type="text"
                value={String(value)}
                onChange={e => onChange(key, e.target.value)}
                className="bg-transparent text-xs font-sans font-medium text-slate-200 outline-none w-full hover:text-cyan-400 focus:text-cyan-400"
            />
        );
    };

    let totalExported = 0;
    groupedSettings.forEach(g => { totalExported += g.settings.length; });

    return (
        <div className="cw-step-enter space-y-6">
            <div className="text-center space-y-2">
                <div className="text-4xl px-2">📋</div>
                <h2 className="text-xl md:text-2xl font-bold text-slate-100">{t('cw.review.title') || 'Review Settings'}</h2>
                <p className="text-sm text-slate-400">{t('cw.review.desc') || `Review and adjust your ${totalExported} settings before exporting`}</p>
            </div>

            <div className="max-w-2xl mx-auto space-y-6">
                {groupedSettings.map(group => (
                    <div key={group.name} className="space-y-2">
                        <div className="text-[10px] uppercase tracking-widest text-slate-400 font-sans"><TranslatedText text={group.name} /></div>
                        <div className="border border-slate-700/50 rounded-lg overflow-hidden bg-slate-800/20 divide-y divide-slate-700/50">
                            {group.settings.map(s => (
                                <div key={s.key} className="flex min-h-[36px]">
                                    <div className="w-1/2 px-4 py-2 border-r border-slate-700/50 text-slate-300 text-xs font-sans flex items-center">
                                        <TranslatedText text={s.meta?.label || s.key} />
                                    </div>
                                    <div className="w-1/2 px-4 py-2 flex items-center bg-slate-800/40">
                                        {renderControl(s.key, s.val, s.meta)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>

            <div className="flex justify-between max-w-2xl mx-auto pt-4">
                <button onClick={onBack} className="px-6 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:text-slate-100 border border-slate-700 hover:border-slate-500 active:scale-[0.98] transition-all">
                    {t('cw.nav.back') || '← Back'}
                </button>
                <button onClick={onNext}
                    className="px-8 py-2.5 rounded-xl font-semibold text-sm bg-gradient-to-r from-cyan-500 to-cyan-600 text-white hover:from-cyan-400 hover:to-cyan-500 shadow-lg shadow-cyan-500/20 active:scale-[0.98] transition-all">
                    {t('cw.nav.next') || 'Next: Export →'}
                </button>
            </div>
        </div>
    );
}

function ExportStep({ config, onBack, onRestart }: { config: ConfigValues; onBack: () => void; onRestart: () => void }) {
    const { t, tx } = useLanguage();
    const [copied, setCopied] = useState(false);
    const [showJson, setShowJson] = useState(false);
    const previewRef = useRef<HTMLPreElement>(null);

    // Build export object in the sunnylink-standard format (exportVersion 1)
    const exportObj = useMemo(() => buildSunnylinkExport(config), [config]);

    const jsonStr = useMemo(() => JSON.stringify(exportObj, null, 2), [exportObj]);

    const handleDownload = useCallback(() => {
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;

        const makeSafe = String(config.make || '').replace(/[^a-zA-Z0-9]/g, '');
        const modelSafe = String(config.model || '').replace(/[^a-zA-Z0-9]/g, '');
        const dateStr = new Date().toISOString().split('T')[0];

        let filename = `SunnyLink-${dateStr}.json`;
        if (makeSafe && modelSafe) {
            filename = `SunnyLink-${makeSafe}-${modelSafe}-${dateStr}.json`;
        } else if (makeSafe) {
            filename = `SunnyLink-${makeSafe}-${dateStr}.json`;
        }

        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }, [jsonStr, config.make, config.model]);

    const handleCopy = useCallback(async () => {
        try {
            await navigator.clipboard.writeText(jsonStr);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch { /* fallback - select text */ }
    }, [jsonStr]);

    // Count changed settings
    const changedCount = useMemo(() => {
        const excludeKeys = new Set(['make', 'model', 'year', 'device']);
        let count = 0;
        for (const [key, val] of Object.entries(config)) {
            if (excludeKeys.has(key) && val !== DEFAULT_CONFIG[key]) continue;
            if (!excludeKeys.has(key) && val !== DEFAULT_CONFIG[key]) count++;
        }
        return count;
    }, [config]);

    return (
        <div className="cw-step-enter space-y-6">
            <div className="text-center space-y-2">
                <div className="text-4xl">📦</div>
                <h2 className="text-xl md:text-2xl font-bold text-slate-100">{t('cw.step.export.title') || 'Your Config is Ready!'}</h2>
                <p className="text-sm text-slate-400">
                    <TranslatedText text={config.make && config.model
                        ? `${config.year} ${config.make} ${vehicleModelLabel(config.model, tx)} — ${changedCount} customized settings`
                        : `${changedCount} customized settings`} />
                </p>
            </div>

            {/* Summary cards */}
            <div className="max-w-2xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                    { label: t('cw.car.make') || 'Vehicle', value: config.make && config.model ? `${config.make} ${vehicleModelLabel(config.model, tx)}` : 'Custom' },
                    { label: t('cw.car.device') || 'Device', value: config.device },
                    { label: t('cw.car.model') || 'Model', value: config.DrivingModel },
                    { label: 'MADS', value: config.MadsEnabled === 'True' ? 'On' : 'Off' },
                ].map((s, i) => (
                    <div key={i} className="rounded-xl border border-slate-700/50 bg-slate-800/40 p-3 text-center">
                        <div className="text-[10px] text-slate-500 uppercase tracking-wider"><TranslatedText text={s.label} /></div>
                        <div className="text-sm font-semibold text-slate-200 mt-1 truncate">{s.value}</div>
                    </div>
                ))}
            </div>

            {/* Action buttons */}
            <div className="max-w-2xl mx-auto flex flex-col sm:flex-row gap-3 flex-wrap justify-center">
                <button onClick={handleDownload}
                    className="px-8 py-3 rounded-xl font-semibold text-sm bg-gradient-to-r from-cyan-500 to-cyan-600 text-white hover:from-cyan-400 hover:to-cyan-500 shadow-lg shadow-cyan-500/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2">
                    ⬇️ {t('cw.export.download') || 'Download JSON Config'}
                </button>
            </div>

            {/* JSON preview toggle */}
            <div className="max-w-2xl mx-auto">
                <button onClick={() => setShowJson(!showJson)}
                    className="text-sm text-cyan-500 hover:text-cyan-400 transition-colors flex items-center gap-1 mx-auto">
                    <TranslatedText text={showJson ? (t('cw.export.hideJson') || '▲ Hide') : (t('cw.export.showJson') || '▼ Show')} />  <TranslatedText text={"JSON Preview"} /> </button>
                {showJson && (
                    <div className="mt-3 animate-fade-in relative">
                        <div className="absolute top-3 right-3 z-10">
                            <button onClick={handleCopy}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/90 backdrop-blur-sm text-slate-300 hover:text-slate-100 hover:bg-slate-700 border border-slate-600 transition-all flex items-center justify-center gap-1.5 shadow-lg">
                                <TranslatedText text={copied ? (t('cw.export.copied') || '✅ Copied!') : (t('cw.export.copy') || '📋 Copy JSON')} />
                            </button>
                        </div>
                        <pre ref={previewRef}
                            className="cw-json-preview bg-slate-900 border border-slate-700 rounded-xl p-4 overflow-x-auto max-h-96 text-slate-300">
                            <TranslatedText text={jsonStr} />
                        </pre>
                    </div>
                )}
            </div>

            {/* Site-wide car context confirmation */}
            {config.make && config.model && config.make !== 'Other' && (
                <div className="max-w-2xl mx-auto rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-center text-xs text-cyan-200">
                    <TranslatedText text="Your car context is synced across the wiki:" />{' '}
                    <strong className="text-white">{config.year} {config.make} {config.model}{config.device ? ` · ${config.device}` : ''}</strong>
                </div>
            )}

            {/* How to use */}
            <div className="max-w-2xl mx-auto rounded-xl border border-slate-700/50 bg-slate-800/30 p-4 space-y-2">
                <h3 className="text-sm font-semibold text-slate-200">{t('cw.export.howTo.title') || 'How to use this file'}</h3>
                <ol className="text-xs text-slate-400 space-y-1.5 list-decimal list-inside">
                    <li><TranslatedText text={"Sign in at"} /> <a href="https://sunnylink.ai" target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:text-cyan-300"><TranslatedText text={"sunnylink.ai"} /></a></li>
                    <li><TranslatedText text={"On the Overview page, click"} /> <span className="text-slate-200 font-medium"><TranslatedText text={"Open Migration Wizard"} /></span></li>
                    <li><TranslatedText text={"Select your device from the list"} /></li>
                    <li><TranslatedText text={"Follow the steps to upload your"} /> <code className="text-cyan-400 bg-slate-800 px-1 rounded text-[11px]"><TranslatedText text={".json"} /></code>  <TranslatedText text={"config file"} /></li>
                </ol>
            </div>

            {/* Navigation */}
            <div className="flex justify-between max-w-2xl mx-auto">
                <button onClick={onBack} className="px-6 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:text-slate-100 border border-slate-700 hover:border-slate-500 active:scale-[0.98] transition-all">
                    {t('cw.nav.back') || '← Back'}
                </button>
                <button onClick={onRestart}
                    className="px-6 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:text-slate-100 border border-slate-700 hover:border-slate-500 active:scale-[0.98] transition-all">
                    🔄 {t('cw.nav.startOver') || 'Start Over'}
                </button>
            </div>


        </div>
    );
}

// ─── Progress Bar ───
function ProgressBar({ currentStep, steps }: { currentStep: number; steps: Array<{ id: string; icon: string; label: string }> }) {
    const { t } = useLanguage();
    return (
        <div className="w-full pt-2 pb-6">
            {/* Desktop Progress Bar (hidden on mobile) */}
            <div className="hidden lg:block">
                {/* The Track with Segments and Dot */}
                <div className="relative h-2 mb-4 flex items-center">
                    {/* Segments container */}
                    <div className="flex w-full gap-1.5 h-full relative z-0">
                        {steps.map((_, i) => (
                            <div
                                key={i}
                                className={`flex-[1_1_0%] h-full relative rounded-full transition-colors duration-700 ${i <= currentStep ? 'bg-[#22d3ee] shadow-[0_0_8px_rgba(34,211,238,0.5)]' : 'bg-slate-800'
                                    }`}
                            >
                                {/* Dot indicator strictly locked to the right side of the currently active segment */}
                                {i === currentStep && (
                                    <div className="absolute top-1/2 right-0 -translate-y-1/2 translate-x-1/2 w-4 h-4 bg-[#22d3ee] rounded-full border-2 border-slate-900 shadow-[0_0_12px_rgba(34,211,238,0.8)] z-10 transition-all duration-300" />
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                {/* Step Labels - Left Aligned to each Segment */}
                <div className="flex w-full gap-1.5 pb-2">
                    {steps.map((s, i) => (
                        <div
                            key={s.id}
                            className={`flex-[1_1_0%] flex flex-col items-start pt-1 transition-all duration-300 ${i <= currentStep ? 'opacity-100' : 'opacity-40'
                                }`}
                        >
                            {/* Icon positioned slightly smaller/tighter to match a cleaner aesthetic */}
                            <span className="text-xl leading-none mb-1.5"><TranslatedText text={s.icon} /></span>
                            <span className={`text-[10px] leading-[1.2] font-bold tracking-wider uppercase whitespace-normal break-words w-full ${i <= currentStep ? 'text-cyan-400' : 'text-slate-400'
                                }`}>
                                <TranslatedText text={s.label} />
                            </span>
                        </div>
                    ))}
                </div>
            </div>

            {/* Mobile / Tablet Summary (hidden on large desktop) */}
            <div className="lg:hidden flex flex-col">
                <div className="relative h-[4px] mb-4 flex items-center w-full">
                    <div className="flex w-full gap-1 h-full z-0">
                        {steps.map((_, i) => (
                            <div key={i} className={`flex-[1_1_0%] h-full rounded-full transition-colors duration-700 ${i <= currentStep ? 'bg-[#22d3ee] shadow-[0_0_6px_rgba(34,211,238,0.4)]' : 'bg-slate-800'}`} />
                        ))}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 text-[10px] font-bold">
                        {currentStep + 1}
                    </span>
                    <span className="text-slate-200 text-sm font-semibold"><TranslatedText text={steps[currentStep].icon} /> <TranslatedText text={steps[currentStep].label} /></span>
                </div>
                <div className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">{t('cw.stepOf', { current: currentStep + 1, total: steps.length }) || `Step ${currentStep + 1} of ${steps.length}`}</div>
            </div>
        </div>
    );
}

// ─── Main Orchestrator ───
export default function ConfigWizard() {
    const { t } = useLanguage();
    const togglesData = useTranslatedToggles();
    const carsData = useTranslatedCars();
    const modelsData = useTranslatedModels();
    const myCar = useMyCar();

    const [currentStepId, setCurrentStepId] = useState<WizardStepId>('welcome');
    const [isAdvancedMode, setIsAdvancedMode] = useState(false);
    const [config, setConfig] = useState<ConfigValues>({ ...DEFAULT_CONFIG });
    const [communityKeys, setCommunityKeys] = useState<Set<string>>(new Set());
    const containerRef = useRef<HTMLDivElement>(null);
    const lastExternalCarKeyRef = useRef<string | null>(null);
    const lastSavedCarKeyRef = useRef<string | null>(null);

    // 1. Transpose saved "My Car" into ConfigWizard automatically (on mount & external My Car updates)
    useEffect(() => {
        if (!myCar) return;
        const extKey = `${myCar.vehicleId}|${myCar.year}|${myCar.device ?? ''}`;
        if (lastExternalCarKeyRef.current === extKey) return;
        lastExternalCarKeyRef.current = extKey;

        const communityVehicles = ((carsData as { vehicles?: CarMatch[] })?.vehicles ?? []);
        const mapped = resolveWizardCarFromMyCar(myCar, communityVehicles);
        const savedKey = `${mapped.make.toLowerCase()}|${mapped.model.toLowerCase()}|${mapped.year}|${mapped.device ?? ''}`;
        lastSavedCarKeyRef.current = savedKey;

        setConfig(prev => {
            const next: ConfigValues = {
                ...prev,
                make: mapped.make,
                model: mapped.model,
                year: mapped.year,
                device: mapped.device ?? prev.device,
            };
            return resetInapplicableVehicleSettings(next, DEFAULT_CONFIG, mapped.make);
        });
    }, [myCar, carsData]);

    // 2. Sync ConfigWizard vehicle selection back to site-wide "My Car" so the whole wiki tracks this car
    useEffect(() => {
        const make = String(config.make || '').trim();
        const model = String(config.model || '').trim();
        const year = Number(config.year);
        const device = String(config.device || '').trim();
        if (!make || !model || make === 'Other' || !Number.isFinite(year)) return;

        const wizardKey = `${make.toLowerCase()}|${model.toLowerCase()}|${year}|${device}`;
        if (lastSavedCarKeyRef.current === wizardKey) return;

        const nextMyCar = buildMyCarFromWizard({ make, model, year, device });
        if (!nextMyCar) return;

        lastSavedCarKeyRef.current = wizardKey;
        lastExternalCarKeyRef.current = `${nextMyCar.vehicleId}|${nextMyCar.year}|${nextMyCar.device ?? ''}`;
        saveMyCar(nextMyCar);
    }, [config.make, config.model, config.year, config.device]);

    const syncedCarSummary = myCar
        ? `${myCar.year} ${myCar.vehicle.make} ${myCar.vehicle.model}${myCar.device ? ` · ${myCar.device}` : ''}`
        : null;

    const stepsLabels: Record<string, string> = {
        welcome: t('cw.welcome.title') || 'Welcome',
        car: t('cw.car.make') || 'Car',
        expert: t('cw.mode.advanced') || 'Expert Mode',
        driving: t('cw.step.driving.title') || 'Core Driving',
        steering: t('cw.step.steering.title') || 'Steering & MADS',
        speed: t('cw.step.speed.title') || 'Speed & Cruise',
        visuals: t('cw.step.visuals.title') || 'Visuals & HUD',
        review: t('cw.review.title') || 'Review',
        export: t('cw.step.export.title') || 'Export Config',
    };

    // Dynamic steps list
    const activeSteps = useMemo(() => {
        return STEPS
            .filter(s => s.id !== 'expert' || isAdvancedMode)
            .map(s => ({
                ...s,
                label: stepsLabels[s.id] || s.label,
            }));
    }, [isAdvancedMode, stepsLabels]);

    const stepIndex = useMemo(() => {
        const idx = activeSteps.findIndex(s => s.id === currentStepId);
        return idx >= 0 ? idx : 0;
    }, [activeSteps, currentStepId]);

    const enforceDependencies = useCallback((currentConfig: ConfigValues) => {
        const newConfig = { ...currentConfig };
        let changed = false;

        // 1. Process toggles.json dependencies
        if (togglesData?.categories) {
            for (const cat of togglesData.categories) {
                for (const s of cat.settings) {
                    const sMeta = s as SettingMeta;
                    if (sMeta.dependencies) {
                        const targetKey = sMeta.key;
                        if (targetKey in newConfig) {
                            const depsMet = sMeta.dependencies.every((dep: { key: string }) => {
                                const val = newConfig[dep.key];
                                return val !== undefined && val !== 'False' && val !== 'Off';
                            });

                            if (!depsMet) {
                                const defVal = DEFAULT_CONFIG[targetKey] !== undefined ? DEFAULT_CONFIG[targetKey] : 'False';
                                if (newConfig[targetKey] !== defVal && newConfig[targetKey] !== 'False') {
                                    newConfig[targetKey] = defVal;
                                    changed = true;
                                }
                            }
                        }
                    }
                }
            }
        }

        // 2. Custom mutually exclusive pairings (Disallowed settings)
        // NNLC disables Torque Tune variables entirely
        if (newConfig.NeuralNetworkLateralControl === 'True') {
            if (newConfig.SelfTune !== 'False') { newConfig.SelfTune = 'False'; changed = true; }
            if (newConfig.TorqueControlTuneVersion !== 'Default') { newConfig.TorqueControlTuneVersion = 'Default'; changed = true; }
        }

        // Return the modified config if changes were made, otherwise return null indicating stable
        return changed ? newConfig : null;
    }, [togglesData]);

    // Apply car match defaults when car changes
    useEffect(() => {
        const match = findCarMatch(carsData, config.make as string, config.model as string);
        if (match && match.bestSettings) {
            const newConfig = { ...config };
            const newCommunityKeys = new Set<string>();

            // Map car bestSettings keys to config keys
            const keyMap: Record<string, string> = {
                drivingModel: 'DrivingModel',
                experimentalMode: 'ExperimentalMode',
                mads: 'MadsEnabled',
            };

            for (const [bsKey, bsVal] of Object.entries(match.bestSettings)) {
                const configKey = keyMap[bsKey] || bsKey;
                if (configKey in DEFAULT_CONFIG) {
                    if (configKey === 'MadsEnabled') {
                        newConfig[configKey] = /^(off|false|optional|vehicle)/i.test(bsVal) ? 'False' : 'True';
                    } else if (configKey === 'ExperimentalMode') {
                        newConfig[configKey] = /^(true|enabled|always on|recommended)/i.test(bsVal) ? 'True' : 'False';
                    } else {
                        newConfig[configKey] = bsVal;
                    }
                    newCommunityKeys.add(configKey);
                }
            }

            // Waterfall dependency enforcement for loaded settings
            let stable = false;
            let iterations = 0;
            let finalConfig = { ...newConfig };
            while (!stable && iterations < 5) {
                const enforced = enforceDependencies(finalConfig);
                if (enforced) {
                    finalConfig = enforced;
                    iterations++;
                } else {
                    stable = true;
                }
            }

            setConfig(finalConfig);
            setCommunityKeys(newCommunityKeys);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [config.make, config.model, carsData, enforceDependencies]);

    const handleChange = useCallback((key: string, value: string | number) => {
        setConfig(prev => {
            let nextConfig = { ...prev, [key]: value };
            if (key === 'make') nextConfig = resetInapplicableVehicleSettings(nextConfig, DEFAULT_CONFIG, String(value));
            
            // Waterfall dependency enforcement (resolve cascading toggles)
            let stable = false;
            let iterations = 0;
            while (!stable && iterations < 5) {
                const enforced = enforceDependencies(nextConfig);
                if (enforced) {
                    nextConfig = enforced;
                    iterations++;
                } else {
                    stable = true;
                }
            }
            return nextConfig;
        });
    }, [enforceDependencies]);

    const scrollToWizardTop = useCallback(() => {
        if (typeof window === 'undefined') return;
        const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }, []);

    const goNext = useCallback(() => {
        const idx = activeSteps.findIndex(s => s.id === currentStepId);
        if (idx < activeSteps.length - 1) {
            setCurrentStepId(activeSteps[idx + 1].id);
            scrollToWizardTop();
        }
    }, [activeSteps, currentStepId, scrollToWizardTop]);

    const goBack = useCallback(() => {
        const idx = activeSteps.findIndex(s => s.id === currentStepId);
        if (idx > 0) {
            setCurrentStepId(activeSteps[idx - 1].id);
            scrollToWizardTop();
        }
    }, [activeSteps, currentStepId, scrollToWizardTop]);

    const restart = useCallback(() => {
        setCurrentStepId('welcome');
        setConfig({ ...DEFAULT_CONFIG });
        setCommunityKeys(new Set());
        scrollToWizardTop();
    }, [scrollToWizardTop]);

    // Setting keys per step
    const expertKeys = ['UseMetricUnits', 'QuietMode', 'Language', 'OnroadUploads', 'AlwaysOnDriverMonitor', 'RecordUploadDriverCamera', 'RecordUploadMicAudio', 'GsmApn', 'GsmRoaming', 'QuickBoot', 'DisablePowerDown', 'AlphaLongitudinal', 'DisableUpdates', 'EnableSsh', 'EnableAdb'];
    const drivingKeys = ['DrivingModel', 'ExperimentalMode', 'DrivingPersonality', 'DisengageOnAccelerator', 'LaneDepartureWarnings', 'GsmMetered'];
    const steeringKeys = ['MadsEnabled', 'MadsSteeringMode', 'MadsMainCruiseAllowed', 'NeuralNetworkLateralControl', 'SelfTune', 'AdjustCameraOffset', 'AutoLaneChangeTimer', 'AutoLaneChangeBsmDelay', 'HyundaiLongitudinalTuning', 'TorqueControlTuneVersion', 'TeslaCoopSteering'];
    const speedKeys = ['VisionBasedTurnSpeedControl', 'SmartCruiseControlMap', 'SpeedLimitAssistMode', 'SpeedLimitSource', 'SpeedLimitOffsetType', 'SpeedLimitOffsetValue', 'MapAdvisorySpeedLimit', 'CustomAccIncrements', 'CustomAccShortPressIncrement', 'CustomAccLongPressIncrement', 'ToyotaEnforceFactoryLongitudinalControl', 'ToyotaStopAndGoHack', 'SubaruStopAndGo', 'SubaruStopAndGoManualParkingBrake'];
    const visualKeys = ['GreenLightAlert', 'LeadDepartAlert', 'BlindSpotDetection', 'ShowTurnSignals', 'DisplayRoadName', 'ScreenBrightness', 'StandstillTimer', 'DisplayRocketFuelBar', 'SteeringArc', 'ChevronInfo', 'DeveloperUIInfo', 'RainbowMode'];

    return (
        <div ref={containerRef} className="py-6 px-2 md:px-0 space-y-6">
            {/* Header + Advanced toggle */}
            {currentStepId !== 'welcome' && (
                <div className="w-full max-w-2xl mx-auto px-4 md:px-0">
                    <ProgressBar currentStep={stepIndex} steps={activeSteps} />
                </div>
            )}

            {/* Advanced mode toggle (after welcome) */}
            {currentStepId !== 'welcome' && currentStepId !== 'export' && (
                <div className="flex justify-between items-center max-w-2xl mx-auto px-4 md:px-0">
                    <button onClick={restart} className="text-xs font-semibold text-red-500 hover:text-red-400 active:scale-[0.98] transition-[color,transform] flex items-center gap-1.5 py-1">
                        <RefreshCw className="w-3.5 h-3.5" />
                        {t('cw.reset') || 'Reset Config'}
                    </button>
                    <label className="flex items-center gap-2 cursor-pointer">
                        <span className="text-xs text-slate-400">{t('cw.mode.advanced') || 'Expert Mode'}</span>
                        <WizardToggle value={isAdvancedMode} onChange={setIsAdvancedMode} />
                    </label>
                </div>
            )}

            {/* Steps */}
            {currentStepId === 'welcome' && <WelcomeStep onNext={goNext} syncedCarSummary={syncedCarSummary} />}
            {currentStepId === 'car' && <CarStep config={config} onChange={handleChange} onNext={goNext} onBack={goBack} carsData={carsData} />}
            {currentStepId === 'expert' && (
                <SettingsStep title={t('cw.step.expert.title') || "Expert & System"} icon="⚙️" description={t('cw.step.expert.desc') || "Configure device-level system settings and power user features"}
                    settingKeys={expertKeys} config={config} onChange={handleChange}
                    onNext={goNext} onBack={goBack} isAdvancedMode={isAdvancedMode} communityKeys={communityKeys}
                    togglesData={togglesData} modelsData={modelsData} vehicleMake={config.make} />
            )}
            {currentStepId === 'driving' && (
                <SettingsStep title={t('cw.step.driving.title') || "Core Driving"} icon="🛞" description={t('cw.step.driving.desc') || "Choose your driving model, personality, and core behavior"}
                    settingKeys={drivingKeys} config={config} onChange={handleChange}
                    onNext={goNext} onBack={goBack} isAdvancedMode={isAdvancedMode} communityKeys={communityKeys}
                    togglesData={togglesData} modelsData={modelsData} vehicleMake={config.make} />
            )}
            {currentStepId === 'steering' && (
                <SettingsStep title={t('cw.step.steering.title') || "Steering & MADS"} icon="🎯" description={t('cw.step.steering.desc') || "Configure MADS, lane changes, and steering assist behavior"}
                    settingKeys={steeringKeys} config={config} onChange={handleChange}
                    onNext={goNext} onBack={goBack} isAdvancedMode={isAdvancedMode} communityKeys={communityKeys}
                    togglesData={togglesData} modelsData={modelsData} vehicleMake={config.make} />
            )}
            {currentStepId === 'speed' && (
                <SettingsStep title={t('cw.step.speed.title') || "Speed & Cruise"} icon="⚡" description={t('cw.step.speed.desc') || "Speed limits, turn speed control, and ACC customization"}
                    settingKeys={speedKeys} config={config} onChange={handleChange}
                    onNext={goNext} onBack={goBack} isAdvancedMode={isAdvancedMode} communityKeys={communityKeys}
                    togglesData={togglesData} modelsData={modelsData} vehicleMake={config.make} />
            )}
            {currentStepId === 'visuals' && (
                <SettingsStep title={t('cw.step.visuals.title') || "Visuals & HUD"} icon="🎨" description={t('cw.step.visuals.desc') || "Customize your on-screen display, alerts, and visual feedback"}
                    settingKeys={visualKeys} config={config} onChange={handleChange}
                    onNext={goNext} onBack={goBack} isAdvancedMode={isAdvancedMode} communityKeys={communityKeys}
                    togglesData={togglesData} modelsData={modelsData} vehicleMake={config.make} />
            )}
            {currentStepId === 'review' && <ReviewStep config={config} onBack={goBack} onNext={goNext} onChange={handleChange} togglesData={togglesData} modelsData={modelsData} />}
            {currentStepId === 'export' && <ExportStep config={config} onBack={goBack} onRestart={restart} />}
        </div>
    );
}
