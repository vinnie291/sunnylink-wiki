#!/usr/bin/env node
/**
 * Incremental Discord Forum Thread Sync (sunnypilot & StarPilot).
 *
 * Fetches active and archived threads from the official model discussion forum
 * channels in both servers and merges new messages into `data/discord_feedback/`
 * in DiscordChatExporter-compatible JSON format:
 *   - sunnypilot #driving-model-discussion (880416502577266699 / 1182907121621278801)
 *   - StarPilot  #driving-models           (1387432184121393333 / 1504464453863997562)
 *
 * Requires `DISCORD_BOT_TOKEN` in environment for live Discord REST API calls.
 * When `--weekly` is passed, skips fetching if `data/discord-sync-state.json`
 * indicates a successful sync within the last 6.5 days (unless `--force` is set).
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DISCORD_DIR = path.join(ROOT, 'data', 'discord_feedback');
const STATE_FILE = path.join(ROOT, 'data', 'discord-sync-state.json');
const API_BASE = 'https://discord.com/api/v10';
const WEEKLY_INTERVAL_MS = 6.5 * 24 * 60 * 60 * 1000;

export const DISCORD_FORUMS = [
    {
        guildId: '880416502577266699',
        guildName: 'sunnypilot',
        channelId: '1182907121621278801',
        channelName: 'driving-model-discussion',
    },
    {
        guildId: '1387432184121393333',
        guildName: 'StarPilot',
        channelId: '1504464453863997562',
        channelName: 'driving-models',
    },
];

export function sanitizeFilename(name) {
    return name.replace(/[\\/:*?"<>|]/g, '_').trim();
}

export function shouldRunWeeklySync(state, { now = Date.now(), force = false, weekly = true } = {}) {
    if (force || !weekly) return true;
    if (!state?.lastSyncedAt) return true;
    const lastMs = Date.parse(state.lastSyncedAt);
    if (Number.isNaN(lastMs)) return true;
    return now - lastMs >= WEEKLY_INTERVAL_MS;
}

export function findExistingThreadFile(discordDir, threadId) {
    if (!fs.existsSync(discordDir)) return null;
    const suffix = `[${threadId}].json`;
    const match = fs.readdirSync(discordDir).find(f => f.endsWith(suffix));
    return match ? path.join(discordDir, match) : null;
}

/**
 * Merge newly fetched messages into an existing message array,
 * deduplicating by message ID and sorting chronologically.
 */
export function mergeThreadMessages(existingMessages, incomingMessages) {
    const byId = new Map();
    for (const m of existingMessages || []) {
        if (m?.id) byId.set(String(m.id), m);
    }
    let added = 0;
    for (const m of incomingMessages || []) {
        if (!m?.id) continue;
        const id = String(m.id);
        if (!byId.has(id)) added++;
        byId.set(id, m);
    }
    const merged = Array.from(byId.values()).sort((a, b) => {
        const ba = BigInt(a.id);
        const bb = BigInt(b.id);
        return ba < bb ? -1 : ba > bb ? 1 : 0;
    });
    return { messages: merged, added };
}

function toExporterMessage(raw) {
    const author = raw.author || {};
    const displayName = raw.member?.nick || author.global_name || author.username || 'Unknown';
    return {
        id: String(raw.id),
        type: 'Default',
        timestamp: raw.timestamp || null,
        timestampEdited: raw.edited_timestamp || null,
        isPinned: Boolean(raw.pinned),
        content: raw.content || '',
        author: {
            id: String(author.id || ''),
            name: displayName,
            nickname: displayName,
            isBot: Boolean(author.bot),
        },
        attachments: (raw.attachments || []).map(a => ({
            id: a.id,
            url: a.url,
            fileName: a.filename,
        })),
        embeds: raw.embeds || [],
        reactions: (raw.reactions || []).map(r => `${r.emoji?.name || 'react'}, ${r.count} reaction`),
    };
}

async function discordGet(endpoint, token) {
    for (let attempt = 0; attempt < 5; attempt++) {
        const res = await fetch(`${API_BASE}${endpoint}`, {
            headers: {
                Authorization: `Bot ${token}`,
                'User-Agent': 'sunnylink-wiki-sync/1.0',
            },
            signal: AbortSignal.timeout(15000),
        });
        if (res.status === 429) {
            let retryMs = 2000 * (attempt + 1);
            try {
                const body = await res.json();
                if (typeof body.retry_after === 'number') {
                    retryMs = Math.ceil(body.retry_after * 1000) + 250;
                }
            } catch {
                // ignore parse error
            }
            await new Promise(r => setTimeout(r, retryMs));
            continue;
        }
        if (!res.ok) {
            const text = await res.text().catch(() => '');
            throw new Error(`Discord API ${res.status} on ${endpoint}: ${text.slice(0, 200)}`);
        }
        return res.json();
    }
    throw new Error(`Discord API rate-limited after retries on ${endpoint}`);
}

async function fetchForumThreads(forum, token) {
    const threadsById = new Map();

    // 1. Active threads across the guild filtered to this forum parent channel
    try {
        const active = await discordGet(`/guilds/${forum.guildId}/threads/active`, token);
        for (const t of active.threads || []) {
            if (String(t.parent_id) === forum.channelId) {
                threadsById.set(String(t.id), t);
            }
        }
    } catch (err) {
        console.warn(`⚠️  [${forum.guildName}] Failed to list active threads: ${err.message}`);
    }

    // 2. Public archived threads in this forum channel (recent pages from 2026+)
    let before = null;
    for (let page = 0; page < 5; page++) {
        try {
            const qs = before ? `?before=${encodeURIComponent(before)}&limit=50` : '?limit=50';
            const archived = await discordGet(`/channels/${forum.channelId}/threads/archived/public${qs}`, token);
            const list = archived.threads || [];
            if (list.length === 0) break;
            for (const t of list) {
                threadsById.set(String(t.id), t);
            }
            const lastTs = list[list.length - 1]?.thread_metadata?.archive_timestamp;
            if (!archived.has_more || !lastTs || lastTs < '2026-01-01') break;
            before = lastTs;
        } catch (err) {
            console.warn(`⚠️  [${forum.guildName}] Failed to list archived threads: ${err.message}`);
            break;
        }
    }

    return Array.from(threadsById.values());
}

