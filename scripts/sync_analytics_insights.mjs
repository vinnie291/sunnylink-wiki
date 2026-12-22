#!/usr/bin/env node
/**
 * Read-only Google Analytics 4 (GA4) + Google Search Console (GSC) Snapshot Sync.
 *
 * Fetches 7-day and 28-day GA4 metrics (overview, top pages, custom events,
 * traffic sources, devices, countries) and 28-day Search Console performance
 * (top queries, landing pages, totals) and writes them to
 * `data/analytics_insights.json`.
 *
 * Auth (read-only scopes: analytics.readonly, webmasters.readonly):
 *   1. `GCP_SA_KEY` env var (JSON string, used in GitHub Actions)
 *   2. `GOOGLE_APPLICATION_CREDENTIALS` env var (path to JSON key)
 *   3. `~/.config/gcp/sunnylink-wiki-key.json` (local default)
 *
 * Usage:
 *   node scripts/sync_analytics_insights.mjs [--offline]
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUTPUT_PATH = path.join(ROOT, 'data', 'analytics_insights.json');

const GA4_PROPERTY_ID = process.env.GA4_PROPERTY_ID || '521495475';
const GSC_SITE_URL = process.env.GSC_SITE_URL || 'sc-domain:sunnylink.wiki';
const OFFLINE = process.argv.includes('--offline');

const SCOPES = [
    'https://www.googleapis.com/auth/analytics.readonly',
    'https://www.googleapis.com/auth/webmasters.readonly',
];

function loadServiceAccount() {
    if (process.env.GCP_SA_KEY && process.env.GCP_SA_KEY.trim()) {
        return JSON.parse(process.env.GCP_SA_KEY);
    }
    const candidates = [
        process.env.GOOGLE_APPLICATION_CREDENTIALS,
        path.join(os.homedir(), '.config', 'gcp', 'sunnylink-wiki-key.json'),
    ].filter(Boolean);

    for (const p of candidates) {
        if (fs.existsSync(p)) {
            return JSON.parse(fs.readFileSync(p, 'utf8'));
        }
    }
    return null;
}

function base64Url(input) {
    return Buffer.from(input)
        .toString('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
}

async function getAccessToken(sa) {
    const now = Math.floor(Date.now() / 1000);
    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = base64Url(JSON.stringify({
        iss: sa.client_email,
        scope: SCOPES.join(' '),
        aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
    }));
    const unsigned = `${header}.${payload}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(unsigned);
    const signature = signer
        .sign(sa.private_key, 'base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');

    const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: `${unsigned}.${signature}`,
        }),
    });
    if (!res.ok) {
        throw new Error(`OAuth token exchange failed (HTTP ${res.status}): ${await res.text()}`);
    }
    const json = await res.json();
    return json.access_token;
}

async function runGa4Report(token, body) {
    const url = `https://analyticsdata.googleapis.com/v1beta/properties/${GA4_PROPERTY_ID}:runReport`;
    const res = await fetch(url, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        throw new Error(`GA4 runReport failed (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
    }
    return res.json();
}

function parseRows(report, dimNames, metricNames) {
    return (report.rows || []).map(row => {
        const out = {};
        dimNames.forEach((name, idx) => {
            out[name] = row.dimensionValues?.[idx]?.value ?? '';
        });
        metricNames.forEach((name, idx) => {
            const raw = row.metricValues?.[idx]?.value ?? '0';
            const num = Number(raw);
            out[name] = Number.isFinite(num) ? (Number.isInteger(num) ? num : Number(num.toFixed(4))) : raw;
        });
        return out;
    });
}

async function fetchGa4Summary(token) {
    const [overview7d, overview28d, topPages, topEvents, topSources, devices, countries] = await Promise.all([
        runGa4Report(token, {
            dateRanges: [{ startDate: '7daysAgo', endDate: 'today' }],
            metrics: [
                { name: 'activeUsers' },
                { name: 'newUsers' },
                { name: 'sessions' },
                { name: 'screenPageViews' },
                { name: 'averageSessionDuration' },
                { name: 'engagementRate' },
            ],
        }),
        runGa4Report(token, {
            dateRanges: [{ startDate: '28daysAgo', endDate: 'today' }],
            metrics: [
                { name: 'activeUsers' },
                { name: 'newUsers' },
                { name: 'sessions' },
                { name: 'screenPageViews' },
                { name: 'averageSessionDuration' },
                { name: 'engagementRate' },
            ],
        }),
        runGa4Report(token, {
            dateRanges: [{ startDate: '28daysAgo', endDate: 'today' }],
            dimensions: [{ name: 'pagePath' }],
            metrics: [
                { name: 'screenPageViews' },
                { name: 'activeUsers' },
                { name: 'averageSessionDuration' },
                { name: 'engagementRate' },
            ],
            orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
            limit: 20,
        }),
        runGa4Report(token, {
            dateRanges: [{ startDate: '28daysAgo', endDate: 'today' }],
            dimensions: [{ name: 'eventName' }],
            metrics: [{ name: 'eventCount' }, { name: 'totalUsers' }],
            orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
            limit: 25,
        }),
        runGa4Report(token, {
            dateRanges: [{ startDate: '28daysAgo', endDate: 'today' }],
            dimensions: [{ name: 'sessionSourceMedium' }],
            metrics: [{ name: 'sessions' }, { name: 'activeUsers' }, { name: 'engagementRate' }],
            orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
            limit: 15,
        }),
        runGa4Report(token, {
            dateRanges: [{ startDate: '28daysAgo', endDate: 'today' }],
            dimensions: [{ name: 'deviceCategory' }],
            metrics: [{ name: 'sessions' }, { name: 'activeUsers' }, { name: 'engagementRate' }],
            orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        }),
        runGa4Report(token, {
            dateRanges: [{ startDate: '28daysAgo', endDate: 'today' }],
            dimensions: [{ name: 'country' }],
            metrics: [{ name: 'activeUsers' }, { name: 'sessions' }],
            orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }],
            limit: 15,
        }),
    ]);

    const overviewMetrics = ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'averageSessionDuration', 'engagementRate'];
    return {
        propertyId: GA4_PROPERTY_ID,
        last7Days: parseRows(overview7d, [], overviewMetrics)[0] || {},
        last28Days: parseRows(overview28d, [], overviewMetrics)[0] || {},
        topPages28d: parseRows(topPages, ['pagePath'], ['screenPageViews', 'activeUsers', 'averageSessionDuration', 'engagementRate']),
        topEvents28d: parseRows(topEvents, ['eventName'], ['eventCount', 'totalUsers']),
        topSources28d: parseRows(topSources, ['sourceMedium'], ['sessions', 'activeUsers', 'engagementRate']),
        devices28d: parseRows(devices, ['deviceCategory'], ['sessions', 'activeUsers', 'engagementRate']),
        countries28d: parseRows(countries, ['country'], ['activeUsers', 'sessions']),
    };
}

async function queryGsc(token, body) {
    const encodedSite = encodeURIComponent(GSC_SITE_URL);
    const url = `https://www.googleapis.com/webmasters/v3/sites/${encodedSite}/searchAnalytics/query`;
    const res = await fetch(url, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        throw new Error(`Search Console query failed (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
    }
    return res.json();
}

async function fetchGscSummary(token) {
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - 28 * 24 * 60 * 60 * 1000);
    const fmt = d => d.toISOString().slice(0, 10);

    const [totalsRes, queriesRes, pagesRes] = await Promise.all([
        queryGsc(token, {
            startDate: fmt(startDate),
            endDate: fmt(endDate),
        }),
        queryGsc(token, {
            startDate: fmt(startDate),
            endDate: fmt(endDate),
            dimensions: ['query'],
            rowLimit: 30,
        }),
        queryGsc(token, {
            startDate: fmt(startDate),
            endDate: fmt(endDate),
            dimensions: ['page'],
            rowLimit: 25,
        }),
    ]);

    const tRow = totalsRes.rows?.[0] || { clicks: 0, impressions: 0, ctr: 0, position: 0 };
    const cleanRow = (r, keyName) => ({
        [keyName]: r.keys?.[0] ?? '',
        clicks: r.clicks ?? 0,
        impressions: r.impressions ?? 0,
        ctr: Number((r.ctr ?? 0).toFixed(4)),
        position: Number((r.position ?? 0).toFixed(2)),
    });

    return {
        siteUrl: GSC_SITE_URL,
        dateRange: { startDate: fmt(startDate), endDate: fmt(endDate) },
        totals28d: {
            clicks: tRow.clicks ?? 0,
            impressions: tRow.impressions ?? 0,
            ctr: Number((tRow.ctr ?? 0).toFixed(4)),
            avgPosition: Number((tRow.position ?? 0).toFixed(2)),
        },
        topQueries28d: (queriesRes.rows || []).map(r => cleanRow(r, 'query')),
        topPages28d: (pagesRes.rows || []).map(r => cleanRow(r, 'page')),
    };
}

async function main() {
    if (OFFLINE) {
        console.log('ℹ️  [Analytics Sync] Offline mode; skipping live GA4 & Search Console fetch.');
        return;
    }

    const sa = loadServiceAccount();
    if (!sa) {
        console.log('ℹ️  [Analytics Sync] No GCP service account credentials found; skipping GA4 & Search Console sync.');
        return;
    }

    console.log(`▶ [Analytics Sync] Authenticating as ${sa.client_email}...`);
    const token = await getAccessToken(sa);

    const snapshot = {
        syncedAt: new Date().toISOString(),
        ga4: null,
        searchConsole: null,
        errors: [],
    };

    try {
        snapshot.ga4 = await fetchGa4Summary(token);
        console.log(`✅ [GA4] 28d: ${snapshot.ga4.last28Days.activeUsers} users, ${snapshot.ga4.last28Days.sessions} sessions, ${snapshot.ga4.last28Days.screenPageViews} views`);
    } catch (err) {
        console.error('⚠️  [GA4] Fetch failed:', err.message);
        snapshot.errors.push({ source: 'ga4', message: err.message });
    }

    try {
        snapshot.searchConsole = await fetchGscSummary(token);
        console.log(`✅ [Search Console] 28d: ${snapshot.searchConsole.totals28d.clicks} clicks, ${snapshot.searchConsole.totals28d.impressions} impressions (avg pos ${snapshot.searchConsole.totals28d.avgPosition})`);
    } catch (err) {
        console.error('⚠️  [Search Console] Fetch failed:', err.message);
        snapshot.errors.push({ source: 'searchConsole', message: err.message });
    }

    fs.writeFileSync(OUTPUT_PATH, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    console.log(`💾 Wrote ${path.relative(ROOT, OUTPUT_PATH)}`);
}

main().catch(err => {
    console.error('❌ [Analytics Sync] Unexpected error:', err.message);
    process.exit(1);
});
