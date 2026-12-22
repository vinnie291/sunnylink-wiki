import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import {
    collectVehicleEvidence,
    invalidateRecommendationCache,
    recommendModelForVehicle,
    resolveCanonicalModelName,
} from '../lib/jevModelRecommender';
import {
    getVehicleCommunityPicks,
    resetRecommendationDbForTests,
    saveVehicleModelPick,
} from '../lib/recommendationDb';
import { POST as recommendPost } from '../app/api/models/recommend/route';
import { POST as userPickPost } from '../app/api/models/user-pick/route';
import { NextRequest } from 'next/server';

const originalFetch = globalThis.fetch;
const originalKey = process.env.TYPESAFE_API_KEY;
const originalDbPath = process.env.RECOMMENDATIONS_DB_PATH;
let tempDir = '';

beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sunnylink-rec-test-'));
    process.env.RECOMMENDATIONS_DB_PATH = path.join(tempDir, 'recommendations.db');
    resetRecommendationDbForTests();
    invalidateRecommendationCache('Hyundai|Ioniq 5 2022-24|All');
    invalidateRecommendationCache('Acura|ILX 2016-18|Technology Plus Package or AcuraWatch Plus');
});

afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.TYPESAFE_API_KEY;
    else process.env.TYPESAFE_API_KEY = originalKey;
    resetRecommendationDbForTests();
    if (originalDbPath === undefined) delete process.env.RECOMMENDATIONS_DB_PATH;
    else process.env.RECOMMENDATIONS_DB_PATH = originalDbPath;
    if (tempDir && fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test('resolveCanonicalModelName maps known aliases cleanly and ignores Branch default', () => {
    assert.equal(resolveCanonicalModelName('Pop Model v2'), 'Pop v2');
    assert.equal(resolveCanonicalModelName('OP Model 10 V3'), 'OP Model 10 v3');
    assert.equal(resolveCanonicalModelName('WMI V12'), 'WMI V12');
    assert.equal(resolveCanonicalModelName('Branch default'), null);
});

test('SQLite recommendationDb stores model picks and "I don\'t know" responses', () => {
    const first = saveVehicleModelPick({
        voterHash: 'voter_1',
        vehicleId: 'Acura|ILX 2016-18|Technology Plus Package or AcuraWatch Plus',
        year: 2016,
        make: 'Acura',
        model: 'ILX',
        requiredPackage: 'Technology Plus Package or AcuraWatch Plus',
        device: 'comma 3X',
        selectedModel: 'WMI V12',
        isUnknown: false,
    });
    assert.equal(first.totalSubmissions, 1);
    assert.equal(first.confirmedPickCount, 1);
    assert.equal(first.unknownCount, 0);
    assert.deepEqual(first.topModels, [{ modelName: 'WMI V12', count: 1 }]);
    assert.equal(first.userPick?.selectedModel, 'WMI V12');

    const second = saveVehicleModelPick({
        voterHash: 'voter_2',
        vehicleId: 'Acura|ILX 2016-18|Technology Plus Package or AcuraWatch Plus',
        year: 2016,
        make: 'Acura',
        model: 'ILX',
        selectedModel: null,
        isUnknown: true,
    });
    assert.equal(second.totalSubmissions, 2);
    assert.equal(second.confirmedPickCount, 1);
    assert.equal(second.unknownCount, 1);
    assert.equal(second.userPick?.isUnknown, true);

    // Updating voter_1's choice overwrites rather than duplicating
    const updated = saveVehicleModelPick({
        voterHash: 'voter_1',
        vehicleId: 'Acura|ILX 2016-18|Technology Plus Package or AcuraWatch Plus',
        year: 2016,
        make: 'Acura',
        model: 'ILX',
        selectedModel: 'Down to Ride v6',
        isUnknown: false,
    });
    assert.equal(updated.totalSubmissions, 2);
    assert.deepEqual(updated.topModels, [{ modelName: 'Down to Ride v6', count: 1 }]);

    const summary = getVehicleCommunityPicks(
        'Acura|ILX 2016-18|Technology Plus Package or AcuraWatch Plus',
        'Acura',
        'ILX',
        'voter_1',
        2016,
    );
    assert.equal(summary.userPick?.selectedModel, 'Down to Ride v6');
});

test('collectVehicleEvidence gathers reviews and Discord feedback for Ioniq 5 and finds none for ILX', () => {
    const ioniq = collectVehicleEvidence({
        year: 2022,
        vehicleId: 'Hyundai|Ioniq 5 2022-24|All',
        make: 'Hyundai',
        model: 'Ioniq 5',
        requiredPackage: 'All',
        device: 'comma 3X',
    });
    assert.ok(ioniq.matchedCars.length > 0);
    assert.ok(ioniq.driverReviews.length > 0);
    assert.ok(ioniq.discordComments.length > 0);
    assert.ok(ioniq.candidates.some((c) => c.model.name === 'WMI V12'));

    const ilx = collectVehicleEvidence({
        year: 2016,
        vehicleId: 'Acura|ILX 2016-18|Technology Plus Package or AcuraWatch Plus',
        make: 'Acura',
        model: 'ILX',
        requiredPackage: 'Technology Plus Package or AcuraWatch Plus',
    });
    assert.equal(ilx.driverReviews.length, 0);
    assert.equal(ilx.candidates.length, 0);
});

test('Jev decision engine confirms recommendation when Noul + Choice + Score pass thresholds', async () => {
    process.env.TYPESAFE_API_KEY = 'test-key';
    globalThis.fetch = async (input, init) => {
        assert.equal(input, 'https://api.typesafe.ai/v1/systemone');
        const body = JSON.parse(String(init?.body));
        assert.ok(body.questions.has_confirmed_recommendation);
        assert.ok(body.questions.recommended_model);
        assert.ok(body.questions.evidence_strength);
        const options = Object.keys(body.questions.recommended_model.criteria);
        const top = options.includes('WMI V12') ? 'WMI V12' : options[0];
        const second = options.find((o) => o !== top);
        return Response.json({
            answers: {
                has_confirmed_recommendation: { type: 'noul', noul: 0.92 },
                recommended_model: {
                    type: 'choice',
                    choice: top,
                    confidence: 0.81,
                    probabilities: {
                        [top]: 0.78,
                        ...(second ? { [second]: 0.16 } : {}),
                    },
                },
                evidence_strength: { type: 'score', score: 2.6, confidence: 0.85 },
            },
        });
    };

    const rec = await recommendModelForVehicle({
        year: 2022,
        vehicleId: 'Hyundai|Ioniq 5 2022-24|All',
        make: 'Hyundai',
        model: 'Ioniq 5',
        requiredPackage: 'All',
        device: 'comma 3X',
    });
    assert.equal(rec.status, 'recommended');
    assert.equal(rec.decisionSource, 'jev');
    assert.equal(rec.recommendedModel, 'WMI V12');
    assert.ok(rec.evidence.length > 0);
});

test('Companion Noul rejects weak evidence even if Choice selects a model', async () => {
    process.env.TYPESAFE_API_KEY = 'test-key';
    globalThis.fetch = async () =>
        Response.json({
            answers: {
                has_confirmed_recommendation: { type: 'noul', noul: 0.25 },
                recommended_model: {
                    type: 'choice',
                    choice: 'WMI V12',
                    confidence: 0.9,
                    probabilities: { 'WMI V12': 0.9 },
                },
                evidence_strength: { type: 'score', score: 0.6 },
            },
        });

    const rec = await recommendModelForVehicle({
        year: 2022,
        vehicleId: 'Hyundai|Ioniq 5 2022-24|All',
        make: 'Hyundai',
        model: 'Ioniq 5',
        requiredPackage: 'All',
    });
    assert.equal(rec.status, 'unconfirmed');
    assert.equal(rec.decisionSource, 'jev');
});

test('API routes validate vehicle and persist user pick or "I don\'t know"', async () => {
    delete process.env.TYPESAFE_API_KEY;

    const badRec = await recommendPost(
        new NextRequest('http://localhost/api/models/recommend', {
            method: 'POST',
            body: JSON.stringify({ vehicleId: 'fake', year: 2020 }),
        }),
    );
    assert.equal(badRec.status, 400);

    const ilxRecRes = await recommendPost(
        new NextRequest('http://localhost/api/models/recommend', {
            method: 'POST',
            body: JSON.stringify({
                vehicleId: 'Acura|ILX 2016-18|Technology Plus Package or AcuraWatch Plus',
                year: 2016,
            }),
        }),
    );
    assert.equal(ilxRecRes.status, 200);
    const ilxJson = await ilxRecRes.json();
    assert.equal(ilxJson.recommendation.status, 'unconfirmed');

    const pickRes = await userPickPost(
        new NextRequest('http://localhost/api/models/user-pick', {
            method: 'POST',
            body: JSON.stringify({
                vehicleId: 'Acura|ILX 2016-18|Technology Plus Package or AcuraWatch Plus',
                year: 2016,
                device: 'comma 3X',
                selectedModel: 'WMI V12',
                isUnknown: false,
            }),
        }),
    );
    assert.equal(pickRes.status, 200);
    const pickJson = await pickRes.json();
    assert.equal(pickJson.communityPicks.confirmedPickCount, 1);
    assert.equal(pickJson.communityPicks.topModels[0].modelName, 'WMI V12');
});
