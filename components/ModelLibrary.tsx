'use client';
import TranslatedText from '@/components/TranslatedText';
import { useTextTranslation } from '@/lib/i18n';


import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import ModelDetailModal from './ModelDetailModal';
import ErrorBoundary from './ErrorBoundary';

import { usePageSearch } from '../hooks/usePageSearch';

import { useState, useMemo, useRef, useEffect, useCallback, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Fuse from 'fuse.js';

import ViewToggle from './ViewToggle';
import SearchFilter from './SearchFilter';
import MobileCategorySidebar from './MobileCategorySidebar';
import SidebarInlineControls from './SidebarInlineControls';
import ModelSvgPreview from './ModelSvgPreview';
import type { ModelVoteSummary } from '@/lib/modelVotes';
import ModelPollSurvey from './ModelPollSurvey';
import ModelMetaBadges from './ModelMetaBadges';
import ConfidencePill from './ConfidencePill';
import { getModelFleetStat } from '@/lib/fleetStats';
import { calculateConfidenceScore, computeGlobalMean, scoreToStars } from '@/lib/ranking';
import SimulatorCTA from './new-sim/SimulatorCTA';
import ModelRecommendationBanner, { type BannerModelSummary } from './ModelRecommendationBanner';
import { modelNameToSlug, findModelBySlugOrName } from '../lib/modelSlug';
import { parseModelDate } from '../lib/modelMetadata';
import { useViewMode } from '../hooks/useViewMode';
import { useStickySearch } from '../hooks/useStickySearch';
import { useDesktopSidebarSticky } from '../hooks/useDesktopSidebarSticky';
import { useProgressiveList } from '../hooks/useProgressiveList';
import { useLanguage, Locale } from '../lib/i18n';
import { useTranslatedModels } from '../lib/useTranslatedData';
import {
    deriveSkillRatings,
    deriveSkillRatingsDetail,
    describeAxisEvidence,
    SkillRatings,
    SkillRatingsDetail,
} from '../lib/skillRatings';
import type { ForumActivity, ForumActivityMap } from '../lib/discourse-models-sync';

export { deriveSkillRatings };
export type { SkillRatings };

function extractTopicId(forumUrl: string): number | null {
    const m = forumUrl.match(/\/t\/(?:[^/]+\/)?(\d+)(?:[/?#]|$)/);
    if (!m) return null;
    const id = Number(m[1]);
    return Number.isFinite(id) ? id : null;
}

const SimulatorModal = dynamic(() => import('./new-sim/SimulatorModal'), { ssr: false });

const CategorySidebarButton = dynamic(() => import('./CategorySidebarButton'), { ssr: false });

const RECOMMENDED_BADGES = ['FLAGSHIP', 'POPULAR', 'LEGENDARY', 'COMMUNITY CHOICE'];

interface SentimentData {
    great: number;
    good: number;
    ok: number;
    bad: number;
}

interface Model {
    name: string;
    date: string;
    tags?: string[];
    consensus?: string;
    vibe?: string;
    badge?: string;
    communityScore?: number;
    totalVotes?: number;
    sentiment?: SentimentData;
    bestFor?: string;
    testedOn?: string[];
    steeringFeel?: string;
    note?: string;
    forumUrl?: string;
    positives?: string[];
    negatives?: string[];
    skillRatings?: SkillRatings;
}

interface ModelCategory {
    id: string;
    name: string;
    description: string;
    icon: string;
    models: Model[];
}

interface VibeGuide {
    title: string;
    includes: string;
    vibe: string;
    bestFor: string;
    recommendation?: string;
}

// Sentiment Bar Component
function SentimentBar({ sentiment }: { sentiment: SentimentData }) {
  const tx = useTextTranslation();
    return (
        <div className="w-full h-1.5 flex rounded-full overflow-hidden" title={tx("Great / Good / OK / Bad")}>
            <div style={{ width: `${sentiment.great}%` }} className="bg-emerald-500" />
            <div style={{ width: `${sentiment.good}%` }} className="bg-blue-500" />
            <div style={{ width: `${sentiment.ok}%` }} className="bg-yellow-500" />
            <div style={{ width: `${sentiment.bad}%` }} className="bg-red-500" />
        </div>
    );
}

const SKILL_LABELS: Record<Locale, Record<keyof SkillRatings, string>> = {
    en: {
        lat: 'Lateral Control',
        stability: 'Highway Stability',
        turns: 'Curve & Turning',
        long: 'Longitudinal Control',
        urban: 'Urban Capability',
        comfort: 'Passenger Comfort'
    },
    ko: {
        lat: '횡방향 제어',
        stability: '고속도로 안정성',
        turns: '곡선 및 회전',
        long: '종방향 제어',
        urban: '도심 주행 능력',
        comfort: '승차감 및 편안함'
    },
    zh: {
        lat: '橫向控制',
        stability: '高速穩定性',
        turns: '彎道與轉向',
        long: '縱向控制',
        urban: '城市路況能力',
        comfort: '乘客舒適度'
    },
    fr: {
        lat: 'Contrôle Latéral',
        stability: 'Stabilité sur Autoroute',
        turns: 'Virages & Courbes',
        long: 'Contrôle Longitudinal',
        urban: 'Capacité Urbaine',
        comfort: 'Confort Passager'
    },
    de: {
        lat: 'Querlenkung',
        stability: 'Autobahnstabilität',
        turns: 'Kurvenverhalten',
        long: 'Längsregelung',
        urban: 'Stadt-Tauglichkeit',
        comfort: 'Fahrkomfort'
    },
    es: {
        lat: 'Control Lateral',
        stability: 'Estabilidad en Autovía',
        turns: 'Curvas y Giros',
        long: 'Control Longitudinal',
        urban: 'Capacidad Urbana',
        comfort: 'Confort del Pasajero'
    }
};

// Glowing Skill Bar Component
function SkillBar({ label, value, colorClass, evidence }: { label: string; value: number; colorClass: string; evidence?: string }) {
  const tx = useTextTranslation();
    return (
        <div className="space-y-1" title={tx(evidence ? `${label} — ${value}/99\n${evidence}` : undefined)}>
            <div className="flex justify-between items-center text-[10px]">
                <span className="text-slate-400 font-medium truncate pr-1"><TranslatedText text={label} /></span>
                <span className="text-slate-300 font-bold font-mono text-[9px] bg-slate-800/40 px-1 py-0.2 rounded border border-slate-700/20 shrink-0">
                    {value}/99
                </span>
            </div>
            <div className="h-1.5 w-full bg-slate-950/50 rounded-full overflow-hidden border border-slate-800/30 relative">
                <div
                    style={{ width: `${(value / 99) * 100}%` }}
                    className={`h-full rounded-full transition-[width] duration-500 ease-out bg-gradient-to-r ${colorClass}`}
                />
            </div>
        </div>
    );
}

// Grid of 6 Skill Bars
function SkillRatingsGrid({ detail }: { detail: SkillRatingsDetail }) {
  const tx = useTextTranslation();
    const { locale } = useLanguage();
    const labels = SKILL_LABELS[locale as Locale] || SKILL_LABELS.en;
    const ratings = detail.ratings;

    const skills = [
        { key: 'lat' as const, color: 'from-cyan-400 to-blue-500' },
        { key: 'stability' as const, color: 'from-emerald-400 to-teal-500' },
        { key: 'turns' as const, color: 'from-indigo-400 to-violet-500' },
        { key: 'long' as const, color: 'from-amber-400 to-orange-500' },
        { key: 'urban' as const, color: 'from-rose-400 to-pink-500' },
        { key: 'comfort' as const, color: 'from-sky-400 to-indigo-500' },
    ];

    const visibleSkills = skills.filter((skill) => detail.ratedAxes.includes(skill.key));
    if (!detail.hasSufficientEvidence || visibleSkills.length === 0) return null;

    return (
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 my-3.5 bg-slate-950/50 p-3 rounded-lg border border-slate-800/40">
            {visibleSkills.map((skill) => (
                <SkillBar
                    key={skill.key}
                    label={tx(labels[skill.key])}
                    value={ratings[skill.key]}
                    colorClass={skill.color}
                    evidence={describeAxisEvidence(detail, skill.key)}
                />
            ))}
        </div>
    );
}

function relativeTime(iso: string, locale: string): string {
    if (!iso) return '';
    const timestamp = new Date(iso).getTime();
    if (!Number.isFinite(timestamp)) return '';
    try {
        const minutes = Math.max(1, Math.round((Date.now() - timestamp) / 60000));
        const formatter = new Intl.RelativeTimeFormat(locale || 'en', { numeric: 'auto', style: 'short' });
        if (minutes < 60) return formatter.format(-minutes, 'minute');
        const hours = Math.round(minutes / 60);
        if (hours < 24) return formatter.format(-hours, 'hour');
        const days = Math.round(hours / 24);
        if (days < 30) return formatter.format(-days, 'day');
        const months = Math.round(days / 30);
        if (months < 12) return formatter.format(-months, 'month');
        return formatter.format(-Math.round(months / 12), 'year');
    } catch {
        return '';
    }
}

function ForumActivityPanel({ activity, forumUrl }: { activity?: ForumActivity; forumUrl: string }) {
    const { t, locale } = useLanguage();
    return (
        <div className="mt-3 pt-3 border-t border-slate-700/50">
            {activity && (
                <div className="flex items-center justify-between mb-2">
                    <p className="text-xs text-slate-500 flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                            <span aria-hidden>💬</span>
                            <span className="text-slate-300 font-medium">{activity.replyCount}</span>
                            <span>{t('models.replies') || 'replies'}</span>
                        </span>
                        {activity.lastPostedAt && (
                            <span className="hidden sm:inline">{t('models.active', { time: relativeTime(activity.lastPostedAt, locale) }) || `active ${relativeTime(activity.lastPostedAt, locale)}`}</span>
                        )}
                    </p>
                    <span className="text-[10px] text-slate-600 uppercase tracking-wider">{t('models.syncedWeekly') || 'synced weekly'}</span>
                </div>
            )}

            {activity && activity.recentComments.length > 0 && (
                <ul className="space-y-2 mb-3">
                    {activity.recentComments.map((c) => (
                        <li key={c.postNumber} className="text-xs">
                            <a
                                href={`${forumUrl.replace(/\/$/, '')}/${c.postNumber}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="block rounded-lg bg-slate-800/40 hover:bg-slate-800/70 border border-slate-700/40 px-2.5 py-2 transition-colors"
                            >
                                <div className="flex items-center gap-2 mb-0.5">
                                    <span className="text-cyan-300 font-medium truncate">
                                        @{c.username}
                                    </span>
                                    <span className="text-slate-500"><TranslatedText text={relativeTime(c.createdAt, locale)} /></span>
                                    {c.likeCount > 0 && (
                                        <span className="ml-auto text-slate-500">❤️ {c.likeCount}</span>
                                    )}
                                </div>
                                <p className="text-slate-300 leading-snug line-clamp-2 break-words">
                                    {locale === 'en' ? c.snippet : <TranslatedText text="Read this reply on the Sunnypilot forum" />}
                                </p>
                            </a>
                        </li>
                    ))}
                </ul>
            )}

            {forumUrl && (
                <div className={activity ? "mt-3" : ""}>
                    <a
                        href={forumUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/30 transition-colors"
                    >
                        <span>💬</span> {t('models.discuss') || 'Discuss'}
                    </a>
                </div>
            )}
        </div>
    );
}

// Model Card Component
const ModelCard = memo(function ModelCard({
    model,
    onExpand,
    forumActivity,
    isHighlighted,
    onDetails,
    onFilterByTag,
}: {
    model: Model;
    onExpand?: (modelName: string) => void;
    forumActivity?: ForumActivity;
    isHighlighted?: boolean;
    onDetails?: (model: Model) => void;
    onFilterByTag?: (tag: string) => void;
}) {
  const tx = useTextTranslation();
    const { t } = useLanguage();
    const [copied, setCopied] = useState(false);
    const [userVoteData, setUserVoteData] = useState<{
        communityScore: number;
        totalVotes: number;
        sentiment: SentimentData;
    } | null>(null);
    const [simulationVotes, setSimulationVotes] = useState<ModelVoteSummary>();
    const [isPulsing, setIsPulsing] = useState(false);

    const liveVotes = userVoteData?.totalVotes ?? model.totalVotes;
    const hasRatingVotes = (liveVotes ?? 0) > 0;
    const liveScore = hasRatingVotes ? userVoteData?.communityScore ?? model.communityScore : undefined;
    const liveSentiment = hasRatingVotes ? userVoteData?.sentiment ?? model.sentiment : undefined;

    const skillDetail = useMemo(
        () => deriveSkillRatingsDetail(userVoteData ? { ...model, ...userVoteData } : model),
        [model, userVoteData]
    );
    const routeCount = useMemo(() => getModelFleetStat(model.name)?.routes || 0, [model.name]);

    const handleScoreUpdate = useCallback((
        liveData: {
            communityScore: number;
            totalVotes: number;
            sentiment: SentimentData;
        },
        isUserAction?: boolean
    ) => {
        setUserVoteData(liveData);
        if (isUserAction) {
            setIsPulsing(true);
            setTimeout(() => setIsPulsing(false), 1500);
        }
    }, []);

    const handleCopyLink = async (e: React.MouseEvent) => {
        e.stopPropagation();
        const slug = modelNameToSlug(model.name);
        const url = `${window.location.origin}/models?model=${slug}`;
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                await navigator.share({
                    title: `${model.name} — openpilot Driving Model`,
                    text: `Check out the ${model.name} openpilot driving model on Sunnylink Wiki:`,
                    url,
                });
                return;
            } catch (err: unknown) {
                if (err instanceof Error && err.name === 'AbortError') return;
            }
        }
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            }
        } catch (err) {
            console.error('Failed to copy:', err);
        }
    };


    const getBadgeColor = (badge?: string) => {
        const colors: Record<string, string> = {
            'FLAGSHIP': 'text-emerald-400 bg-emerald-900/40 border-emerald-500/30',
            'POPULAR': 'text-amber-400 bg-amber-900/40 border-amber-500/30',
            'LEGENDARY': 'text-yellow-400 bg-yellow-900/40 border-yellow-500/30',
            'NEW': 'text-cyan-400 bg-cyan-900/40 border-cyan-500/30',
            'EXPERIMENTAL': 'text-orange-400 bg-orange-900/40 border-orange-500/30',
            'DEV': 'text-red-400 bg-red-900/40 border-red-500/30',
            'HIDDEN GEM': 'text-pink-400 bg-pink-900/40 border-pink-500/30',
        };
        return colors[badge || ''] || 'text-slate-400 bg-slate-800/40 border-slate-600/30';
    };

    const getScoreColor = (score?: number) => {
        if (score === undefined) return 'text-slate-400';
        if (score >= 80) return 'text-emerald-400';
        if (score >= 60) return 'text-blue-400';
        if (score >= 40) return 'text-yellow-400';
        return 'text-red-400';
    };

    const getTagIcon = (tag: string) => {
        const icons: Record<string, string> = {
            'Smart': '🧠',
            'Aggressive': '⚡',
            'Comfort': '🛋️',
            'Smooth': '🌊',
            'Stiff': '🔒',
            'Highway': '🛣️',
            'City': '🏙️',
            'Curves': '🔄',
            'Trucks': '🚚',
            'Vision': '👁️',
            'Rain': '🌧️',
        };
        return icons[tag] || '•';
    };

    return (
        <div
            id={model.name}
            onClick={() => onDetails?.(model)}
            className={`bg-slate-900/80 border rounded-xl overflow-hidden transition-colors duration-200 group cursor-pointer ${
                isHighlighted
                    ? 'border-cyan-400 ring-2 ring-cyan-400 shadow-[0_0_35px_rgba(6,182,212,0.45)] scale-[1.01]'
                    : 'border-slate-700/50 hover:border-cyan-500/50'
            }`}
        >
            {/* Animated drive simulation hero */}
            <div className="relative">
                <ModelSvgPreview modelName={model.name} votes={simulationVotes} />
                {onExpand && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onExpand(model.name);
                        }}
                        aria-label={tx(`Try ${model.name} in simulator`)}
                        title={tx("Try in simulator")}
                        className="absolute top-2 right-2 z-10 h-7 px-2 gap-1.5 text-[10px] rounded-lg bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors border border-white/10"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4" />
                        </svg>
                         <TranslatedText text={"Try in simulator"} /> </button>
                )}
            </div>

            <div className="p-4">
                {/* Header */}
                <div className="flex justify-between items-start mb-3 gap-2">
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-lg font-bold text-slate-100 break-words">
                                {onDetails ? <button type="button" onClick={(e) => { e.stopPropagation(); onDetails(model); }} className="text-left hover:text-cyan-400 focus-visible:outline-cyan-400">{model.name}</button> : model.name}
                            </h3>
                            <ModelMetaBadges modelName={model.name} />
                            {model.badge && (
                                <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border ${getBadgeColor(model.badge)}`}>
                                    <TranslatedText text={model.badge} />
                                </span>
                            )}
                            <ConfidencePill
                                reviewCount={liveVotes ?? model.totalVotes ?? 0}
                                routeCount={routeCount}
                            />

                            {/* Flag Button */}
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    const title = encodeURIComponent(`Issue with Model: ${model.name}`);
                                    const body = encodeURIComponent(`describe the issue with this model here...`);
                                    window.open(`https://github.com/vinnie291/sunnylink-wiki/issues/new?title=${title}&body=${body}`, '_blank');
                                }}
                                className="p-1 rounded-lg text-slate-500 hover:text-amber-400 hover:bg-amber-500/10 transition-colors"
                                title={tx("Flag this model")}
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9" />
                                </svg>
                            </button>

                            {/* Share Button */}
                            <button
                                type="button"
                                onClick={handleCopyLink}
                                className="p-1 rounded-lg text-slate-500 hover:text-cyan-400 hover:bg-cyan-500/10 transition-colors"
                                title={tx(copied ? 'Copied!' : 'Share this model')}
                            >
                                {copied ? (
                                    <svg className="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                    </svg>
                                ) : (
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                                    </svg>
                                )}
                            </button>

                        </div>
                        <span className="text-xs text-slate-500"><TranslatedText text={model.date} /></span>
                    </div>
                    {liveScore !== undefined && (
                        <div className="flex flex-col items-end shrink-0">
                            <span className={`text-2xl font-bold transition-transform duration-300 ${getScoreColor(liveScore)} ${isPulsing ? 'scale-110 text-cyan-400' : ''}`}>
                                {liveScore}%
                            </span>
                            {hasRatingVotes && (
                                <span className="text-[10px] text-slate-500">{liveVotes} {t('models.votes') || 'votes'}</span>
                            )}
                        </div>
                    )}
                </div>

                {/* Sentiment Bar */}
                {liveSentiment && (
                <div className="mb-4">
                    <SentimentBar sentiment={liveSentiment} />
                    <div className="grid grid-cols-4 text-[9px] text-slate-600 mt-1">
                        <span>{t('models.sentimentGreat') || 'Great'} {liveSentiment.great}%</span>
                        <span className="text-center">{t('models.sentimentGood') || 'Good'} {liveSentiment.good}%</span>
                        <span className="text-center">{t('models.sentimentOk') || 'OK'} {liveSentiment.ok}%</span>
                        <span className="text-right">{t('models.sentimentBad') || 'Bad'} {liveSentiment.bad}%</span>
                    </div>
                </div>
            )}

            {/* Tags */}
            {((model.tags && model.tags.length > 0) || model.bestFor || model.steeringFeel) && (
                <div className="flex flex-wrap gap-1.5 mb-3">
                    {model.tags?.map((tag) => (
                        onFilterByTag ? (
                            <button
                                key={tag}
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onFilterByTag(tag);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full bg-slate-800/60 hover:bg-cyan-500/20 text-slate-300 hover:text-cyan-300 border border-slate-700/50 hover:border-cyan-500/40 transition-colors cursor-pointer"
                            >
                                <span><TranslatedText text={getTagIcon(tag)} /></span>
                                <span><TranslatedText text={tag} /></span>
                            </button>
                        ) : (
                            <span
                                key={tag}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full bg-slate-800/60 text-slate-300 border border-slate-700/50"
                            >
                                <span><TranslatedText text={getTagIcon(tag)} /></span>
                                <span><TranslatedText text={tag} /></span>
                            </span>
                        )
                    ))}
                    {model.bestFor && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/30">
                            <span>🎯</span> {t('models.bestFor') || 'Best for:'} <TranslatedText text={model.bestFor} />
                        </span>
                    )}
                    {model.steeringFeel && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full bg-slate-700/50 text-slate-300 border border-slate-600/50">
                            <span>🎮</span> <TranslatedText text={model.steeringFeel} />
                        </span>
                    )}
                </div>
            )}

            {/* Vibe Check / Consensus */}
            <p className="text-sm text-slate-300 leading-relaxed mb-3 break-words">
                <TranslatedText text={model.consensus} />
                {model.note && (
                    <span className="text-yellow-300/80 italic"> <TranslatedText text={model.note} /></span>
                )}
            </p>

            {/* Skill Attributes Grid */}
            <SkillRatingsGrid detail={skillDetail} />


            {/* Interactive Discourse-Style Voting Survey */}
            <div onClick={(e) => e.stopPropagation()}>
                <ModelPollSurvey
                    modelName={model.name}
                    baseScore={model.communityScore}
                    baseVotes={model.totalVotes}
                    baseSentiment={model.sentiment}
                    onScoreUpdate={handleScoreUpdate}
                    onSummaryUpdate={setSimulationVotes}
                />
            </div>

            {/* Tested On — always visible */}
            {model.testedOn && model.testedOn.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-700/50">
                    <p className="text-xs text-slate-500 mb-1">{t('models.testedOn') || '🚗 Tested on:'}</p>
                    <div className="flex flex-wrap gap-1">
                        {model.testedOn.map((car, i) => (
                            <span key={`${car}-${i}`} className="px-2 py-0.5 text-[10px] rounded bg-slate-800 text-slate-400">
                                <TranslatedText text={car} />
                            </span>
                        ))}
                    </div>
                </div>
            )}

            {/* Forum activity — votes (OP likes) + most recent comments,
                synced weekly from community.sunnypilot.ai. */}
            {model.forumUrl && (
                <ForumActivityPanel activity={forumActivity} forumUrl={model.forumUrl} />
            )}
            </div>
        </div>
    );
});

// Helper for Vibe Icons
// Skeleton + lazy mount — keeps the model grid cheap while scrolling.
// Each card mounts (and starts its SVG preview) only when it lands
// within ~400px of the viewport, then fades in.
function ModelCardSkeleton() {
    return (
        <div className="bg-slate-900/40 border border-slate-700/40 rounded-xl overflow-hidden h-full animate-pulse">
            <div className="aspect-video bg-slate-800/50" />
            <div className="p-4 space-y-3">
                <div className="h-5 w-3/5 bg-slate-800 rounded" />
                <div className="h-1.5 bg-slate-800 rounded" />
                <div className="flex gap-2">
                    <div className="h-5 w-14 bg-slate-800 rounded-full" />
                    <div className="h-5 w-20 bg-slate-800 rounded-full" />
                </div>
                <div className="h-10 bg-slate-800/60 rounded" />
                <div className="flex gap-2">
                    <div className="h-7 w-24 bg-slate-800/60 rounded-lg" />
                    <div className="h-7 w-20 bg-slate-800/60 rounded-lg" />
                </div>
            </div>
        </div>
    );
}

function LazyModelCard({ children, forceShow }: { children: React.ReactNode; forceShow?: boolean }) {
    const [shown, setShown] = useState(() => Boolean(forceShow) || (typeof window !== 'undefined' && typeof IntersectionObserver === 'undefined'));
    const ref = useRef<HTMLDivElement>(null);
    const isVisible = shown || Boolean(forceShow);

    useEffect(() => {
        if (isVisible) return;
        const el = ref.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        const io = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setShown(true);
                    io.disconnect();
                }
            },
            { rootMargin: '400px 0px', threshold: 0 },
        );
        io.observe(el);
        return () => io.disconnect();
    }, [isVisible]);

    return (
        <div ref={ref} className="h-full">
            {isVisible ? (
                <div className="h-full animate-fade-in">
                    {children}
                </div>
            ) : (
                <ModelCardSkeleton />
            )}
        </div>
    );
}

