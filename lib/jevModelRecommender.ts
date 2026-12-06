import fs from 'fs';
import path from 'path';
import modelsData from '@/data/models.json';
import carsData from '@/data/cars.json';
import { getVehicleCommunityPicks, type VehicleCommunityPicksSummary } from './recommendationDb';

export interface VehicleQuery {
    year: number;
    vehicleId: string;
    make: string;
    model: string;
    requiredPackage?: string;
    device?: string;
}

export interface EvidenceItem {
    source: 'driver_review' | 'discord_comment' | 'community_consensus' | 'tested_on' | 'community_db';
    modelName?: string;
    author?: string;
    rating?: number;
    text: string;
}

export interface AlternativeModel {
    name: string;
    probability: number;
    communityScore?: number;
    badge?: string;
}

export interface ModelRecommendationResult {
    status: 'recommended' | 'unconfirmed';
    decisionSource: 'jev' | 'local-fallback' | 'insufficient-evidence';
    vehicle: VehicleQuery;
    recommendedModel?: string;
    confidence?: number;
    jevProbability?: number;
    noulConfirmation?: number;
    evidenceStrength?: number;
    reasonSummary: string;
    vehicleConsensus?: string;
    alternatives: AlternativeModel[];
    evidence: EvidenceItem[];
    communityPicks: VehicleCommunityPicksSummary;
    deviceNote?: string;
}

interface RawModelEntry {
    name: string;
    date?: string;
    badge?: string;
    tags?: string[];
    communityScore?: number;
    totalVotes?: number;
    consensus?: string;
    vibe?: string;
    bestFor?: string;
    steeringFeel?: string;
    note?: string;
    testedOn?: string[];
    positives?: string[];
    negatives?: string[];
    routesDriven?: number;
}

interface RawCarEntry {
    id: string;
    make: string;
    model: string;
    years: string;
    hardware?: { device?: string; harness?: string; radar?: string };
    bestSettings?: { drivingModel?: string; [key: string]: unknown };
    configs?: Array<{ name: string; settings?: { drivingModel?: string } }>;
    communityConsensus?: string;
    reviews?: Array<{ user: string; rating: number; comment: string }>;
    forumQuotes?: Array<{ text: string; user?: string; context?: string }>;
}

interface IndexedDiscordComment {
    modelName: string | null;
    author: string;
    timestamp: string;
    content: string;
    contentLower: string;
}

const ALL_MODELS: RawModelEntry[] = (() => {
    const seen = new Set<string>();
    const out: RawModelEntry[] = [];
    for (const cat of modelsData.categories as { models: RawModelEntry[] }[]) {
        for (const m of cat.models) {
            if (!seen.has(m.name)) {
                seen.add(m.name);
                out.push(m);
            }
        }
    }
    return out;
})();

const MODEL_BY_LOWER = new Map<string, RawModelEntry>(
    ALL_MODELS.map((m) => [m.name.toLowerCase(), m]),
);

const MODEL_ALIASES: Record<string, string> = {
    'pop model v2': 'Pop v2',
    'pop v2': 'Pop v2',
    'nevada model': 'North Nevada Model V2',
    'op model 10 v3': 'OP Model 10 v3',
    'opm10v3': 'OP Model 10 v3',
    'dtr v6': 'Down to Ride v6',
    'dtr6': 'Down to Ride v6',
    'down to ride v6': 'Down to Ride v6',
    'wmi v12': 'WMI V12',
    'wmiv12': 'WMI V12',
    'dark souls v2': 'Dark Souls Model v2',
    'dark souls model v2': 'Dark Souls Model v2',
    'tcpmv3': 'TCPmV3 (The Cool Peoples Model)',
    'the cool peoples model v3': 'The Cool Peoples Model v3',
    'recertified herbalist': 'Recertified Herbalist',
    'north dakota': 'North Dakota',
    'wd40': 'WD40',
};

export function resolveCanonicalModelName(raw?: string | null): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed || /^branch\s+default$/i.test(trimmed)) return null;
    const lower = trimmed.toLowerCase();
    const direct = MODEL_BY_LOWER.get(lower);
    if (direct) return direct.name;
    const aliased = MODEL_ALIASES[lower];
    if (aliased && MODEL_BY_LOWER.has(aliased.toLowerCase())) {
        return MODEL_BY_LOWER.get(aliased.toLowerCase())!.name;
    }
    return null;
}

