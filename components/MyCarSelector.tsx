'use client';
import { vehicleModelLabel } from '@/lib/vehicleDisplay';
import TranslatedText from '@/components/TranslatedText';
import { useLanguage, useTextTranslation } from '@/lib/i18n';


import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CarFront, Check, ChevronDown, Search, Sparkles, X } from 'lucide-react';
import CommaDeviceToggle from './CommaDeviceToggle';
import { saveMyCar, supportedCars, useMyCar } from '../lib/myCar';
import type { CommaDevice } from '../lib/myCar';
import { searchSupportedCars, type CarQuickSearchMatch } from '../lib/carQuickSearch';
import type { SupportedCarRecord } from '../lib/myCarSync';
import { trackCarSelectorOpened } from '../lib/analytics';

const years = [...new Set(supportedCars.vehicles.flatMap(car =>
    Array.from({ length: car.endYear - car.startYear + 1 }, (_, i) => car.startYear + i)
))].sort((a, b) => b - a);

const TIP_STORAGE_KEY = 'sunnylink-my-car-tip-seen-v1';
const TIP_CHANGE_EVENT = 'sunnylink-my-car-tip-changed';
let memoryTipSeen = false;

function subscribeToTip(callback: () => void) {
    const onStorage = (event: StorageEvent) => {
        if (event.key === TIP_STORAGE_KEY || event.key === null) callback();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(TIP_CHANGE_EVENT, callback);
    return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener(TIP_CHANGE_EVENT, callback);
    };
}

function getTipSeen() {
    try { return localStorage.getItem(TIP_STORAGE_KEY) === 'true'; }
    catch { return memoryTipSeen; }
}

