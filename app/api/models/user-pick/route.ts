import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import supportedCars from '@/data/supported-cars.json';
import { checkRateLimit, generateVoterHash } from '@/lib/modelVotes';
import { saveVehicleModelPick } from '@/lib/recommendationDb';
import { invalidateRecommendationCache, resolveCanonicalModelName } from '@/lib/jevModelRecommender';

export const runtime = 'nodejs';

const VALID_DEVICES = new Set(['comma 3', 'comma 3X', 'comma 4']);

interface SupportedCarEntry {
    id: string;
    make: string;
    model: string;
    startYear: number;
    endYear: number;
    requiredPackage: string;
}

const CARS_BY_ID = new Map<string, SupportedCarEntry>(
    (supportedCars.vehicles as SupportedCarEntry[]).map((v) => [v.id, v]),
);

function getClientIp(req: NextRequest): string {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) return forwarded.split(',')[0].trim();
    const realIp = req.headers.get('x-real-ip');
    if (realIp) return realIp.trim();
    return '127.0.0.1';
}

function getVoterToken(req: NextRequest): { token: string; isNew: boolean } {
    const cookieToken = req.cookies.get('sl_voter_token')?.value;
    if (cookieToken && cookieToken.length >= 10) {
        return { token: cookieToken, isNew: false };
    }
    return { token: crypto.randomUUID(), isNew: true };
}

export async function POST(req: NextRequest) {
    try {
        const body = (await req.json().catch(() => null)) as {
            vehicleId?: unknown;
            year?: unknown;
            device?: unknown;
            selectedModel?: unknown;
            isUnknown?: unknown;
        } | null;

        if (!body || typeof body.vehicleId !== 'string' || typeof body.year !== 'number') {
            return NextResponse.json(
                { success: false, error: 'vehicleId and numeric year are required' },
                { status: 400 },
            );
        }

        const vehicle = CARS_BY_ID.get(body.vehicleId);
        if (
            !vehicle ||
            !Number.isInteger(body.year) ||
            body.year < vehicle.startYear ||
            body.year > vehicle.endYear
        ) {
            return NextResponse.json(
                { success: false, error: 'Invalid vehicleId or year' },
                { status: 400 },
            );
        }

        const isUnknown = body.isUnknown === true;
        let canonicalModel: string | null = null;
        if (!isUnknown) {
            if (typeof body.selectedModel !== 'string' || !body.selectedModel.trim()) {
                return NextResponse.json(
                    { success: false, error: 'selectedModel is required when isUnknown is false' },
                    { status: 400 },
                );
            }
            canonicalModel = resolveCanonicalModelName(body.selectedModel);
            if (!canonicalModel) {
                return NextResponse.json(
                    { success: false, error: 'Unknown driving model selected' },
                    { status: 400 },
                );
            }
        }

        const device =
            typeof body.device === 'string' && VALID_DEVICES.has(body.device)
                ? body.device
                : undefined;

        const ip = getClientIp(req);
        const { token, isNew } = getVoterToken(req);
        const voterHash = generateVoterHash(ip, token);

        if (!checkRateLimit(voterHash)) {
            return NextResponse.json(
                { success: false, error: 'Too many requests. Please try again in a minute.' },
                { status: 429 },
            );
        }

        const communityPicks = saveVehicleModelPick({
            voterHash,
            vehicleId: vehicle.id,
            year: body.year,
            make: vehicle.make,
            model: vehicle.model,
            requiredPackage: vehicle.requiredPackage,
            device,
            selectedModel: canonicalModel,
            isUnknown,
        });

        invalidateRecommendationCache(vehicle.id);

        const res = NextResponse.json(
            { success: true, communityPicks },
            { headers: { 'Cache-Control': 'no-store' } },
        );

        if (isNew) {
            res.cookies.set('sl_voter_token', token, {
                path: '/',
                maxAge: 60 * 60 * 24 * 365,
                sameSite: 'lax',
                httpOnly: false,
            });
        }

        return res;
    } catch (err) {
        console.error('[API /api/models/user-pick POST] Error:', err);
        return NextResponse.json(
            { success: false, error: 'Failed to save your model selection' },
            { status: 500 },
        );
    }
}