const DISCORD_SPECIAL_ALIASES: Record<string, string[]> = {
    'TCPmV3 (The Cool Peoples Model)': ['the cool peoples model v3', 'the cool people’s model v3', 'tcpmv3'],
    'GWM V9 (gWM9)': ['gwm9'],
    'Down to Ride v6': ['down to ride [revision 6]', 'down to ride revision 6', 'dtr6'],
    'WMI V12': ['wmiv12', 'wmi v12'],
    'WMI V11': ['wmiv11', 'wmi v11'],
    'WMI v10': ['wmiv10', 'wmi v10'],
    'WMI V9': ['wmiv9', 'wmi v9'],
    'WMI V8': ['wmiv8', 'wmi v8'],
    'WMI V7': ['wmiv7', 'wmi v7'],
    'Dark Souls Model v2': ['dark souls model v2', 'darksouls model v2', 'dark souls v2'],
    'OP Model 10 v3': ['op model 10 v3', 'opmodel 10 v3', 'op model 10v3'],
    'OP Model 10 v2': ['op model 10 v2', 'opmodel 10 v2', 'op model 10v2'],
    'OP Model 10': ['op model 10', 'opmodel 10'],
    'OP Model 9': ['op model 9', 'opmodel 9'],
    'OP Model 8': ['op model 8', 'opmodel 8'],
    'OP Model 7': ['op model 7', 'opmodel 7'],
    'OP Model': ['op model ', 'opmodel ['],
    'Pop v2': ['pop model v2', 'pop v2'],
    'Pop Model': ['pop model ', 'pop model ['],
    'Aggressive TR': ['aggressive tomb raider'],
    'Neurips Driving Model': ['neurips model'],
    'Liquid Crystal Driving': ['liquid crystal'],
    'WMI': ['wmi model'],
    'WMI2': ['wmiv2'],
    'gWM Model v3': ['gwm v3 model'],
    'gWM v5': ['gwm5'],
    'gWM v6': ['gwm6'],
    'gWM v8': ['gwm8'],
    'Nuggets in Digon': ['nuggets in dijon', 'nuggets in digon'],
    'Duck Amigo': ['=da'],
    'New Lemon Pie (NLP)': ['new lemon pie'],
    'Bad Dragon (BD)': ['bad dragon'],
    'New Delhi (ND)': ['new delhi'],
    'Los Angeles (LA)': ['=la- los angeles'],
    'Los Angeles V2 (LA2)': ['la- los angeles v2'],
    'Certified Herbalist (CH)': ['=ch - certified herbalist'],
    'Vibe (Custom Model)': ['vibe (custom model)'],
    'Down to Ride (Original)': ['=dtr - down to ride'],
    'Down to Ride v3': ['down to ride v3'],
    'Down to Ride v4': ['down to ride v4'],
    'Organic Kerrygold': ['organic kerrygold'],
    'Watermelon Model (WM)': ['watermelon model (wm)'],
    'Green Watermelon (gWM)': ['green watermelon'],
    'gWM Model v2': ['gwm model v2'],
    'gWM v4': ['gwm v4'],
    'gWM7': ['gwm7'],
    'Tomb Raider 10': ['tomb raider 10'],
    'Cookiemonster Tomb Raider': ['cookiemonster'],
    'Space Lab Model': ['=space lab model'],
};

let discordIndexCache: IndexedDiscordComment[] | null = null;

function matchDiscordFileToModel(fileName: string): string | null {
    const clean = fileName
        .replace('sunnypilot - driving-model-discussion - ', '')
        .replace(/\s*\[[^\]]+\]\.json$/, '')
        .replace(/\s*\([^)]+\)/g, '')
        .trim()
        .toLowerCase();
    const fullLower = fileName.toLowerCase();

    for (const [modelName, aliases] of Object.entries(DISCORD_SPECIAL_ALIASES)) {
        for (const alias of aliases) {
            if (alias.startsWith('=')) {
                if (clean === alias.slice(1)) return resolveCanonicalModelName(modelName) ?? modelName;
            } else if (fullLower.includes(alias)) {
                return resolveCanonicalModelName(modelName) ?? modelName;
            }
        }
    }

    const sortedModels = [...ALL_MODELS].sort((a, b) => b.name.length - a.name.length);
    for (const m of sortedModels) {
        const ml = m.name.toLowerCase();
        if (clean === ml || clean.startsWith(`${ml} `) || fullLower.includes(` - ${ml}`)) {
            return m.name;
        }
    }
    return null;
}

