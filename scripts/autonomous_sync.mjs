#!/usr/bin/env node
/**
 * Master Autonomous Website Updater Orchestrator
 *
 * Consolidates all upstream data scanners, community sentiment researchers,
 * localization synchronizers, and health checks into a single idempotent pipeline:
 *   1. Upstream sunnypilot/user-docs & sunnylink-frontend settings sync
 *   2. Upstream commaai/openpilot supported vehicles sync
 *   3. GitHub sunnypilot-models discovery + Discourse/Discord research & auto-ingest
 *   4. Discourse live poll voter & score refresh
 *   5. Discord sentiment fallback & 6-locale translation sync
 *   6. Skill ratings calibration audit
 *
 * Usage:
 *   node scripts/autonomous_sync.mjs [--force] [--offline]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FORCE = process.argv.includes('--force');
const OFFLINE = process.argv.includes('--offline');

function runStep(name, cmd, args, { required = false } = {}) {
    const start = Date.now();
    console.log(`\n================================================================`);
    console.log(`▶ [Autonomous Sync] ${name}`);
    console.log(`  Command: ${cmd} ${args.join(' ')}`);
    console.log(`================================================================`);
    try {
        execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
        const elapsed = ((Date.now() - start) / 1000).toFixed(1);
        console.log(`✅ ${name} completed in ${elapsed}s`);
        return { name, status: 'ok', elapsed };
    } catch (err) {
        const elapsed = ((Date.now() - start) / 1000).toFixed(1);
        console.error(`⚠️  ${name} failed after ${elapsed}s:`, err.message);
        if (required) throw err;
        return { name, status: 'error', elapsed, error: err.message };
    }
}

function getModifiedFiles() {
    try {
        const out = execFileSync('git', ['status', '--porcelain', 'data/', 'locales/', 'app/', 'components/', 'scripts/update_locales.mjs'], {
            cwd: ROOT,
            encoding: 'utf8',
        });
        return out
            .split('\n')
            .map(l => l.trim())
            .filter(Boolean)
            .map(l => l.replace(/^[A-Z?]+\s+/, ''));
    } catch {
        return [];
    }
}

function readClaritySummary() {
    try {
        const p = path.join(ROOT, 'data', 'clarity_insights.json');
        if (!fs.existsSync(p)) return null;
        return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch {
        return null;
    }
}

async function main() {
    const results = [];

    // 0. Scheduled promo revert (reverts Black Friday $200 -> $50 after Dec 2, 2026 PST)
    results.push(
        runStep(
            '0. Check Scheduled Promo Revert (Dec 3 PST)',
            'node',
            ['scripts/revert_black_friday_promo.mjs']
        )
    );

    if (!OFFLINE) {
        // 1. Upstream sunnypilot & sunnylink docs/settings
        results.push(
            runStep(
                '1. Sync Upstream Settings & Docs (user-docs & sunnylink-frontend)',
                'node',
                ['scripts/sync_upstream_docs.mjs', ...(FORCE ? ['--force'] : [])]
            )
        );

        // 2. Supported cars from commaai/openpilot
        results.push(
            runStep(
                '2. Sync Supported Vehicles (commaai/openpilot)',
                'node',
                ['scripts/sync_supported_cars.mjs', ...(FORCE ? ['--force'] : [])]
            )
        );

        // 2b. Weekly Discord forum pull (sunnypilot #driving-model-discussion & StarPilot #driving-models)
        results.push(
            runStep(
                '2b. Sync Fresh Discord Model Discussions (Weekly)',
                'node',
                ['scripts/sync_discord_discussions.mjs', FORCE ? '--force' : '--weekly']
            )
        );

        // 3. Scan GitHub manifests for new models & research Discourse/Discord
        results.push(
            runStep(
                '3. Scan New Driving Models & Research Discourse/Discord',
                'npx',
                ['tsx', 'scripts/scan_models.ts', '--apply']
            )
        );
    }

    // 4. Refresh Discourse polls (cached-only when --offline is passed)
    results.push(
        runStep(
            '4. Refresh Discourse Polls & Community Scores',
            'node',
            ['scripts/sync_discourse_polls.mjs', ...(OFFLINE ? ['--cached-only'] : [])]
        )
    );

    // 5. Enrich tested vehicles, analyze Discord sentiment & propagate translations across all 6 locales
    results.push(
        runStep(
            '5a. Enrich Model Evaluations from Discord Archives',
            'npx',
            ['tsx', 'scripts/enrich_models_from_feedback.ts']
        )
    );
    results.push(
        runStep(
            '5b. Analyze Discord Sentiment & Sync Locales',
            'npx',
            ['tsx', 'scripts/analyze_discord_sentiment.ts']
        )
    );
    results.push(
        runStep(
            '5c. Auto-Translate & Synchronize All Locale Catalogs',
            'node',
            ['scripts/i18n/auto-translate-missing.mjs'],
            { required: true }
        )
    );

    // 6. Audit skill ratings calibration
    results.push(
        runStep(
            '6. Audit Model Skill Ratings Calibration',
            'npx',
            ['tsx', 'scripts/audit_skill_ratings.ts'],
            { required: true }
        )
    );

    // 7. Microsoft Clarity Data Export & Automated UX Remediation
    results.push(
        runStep(
            '7. Export Microsoft Clarity Insights & Auto-Remediate UX Issues',
            'node',
            [
                'scripts/sync_clarity_insights.mjs',
                ...(FORCE ? ['--force'] : []),
                ...(OFFLINE ? ['--offline'] : []),
            ]
        )
    );

    // 8. Google Analytics 4 & Search Console Snapshot Sync
    results.push(
        runStep(
            '8. Sync Google Analytics 4 & Search Console Insights',
            'node',
            [
                'scripts/sync_analytics_insights.mjs',
                ...(OFFLINE ? ['--offline'] : []),
            ]
        )
    );

    const modifiedFiles = getModifiedFiles();
    const stateOnlyFiles = new Set(['data/upstream-docs-state.json', 'data/clarity_insights.json', 'data/analytics_insights.json', 'data/discord-sync-state.json']);
    const deployableFiles = modifiedFiles.filter(f => !stateOnlyFiles.has(f));
    const changed = modifiedFiles.length > 0;
    const deployNeeded = deployableFiles.length > 0 || FORCE;
    const clarity = readClaritySummary();

    console.log(`\n================================================================`);
    console.log(`📊 Autonomous Sync Summary`);
    console.log(`================================================================`);
    for (const r of results) {
        console.log(`  • ${r.status === 'ok' ? '✅' : '⚠️'} ${r.name} (${r.elapsed}s)`);
    }
    console.log(`  • Modified files (${modifiedFiles.length}): ${modifiedFiles.join(', ') || 'none'}`);
    console.log(`  • Deploy needed: ${deployNeeded}`);

    if (process.env.GITHUB_OUTPUT) {
        fs.appendFileSync(
            process.env.GITHUB_OUTPUT,
            `changed=${changed ? 'true' : 'false'}\ndeploy_needed=${deployNeeded ? 'true' : 'false'}\n`
        );
    }

    if (process.env.GITHUB_STEP_SUMMARY) {
        const clarityLines = [];
        if (clarity) {
            const issues = clarity.issues || [];
            const fixes = clarity.autoFixesApplied || [];
            clarityLines.push(
                '### 🔍 Microsoft Clarity UX Health (Last 3 Days)',
                '',
                `- **Status:** \`${clarity.lastStatus}\`${clarity.summary ? ` | **Sessions:** ${clarity.summary.totalSessions} | **Script Errors:** ${clarity.summary.totalScriptErrors} | **Rage Clicks:** ${clarity.summary.totalRageClicks} | **Dead Clicks:** ${clarity.summary.totalDeadClicks}` : ''}`,
                `- **Issues Detected:** ${issues.length} | **Auto-Fixes Applied:** ${fixes.length}`,
                ...(issues.length > 0
                    ? issues.map(i => `  - ${i.autoFixed ? '🛠️ Auto-fixed' : `⚠️ ${i.severity.toUpperCase()}`}: ${i.summary}`)
                    : []),
                ''
            );
        }

        const summaryLines = [
            '## 🤖 Autonomous Website Sync Summary',
            '',
            '| Step | Status | Duration |',
            '| :--- | :---: | :---: |',
            ...results.map(r => `| ${r.name} | ${r.status === 'ok' ? '✅ OK' : '⚠️ Warning'} | ${r.elapsed}s |`),
            '',
            ...clarityLines,
            `**Modified Files (${modifiedFiles.length}):** ${modifiedFiles.length ? modifiedFiles.map(f => `\`${f}\``).join(', ') : '_None_'}`,
            `**Deploy Triggered:** \`${deployNeeded}\``,
            '',
        ];
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summaryLines.join('\n'));
    }
}

main().catch(err => {
    console.error('❌ Autonomous sync failed:', err);
    process.exit(1);
});
