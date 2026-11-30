#!/usr/bin/env node
/**
 * Scheduled Black Friday promo revert:
 * Reverts the temporary comma referral discount copy from $200 back to $50
 * once December 2, 2026 (PST) has ended (2026-12-03T08:00:00Z / 2026-12-03T00:00:00-08:00).
 *
 * Idempotent: once reverted, subsequent runs are a clean no-op.
 *
 * Usage:
 *   node scripts/revert_black_friday_promo.mjs [--force] [--dry-run] [--now=<ISO>] [--root=<dir>]
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const REVERT_AT_ISO = '2026-12-03T08:00:00.000Z'; // 2026-12-03 00:00:00 PST (UTC-8)
export const REVERT_AT_MS = Date.parse(REVERT_AT_ISO);

const LOCALE_REVERT_DATA = {
    en: {
        donateComma: 'Save $50 on a comma four',
        shortText: 'Save $50 comma 4',
        longText: 'Save $50 on comma four',
    },
    de: {
        donateComma: 'Sparen Sie 50 $ bei einem comma 4',
        shortText: 'Sparen Sie 50 $ comma 4',
        longText: 'Sparen Sie 50 $ bei comma four',
    },
    es: {
        donateComma: 'Ahorre $50 en un comma four',
        shortText: 'Ahorre $50 comma 4',
        longText: 'Ahorre $50 en comma four',
    },
    fr: {
        donateComma: 'Économisez 50 $ sur un comma four',
        shortText: 'Économisez 50 $ comma 4',
        longText: 'Économisez 50\u00a0$ sur le comma four',
    },
    ko: {
        donateComma: 'comma four 구매 시 $50 할인',
        shortText: 'comma 4 구매 시 $50 할인',
        longText: 'comma four에서 $50 할인',
    },
    zh: {
        donateComma: '購買 comma four 立省 $50',
        shortText: '節省 50 美元 comma 4',
        longText: '購買 comma four 節省 50 美元',
    },
};

const OLD_CONTENT_SHORT_KEY = 'content.d39c3221b27d'; // "Save $200 comma 4"
const OLD_CONTENT_LONG_KEY = 'content.77492ecdbe89';  // "Save $200 on comma four"
const NEW_CONTENT_SHORT_KEY = 'content.e9110df1e9d5'; // "Save $50 comma 4"
const NEW_CONTENT_LONG_KEY = 'content.a22c5bee99de';  // "Save $50 on comma four"

function updateTextFile(filePath, replacements, dryRun) {
    if (!fs.existsSync(filePath)) return false;
    const original = fs.readFileSync(filePath, 'utf8');
    let updated = original;
    for (const [from, to] of replacements) {
        updated = updated.split(from).join(to);
    }
    if (updated === original) return false;
    if (!dryRun) fs.writeFileSync(filePath, updated, 'utf8');
    return true;
}

function updateLocaleCatalog(filePath, spec, dryRun) {
    if (!fs.existsSync(filePath)) return false;
    const original = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(original);
    const next = {};
    let placedShort = false;
    let placedLong = false;

    for (const [key, value] of Object.entries(parsed)) {
        if (key === 'donate.comma') {
            next[key] = spec.donateComma;
        } else if (key === OLD_CONTENT_SHORT_KEY || key === NEW_CONTENT_SHORT_KEY) {
            if (!placedShort) {
                next[NEW_CONTENT_SHORT_KEY] = spec.shortText;
                placedShort = true;
            }
        } else if (key === OLD_CONTENT_LONG_KEY || key === NEW_CONTENT_LONG_KEY) {
            if (!placedLong) {
                next[NEW_CONTENT_LONG_KEY] = spec.longText;
                placedLong = true;
            }
        } else {
            next[key] = value;
        }
    }

    if (!placedShort) next[NEW_CONTENT_SHORT_KEY] = spec.shortText;
    if (!placedLong) next[NEW_CONTENT_LONG_KEY] = spec.longText;

    const serialized = JSON.stringify(next, null, 2) + '\n';
    if (serialized === original) return false;
    if (!dryRun) fs.writeFileSync(filePath, serialized, 'utf8');
    return true;
}

export function revertBlackFridayPromo({
    root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'),
    now = new Date(),
    force = false,
    dryRun = false,
} = {}) {
    const nowMs = now instanceof Date ? now.getTime() : Date.parse(String(now));
    if (Number.isNaN(nowMs)) {
        throw new Error(`Invalid timestamp: ${now}`);
    }

    if (!force && nowMs < REVERT_AT_MS) {
        return {
            active: false,
            changed: false,
            modifiedFiles: [],
            reason: `Before cutoff (${new Date(nowMs).toISOString()} < ${REVERT_AT_ISO})`,
        };
    }

    const modifiedFiles = [];

    const globalControlsRel = path.join('components', 'GlobalControls.tsx');
    if (
        updateTextFile(
            path.join(root, globalControlsRel),
            [
                ['Save $200 comma 4', 'Save $50 comma 4'],
                ['Save $200 on comma four', 'Save $50 on comma four'],
            ],
            dryRun
        )
    ) {
        modifiedFiles.push(globalControlsRel);
    }

    const donateModalRel = path.join('components', 'SessionDonateModal.tsx');
    if (
        updateTextFile(
            path.join(root, donateModalRel),
            [['Save $200 on a comma four', 'Save $50 on a comma four']],
            dryRun
        )
    ) {
        modifiedFiles.push(donateModalRel);
    }

    for (const [locale, spec] of Object.entries(LOCALE_REVERT_DATA)) {
        const localeRel = path.join('locales', `${locale}.json`);
        if (updateLocaleCatalog(path.join(root, localeRel), spec, dryRun)) {
            modifiedFiles.push(localeRel);
        }
    }

    const updateLocalesRel = path.join('scripts', 'update_locales.mjs');
    if (
        updateTextFile(
            path.join(root, updateLocalesRel),
            [
                ['Save $200 on a comma four', 'Save $50 on a comma four'],
                ['Sparen Sie 200 $ bei einem comma 4', 'Sparen Sie 50 $ bei einem comma 4'],
                ['Ahorre $200 en un comma four', 'Ahorre $50 en un comma four'],
                ['Économisez 200 $ sur un comma four', 'Économisez 50 $ sur un comma four'],
                ['comma four 구매 시 $200 할인', 'comma four 구매 시 $50 할인'],
                ['購買 comma four 立省 $200', '購買 comma four 立省 $50'],
            ],
            dryRun
        )
    ) {
        modifiedFiles.push(updateLocalesRel);
    }

    return {
        active: true,
        changed: modifiedFiles.length > 0,
        modifiedFiles,
        reason: modifiedFiles.length > 0 ? 'Reverted $200 Black Friday promo to $50' : 'Already reverted',
    };
}

function parseCliArgs(argv) {
    const opts = { force: false, dryRun: false };
    for (const arg of argv) {
        if (arg === '--force') opts.force = true;
        else if (arg === '--dry-run') opts.dryRun = true;
        else if (arg.startsWith('--now=')) opts.now = arg.slice('--now='.length);
        else if (arg.startsWith('--root=')) opts.root = path.resolve(arg.slice('--root='.length));
    }
    return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    const opts = parseCliArgs(process.argv.slice(2));
    const result = revertBlackFridayPromo(opts);
    console.log(`[Promo Revert] ${result.reason}`);
    if (result.modifiedFiles.length > 0) {
        console.log(`[Promo Revert] Modified files: ${result.modifiedFiles.join(', ')}`);
    }
    if (process.env.GITHUB_OUTPUT) {
        fs.appendFileSync(
            process.env.GITHUB_OUTPUT,
            `changed=${result.changed ? 'true' : 'false'}\nactive=${result.active ? 'true' : 'false'}\n`
        );
    }
}
