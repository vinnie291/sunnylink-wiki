'use client';

import { COMMA_DEVICES, type CommaDevice } from '@/lib/myCar';
import { useTextTranslation } from '@/lib/i18n';

interface CommaDeviceToggleProps {
    value: CommaDevice | '';
    onChange: (device: CommaDevice | '') => void;
    labelId: string;
    allowDeselect?: boolean;
    className?: string;
}

/**
 * Accessible 3-way segmented toggle for selecting a comma device (comma 3, comma 3X, comma 4).
 */
export default function CommaDeviceToggle({
    value,
    onChange,
    labelId,
    allowDeselect = false,
    className = '',
}: CommaDeviceToggleProps) {
    const tx = useTextTranslation();

    const handleKeyDown = (index: number) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
        const nextIndex =
            e.key === 'ArrowRight' || e.key === 'ArrowDown'
                ? (index + 1) % COMMA_DEVICES.length
                : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
                  ? (index + COMMA_DEVICES.length - 1) % COMMA_DEVICES.length
                  : -1;
        if (nextIndex < 0) return;
        e.preventDefault();
        onChange(COMMA_DEVICES[nextIndex]);
        const buttons = e.currentTarget.parentElement?.querySelectorAll('button');
        (buttons?.[nextIndex] as HTMLButtonElement | undefined)?.focus();
    };

    return (
        <div
            role="radiogroup"
            aria-labelledby={labelId}
            className={`grid grid-cols-3 gap-1 rounded-xl border border-slate-700 bg-slate-800/80 p-1 ${className}`}
        >
            {COMMA_DEVICES.map((deviceOption, index) => {
                const selected = value === deviceOption;
                return (
                    <button
                        key={deviceOption}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        tabIndex={selected || (!value && index === 0) ? 0 : -1}
                        onClick={() => onChange(selected && allowDeselect ? '' : deviceOption)}
                        onKeyDown={handleKeyDown(index)}
                        className={`h-11 rounded-lg px-2 text-xs sm:text-sm font-semibold transition-all focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                            selected
                                ? 'bg-cyan-600 text-white shadow-sm shadow-cyan-600/30'
                                : 'text-slate-300 hover:bg-slate-700/60 hover:text-slate-100'
                        }`}
                    >
                        {tx(deviceOption)}
                    </button>
                );
            })}
        </div>
    );
}
