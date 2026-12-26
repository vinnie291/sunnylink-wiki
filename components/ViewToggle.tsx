'use client';
import { useTextTranslation } from '@/lib/i18n';

import TranslatedText from '@/components/TranslatedText';
interface ViewToggleProps {
    viewMode: 'grid' | 'list';
    onChange: (mode: 'grid' | 'list') => void;
    id?: string;
}

export default function ViewToggle({ viewMode, onChange }: ViewToggleProps) {
    const tx = useTextTranslation();
    return (
        <div className="flex bg-slate-800/50 p-1 rounded-xl border border-slate-700/50 backdrop-blur-sm">
            <button
                onClick={() => onChange('grid')}
                className={`relative min-h-10 min-w-10 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 flex items-center justify-center ${viewMode === 'grid' ? 'text-slate-100 bg-cyan-500/20 border border-cyan-500/30 shadow-sm' : 'text-slate-400 hover:text-slate-300 border border-transparent'}`}
                aria-label={tx("Grid view")}
            >
                <span className="relative z-10 flex items-center gap-2">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></svg>
                    <span className="sr-only"><TranslatedText text={"Grid"} /></span>
                </span>
            </button>
            <button
                onClick={() => onChange('list')}
                className={`relative min-h-10 min-w-10 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 flex items-center justify-center ${viewMode === 'list' ? 'text-slate-100 bg-cyan-500/20 border border-cyan-500/30 shadow-sm' : 'text-slate-400 hover:text-slate-300 border border-transparent'}`}
                aria-label={tx("List view")}
            >
                <span className="relative z-10 flex items-center gap-2">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
                    <span className="sr-only"><TranslatedText text={"List"} /></span>
                </span>
            </button>
        </div>
    );
}