function getDiscordIndex(): IndexedDiscordComment[] {
    if (discordIndexCache !== null) return discordIndexCache;
    const dir = path.join(process.cwd(), 'data', 'discord_feedback');
    const comments: IndexedDiscordComment[] = [];
    try {
        if (!fs.existsSync(dir)) {
            discordIndexCache = [];
            return discordIndexCache;
        }
        const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
        for (const file of files) {
            const modelName = matchDiscordFileToModel(file);
            try {
                const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as {
                    messages?: Array<{
                        content?: string;
                        timestamp?: string;
                        author?: { nickname?: string; name?: string };
                    }>;
                };
                for (const msg of raw.messages ?? []) {
                    const text = typeof msg.content === 'string' ? msg.content.trim() : '';
                    if (text.length < 12) continue;
                    comments.push({
                        modelName,
                        author: msg.author?.nickname || msg.author?.name || 'Discord Driver',
                        timestamp: msg.timestamp || '',
                        content: text.slice(0, 400),
                        contentLower: text.toLowerCase(),
                    });
                }
            } catch {
                // Skip malformed archive file
            }
        }
    } catch (err) {
        console.error('[jevModelRecommender] Failed to index discord_feedback:', err);
    }
    discordIndexCache = comments;
    return discordIndexCache;
}