async function fetchIncrementalMessages(threadId, afterId, token) {
    const collected = [];
    let cursor = afterId || '0';
    for (let page = 0; page < 20; page++) {
        const qs = cursor && cursor !== '0' ? `?after=${cursor}&limit=100` : '?limit=100';
        const batch = await discordGet(`/channels/${threadId}/messages${qs}`, token);
        if (!Array.isArray(batch) || batch.length === 0) break;
        const converted = batch.map(toExporterMessage);
        collected.push(...converted);
        // Discord returns newest first when using `after` or descending; take max snowflake as next cursor
        let maxId = BigInt(cursor);
        for (const m of converted) {
            const id = BigInt(m.id);
            if (id > maxId) maxId = id;
        }
        cursor = maxId.toString();
        if (batch.length < 100) break;
        await new Promise(r => setTimeout(r, 250));
    }
    return collected;
}

export async function syncDiscordDiscussions({
    weekly = true,
    force = false,
    offline = false,
    token = process.env.DISCORD_BOT_TOKEN,
} = {}) {
    if (offline) {
        console.log('ℹ️  [Discord Sync] Offline mode enabled; using existing local archives.');
        return { skipped: true, reason: 'offline' };
    }

    let state = {};
    if (fs.existsSync(STATE_FILE)) {
        try {
            state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
        } catch {
            state = {};
        }
    }

    if (!shouldRunWeeklySync(state, { force, weekly })) {
        console.log(`ℹ️  [Discord Sync] Weekly sync already ran on ${state.lastSyncedAt}; skipping until 7 days elapsed (use --force to override).`);
        return { skipped: true, reason: 'weekly-cadence' };
    }

    if (!token) {
        console.log('ℹ️  [Discord Sync] DISCORD_BOT_TOKEN is not set; skipping live Discord API pull (local weekly Chrome automation or bot token required).');
        return { skipped: true, reason: 'missing-token' };
    }

    fs.mkdirSync(DISCORD_DIR, { recursive: true });
    let threadsUpdated = 0;
    let messagesAdded = 0;

    for (const forum of DISCORD_FORUMS) {
        console.log(`💬 [Discord Sync] Scanning ${forum.guildName} #${forum.channelName} (${forum.channelId})...`);
        const threads = await fetchForumThreads(forum, token);
        console.log(`   Found ${threads.length} threads.`);

        for (const thread of threads) {
            const tid = String(thread.id);
            const existingPath = findExistingThreadFile(DISCORD_DIR, tid);
            let existingDoc = null;
            if (existingPath) {
                try {
                    existingDoc = JSON.parse(fs.readFileSync(existingPath, 'utf8'));
                } catch {
                    existingDoc = null;
                }
            }

            const existingMessages = existingDoc?.messages || [];
            const afterId = existingMessages.length > 0 ? existingMessages[existingMessages.length - 1].id : '0';

            let incoming = [];
            try {
                incoming = await fetchIncrementalMessages(tid, afterId, token);
            } catch (err) {
                console.warn(`   ⚠️  Skipped thread ${thread.name} [${tid}]: ${err.message}`);
                continue;
            }

            if (incoming.length === 0 && existingDoc) continue;

            const { messages, added } = mergeThreadMessages(existingMessages, incoming);
            if (added === 0 && existingDoc) continue;

            const outPath =
                existingPath ||
                path.join(
                    DISCORD_DIR,
                    `${forum.guildName} - ${forum.channelName} - ${sanitizeFilename(thread.name || tid)} [${tid}].json`
                );

            const doc = {
                guild: existingDoc?.guild || { id: forum.guildId, name: forum.guildName },
                channel: existingDoc?.channel || {
                    id: tid,
                    type: 'GuildPublicThread',
                    categoryId: forum.channelId,
                    category: forum.channelName,
                    name: thread.name || tid,
                    topic: null,
                },
                dateRange: existingDoc?.dateRange || { after: null, before: null },
                exportedAt: new Date().toISOString(),
                source: 'discord-bot-api',
                messages,
            };

            fs.writeFileSync(outPath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
            threadsUpdated++;
            messagesAdded += added;
            console.log(`   ✓ ${path.basename(outPath)} (+${added} msgs, total ${messages.length})`);
        }
    }

    const nextState = {
        lastSyncedAt: new Date().toISOString(),
        forums: DISCORD_FORUMS.map(f => ({ guild: f.guildName, channelId: f.channelId })),
        lastThreadsUpdated: threadsUpdated,
        lastMessagesAdded: messagesAdded,
    };
    fs.writeFileSync(STATE_FILE, JSON.stringify(nextState, null, 2) + '\n', 'utf8');
    console.log(`✅ [Discord Sync] Completed: ${threadsUpdated} threads updated, +${messagesAdded} messages.`);
    return { skipped: false, threadsUpdated, messagesAdded };
}

if (process.argv[1]?.endsWith('sync_discord_discussions.mjs')) {
    const force = process.argv.includes('--force');
    const offline = process.argv.includes('--offline');
    const weekly = process.argv.includes('--weekly') || !force;
    syncDiscordDiscussions({ weekly, force, offline }).catch(err => {
        console.error('❌ Discord sync failed:', err);
        process.exit(1);
    });
}
