import Fuse from 'fuse.js';
import type { SupportedCarRecord } from './myCarSync';

export interface CarQuickSearchMatch {
    car: SupportedCarRecord;
    suggestedYear: number;
    isFuzzy: boolean;
}

export interface CarQuickSearchResult {
    matches: CarQuickSearchMatch[];
    usedFuzzyFallback: boolean;
}

function normalize(text: string): string {
    return text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function clampYear(car: SupportedCarRecord, typedYear: number | null): number {
    if (typedYear === null) return car.endYear;
    if (typedYear >= car.startYear && typedYear <= car.endYear) return typedYear;
    return typedYear < car.startYear ? car.startYear : car.endYear;
}

interface IndexedCar {
    car: SupportedCarRecord;
    shortMakeModel: string;
    full: string;
    makeModel: string;
}

const indexCache = new WeakMap<SupportedCarRecord[], { items: IndexedCar[]; fuse: Fuse<IndexedCar> }>();

function getIndex(vehicles: SupportedCarRecord[]) {
    const existing = indexCache.get(vehicles);
    if (existing) return existing;

    const items: IndexedCar[] = vehicles.map(car => {
        const baseModel = car.model.replace(/\s*\([^)]*\)/g, '').trim();
        return {
            car,
            shortMakeModel: normalize(`${car.make} ${baseModel}`),
            makeModel: normalize(`${car.make} ${car.model}`),
            full: normalize(`${car.make} ${car.model} ${car.requiredPackage}`),
        };
    });

    const fuse = new Fuse(items, {
        keys: [
            { name: 'shortMakeModel', weight: 1.0 },
            { name: 'makeModel', weight: 0.7 },
            { name: 'car.model', weight: 0.5 },
            { name: 'car.make', weight: 0.35 },
            { name: 'full', weight: 0.2 },
        ],
        threshold: 0.42,
        ignoreLocation: true,
        minMatchCharLength: 2,
    });

    const created = { items, fuse };
    indexCache.set(vehicles, created);
    return created;
}

/**
 * Auto-fill car search with exact/prefix token matching first and Fuse.js fuzzy
 * search as a fallback for typos or partial spellings.
 */
export function searchSupportedCars(
    vehicles: SupportedCarRecord[],
    rawQuery: string,
    limit = 8
): CarQuickSearchResult {
    const trimmed = rawQuery.trim();
    if (!trimmed) return { matches: [], usedFuzzyFallback: false };

    const yearMatch = trimmed.match(/\b(20\d{2})\b/);
    const typedYear = yearMatch ? Number(yearMatch[1]) : null;
    const textWithoutYear = normalize(trimmed.replace(/\b20\d{2}\b/g, ' '));
    const tokens = textWithoutYear ? textWithoutYear.split(' ').filter(Boolean) : [];

    const { items, fuse } = getIndex(vehicles);

    // 1. Direct token / prefix matching
    const directCandidates: Array<{ car: SupportedCarRecord; score: number }> = [];
    for (const item of items) {
        const yearInRange =
            typedYear === null ||
            (typedYear >= item.car.startYear && typedYear <= item.car.endYear);

        if (tokens.length === 0) {
            if (yearInRange) {
                directCandidates.push({ car: item.car, score: 1 });
            }
            continue;
        }

        const allMatch = tokens.every(tok => item.full.includes(tok));
        if (!allMatch) continue;

        let score = yearInRange ? 100 : 40;
        if (item.makeModel === textWithoutYear) score += 50;
        else if (item.makeModel.startsWith(textWithoutYear)) score += 30;
        else if (tokens.every(tok => item.makeModel.includes(tok))) score += 15;

        directCandidates.push({ car: item.car, score });
    }

    directCandidates.sort((a, b) => b.score - a.score || b.car.endYear - a.car.endYear || a.car.make.localeCompare(b.car.make));

    const results: CarQuickSearchMatch[] = [];
    const seen = new Set<string>();

    for (const entry of directCandidates) {
        if (results.length >= limit) break;
        seen.add(entry.car.id);
        results.push({
            car: entry.car,
            suggestedYear: clampYear(entry.car, typedYear),
            isFuzzy: false,
        });
    }

    // 2. Fuzzy search fallback when direct matching yields few or no results
    let usedFuzzyFallback = false;
    if (results.length < limit && textWithoutYear.length >= 2) {
        const fuzzyHits = fuse.search(textWithoutYear, { limit: limit * 2 });
        const fuzzyMatches: CarQuickSearchMatch[] = [];

        for (const hit of fuzzyHits) {
            const car = hit.item.car;
            if (seen.has(car.id)) continue;
            seen.add(car.id);
            fuzzyMatches.push({
                car,
                suggestedYear: clampYear(car, typedYear),
                isFuzzy: true,
            });
            if (results.length + fuzzyMatches.length >= limit) break;
        }

        if (fuzzyMatches.length > 0) {
            if (results.length === 0) usedFuzzyFallback = true;
            results.push(...fuzzyMatches);
        }
    }

    return { matches: results, usedFuzzyFallback };
}