function normalizeText(value: string): string {
    return value
        .toLowerCase()
        .replace(/\(hybrid\)|\(ev\)|\(euv\)|hybrid|phev|electric/gi, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function buildVehicleRegexes(make: string, model: string): RegExp[] {
    const cleanedModel = model
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\b(hybrid|phev|plug-in|ev|euv|4wd|awd|fwd|sedan|hatchback|wagon|coupe)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const patterns = new Set<string>();
    const pushToken = (token: string) => {
        const t = token.trim();
        if (t.length < 3) return;
        const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[-\\s]?');
        patterns.add(`\\b${escaped}\\b`);
    };

    pushToken(cleanedModel);
    // Common EV/model shorthand like "Ioniq 5" -> "ioniq5", "Model 3" -> "model 3"
    if (/\s/.test(cleanedModel)) {
        const joined = cleanedModel.replace(/\s+/g, '');
        if (joined.length >= 4 && !/^\d+$/.test(joined)) pushToken(joined);
    }
    // Also support "Make Model" when model name alone is numeric or ambiguous (e.g. "RAM 1500", "BMW i4", "Mazda 3")
    if (/^\d+$/.test(cleanedModel) || cleanedModel.length <= 3) {
        patterns.clear();
        pushToken(`${make} ${cleanedModel}`);
        if (make.toLowerCase() === 'ram' && cleanedModel === '1500') pushToken('ram 1500');
        if (cleanedModel.toLowerCase() === 'ilx') pushToken('ilx');
        if (cleanedModel.toLowerCase() === 'tlx') pushToken('tlx');
        if (cleanedModel.toLowerCase() === 'rdx') pushToken('rdx');
        if (cleanedModel.toLowerCase() === 'mdx') pushToken('mdx');
        if (cleanedModel.toLowerCase() === 'r1s') pushToken('r1s');
        if (cleanedModel.toLowerCase() === 'r1t') pushToken('r1t');
        if (cleanedModel.toLowerCase() === 'ev6') pushToken('ev6');
        if (cleanedModel.toLowerCase() === 'ev9') pushToken('ev9');
    }

    return Array.from(patterns).map((p) => new RegExp(p, 'i'));
}

function parseYearRange(yearsStr: string): [number, number] | null {
    const nums = yearsStr.match(/\d{4}/g)?.map(Number);
    if (!nums || nums.length === 0) return null;
    if (nums.length === 1) return [nums[0], nums[0]];
    return [Math.min(...nums), Math.max(...nums)];
}

function matchCarsJson(vehicle: VehicleQuery): RawCarEntry[] {
    const makeLower = vehicle.make.toLowerCase().trim();
    const targetNorm = normalizeText(vehicle.model);
    const vehicles = (carsData.vehicles as RawCarEntry[]).filter((car) => {
        if (car.make.toLowerCase().trim() !== makeLower) return false;
        const carNorm = normalizeText(car.model);
        if (!carNorm || !targetNorm) return false;
        if (carNorm === targetNorm) return true;
        // Handle e.g. "Bolt EV/EUV" vs "Bolt EUV" or "Tucson Hybrid" vs "Tucson (Hybrid)"
        const carTokens = carNorm.split(' ');
        const targetTokens = targetNorm.split(' ');
        if (carTokens[0] === targetTokens[0] && targetTokens[0].length >= 4) {
            if (carTokens.every((t) => targetTokens.includes(t)) || targetTokens.every((t) => carTokens.includes(t))) {
                return true;
            }
        }
        return false;
    });

    // Prefer entries whose year range covers the selected year
    const exactYearMatches = vehicles.filter((car) => {
        const range = parseYearRange(car.years);
        return range ? vehicle.year >= range[0] && vehicle.year <= range[1] : false;
    });
    return exactYearMatches.length > 0 ? exactYearMatches : vehicles;
}

const POSITIVE_SIGNAL = /\b(great|awesome|amazing|perfect|best|smooth|love|good|excellent|stable|rock\s*solid|solid|natural|recommend|favorite|favourite|on\s*rails|impressive|clean|nice)\b/i;
const NEGATIVE_SIGNAL = /\b(bad|terrible|worst|ping[-\s]?pong|hug\s*left|hug\s*right|wobble|oscillat|jerk|scary|unstable|trash|hate|unusable|fails)\b/i;

function isChestnutOnlyModel(model: RawModelEntry): boolean {
    const text = `${model.name} ${model.consensus ?? ''} ${model.note ?? ''} ${(model.tags ?? []).join(' ')}`.toLowerCase();
    return /\bchestnut\b|egpu/.test(text);
}

interface CandidateEvidence {
    model: RawModelEntry;
    isCarPresetRecommended: boolean;
    testedOnMatch: boolean;
    carReviewMentions: number;
    discordMentions: number;
    discordPositiveHits: number;
    discordNegativeHits: number;
    communityDbCount: number;
    sampleComments: string[];
    preScore: number;
}

export interface CollectedVehicleContext {
    matchedCars: RawCarEntry[];
    vehicleConsensus?: string;
    driverReviews: EvidenceItem[];
    discordComments: EvidenceItem[];
    candidates: CandidateEvidence[];
    communityPicks: VehicleCommunityPicksSummary;
}

export function collectVehicleEvidence(vehicle: VehicleQuery, voterHash?: string): CollectedVehicleContext {
    const matchedCars = matchCarsJson(vehicle);
    const vehicleRegexes = buildVehicleRegexes(vehicle.make, vehicle.model);
    const communityPicks = getVehicleCommunityPicks(
        vehicle.vehicleId,
        vehicle.make,
        vehicle.model,
        voterHash,
        vehicle.year,
    );

    const candidateMap = new Map<string, CandidateEvidence>();
    const ensureCandidate = (modelName: string): CandidateEvidence | null => {
        const canonical = resolveCanonicalModelName(modelName);
        if (!canonical) return null;
        if (!candidateMap.has(canonical)) {
            const entry = MODEL_BY_LOWER.get(canonical.toLowerCase())!;
            candidateMap.set(canonical, {
                model: entry,
                isCarPresetRecommended: false,
                testedOnMatch: false,
                carReviewMentions: 0,
                discordMentions: 0,
                discordPositiveHits: 0,
                discordNegativeHits: 0,
                communityDbCount: 0,
                sampleComments: [],
                preScore: 0,
            });
        }
        return candidateMap.get(canonical)!;
    };

    const driverReviews: EvidenceItem[] = [];
    let vehicleConsensus: string | undefined;

    for (const car of matchedCars) {
        if (!vehicleConsensus && car.communityConsensus) {
            vehicleConsensus = car.communityConsensus;
        }
        const bestModel = resolveCanonicalModelName(car.bestSettings?.drivingModel);
        if (bestModel) {
            const c = ensureCandidate(bestModel);
            if (c) {
                c.isCarPresetRecommended = true;
                c.preScore += 50;
            }
        }
        for (const cfg of car.configs ?? []) {
            const cfgModel = resolveCanonicalModelName(cfg.settings?.drivingModel);
            if (cfgModel) {
                const c = ensureCandidate(cfgModel);
                if (c) c.preScore += 20;
            }
        }
        for (const rev of car.reviews ?? []) {
            driverReviews.push({
                source: 'driver_review',
                author: rev.user,
                rating: rev.rating,
                text: rev.comment,
                modelName: bestModel ?? undefined,
            });
            for (const m of ALL_MODELS) {
                if (rev.comment.toLowerCase().includes(m.name.toLowerCase())) {
                    const c = ensureCandidate(m.name);
                    if (c) {
                        c.carReviewMentions++;
                        c.preScore += rev.rating >= 4 ? 25 : 5;
                        c.sampleComments.push(rev.comment);
                    }
                }
            }
        }
        for (const quote of car.forumQuotes ?? []) {
            driverReviews.push({
                source: 'driver_review',
                author: quote.user,
                text: quote.text,
            });
        }
    }

    // Check models.json `testedOn`
    for (const m of ALL_MODELS) {
        const tested = m.testedOn ?? [];
        const hasMatch = tested.some((item) => vehicleRegexes.some((re) => re.test(item)));
        if (hasMatch) {
            const c = ensureCandidate(m.name);
            if (c) {
                c.testedOnMatch = true;
                c.preScore += 22 + ((m.communityScore ?? 60) / 10);
            }
        }
    }

    // Check Discord feedback archives for driver comments mentioning this vehicle
    const discordComments: EvidenceItem[] = [];
    const discordIndex = getDiscordIndex();
    for (const msg of discordIndex) {
        if (!vehicleRegexes.some((re) => re.test(msg.content))) continue;
        let inferredModel = msg.modelName;
        if (!inferredModel) {
            // Try detecting explicit model names inside general discussion messages
            for (const m of ALL_MODELS) {
                if (m.name.length >= 5 && msg.contentLower.includes(m.name.toLowerCase())) {
                    inferredModel = m.name;
                    break;
                }
            }
        }
        if (inferredModel) {
            const c = ensureCandidate(inferredModel);
            if (c) {
                c.discordMentions++;
                const isPos = POSITIVE_SIGNAL.test(msg.content);
                const isNeg = NEGATIVE_SIGNAL.test(msg.content);
                if (isPos && !isNeg) {
                    c.discordPositiveHits++;
                    c.preScore += 14;
                } else if (isNeg && !isPos) {
                    c.discordNegativeHits++;
                    c.preScore += 2;
                } else {
                    c.preScore += 6;
                }
                if (c.sampleComments.length < 3) {
                    c.sampleComments.push(msg.content);
                }
            }
        }
        if (discordComments.length < 18) {
            discordComments.push({
                source: 'discord_comment',
                modelName: inferredModel ?? undefined,
                author: msg.author,
                text: msg.content,
            });
        }
    }

    // Include community picks submitted into our own SQLite database
    for (const pick of communityPicks.topModels) {
        const c = ensureCandidate(pick.modelName);
        if (c) {
            c.communityDbCount = pick.count;
            c.preScore += pick.count * 12;
        }
    }

    const candidates = Array.from(candidateMap.values())
        .sort((a, b) => {
            if (b.preScore !== a.preScore) return b.preScore - a.preScore;
            return (b.model.communityScore ?? 0) - (a.model.communityScore ?? 0);
        })
        .slice(0, 12);

    return {
        matchedCars,
        vehicleConsensus,
        driverReviews,
        discordComments,
        candidates,
        communityPicks,
    };
}

interface JevAnswerChoice {
    type: 'choice';
    choice: string;
    confidence: number;
    probabilities: Record<string, number>;
}

interface JevAnswerNoul {
    type: 'noul';
    noul: number;
}

interface JevAnswerScore {
    type: 'score';
    score: number;
    confidence?: number;
}

const recommendationCache = new Map<string, { result: Omit<ModelRecommendationResult, 'communityPicks'>; expires: number }>();

export function invalidateRecommendationCache(vehicleId: string) {
    for (const key of recommendationCache.keys()) {
        if (key.startsWith(`${vehicleId}::`)) {
            recommendationCache.delete(key);
        }
    }
}

function buildEvidenceList(
    context: CollectedVehicleContext,
    chosenModelName?: string,
    skipConsensusDuplicate = false,
): EvidenceItem[] {
    const items: EvidenceItem[] = [];
    if (context.vehicleConsensus && !skipConsensusDuplicate) {
        items.push({
            source: 'community_consensus',
            modelName: chosenModelName,
            text: context.vehicleConsensus,
        });
    }

    for (const rev of context.driverReviews) {
        if (items.length >= 5) break;
        items.push(rev);
    }

    // Prioritize Discord comments associated with the chosen model first
    const sortedDiscord = [...context.discordComments].sort((a, b) => {
        const aMatch = a.modelName === chosenModelName ? 1 : 0;
        const bMatch = b.modelName === chosenModelName ? 1 : 0;
        return bMatch - aMatch;
    });

    for (const comment of sortedDiscord) {
        if (items.length >= 6) break;
        items.push(comment);
    }

    if (chosenModelName) {
        const cand = context.candidates.find((c) => c.model.name === chosenModelName);
        if (cand?.testedOnMatch) {
            items.push({
                source: 'tested_on',
                modelName: chosenModelName,
                text: `${chosenModelName} lists ${context.matchedCars[0]?.model ?? 'this vehicle'} in community tested vehicles.`,
            });
        }
    }

    return items.slice(0, 6);
}

function buildDeviceNote(model: RawModelEntry | undefined, device?: string): string | undefined {
    if (!model || !device) return undefined;
    if (isChestnutOnlyModel(model) && (device === 'comma 3' || device === 'comma 3X')) {
        return `${model.name} is a Chestnut eGPU model; if you don't have comma chestnut hardware, consider a standard WMI or OP model.`;
    }
    return undefined;
}

async function callJevDecisionEngine(
    vehicle: VehicleQuery,
    context: CollectedVehicleContext,
    apiKey: string,
    signal?: AbortSignal,
): Promise<Omit<ModelRecommendationResult, 'communityPicks'>> {
    const state = {
        vehicle: {
            year: vehicle.year,
            make: vehicle.make,
            model: vehicle.model,
            requiredPackage: vehicle.requiredPackage ?? 'Unknown',
            device: vehicle.device ?? 'Not specified',
        },
        vehicleConsensus: context.vehicleConsensus ?? null,
        driverReviews: context.driverReviews.slice(0, 6).map((r) => ({
            author: r.author,
            rating: r.rating,
            text: r.text,
        })),
        discordComments: context.discordComments.slice(0, 12).map((c) => ({
            modelThread: c.modelName ?? 'General',
            author: c.author,
            comment: c.text.slice(0, 260),
        })),
        communityDatabasePicks: context.communityPicks.topModels,
        candidateModels: context.candidates.map((c) => ({
            name: c.model.name,
            badge: c.model.badge ?? null,
            communityScore: c.model.communityScore ?? null,
            totalVotes: c.model.totalVotes ?? null,
            bestFor: c.model.bestFor ?? null,
            steeringFeel: c.model.steeringFeel ?? null,
            consensus: c.model.consensus?.slice(0, 280) ?? null,
            isCarPresetRecommended: c.isCarPresetRecommended,
            testedOnMatch: c.testedOnMatch,
            discordMentionsForVehicle: c.discordMentions,
            discordPositiveHits: c.discordPositiveHits,
            discordNegativeHits: c.discordNegativeHits,
            communityDbPicks: c.communityDbCount,
            sampleVehicleComments: c.sampleComments.slice(0, 2).map((s) => s.slice(0, 220)),
        })),
    };

    const criteriaMap = Object.fromEntries(
        context.candidates.map((c) => [
            c.model.name,
            [
                c.isCarPresetRecommended ? 'Vehicle preset recommended model.' : '',
                c.testedOnMatch ? 'Explicitly tested on this vehicle.' : '',
                c.discordMentions > 0
                    ? `${c.discordMentions} driver comments mentioning this car (${c.discordPositiveHits} positive, ${c.discordNegativeHits} negative).`
                    : '',
                c.communityDbCount > 0 ? `${c.communityDbCount} community DB driver picks.` : '',
                c.model.communityScore ? `Overall score ${c.model.communityScore}%.` : '',
                c.model.bestFor ? `Best for: ${c.model.bestFor}.` : '',
            ]
                .filter(Boolean)
                .join(' ') || `Driving model ${c.model.name}`,
        ]),
    );

    const response = await fetch('https://api.typesafe.ai/v1/systemone', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
        },
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
        cache: 'no-store',
        body: JSON.stringify({
            model: process.env.TYPESAFE_MODEL || 'jev-latest',
            state,
            questions: {
                has_confirmed_recommendation: {
                    type: 'noul',
                    instructions:
                        'Based strictly on `vehicle`, `vehicleConsensus`, `driverReviews`, `discordComments`, `communityDatabasePicks`, and `candidateModels`, is there sufficient vehicle-specific driver review, comment, or community consensus evidence to reliably recommend a driving model for `vehicle`?',
                    criteria: {
                        true: 'There is concrete vehicle consensus, positive driver reviews, tested-on records, or positive driver comments supporting at least one candidate model for this specific vehicle.',
                        false: 'There are no meaningful vehicle-specific reviews or positive comments, mentions are only unanswered questions or complaints, or the evidence is too thin to confirm any model.',
                    },
                },
                recommended_model: {
                    type: 'choice',
                    instructions:
                        'Select the single best openpilot/sunnypilot driving model in `candidateModels` for `vehicle`, weighing `vehicleConsensus`, `driverReviews`, `discordComments`, `communityDatabasePicks`, and overall model community score. Also ensure compatibility with `vehicle.device` if specified (avoid eGPU-only Chestnut models unless compatible).',
                    criteria: criteriaMap,
                },
                evidence_strength: {
                    type: 'score',
                    instructions:
                        'Rate how strong and consistent the vehicle-specific driver reviews, Discord comments, and consensus are for recommending a model on `vehicle`.',
                    criteria: [
                        'No vehicle-specific reviews or positive driver comments support any candidate.',
                        'Sparse or ambiguous mentions with weak confirmation for this vehicle.',
                        'Solid consensus from vehicle reviews, tested-on reports, or multiple positive driver comments.',
                        'Strong, consistent driver reviews, consensus, and community reports praising a specific model for this vehicle.',
                    ],
                },
            },
        }),
    });

    if (!response.ok) {
        throw new Error(`TypeSafe HTTP ${response.status}`);
    }

    const payload = (await response.json()) as { answers?: Record<string, unknown> };
    const answers = payload?.answers;
    if (!answers) {
        throw new Error('Invalid TypeSafe response payload');
    }

    const noulAnswer = answers.has_confirmed_recommendation as JevAnswerNoul | undefined;
    const choiceAnswer = answers.recommended_model as JevAnswerChoice | undefined;
    const scoreAnswer = answers.evidence_strength as JevAnswerScore | undefined;

    if (
        !noulAnswer || noulAnswer.type !== 'noul' || typeof noulAnswer.noul !== 'number' ||
        !choiceAnswer || choiceAnswer.type !== 'choice' || typeof choiceAnswer.choice !== 'string' ||
        !scoreAnswer || scoreAnswer.type !== 'score' || typeof scoreAnswer.score !== 'number'
    ) {
        throw new Error('Unexpected TypeSafe answer shape');
    }

    const topModel = choiceAnswer.choice;
    const topProb = choiceAnswer.probabilities?.[topModel] ?? choiceAnswer.confidence ?? 0;
    const noul = noulAnswer.noul;
    const evidenceStrength = scoreAnswer.score;

    const sortedAlts: AlternativeModel[] = Object.entries(choiceAnswer.probabilities ?? {})
        .filter(([name]) => name !== topModel)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([name, probability]) => {
            const entry = MODEL_BY_LOWER.get(name.toLowerCase());
            return {
                name,
                probability,
                communityScore: entry?.communityScore,
                badge: entry?.badge,
            };
        });

    // Companion Noul confirmation gate:
    // Require clear confirmation from Noul (>= 0.60), non-trivial evidence strength (>= 1.1),
    // and meaningful Choice probability (>= 0.35 when several options compete, or >= 0.45 with 2 options).
    const minProb = context.candidates.length <= 2 ? 0.45 : 0.35;
    const isConfirmed = noul >= 0.60 && evidenceStrength >= 1.1 && topProb >= minProb;

    if (!isConfirmed) {
        return {
            status: 'unconfirmed',
            decisionSource: 'jev',
            vehicle,
            noulConfirmation: noul,
            evidenceStrength,
            reasonSummary:
                'Jev found insufficient or inconclusive vehicle-specific driver reviews and comments to confirm a top model for this car.',
            vehicleConsensus: context.vehicleConsensus,
            alternatives: [],
            evidence: buildEvidenceList(context),
        };
    }

    const chosenEntry = MODEL_BY_LOWER.get(topModel.toLowerCase());
    const reasonSummary =
        context.vehicleConsensus ||
        chosenEntry?.consensus ||
        `${topModel} scored highest in Jev's evaluation of driver reviews and vehicle feedback.`;
    return {
        status: 'recommended',
        decisionSource: 'jev',
        vehicle,
        recommendedModel: topModel,
        confidence: choiceAnswer.confidence,
        jevProbability: topProb,
        noulConfirmation: noul,
        evidenceStrength,
        reasonSummary,
        vehicleConsensus: context.vehicleConsensus,
        alternatives: sortedAlts,
        evidence: buildEvidenceList(context, topModel, reasonSummary === context.vehicleConsensus),
        deviceNote: buildDeviceNote(chosenEntry, vehicle.device),
    };
}