export default function MyCarSelector({
    stretch = false,
    showFirstVisitTip: _showFirstVisitTip = false,
    triggerLabel,
    triggerClassName,
}: {
    stretch?: boolean;
    showFirstVisitTip?: boolean;
    triggerLabel?: string;
    triggerClassName?: string;
}) {
  const tx = useTextTranslation();
    const { t } = useLanguage();
    const selection = useMyCar();
    const [open, setOpen] = useState(false);
    const [year, setYear] = useState('');
    const [make, setMake] = useState('');
    const [vehicleId, setVehicleId] = useState('');
    const [device, setDevice] = useState<CommaDevice | ''>('');
    const [quickQuery, setQuickQuery] = useState('');
    const [suggestionsOpen, setSuggestionsOpen] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(0);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const id = useId();
    const allVehicles = supportedCars.vehicles as SupportedCarRecord[];
    const quickResults = useMemo(
        () => searchSupportedCars(allVehicles, quickQuery, 8),
        [allVehicles, quickQuery]
    );
    const carsForYear = supportedCars.vehicles.filter(car => Number(year) >= car.startYear && Number(year) <= car.endYear);
    const makes = [...new Set(carsForYear.map(car => car.make))].sort();
    const models = carsForYear.filter(car => car.make === make).sort((a, b) => a.model.localeCompare(b.model));
    const vehicle = models.find(car => car.id === vehicleId);
    const summary = selection ? `${selection.year} ${selection.vehicle.make} ${vehicleModelLabel(selection.vehicle.model, tx)}${selection.device ? `, ${selection.device}` : ''}` : 'My car';

    useEffect(() => {
        if (!open) return;
        const dialog = dialogRef.current;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        dialog?.showModal();
        return () => {
            dialog?.close();
            document.body.style.overflow = previousOverflow;
        };
    }, [open]);

    function dismissTip() {
        memoryTipSeen = true;
        try { localStorage.setItem(TIP_STORAGE_KEY, 'true'); }
        catch { /* The tooltip still dismisses for this page. */ }
        window.dispatchEvent(new Event(TIP_CHANGE_EVENT));
    }

    function showSelector() {
        dismissTip();
        trackCarSelectorOpened(Boolean(selection));
        setYear(selection ? String(selection.year) : '');
        setMake(selection?.vehicle.make ?? '');
        setVehicleId(selection?.vehicleId ?? '');
        setDevice(selection?.device ?? '');
        setQuickQuery('');
        setSuggestionsOpen(false);
        setHighlightedIndex(0);
        setOpen(true);
    }

    function applyQuickMatch(match: CarQuickSearchMatch) {
        setYear(String(match.suggestedYear));
        setMake(match.car.make);
        setVehicleId(match.car.id);
        setQuickQuery(`${match.suggestedYear} ${match.car.make} ${match.car.model}`);
        setSuggestionsOpen(false);
        setHighlightedIndex(0);
    }

    return <div className={`relative ${stretch ? 'w-full' : ''}`}>
        {triggerClassName ? (
            <button
                type="button"
                onClick={showSelector}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-label={tx(selection ? `My car: ${summary}. Change car` : 'Select my car')}
                className={triggerClassName}
            >
                <CarFront className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{triggerLabel ?? tx(selection ? 'My car' : 'My car')}</span>
            </button>
        ) : (
            <button type="button" onClick={showSelector} aria-haspopup="dialog" aria-expanded={open}
                aria-label={tx(selection ? `My car: ${summary}. Change car` : 'Select my car')} title={tx(summary)}
                className={`my-car-trigger flex items-center gap-2 h-10 sm:h-12 px-3 rounded-xl border border-slate-700/50 bg-slate-800/50 backdrop-blur-sm hover:bg-slate-700/50 hover:border-cyan-500/50 text-slate-300 transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 ${stretch ? 'w-full' : 'w-[136px] sm:w-52'}`}>
                <CarFront className="w-5 h-5 shrink-0 text-cyan-400" aria-hidden="true" />
                {selection ? (
                    <span className="flex-1 min-w-0 text-left font-semibold leading-[1.05]">
                        <span className="block truncate text-[10px] sm:text-xs text-slate-300">{selection.year} {selection.vehicle.make}</span>
                        <span className="block truncate text-[10px] sm:text-xs text-slate-400 mt-0.5">{vehicleModelLabel(selection.vehicle.model, tx)}<TranslatedText text={selection.device ? ` · ${selection.device.replace('comma ', 'C')}` : ''} /></span>
                    </span>
                ) : (
                    <span className="truncate text-xs sm:text-sm font-semibold flex-1 text-left"><TranslatedText text={"My car"} /></span>
                )}
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            </button>
        )}
        {open && createPortal(
            <dialog ref={dialogRef} aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
                className="my-car-dialog border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl"
                onCancel={() => setOpen(false)} onClose={() => setOpen(false)}
                onClick={event => { if (event.target === event.currentTarget) {
                    const bounds = event.currentTarget.getBoundingClientRect();
                    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) setOpen(false);
                } }}>
                <form className="p-5 sm:p-6" onSubmit={event => {
                    event.preventDefault();
                    if (!vehicle || !device) return;
                    saveMyCar({ year: Number(year), vehicleId: vehicle.id, device });
                    setOpen(false);
                }}>
                    <div className="flex items-start justify-between gap-4 mb-5">
                        <div className="flex gap-3 items-center">
                            <div className="p-2.5 rounded-xl bg-cyan-500/10 text-cyan-400"><CarFront className="w-6 h-6" aria-hidden="true" /></div>
                            <div><h2 id={`${id}-title`} className="font-bold text-xl"><TranslatedText text={"My car"} /></h2>
                                <p id={`${id}-description`} className="text-xs text-slate-400 mt-1"><TranslatedText text={"Choose your vehicle and comma device. Saved on this browser."} /></p></div>
                        </div>
                        <button type="button" onClick={() => setOpen(false)} aria-label={tx("Close car selector")} className="p-2 rounded-lg text-slate-400 hover:bg-slate-800 focus-visible:outline-cyan-400"><X className="w-5 h-5" /></button>
                    </div>

                    {/* Quick-find auto-fill input with fuzzy search fallback */}
                    <div className="mb-4 relative">
                        <label htmlFor={`${id}-quick-find`} className="block text-sm font-medium text-slate-300 mb-1.5">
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
                                onChange={event => {
                                    setQuickQuery(event.target.value);
                                    setSuggestionsOpen(true);
                                    setHighlightedIndex(0);
                                }}
                                onKeyDown={event => {
                                    if (!suggestionsOpen || quickResults.matches.length === 0) return;
                                    if (event.key === 'ArrowDown') {
                                        event.preventDefault();
                                        setHighlightedIndex(i => (i + 1) % quickResults.matches.length);
                                    } else if (event.key === 'ArrowUp') {
                                        event.preventDefault();
                                        setHighlightedIndex(i => (i - 1 + quickResults.matches.length) % quickResults.matches.length);
                                    } else if (event.key === 'Enter') {
                                        event.preventDefault();
                                        const picked = quickResults.matches[highlightedIndex] ?? quickResults.matches[0];
                                        if (picked) applyQuickMatch(picked);
                                    } else if (event.key === 'Escape') {
                                        event.stopPropagation();
                                        setSuggestionsOpen(false);
                                    }
                                }}
                                placeholder={t('myCar.quickFindPlaceholder')}
                                className="w-full rounded-xl border border-slate-700 bg-slate-800/80 pl-10 pr-9 py-2.5 text-sm text-slate-100 placeholder-slate-400 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                            />
                            {quickQuery && (
                                <button
                                    type="button"
                                    onClick={() => { setQuickQuery(''); setSuggestionsOpen(false); }}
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

                    <div className="relative flex items-center gap-3 mb-3.5">
                        <div className="h-px flex-1 bg-slate-800" />
                        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{t('myCar.orSelectManually')}</span>
                        <div className="h-px flex-1 bg-slate-800" />
                    </div>
                    <div className="grid grid-cols-[0.8fr_1.2fr] gap-3">
                        <label className="text-sm font-medium text-slate-300" htmlFor={`${id}-year`}><TranslatedText text={"Year"} /> <select id={`${id}-year`} required value={year} onChange={event => { setYear(event.target.value); setMake(''); setVehicleId(''); }} className="my-car-select mt-2">
                                <option value=""><TranslatedText text={"Select year"} /></option>{years.map(value => <option key={value} value={value}>{value}</option>)}
                            </select>
                        </label>
                        <label className="text-sm font-medium text-slate-300" htmlFor={`${id}-make`}><TranslatedText text={"Manufacturer"} /> <select id={`${id}-make`} required disabled={!year} value={make} onChange={event => { setMake(event.target.value); setVehicleId(''); }} className="my-car-select mt-2">
                                <option value=""><TranslatedText text={year ? 'Select make' : 'Choose year first'} /></option>{makes.map(value => <option key={value} value={value}><TranslatedText text={value} /></option>)}
                            </select>
                        </label>
                        <label className="col-span-2 text-sm font-medium text-slate-300" htmlFor={`${id}-model`}><TranslatedText text={"Model"} /> <select id={`${id}-model`} required disabled={!make} value={vehicleId} onChange={event => setVehicleId(event.target.value)} className="my-car-select mt-2">
                                <option value=""><TranslatedText text={make ? 'Select model' : 'Choose manufacturer first'} /></option>
                                {models.map(car => <option key={car.id} value={car.id}>{vehicleModelLabel(car.model, tx)}<TranslatedText text={models.filter(other => other.model === car.model).length > 1 ? ` — ${car.requiredPackage}` : ''} /></option>)}
                            </select>
                        </label>
                        <div className="col-span-2 text-sm font-medium text-slate-300">
                            <span id={`${id}-device-label`} className="block"><TranslatedText text={"Comma device"} /></span>
                            <CommaDeviceToggle
                                value={device}
                                onChange={setDevice}
                                labelId={`${id}-device-label`}
                                className="mt-2"
                            />
                        </div>
                    </div>
                    {vehicle && <div className="mt-4 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-sm" aria-live="polite">
                        <p className="font-semibold text-slate-100"><TranslatedText text={year} /> {vehicle.make} {vehicleModelLabel(vehicle.model, tx)}</p>
                        <p className="text-slate-400 mt-1"><TranslatedText text={"Supported package:"} /> <span className="text-slate-300"><TranslatedText text={vehicle.requiredPackage} /></span></p>
                    </div>}
                    <p className="mt-4 text-xs leading-relaxed text-slate-400"><TranslatedText text={"From the"} /> <a href={supportedCars.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-cyan-400 underline underline-offset-2"><TranslatedText text={"official openpilot supported-car list"} /></a><TranslatedText text={". US market unless noted; package requirements and footnotes apply."} /></p>
                    <div className="flex items-center gap-3 mt-5">
                        {selection && <button type="button" className="text-sm text-slate-400 hover:text-slate-100 px-2 py-3" onClick={() => { saveMyCar(null); setOpen(false); }}><TranslatedText text={"Clear car"} /></button>}
                        <button type="submit" disabled={!vehicle || !device} className="ml-auto flex items-center justify-center gap-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-5 py-3 text-sm font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"><Check className="w-4 h-4" aria-hidden="true" /><TranslatedText text={"Save car"} /></button>
                    </div>
                </form>
            </dialog>, document.body
        )}
    </div>;
}
