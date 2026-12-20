import { NextRequest, NextResponse } from 'next/server';
import supportedCars from '@/data/supported-cars.json';
import { checkRateLimit, generateVoterHash } from '@/lib/modelVotes';
import { saveVehicleModelPick } from '@/lib/recommendationDb';
import { invalidateRecommendationCache, resolveCanonicalModelName } from '@/lib/jevModelRecommender';
import {
    getClientIp,
    readBoundedJsonObject,
    resolveSignedVoterToken,
    VOTER_COOKIE_OPTIONS,
} from '@/lib/requestSecurity';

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

export async function POST(req: NextRequest) {
    try {
        const parsed = await readBoundedJsonObject(req);
        if (!parsed.ok) {
            return NextResponse.json(
                { success: false, error: parsed.error },
                { status: parsed.status, headers: { 'Cache-Control': 'no-store' } },
            );
        }

        const body = parsed.data as {
            vehicleId?: unknown;
            year?: unknown;
            device?: unknown;
            selectedModel?: unknown;
            isUnknown?: unknown;
        };

        if (typeof body.vehicleId !== 'string' || typeof body.year !== 'number') {
            return NextResponse.json(
                { success: false, error: 'vehicleId and numeric year are required' },
                { status: 400, headers: { 'Cache-Control': 'no-store' } },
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
                { status: 400, headers: { 'Cache-Control': 'no-store' } },
            );
        }

        const isUnknown = body.isUnknown === true;
        let canonicalModel: string | null = null;
        if (!isUnknown) {
            if (typeof body.selectedModel !== 'string' || !body.selectedModel.trim() || body.selectedModel.length > 120) {
                return NextResponse.json(
                    { success: false, error: 'selectedModel is required when isUnknown is false' },
                    { status: 400, headers: { 'Cache-Control': 'no-store' } },
                );
            }
            canonicalModel = resolveCanonicalModelName(body.selectedModel);
            if (!canonicalModel) {
                return NextResponse.json(
                    { success: false, error: 'Unknown driving model selected' },
                    { status: 400, headers: { 'Cache-Control': 'no-store' } },
                );
            }
        }

        const device =
            typeof body.device === 'string' && VALID_DEVICES.has(body.device)
                ? body.device
                : undefined;

        const ip = getClientIp(req);
        const { token, shouldSetCookie, hadVerifiedToken } = resolveSignedVoterToken(req);
        const voterHash = generateVoterHash(ip, token);

        if (
            !checkRateLimit(voterHash) ||
            (!hadVerifiedToken && !checkRateLimit(`pick:ip:${ip}`, 30))
        ) {
            return NextResponse.json(
                { success: false, error: 'Too many requests. Please try again in a minute.' },
                { status: 429, headers: { 'Cache-Control': 'no-store' } },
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

        if (shouldSetCookie) {
            res.cookies.set('sl_voter_token', token, VOTER_COOKIE_OPTIONS);
        }

        return res;
    } catch (err) {
        console.error('[API /api/models/user-pick POST] Error:', err);
        return NextResponse.json(
            { success: false, error: 'Failed to save your model selection' },
            { status: 500, headers: { 'Cache-Control': 'no-store' } },
        );
    }
}
