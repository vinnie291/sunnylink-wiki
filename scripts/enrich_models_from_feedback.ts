#!/usr/bin/env tsx
/**
 * Deterministic Model Evaluation Enrichment from Discord & Discourse Archives.
 *
 * Scans `data/discord_feedback/*.json` (both sunnypilot and StarPilot threads)
 * using the canonical thread-to-model matcher in `analyze_discord_sentiment.ts`,
 * extracts verified vehicle tags from tester display names (e.g. `('22 Ford Lightning)`),
 * and merges newly reported vehicles into `testedOn` in `data/models.json`.
 *
 * When `sync_models.mjs` is present and changes occur, propagates canonical `testedOn`
 * arrays to all localized `data/models.*.json` catalogs.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { matchesModel } from './analyze_discord_sentiment';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA_DIR = path.join(ROOT, 'data');
const MODELS_FILE = path.join(DATA_DIR, 'models.json');
const DISCORD_DIR = path.join(DATA_DIR, 'discord_feedback');

const IGNORED_VEHICLE_PATTERNS = [
    /killdozer/i,
    /viagra/i,
    /not a dev/i,
    /jetlink/i,
    /edited/i,
    /^\d+$/,
];

const VEHICLE_HINT_PATTERN =
    /\b(?:ioniq|ev6|ev9|niro|bolt|volt|camry|corolla|prius|rav4|sienna|civic|accord|cr-v|crv|clarity|odyssey|palisade|sonata|elantra|kona|stinger|gv60|gv80|lightning|f-150|f150|mme|mach-e|sierra|silverado|model\s*3|model\s*y|rivian|r1t|r1s|cx-30|cx-5|cx30|cx5|crosstrek|outback|impreza|pacifica|golf|atlas|taos|aviator|leaf|lexus|rc\s*350|rx\s*350|is\s*500|trax|lacrosse|malibu|peugeot|e-208|kia|hyundai|toyota|honda|ford|chevy|subaru|gmc|mazda|tesla|vw|volkswagen|genesis)\b/i;

export function normalizeVehicleTag(raw: string): string | null {
    const cleaned = raw
        .replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned || cleaned.length < 4 || cleaned.length > 32) return null;
    if (IGNORED_VEHICLE_PATTERNS.some(p => p.test(cleaned))) return null;
    if (!VEHICLE_HINT_PATTERN.test(cleaned)) return null;
    // Expand shorthand `'22` or `22 ` prefix into `2022 `
    return cleaned.replace(/^'(\d{2})\b/, '20$1').replace(/^(\d{2})\s+/, '20$1 ').trim();
}

export function extractVehiclesFromDiscordMessages(messages: Array<{ author?: { name?: string; isBot?: boolean } }>): string[] {
    const found: string[] = [];
    const seenNorm = new Set<string>();

    for (const msg of messages || []) {
        if (msg.author?.isBot) continue;
        const authorName = msg.author?.name || '';
        const match = authorName.match(/\(([^)]+)\)/);
        if (!match) continue;
        // Handle multi-car tags separated by `|`
        for (const part of match[1].split('|')) {
            const normalized = normalizeVehicleTag(part);
            if (!normalized) continue;
            const key = normalized.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (!seenNorm.has(key)) {
                seenNorm.add(key);
                found.push(normalized);
            }
        }
    }
    return found;
}

export function enrichModelsFromDiscord(): { modelsUpdated: number; vehiclesAdded: number } {
    const modelsData = JSON.parse(fs.readFileSync(MODELS_FILE, 'utf8'));
    if (!fs.existsSync(DISCORD_DIR)) {
        return { modelsUpdated: 0, vehiclesAdded: 0 };
    }

    const discordFiles = fs.readdirSync(DISCORD_DIR).filter(f => f.endsWith('.json'));
    let modelsUpdated = 0;
    let vehiclesAdded = 0;

    for (const category of modelsData.categories || []) {
        for (const model of category.models || []) {
            const matchedFiles = discordFiles.filter(f => matchesModel(model.name, f));
            if (matchedFiles.length === 0) continue;

            const existingTested: string[] = Array.isArray(model.testedOn) ? [...model.testedOn] : [];
            if (existingTested.length >= 12) continue;

            const existingKeys = new Set(existingTested.map(v => v.toLowerCase().replace(/[^a-z0-9]/g, '')));
            const additions: string[] = [];

            for (const file of matchedFiles) {
                try {
                    const data = JSON.parse(fs.readFileSync(path.join(DISCORD_DIR, file), 'utf8'));
                    const vehicles = extractVehiclesFromDiscordMessages(data.messages || []);
                    for (const v of vehicles) {
                        const key = v.toLowerCase().replace(/[^a-z0-9]/g, '');
                        if (!existingKeys.has(key) && existingTested.length + additions.length < 12) {
                            existingKeys.add(key);
                            additions.push(v);
                        }
                    }
                } catch {
                    // ignore malformed file
                }
            }

            if (additions.length > 0) {
                model.testedOn = [...existingTested, ...additions];
                modelsUpdated++;
                vehiclesAdded += additions.length;
                console.log(`🚗 [${model.name}] +${additions.length} vehicle(s) from Discord: ${additions.join(', ')}`);
            }
        }
    }

    if (modelsUpdated > 0) {
        fs.writeFileSync(MODELS_FILE, JSON.stringify(modelsData, null, 2) + '\n', 'utf8');
        console.log(`💾 Enriched ${modelsUpdated} model(s) (+${vehiclesAdded} vehicles) in data/models.json`);
        const syncScript = path.join(ROOT, 'scripts', 'sync_models.mjs');
        if (fs.existsSync(syncScript)) {
            execFileSync(process.execPath, [syncScript], { cwd: ROOT, stdio: 'inherit' });
        }
    } else {
        console.log('ℹ️  No new tested vehicles to add from Discord archives.');
    }

    return { modelsUpdated, vehiclesAdded };
}

if (process.argv[1]?.endsWith('enrich_models_from_feedback.ts')) {
    enrichModelsFromDiscord();
}