function fallbackDecision(
    vehicle: VehicleQuery,
    context: CollectedVehicleContext,
): Omit<ModelRecommendationResult, 'communityPicks'> {
    const top = context.candidates[0];
    const hasStrongEvidence =
        Boolean(top) &&
        (top.isCarPresetRecommended ||
            top.discordPositiveHits >= 2 ||
            (top.testedOnMatch && top.discordPositiveHits >= 1) ||
            top.communityDbCount >= 2);

    if (!top || !hasStrongEvidence) {
        return {
            status: 'unconfirmed',
            decisionSource: 'local-fallback',
            vehicle,
            reasonSummary:
                'Not enough verified driver reviews or vehicle comments are available yet to confirm a model recommendation.',
            vehicleConsensus: context.vehicleConsensus,
            alternatives: [],
            evidence: buildEvidenceList(context),
        };
    }

    const alternatives: AlternativeModel[] = context.candidates.slice(1, 3).map((c) => ({
        name: c.model.name,
        probability: Math.max(0.1, Math.min(0.45, c.preScore / 150)),
        communityScore: c.model.communityScore,
        badge: c.model.badge,
    }));

    const fallbackSummary =
        context.vehicleConsensus ||
        top.model.consensus ||
        `${top.model.name} has the strongest vehicle-specific reviews and community consensus.`;
    return {
        status: 'recommended',
        decisionSource: 'local-fallback',
        vehicle,
        recommendedModel: top.model.name,
        confidence: 0.78,
        jevProbability: 0.78,
        reasonSummary: fallbackSummary,
        vehicleConsensus: context.vehicleConsensus,
        alternatives,
        evidence: buildEvidenceList(context, top.model.name, fallbackSummary === context.vehicleConsensus),
        deviceNote: buildDeviceNote(top.model, vehicle.device),
    };
}

