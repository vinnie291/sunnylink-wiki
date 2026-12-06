import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

export interface VehicleModelPickInput {
    voterHash: string;
    vehicleId: string;
    year: number;
    make: string;
    model: string;
    requiredPackage?: string;
    device?: string;
    selectedModel: string | null;
    isUnknown: boolean;
}

export interface CommunityModelCount {
    modelName: string;
    count: number;
}

export interface VehicleCommunityPicksSummary {
    totalSubmissions: number;
    confirmedPickCount: number;
    unknownCount: number;
    topModels: CommunityModelCount[];
    userPick?: {
        selectedModel: string | null;
        isUnknown: boolean;
        updatedAt: string;
    };
}

interface SqliteStatementLike {
    run: (...params: unknown[]) => unknown;
    get: (...params: unknown[]) => unknown;
    all: (...params: unknown[]) => unknown[];
}

interface SqliteDbLike {
    exec: (sql: string) => void;
    prepare: (sql: string) => SqliteStatementLike;
    close: () => void;
}

interface JsonPickRecord {
    voterHash: string;
    vehicleId: string;
    year: number;
    make: string;
    model: string;
    requiredPackage: string | null;
    device: string | null;
    selectedModel: string | null;
    isUnknown: boolean;
    createdAt: string;
    updatedAt: string;
}

const DEFAULT_DB_PATH = path.join(process.cwd(), 'data', 'recommendations.db');
const DEFAULT_JSON_PATH = path.join(process.cwd(), 'data', 'vehicle_model_picks.json');

let dbInstance: SqliteDbLike | null = null;
let initializedPath: string | null = null;
let sqliteUnavailable = false;
let cachedJsonStore: Record<string, JsonPickRecord> | null = null;

function getDbPath(): string {
    return process.env.RECOMMENDATIONS_DB_PATH || DEFAULT_DB_PATH;
}

function getJsonFallbackPath(): string {
    const dbPath = getDbPath();
    if (dbPath !== DEFAULT_DB_PATH) {
        return `${dbPath}.json`;
    }
    return DEFAULT_JSON_PATH;
}

function openSqliteDatabase(targetPath: string): SqliteDbLike | null {
    if (sqliteUnavailable) return null;

    // Prefer Node's built-in node:sqlite (Node 22.5+ / 24 / 25) when unflagged,
    // then better-sqlite3 when native bindings exist; otherwise return null so
    // the caller uses atomic JSON persistence (e.g. Docker builds with --ignore-scripts).
    const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
    if (typeof getBuiltin === 'function') {
        try {
            const nodeSqlite = getBuiltin('node:sqlite') as
                | { DatabaseSync?: new (file: string) => SqliteDbLike }
                | undefined;
            if (nodeSqlite?.DatabaseSync) {
                return new nodeSqlite.DatabaseSync(targetPath);
            }
        } catch {
            // Fall through to better-sqlite3
        }
    }

    try {
        const db = new Database(targetPath);
        db.pragma('journal_mode = WAL');
        return db as unknown as SqliteDbLike;
    } catch {
        sqliteUnavailable = true;
        return null;
    }
}