const getVibeIcon = (consensus?: string) => {
    switch (consensus?.toLowerCase()) {
        case 'aggressive': return '🚀';
        case 'standard': return '⚖️';
        case 'relaxed': return '🛋️';
        case 'comfort': return '🧸';
        default: return '🤖';
    }
};

export default function ModelLibrary({ forumActivity }: { forumActivity?: ForumActivityMap } = {}) {
  const tx = useTextTranslation();
    const urlSearchParams = useSearchParams();
    const { t } = useLanguage();
    const modelsData = useTranslatedModels();
    const rawCategories = modelsData.categories as ModelCategory[];
    const vibeGuide = modelsData.vibeGuide as Record<string, VibeGuide>;

    const categories = useMemo(() => {
        const uniqueModels = new Map<string, Model>();
        rawCategories.flatMap(c => c.models).forEach(m => {
            if (!uniqueModels.has(m.name)) uniqueModels.set(m.name, m);
        });

        const allCategory: ModelCategory = {
            id: 'all',
            name: t('models.allModels'),
            description: t('models.allModelsDescription'),
            icon: '📚',
            models: Array.from(uniqueModels.values())
        };

        return [allCategory, ...rawCategories];
    }, [rawCategories, t]);

    const initialQueryModel = urlSearchParams?.get('model') || urlSearchParams?.get('m');
    const [detailModel, setDetailModel] = useState<Model | null>(() => {
        if (!initialQueryModel) return null;
        for (const cat of rawCategories) {
            const found = findModelBySlugOrName(cat.models, initialQueryModel);
            if (found) return found;
        }
        return null;
    });

    const openModelDetails = useCallback((model: Model) => {
        const slug = modelNameToSlug(model.name);
        const url = new URL(window.location.href);
        const alreadyOnModel = url.searchParams.get('model') === slug && !url.searchParams.has('sim');
        url.searchParams.set('model', slug);
        url.searchParams.delete('sim');
        url.hash = '';
        if (alreadyOnModel) {
            window.history.replaceState(window.history.state, '', url);
        } else {
            window.history.pushState(window.history.state, '', url);
        }
        setDetailModel(model);
    }, []);
    const closeModelDetails = useCallback(() => {
        const url = new URL(window.location.href);
        url.searchParams.delete('model');
        url.searchParams.delete('m');
        url.hash = '';
        window.history.replaceState(window.history.state, '', url);
        setDetailModel(null);
    }, []);
    const [activeCategory, setActiveCategory] = useState<string>('all');
    const [showVibeGuide, setShowVibeGuide] = useState(false);
    const [showMobileCategories, setShowMobileCategories] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [activeFilters, setActiveFilters] = useState<string[]>([]);
    const [visualizerModelName, setVisualizerModelName] = useState<string | null>(null);
    const [highlightedModel, setHighlightedModel] = useState<string | null>(null);
    const highlightTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    const handleFilterByTag = useCallback((tag: string) => {
        setDetailModel(null);
        setActiveCategory('all');
        setSearchQuery(tag);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.delete('model');
            url.searchParams.delete('m');
            url.searchParams.set('q', tag);
            window.history.replaceState(window.history.state, '', url);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }, []);

    const scrollToModel = useCallback((targetNameOrSlug: string) => {
        let attempts = 0;
        const maxAttempts = 20;
        const safeEscape = (val: string) =>
            typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
                ? CSS.escape(val)
                : val.replace(/(["\\])/g, '\\$1');

        const performScroll = () => {
            attempts++;
            const slug = modelNameToSlug(targetNameOrSlug);
            const el = document.getElementById(slug)
                || document.getElementById(targetNameOrSlug)
                || document.querySelector(`[data-model-name="${safeEscape(targetNameOrSlug)}"]`)
                || document.querySelector(`[data-model-slug="${safeEscape(slug)}"]`);

            if (el) {
                const rect = el.getBoundingClientRect();
                const offsetFromDesired = rect.top - 110;

                if (Math.abs(offsetFromDesired) > 8) {
                    window.scrollBy({ top: offsetFromDesired, behavior: 'instant' });
                }

                if (attempts < maxAttempts) {
                    setTimeout(performScroll, 60);
                }
                return;
            }

            if (attempts < maxAttempts) {
                setTimeout(performScroll, 60);
            }
        };

        performScroll();
    }, []);

    // Keyboard shortcut handled by SearchFilter component

    const handleOpenVisualizer = (modelName: string) => {
        setDetailModel(null);
        setVisualizerModelName(modelName);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.set('sim', modelNameToSlug(modelName));
            url.searchParams.delete('model');
            url.hash = '';
            window.history.pushState({ visualizerModel: modelName }, '', url.toString());
        }
    };

    const handleCloseVisualizer = () => {
        setVisualizerModelName(null);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.delete('model');
            url.searchParams.delete('sim');
            url.hash = '';
            window.history.pushState(null, '', url.pathname + (url.search ? url.search : ''));
        }
    };

    const [sortBy, setSortBy] = useState<string>('date-desc');

    const globalModelMean = useMemo(() => {
        const allModelsList = categories[0]?.models || [];
        const items = allModelsList.map(m => {
            const reviewCount = m.totalVotes || 0;
            return {
                rating: reviewCount > 0 && m.communityScore !== undefined ? scoreToStars(m.communityScore) : 0,
                reviewCount,
            };
        });
        return computeGlobalMean(items);
    }, [categories]);

    const getModelConfidence = useCallback((m: Model) => {
        const reviewCount = m.totalVotes || 0;
        const rating = reviewCount > 0 && m.communityScore !== undefined
            ? scoreToStars(m.communityScore)
            : globalModelMean;
        const routeCount = getModelFleetStat(m.name)?.routes || 0;
        return calculateConfidenceScore(rating, reviewCount, routeCount, globalModelMean);
    }, [globalModelMean]);
    const { viewMode, setViewMode } = useViewMode('models_page', 'grid');
    const { sentinelRef, isSticky } = useStickySearch();
    const { sidebarSentinelRef, isSidebarSticky } = useDesktopSidebarSticky();

    // Deep-link to open visualizer or scroll to model when URL contains ?model=..., ?sim=..., ?search=..., or #...
    useEffect(() => {
        const checkUrlParams = () => {
            if (typeof window === 'undefined') return;
            const params = new URLSearchParams(window.location.search);
            const simParam = params.get('sim');
            const queryModel = params.get('model') || params.get('m');
            const searchParam = params.get('search') || params.get('q');
            let hashModel: string | null = null;
            if (window.location.hash && window.location.hash.length > 1) {
                const rawHash = window.location.hash.slice(1);
                try {
                    hashModel = decodeURIComponent(rawHash);
                } catch {
                    hashModel = rawHash;
                }
            }

            // 1. Simulator deep link
            if (simParam && categories[0]?.models) {
                const found = findModelBySlugOrName(categories[0].models, simParam);
                if (found) {
                    setDetailModel(null);
                    setVisualizerModelName(found.name);
                    return;
                }
            }

            // Browser Back must unmount the scene when it leaves a simulation URL.
            setVisualizerModelName(null);

            // Model slugs open a detail dialog on navigation, reload, and browser history.
            const linkedModel = queryModel ? findModelBySlugOrName(categories[0]?.models || [], queryModel) : undefined;
            setDetailModel(linkedModel || null);
            if (linkedModel) return;

            // 2. Search query pre-fill
            if (searchParam && !searchQuery) {
                setSearchQuery(searchParam);
            }

            // 3. Anchoring to a model card (via ?model=, #hash, or exact match in search)
            const target = queryModel || hashModel || searchParam;
            if (target && categories[0]?.models) {
                const found = findModelBySlugOrName(categories[0].models, target);
                if (found) {
                    // Close visualizer if open so page card is visible
                    setVisualizerModelName(null);

                    // Ensure target model is visible in the active category:
                    setActiveCategory(prev => {
                        const currentCat = categories.find(c => c.id === prev);
                        if (currentCat && !currentCat.models.some(m => m.name === found.name)) {
                            return 'all';
                        }
                        return prev;
                    });

                    // Clear any filter that would exclude this model
                    setActiveFilters(prev => {
                        if (prev.includes('recommended') && (!found.badge || !RECOMMENDED_BADGES.includes(found.badge))) {
                            return prev.filter(f => f !== 'recommended');
                        }
                        return prev;
                    });

                    // If search query would filter out the model, reset it
                    if (searchQuery && !found.name.toLowerCase().includes(searchQuery.toLowerCase())) {
                        setSearchQuery('');
                    }

                    // Highlight and scroll
                    setHighlightedModel(found.name);
                    if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
                    highlightTimeoutRef.current = setTimeout(() => {
                        setHighlightedModel(null);
                    }, 4000);

                    scrollToModel(found.name);
                }
            }
        };

        checkUrlParams();

        const handlePopState = () => {
            checkUrlParams();
        };

        window.addEventListener('popstate', handlePopState);
        window.addEventListener('hashchange', checkUrlParams);
        return () => {
            window.removeEventListener('popstate', handlePopState);
            window.removeEventListener('hashchange', checkUrlParams);
            if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
        };
    }, [categories, searchQuery, scrollToModel, urlSearchParams]);

    // Filter models based on search

    // Badges that qualify as "recommended"


    const handleToggleFilter = (filterId: string) => {
        setActiveFilters(prev =>
            prev.includes(filterId)
                ? prev.filter(f => f !== filterId)
                : [...prev, filterId]
        );
    };

    const baseModels = useMemo(() => {
        return searchQuery
            ? categories[0]?.models || [] // search across 'All Models'
            : categories.find(c => c.id === activeCategory)?.models || [];
    }, [searchQuery, categories, activeCategory]);

    const eligibleModels = useMemo(() => {
        if (activeFilters.includes('recommended')) {
            return baseModels.filter(m => m.badge && RECOMMENDED_BADGES.includes(m.badge));
        }
        return baseModels;
    }, [baseModels, activeFilters]);

    const modelFuse = useMemo(() => new Fuse(eligibleModels, {
        keys: ['name', 'consensus', 'tags'],
        threshold: 0.3,
        includeScore: true,
        ignoreLocation: true,
        minMatchCharLength: 2,
    }), [eligibleModels]);

    // Fuzzy search using Fuse.js for models (searches name, consensus, tags)
    const localModels = useMemo(() => {
        if (!searchQuery || searchQuery.trim().length === 0) return eligibleModels;
        return modelFuse.search(searchQuery).map(r => r.item);
    }, [eligibleModels, modelFuse, searchQuery]);

    const modelsToDisplay = usePageSearch(eligibleModels, localModels, searchQuery, item => ({ type: 'model', id: item.name, title: item.name }));

    const activeModels = useMemo(() => {
        if (searchQuery.trim()) return modelsToDisplay;

        // Precompute sort keys once per model rather than inside the O(N log N) comparator
        const enriched = modelsToDisplay.map(model => {
            const hasScore = (model.totalVotes ?? 0) > 0 && model.communityScore !== undefined;
            return {
                model,
                dateMs: parseModelDate(model.date)?.getTime() ?? 0,
                confidence: (sortBy === 'confidence-desc' || sortBy === 'confidence-asc') ? getModelConfidence(model) : 0,
                score: hasScore ? model.communityScore! : -1,
                hasScore,
            };
        });

        enriched.sort((a, b) => {
            switch (sortBy) {
                case 'confidence-desc': {
                    const diff = b.confidence - a.confidence;
                    return diff !== 0 ? diff : b.score - a.score;
                }
                case 'confidence-asc': {
                    const diff = a.confidence - b.confidence;
                    return diff !== 0 ? diff : a.score - b.score;
                }
                case 'name-asc':
                    return a.model.name.localeCompare(b.model.name);
                case 'name-desc':
                    return b.model.name.localeCompare(a.model.name);
                case 'score-asc':
                    if (a.hasScore !== b.hasScore) return a.hasScore ? -1 : 1;
                    return a.score - b.score;
                case 'score-desc':
                    return b.score - a.score;
                case 'date-asc': // Oldest first
                    return a.dateMs - b.dateMs;
                case 'date-desc': // Newest first
                    return b.dateMs - a.dateMs;
                default:
                    return 0;
            }
        });
        return enriched.map(e => e.model);
    }, [modelsToDisplay, sortBy, searchQuery, getModelConfidence]);

    const targetModelName = highlightedModel || detailModel?.name || null;
    const mustIncludeModelIndex = useMemo(() => {
        if (!targetModelName) return -1;
        const targetSlug = modelNameToSlug(targetModelName);
        return activeModels.findIndex(
            (m) => m.name === targetModelName || modelNameToSlug(m.name) === targetSlug
        );
    }, [activeModels, targetModelName]);

    const modelsResetKey = `${searchQuery}|${activeCategory}|${activeFilters.join(',')}|${sortBy}`;
    const {
        visibleItems: visibleModels,
        hasMore: hasMoreModels,
        loadMoreRef,
    } = useProgressiveList(activeModels, {
        initialCount: 12,
        batchSize: 24,
        mustIncludeIndex: mustIncludeModelIndex,
        resetKey: modelsResetKey,
    });

    const handleSort = (key: 'name' | 'score' | 'date') => {
        // Toggle logic for table headers
        if (key === 'name') {
            setSortBy(prev => prev === 'name-asc' ? 'name-desc' : 'name-asc');
        } else if (key === 'score') {
            setSortBy(prev => prev === 'confidence-desc' ? 'confidence-asc' : 'confidence-desc');
        } else if (key === 'date') {
            setSortBy(prev => prev === 'date-desc' ? 'date-asc' : 'date-desc');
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
    // While the user has an expanded section open (Vibe Guide or Categories),
    // don't collapse/pin the mobile filters wrapper — collapsing mid-scroll
    // shrinks the page and snaps the viewport down into "All Models",
    // making the guide unreadable on iOS.
    const stickyCollapseActive = effectiveIsSticky && !showVibeGuide && !showMobileCategories;

    return (
        <div className="lg:flex lg:gap-8">
            {/* Mobile Category Sidebar */}
            <MobileCategorySidebar
                isOpen={sidebarOpen}
                onClose={() => setSidebarOpen(false)}
                categories={categories}
                mode="models"
                activeCategory={activeCategory}
                activeCategories={activeFilters}
                onToggleCategory={handleToggleFilter}
                onSelectCategory={(id) => {
                    setActiveCategory(id);
                    setSearchQuery('');
                }}
                searchQuery={searchQuery}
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
                <div className="sticky top-8 flex max-h-[calc(100dvh-4rem)] flex-col">
                    {/* Keep dropdown controls outside the scroll region so menus are not clipped. */}
                    <div className="shrink-0">
                        <SidebarInlineControls visible={isSidebarSticky} />
                    </div>
                    {/* A tall category list must remain reachable while the sidebar is pinned. */}
                    <div
                        className="min-h-0 overflow-y-auto space-y-6 pb-1 pr-1 [scrollbar-gutter:stable]"
                        role="region"
                        aria-label={t('filter.categories')}
                        tabIndex={0}
                    >
                        <SimulatorCTA onOpen={() => handleOpenVisualizer(categories[0].models[0].name)} />
                        {/* Search */}
                        <div className="bg-slate-800/30 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4">
                            <SearchFilter
                                value={searchQuery}
                                onChange={setSearchQuery}
                                resultCount={activeModels.length}
                                totalCount={categories[0].models.length} // All models count
                                itemLabel="models"
                            />
                        </div>

                        {/* Vibe Guide Toggle */}
                        <button
                            onClick={() => setShowVibeGuide(!showVibeGuide)}
                            className={`
                                w-full flex items-center justify-between px-4 py-3 rounded-xl border text-left transition-all
                                ${showVibeGuide
                                    ? 'bg-gradient-to-r from-cyan-500/20 to-violet-500/20 border-cyan-500/30 text-slate-100'
                                    : 'bg-slate-800/30 border-slate-700/50 text-slate-300 hover:text-slate-100 hover:bg-slate-700/50'
                                }
                            `}
                        >
                            <span className="font-medium text-sm">📖 {t('models.vibeGuide')}</span>
                            <svg className={`w-4 h-4 transition-transform ${showVibeGuide ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                        </button>

                        {/* Categories */}
                        <div className="bg-slate-800/30 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4">
                            <h2 className="text-sm font-medium text-slate-400 uppercase tracking-wider mb-3">{t('filter.categories')}</h2>
                            <div className="space-y-2">
                                {categories.map((cat) => (
                                    <button
                                        key={cat.id}
                                        onClick={() => {
                                            setActiveCategory(cat.id);
                                            setSearchQuery('');
                                            window.scrollTo({ top: 0, behavior: 'smooth' });
                                        }}
                                        className={`
                                            w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left
                                            transition-all duration-200 border
                                            ${activeCategory === cat.id && !searchQuery
                                                ? 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30'
                                                : 'bg-slate-700/30 text-slate-400 border-transparent hover:bg-slate-700/50 hover:text-slate-100'
                                            }
                                        `}
                                    >
                                        <span className="shrink-0 text-lg"><TranslatedText text={cat.icon} /></span>
                                        <span className="flex-1 break-words"><TranslatedText text={cat.name} /></span>
                                        <span className={`shrink-0 px-2 py-0.5 rounded-md text-xs ${activeCategory === cat.id && !searchQuery ? 'bg-cyan-500/30' : 'bg-slate-700/50'}`}>
                                            {cat.models.length}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </aside>

            {/* Main Content Area */}
            <div className="flex-1 min-w-0">
                <ModelRecommendationBanner
                    allModels={categories[0]?.models || []}
                    onOpenModelDetails={(summary: BannerModelSummary) => {
                        const fullModel = categories[0]?.models.find((m) => m.name === summary.name);
                        if (fullModel) openModelDetails(fullModel);
                    }}
                    onOpenVisualizer={handleOpenVisualizer}
                    onJumpToModel={(modelName) => {
                        const found = categories[0]?.models.find((m) => m.name === modelName);
                        if (!found) return;
                        setActiveCategory('all');
                        setSearchQuery('');
                        setActiveFilters((prev) => prev.filter((f) => f !== 'recommended'));
                        setHighlightedModel(found.name);
                        if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
                        highlightTimeoutRef.current = setTimeout(() => {
                            setHighlightedModel(null);
                        }, 4000);
                        scrollToModel(found.name);
                    }}
                />
                <div className="mb-4 lg:hidden">
                    <SimulatorCTA onOpen={() => handleOpenVisualizer(categories[0].models[0].name)} />
                </div>
                {/* Sentinel: marks the search bar's natural position */}
                <div ref={sentinelRef} className="lg:hidden h-0" />

                {/* Mobile Filters - Sticky only after scrolling past natural position */}
                {/* Once it sticks, the bar rises into a frosted top-0 band shared with the
                    language, theme and search buttons — the space the referral buttons vacate on scroll. */}
                <div className={`lg:hidden -mx-4 px-4 mb-6 sticky z-20 ${isSticky ? 'top-0 pt-3 sm:pt-8 pb-3 bg-slate-950/90 backdrop-blur-xl border-b border-slate-800/60 shadow-sm' : 'top-16 sm:top-24 pb-4'}`}>
                    <div style={isSticky ? { paddingLeft: 'max(0px, calc(var(--global-controls-right, 148px) - 4px))' } : undefined}>
                        <SearchFilter
                            compact
                            value={searchQuery}
                            onChange={setSearchQuery}
                            resultCount={activeModels.length}
                            totalCount={categories[0].models.length}
                            itemLabel="models"
                        />
                    </div>

                    <div className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${stickyCollapseActive ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'}`}>
                        <div className="overflow-hidden">
                        <div className="space-y-4 pt-4">
                            <button
                                type="button"
                                onClick={() => setShowVibeGuide(!showVibeGuide)}
                                className="flex items-center justify-between w-full min-h-11 py-2 text-left cursor-pointer"
                            >
                                <span className="text-sm text-slate-500 uppercase tracking-wider font-medium">{t('models.vibeGuide')}</span>
                                <svg
                                    className={`w-4 h-4 text-slate-500 transition-transform duration-300 ${showVibeGuide ? 'rotate-180' : ''}`}
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </button>

                            <div className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${showVibeGuide ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'}`}>
                                <div className="overflow-hidden">
                                    <div className="grid gap-2 pt-2 pb-4">
                                        {Object.entries(vibeGuide).map(([key, guide]) => (
                                            <div key={key} className="p-3 rounded-lg bg-slate-800/50 border border-slate-700/50">
                                                <h4 className="text-slate-100 font-semibold text-xs mb-1"><TranslatedText text={guide.title} /></h4>
                                                <p className="text-[10px] text-slate-500 mb-1"><TranslatedText text={guide.includes} /></p>
                                                <p className="text-[10px] text-slate-400 mb-1"><TranslatedText text={guide.vibe} /></p>
                                                <p className="text-[10px] text-emerald-400">
                                                    <span className="font-medium"><TranslatedText text={"Best:"} /></span> <TranslatedText text={guide.bestFor} />
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-3">
                                <button
                                    type="button"
                                    onClick={() => setShowMobileCategories(!showMobileCategories)}
                                    className="flex items-center justify-between w-full min-h-11 py-2 text-left cursor-pointer"
                                >
                                    <span className="text-sm text-slate-500 uppercase tracking-wider font-medium">{t('filter.categories')}</span>
                                    <svg
                                        className={`w-4 h-4 text-slate-500 transition-transform duration-300 ${showMobileCategories ? 'rotate-180' : ''}`}
                                        fill="none"
                                        stroke="currentColor"
                                        viewBox="0 0 24 24"
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                    </svg>
                                </button>

                                <div className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${showMobileCategories ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'}`}>
                                    <div className="overflow-hidden">
                                        <div className="flex flex-wrap gap-2 pt-2">
                                            {categories.map((cat) => (
                                                <button
                                                    key={cat.id}
                                                    onClick={() => {
                                                        setActiveCategory(cat.id);
                                                        setSearchQuery('');
                                                    }}
                                                    className={`
                                                        max-w-full flex items-center justify-between shrink-0 px-4 py-2 rounded-xl text-sm font-medium transition-all text-left border
                                                        ${activeCategory === cat.id && !searchQuery
                                                            ? 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30'
                                                            : 'bg-slate-800/50 text-slate-400 border-slate-700/50'
                                                        }
                                                    `}
                                                >
                                                    <span className="shrink-0 mr-2"><TranslatedText text={cat.icon} /></span>
                                                    <span className="flex-1 break-words"><TranslatedText text={cat.name} /></span>
                                                    <span className={`shrink-0 ml-2 px-1.5 py-0.5 rounded-md text-xs ${activeCategory === cat.id && !searchQuery ? 'bg-cyan-500/30' : 'bg-slate-700/50'}`}>
                                                        {cat.models.length}
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        </div>
                    </div>

                </div>

                {/* Header with Sort */}
                <div className="mb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div className="flex-1 min-w-0 pr-2">
                        <h2 className="text-2xl font-bold text-slate-100 mb-2 flex items-center gap-3">
                            {searchQuery ? (
                                <><span>🔍</span> {t('models.title')}</>
                            ) : (
                                <>
                                    <span><TranslatedText text={categories.find(c => c.id === activeCategory)?.icon || '📚'} /></span>
                                    <TranslatedText text={categories.find(c => c.id === activeCategory)?.name || 'All Models'} />
                                </>
                            )}
                        </h2>
                        <p className="text-slate-400 text-sm">
                            <TranslatedText text={searchQuery
                                ? `Found ${activeModels.length} models matching "${searchQuery}"`
                                : categories.find(c => c.id === activeCategory)?.description} />
                        </p>
                    </div>

                    {/* Sort Dropdown & View Toggle */}
                    <div className="flex items-center gap-3 shrink-0">
                        <ViewToggle viewMode={viewMode} onChange={setViewMode} id="models-view" />

                        <div className="relative group flex items-center bg-slate-800/50 border border-slate-700/50 rounded-xl focus-within:border-cyan-500/50 focus-within:ring-1 focus-within:ring-cyan-500/50 transition-all hover:bg-slate-800 cursor-pointer">
                            <div className="pl-3 flex items-center pointer-events-none whitespace-nowrap">
                                <span className="text-slate-400 text-xs uppercase font-bold tracking-wider">
                                    {t('settings.sort') || 'Sort:'}
                                </span>
                            </div>
                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                className="
                                    appearance-none outline-none bg-transparent w-full
                                    pl-2 pr-10 py-2.5 text-sm font-medium text-slate-100
                                    cursor-pointer
                                "
                            >
                                <option value="date-desc">{t('settings.sortDateNewest')}</option>
                                <option value="date-asc">{t('settings.sortDateOldest')}</option>
                                <option value="confidence-desc">{t('settings.sortConfidence') || 'Top Rated (Confidence-Weighted)'}</option>
                                <option value="score-desc">{t('settings.sortScoreHighLow')}</option>
                                <option value="score-asc">{t('settings.sortScoreLowHigh')}</option>
                                <option value="name-asc">{t('settings.sortNameAZ')}</option>
                                <option value="name-desc">{t('settings.sortNameZA')}</option>
                            </select>
                            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                                <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </div>
                        </div>
                    </div>
                </div>



                {/* Vibe Guide Content (Shows above grid if active) */}
                {showVibeGuide && (
                    <div className="hidden lg:grid mb-8 gap-3 md:grid-cols-2 animate-in fade-in slide-in-from-top-4 duration-300">
                        {Object.entries(vibeGuide).map(([key, guide]) => (
                            <div key={key} className="p-4 rounded-xl bg-slate-800/30 border border-slate-700/50 hover:bg-slate-800/50 transition-colors">
                                <h4 className="text-slate-100 font-semibold text-sm mb-1"><TranslatedText text={guide.title} /></h4>
                                <p className="text-xs text-slate-500 mb-2"><TranslatedText text={guide.includes} /></p>
                                <p className="text-xs text-slate-400 mb-2"><TranslatedText text={guide.vibe} /></p>
                                <p className="text-xs text-emerald-400">
                                    <span className="font-medium"><TranslatedText text={"Best for:"} /></span> <TranslatedText text={guide.bestFor} />
                                </p>
                            </div>
                        ))}
                    </div>
                )}

                {/* Model Grid / List */}
                <div>
                {activeModels.length > 0 ? (
                    <>
                    <AnimatePresence mode="wait">
                        {viewMode === 'list' ? (
                            <motion.div
                                key="list-view"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="bg-slate-900/50 rounded-2xl border border-slate-800 overflow-hidden"
                            >
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-slate-800/80 text-slate-400 text-sm uppercase tracking-wider">
                                                <th className="p-3 md:p-4 font-medium cursor-pointer hover:text-slate-100" onClick={() => handleSort('name')}>{t('models.thName') || 'Name'}</th>
                                                <th className="p-3 md:p-4 font-medium cursor-pointer hover:text-slate-100 whitespace-nowrap" onClick={() => handleSort('date')}>{t('models.thDate') || 'Date'}</th>
                                                <th className="p-3 md:p-4 font-medium cursor-pointer hover:text-slate-100 whitespace-nowrap" onClick={() => handleSort('score')}>{t('models.thScore') || 'Score'}</th>
                                                <th className="hidden md:table-cell p-4 font-medium">{t('models.thBadges') || 'Badges'}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-800">
                                            {visibleModels.map((model, index) => {
                                                const isTargeted = highlightedModel === model.name;
                                                const slug = modelNameToSlug(model.name);
                                                return (
                                                    <tr
                                                        key={model.name}
                                                        id={slug}
                                                        data-model-name={model.name}
                                                        data-model-slug={slug}
                                                        className={`group transition-colors duration-200 scroll-mt-32 ${
                                                            index >= 12 && !isTargeted ? 'cv-auto-item' : ''
                                                        } ${
                                                            isTargeted
                                                                ? 'bg-cyan-950/60 ring-2 ring-cyan-400 ring-inset shadow-[0_0_20px_rgba(6,182,212,0.3)]'
                                                                : 'hover:bg-slate-800/50'
                                                        }`}
                                                    >
                                                        <td className="p-3 md:p-4 font-medium text-slate-100">
                                                            <div className="flex items-center gap-2 md:gap-3">
                                                                <span className="text-lg md:text-2xl"><TranslatedText text={getVibeIcon(model.consensus)} /></span>
                                                                <div><button type="button" className="text-left text-sm hover:text-cyan-400 md:text-base" onClick={() => openModelDetails(model)}>{model.name}</button>
                                                                  <button type="button" className="block mt-1 text-xs text-cyan-400 hover:underline" aria-label={tx(`Try ${model.name} in simulator`)} onClick={() => handleOpenVisualizer(model.name)}><TranslatedText text={"Try in simulator"} /></button>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="p-3 md:p-4 text-slate-400 text-xs md:text-sm whitespace-nowrap"><TranslatedText text={model.date} /></td>
                                                        <td className="p-3 md:p-4">
                                                            <div className="flex items-center gap-2">
                                                                {(model.totalVotes ?? 0) > 0 && model.communityScore !== undefined ? (
                                                                    <>
                                                                        <span className="text-cyan-400 font-bold text-sm tabular-nums">{model.communityScore}%</span>
                                                                        <div className="hidden sm:block w-16 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                                                                            <div className="h-full bg-cyan-500" style={{ width: `${Math.min(100, Math.max(0, model.communityScore))}%` }} />
                                                                        </div>
                                                                    </>
                                                                ) : (
                                                                    <span className="text-slate-500 text-sm">—</span>
                                                                )}
                                                                <ConfidencePill
                                                                    reviewCount={model.totalVotes || 0}
                                                                    routeCount={getModelFleetStat(model.name)?.routes || 0}
                                                                />
                                                            </div>
                                                        </td>
                                                        <td className="hidden md:table-cell p-4">
                                                            {model.badge && (
                                                                <span className="px-2 py-1 rounded text-xs font-medium bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                                                    <TranslatedText text={model.badge} />
                                                                </span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </motion.div>
                        ) : (
                            <motion.div
                                key="grid-view"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-2"
                            >
                                {visibleModels.map((model, index) => {
                                    const topicId = model.forumUrl ? extractTopicId(model.forumUrl) : null;
                                    const activity = topicId && forumActivity ? forumActivity[topicId] : undefined;
                                    const isTargeted = highlightedModel === model.name;
                                    const slug = modelNameToSlug(model.name);
                                    return (
                                        <div
                                            key={model.name}
                                            id={slug}
                                            data-model-name={model.name}
                                            data-model-slug={slug}
                                            className={`h-full scroll-mt-32 ${index >= 4 && !isTargeted ? 'cv-auto-card' : ''}`}
                                        >
                                            {model.name === 'Pop v2' && <span id="pop-model-v2" className="sr-only" />}
                                            <LazyModelCard forceShow={isTargeted}>
                                                <ModelCard
                                                    model={model}
                                                    onDetails={openModelDetails}
                                                    onExpand={handleOpenVisualizer}
                                                    onFilterByTag={handleFilterByTag}
                                                    forumActivity={activity}
                                                    isHighlighted={isTargeted}
                                                />
                                            </LazyModelCard>
                                        </div>
                                    );
                                })}
                            </motion.div>
                        )}
                    </AnimatePresence>
                    {hasMoreModels && <div ref={loadMoreRef} aria-hidden="true" className="h-1" />}
                    </>
                ) : (
                    <div className="text-center py-20 bg-slate-800/30 rounded-2xl border border-slate-700/50">
                        <span className="text-4xl mb-4 block">🔍</span>
                        <h3 className="text-xl font-medium text-slate-100 mb-2">{t('models.noModelsFound') || 'No models found'}</h3>
                        <p className="text-slate-400">{t('models.tryAdjustingSearch') || 'Try adjusting your search terms'}</p>
                    </div>
                )}
                </div>

            </div>

            {detailModel && (
                <ErrorBoundary onReset={closeModelDetails}>
                    <ModelDetailModal
                        model={rawCategories.flatMap(category => category.models).find(model => model.name === detailModel.name) ?? detailModel}
                        onClose={closeModelDetails}
                        onExpandVisualizer={handleOpenVisualizer}
                        onFilterByTag={handleFilterByTag}
                        forumActivity={detailModel.forumUrl ? forumActivity?.[extractTopicId(detailModel.forumUrl) || 0] : undefined}
                    />
                </ErrorBoundary>
            )}
            {visualizerModelName !== null && (
                <ErrorBoundary onReset={handleCloseVisualizer}>
                    <SimulatorModal
                        initialModelId={modelNameToSlug(visualizerModelName)}
                        onClose={handleCloseVisualizer}
                        onModelChange={id => {
                            const url = new URL(window.location.href);
                            url.searchParams.set('sim', id);
                            window.history.replaceState(window.history.state, '', url.toString());
                        }}
                    />
                </ErrorBoundary>
            )}
        </div>
    );
}
