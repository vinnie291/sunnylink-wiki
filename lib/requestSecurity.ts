import net from 'net';
import { NextRequest } from 'next/server';
import { createSignedVoterToken, verifySignedVoterToken } from './modelVotes';

export const MAX_API_BODY_BYTES = 16_384;
const MAX_FORWARDED_HEADER_LEN = 512;
export const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const VOTER_COOKIE_OPTIONS = {
    path: '/',
    maxAge: 31_536_000, // 1 year
    sameSite: 'lax' as const,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
};

function normalizeIpCandidate(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 64) return null;
    // Strip optional IPv4 :port suffix
    const ipv4PortMatch = /^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/.exec(trimmed);
    const candidate = ipv4PortMatch ? ipv4PortMatch[1] : trimmed;
    return net.isIP(candidate) !== 0 ? candidate : null;
}

export function getClientIp(req: NextRequest): string {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded && forwarded.length <= MAX_FORWARDED_HEADER_LEN) {
        const validIps = forwarded
            .split(',')
            .slice(0, 16)
            .map(normalizeIpCandidate)
            .filter((ip): ip is string => ip !== null);

        if (validIps.length > 0) {
            // On Google Cloud Run, Google Front End appends the true client IP rightmost
            return process.env.K_SERVICE ? validIps[validIps.length - 1] : validIps[0];
        }
    }

    if (!process.env.K_SERVICE) {
        const realIp = req.headers.get('x-real-ip');
        if (realIp) {
            const validRealIp = normalizeIpCandidate(realIp);
            if (validRealIp) return validRealIp;
        }
    }

    return '127.0.0.1';
}

export function resolveSignedVoterToken(
    req: NextRequest,
    verifiedBodyToken?: string
): { token: string; shouldSetCookie: boolean; hadVerifiedToken: boolean } {
    const cookieToken = req.cookies.get('sl_voter_token')?.value;
    if (cookieToken && verifySignedVoterToken(cookieToken)) {
        return { token: cookieToken, shouldSetCookie: false, hadVerifiedToken: true };
    }
    if (verifiedBodyToken && verifySignedVoterToken(verifiedBodyToken)) {
        return { token: verifiedBodyToken, shouldSetCookie: true, hadVerifiedToken: true };
    }
    return { token: createSignedVoterToken(), shouldSetCookie: true, hadVerifiedToken: false };
}

export function hasForbiddenOwnKeys(obj: object): boolean {
    for (const key of Object.getOwnPropertyNames(obj)) {
        if (FORBIDDEN_KEYS.has(key)) {
            return true;
        }
    }
    return false;
}

export type BoundedJsonResult =
    | { ok: true; data: Record<string, unknown> }
    | { ok: false; status: 400 | 413; error: string };

export async function readBoundedJsonObject(
    req: NextRequest,
    maxBytes = MAX_API_BODY_BYTES
): Promise<BoundedJsonResult> {
    const contentLengthHeader = req.headers.get('content-length');
    if (contentLengthHeader !== null) {
        const declaredBytes = Number(contentLengthHeader);
        if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
            return { ok: false, status: 413, error: 'Payload too large' };
        }
    }

    let rawText: string;
    try {
        rawText = await req.text();
    } catch {
        return { ok: false, status: 400, error: 'Invalid JSON payload' };
    }

    if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
        return { ok: false, status: 413, error: 'Payload too large' };
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(rawText);
    } catch {
        return { ok: false, status: 400, error: 'Invalid JSON payload' };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, status: 400, error: 'Invalid request body' };
    }

    if (hasForbiddenOwnKeys(parsed)) {
        return { ok: false, status: 400, error: 'Invalid request: forbidden property key' };
    }

    return { ok: true, data: parsed as Record<string, unknown> };
}