function getDb(): SqliteDbLike | null {
    const targetPath = getDbPath();
    if (dbInstance && initializedPath === targetPath) {
        return dbInstance;
    }

    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }

    const db = openSqliteDatabase(targetPath);
    if (!db) return null;

    db.exec(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS vehicle_model_picks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            voter_hash TEXT NOT NULL,
            vehicle_id TEXT NOT NULL,
            year INTEGER NOT NULL,
            make TEXT NOT NULL,
            model TEXT NOT NULL,
            required_package TEXT,
            device TEXT,
            selected_model TEXT,
            is_unknown INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(voter_hash, vehicle_id, year)
        );
        CREATE INDEX IF NOT EXISTS idx_vmp_vehicle ON vehicle_model_picks(vehicle_id);
        CREATE INDEX IF NOT EXISTS idx_vmp_make_model ON vehicle_model_picks(make, model);
    `);

    dbInstance = db;
    initializedPath = targetPath;
    return db;
}

function loadJsonStore(): Record<string, JsonPickRecord> {
    if (cachedJsonStore !== null) return cachedJsonStore;
    const jsonPath = getJsonFallbackPath();
    try {
        if (fs.existsSync(jsonPath)) {
            cachedJsonStore = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as Record<string, JsonPickRecord>;
            return cachedJsonStore || {};
        }
    } catch {
        // Ignore corrupt JSON fallback
    }
    cachedJsonStore = {};
    return cachedJsonStore;
}

function saveJsonStore(store: Record<string, JsonPickRecord>) {
    cachedJsonStore = store;
    const jsonPath = getJsonFallbackPath();
    try {
        const dir = path.dirname(jsonPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const tmp = `${jsonPath}.tmp.${Date.now()}`;
        fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf-8');
        fs.renameSync(tmp, jsonPath);
    } catch (err) {
        console.error('[recommendationDb] Failed to write fallback JSON store:', err);
    }
}

/**
 * Resets cached connections/stores (used in tests when switching DB paths).
 */
export function resetRecommendationDbForTests() {
    if (dbInstance) {
        try {
            dbInstance.close();
        } catch {
            // ignore close error
        }
        dbInstance = null;
        initializedPath = null;
    }
    sqliteUnavailable = false;
    cachedJsonStore = null;
}

export function saveVehicleModelPick(input: VehicleModelPickInput): VehicleCommunityPicksSummary {
    const db = getDb();
    const now = new Date().toISOString();

    if (!db) {
        const store = loadJsonStore();
        const key = `${input.voterHash}:::${input.vehicleId}:::${input.year}`;
        const existing = store[key];
        store[key] = {
            voterHash: input.voterHash,
            vehicleId: input.vehicleId,
            year: input.year,
            make: input.make,
            model: input.model,
            requiredPackage: input.requiredPackage ?? null,
            device: input.device ?? null,
            selectedModel: input.isUnknown ? null : input.selectedModel,
            isUnknown: input.isUnknown,
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
        };
        saveJsonStore(store);
        return getVehicleCommunityPicks(input.vehicleId, input.make, input.model, input.voterHash, input.year);
    }

    const stmt = db.prepare(`
        INSERT INTO vehicle_model_picks (
            voter_hash, vehicle_id, year, make, model, required_package, device,
            selected_model, is_unknown, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(voter_hash, vehicle_id, year) DO UPDATE SET
            make = excluded.make,
            model = excluded.model,
            required_package = excluded.required_package,
            device = excluded.device,
            selected_model = excluded.selected_model,
            is_unknown = excluded.is_unknown,
            updated_at = excluded.updated_at
    `);

    stmt.run(
        input.voterHash,
        input.vehicleId,
        input.year,
        input.make,
        input.model,
        input.requiredPackage ?? null,
        input.device ?? null,
        input.isUnknown ? null : input.selectedModel,
        input.isUnknown ? 1 : 0,
        now,
        now,
    );

    return getVehicleCommunityPicks(input.vehicleId, input.make, input.model, input.voterHash, input.year);
}

export function getVehicleCommunityPicks(
    vehicleId: string,
    make: string,
    model: string,
    voterHash?: string,
    year?: number,
): VehicleCommunityPicksSummary {
    const db = getDb();

    if (!db) {
        const store = loadJsonStore();
        const matching = Object.values(store).filter(
            (r) =>
                r.vehicleId === vehicleId ||
                (r.make.toLowerCase() === make.toLowerCase() && r.model.toLowerCase() === model.toLowerCase()),
        );
        let unknownCount = 0;
        let confirmedPickCount = 0;
        const modelCounts = new Map<string, number>();
        for (const r of matching) {
            if (r.isUnknown || !r.selectedModel) {
                unknownCount++;
            } else {
                confirmedPickCount++;
                modelCounts.set(r.selectedModel, (modelCounts.get(r.selectedModel) ?? 0) + 1);
            }
        }
        const topModels: CommunityModelCount[] = Array.from(modelCounts.entries())
            .map(([modelName, count]) => ({ modelName, count }))
            .sort((a, b) => b.count - a.count || a.modelName.localeCompare(b.modelName))
            .slice(0, 6);

        let userPick: VehicleCommunityPicksSummary['userPick'];
        if (voterHash) {
            const userRow = Object.values(store)
                .filter(
                    (r) =>
                        r.voterHash === voterHash &&
                        r.vehicleId === vehicleId &&
                        (year === undefined || r.year === year),
                )
                .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
            if (userRow) {
                userPick = {
                    selectedModel: userRow.selectedModel,
                    isUnknown: userRow.isUnknown,
                    updatedAt: userRow.updatedAt,
                };
            }
        }

        return {
            totalSubmissions: matching.length,
            confirmedPickCount,
            unknownCount,
            topModels,
            userPick,
        };
    }

    const rows = db.prepare(`
        SELECT selected_model, is_unknown
        FROM vehicle_model_picks
        WHERE vehicle_id = ? OR (LOWER(make) = LOWER(?) AND LOWER(model) = LOWER(?))
    `).all(vehicleId, make, model) as { selected_model: string | null; is_unknown: number }[];

    let unknownCount = 0;
    let confirmedPickCount = 0;
    const modelCounts = new Map<string, number>();

    for (const row of rows) {
        if (row.is_unknown === 1 || !row.selected_model) {
            unknownCount++;
        } else {
            confirmedPickCount++;
            modelCounts.set(row.selected_model, (modelCounts.get(row.selected_model) ?? 0) + 1);
        }
    }

    const topModels: CommunityModelCount[] = Array.from(modelCounts.entries())
        .map(([modelName, count]) => ({ modelName, count }))
        .sort((a, b) => b.count - a.count || a.modelName.localeCompare(b.modelName))
        .slice(0, 6);

    let userPick: VehicleCommunityPicksSummary['userPick'];
    if (voterHash) {
        const userRow = (year !== undefined
            ? db.prepare(`
                SELECT selected_model, is_unknown, updated_at
                FROM vehicle_model_picks
                WHERE voter_hash = ? AND vehicle_id = ? AND year = ?
                ORDER BY updated_at DESC
                LIMIT 1
            `).get(voterHash, vehicleId, year)
            : db.prepare(`
                SELECT selected_model, is_unknown, updated_at
                FROM vehicle_model_picks
                WHERE voter_hash = ? AND vehicle_id = ?
                ORDER BY updated_at DESC
                LIMIT 1
            `).get(voterHash, vehicleId)
        ) as { selected_model: string | null; is_unknown: number; updated_at: string } | undefined;

        if (userRow) {
            userPick = {
                selectedModel: userRow.selected_model,
                isUnknown: userRow.is_unknown === 1,
                updatedAt: userRow.updated_at,
            };
        }
    }

    return {
        totalSubmissions: rows.length,
        confirmedPickCount,
        unknownCount,
        topModels,
        userPick,
    };
}