export async function recommendModelForVehicle(
    vehicle: VehicleQuery,
    voterHash?: string,
    signal?: AbortSignal,
): Promise<ModelRecommendationResult> {
    const context = collectVehicleEvidence(vehicle, voterHash);

    // If there is literally zero vehicle-specific evidence (not in cars.json, not in testedOn,
    // no Discord mentions, and fewer than 2 confirmed community DB picks), we immediately ask the user.
    const hasAnyEvidence =
        context.candidates.length > 0 &&
        (context.matchedCars.length > 0 ||
            context.discordComments.length > 0 ||
            context.candidates.some((c) => c.testedOnMatch) ||
            context.communityPicks.confirmedPickCount >= 1);

    if (!hasAnyEvidence) {
        return {
            status: 'unconfirmed',
            decisionSource: 'insufficient-evidence',
            vehicle,
            reasonSummary:
                'We do not have enough vehicle-specific driver reviews or community comments for this car yet.',
            alternatives: [],
            evidence: [],
            communityPicks: context.communityPicks,
        };
    }

    const cacheKey = `${vehicle.vehicleId}::${vehicle.year}::${vehicle.device ?? ''}`;
    const cached = recommendationCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
        return { ...cached.result, communityPicks: context.communityPicks };
    }

    const apiKey = process.env.TYPESAFE_API_KEY;
    let baseResult: Omit<ModelRecommendationResult, 'communityPicks'>;

    if (apiKey) {
        try {
            baseResult = await callJevDecisionEngine(vehicle, context, apiKey, signal);
        } catch (err) {
            console.warn('[jevModelRecommender] TypeSafe call failed, using fallback:', err);
            baseResult = fallbackDecision(vehicle, context);
        }
    } else {
        baseResult = fallbackDecision(vehicle, context);
    }

    if (recommendationCache.size >= 200) {
        const firstKey = recommendationCache.keys().next().value;
        if (firstKey) recommendationCache.delete(firstKey);
    }
    recommendationCache.set(cacheKey, {
        result: baseResult,
        expires: Date.now() + 10 * 60 * 1000,
    });

    return { ...baseResult, communityPicks: context.communityPicks };
}
