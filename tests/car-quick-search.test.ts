import assert from 'node:assert/strict';
import { test } from 'node:test';
import supportedCars from '../data/supported-cars.json';
import { searchSupportedCars } from '../lib/carQuickSearch';
import type { SupportedCarRecord } from '../lib/myCarSync';

const vehicles = supportedCars.vehicles as SupportedCarRecord[];

test('exact year + model query auto-fills matching car and preserves typed year', () => {
    const res = searchSupportedCars(vehicles, '2024 ioniq 5');
    assert.ok(res.matches.length > 0);
    assert.equal(res.usedFuzzyFallback, false);
    assert.equal(res.matches[0].car.make, 'Hyundai');
    assert.match(res.matches[0].car.model, /Ioniq 5/i);
    assert.equal(res.matches[0].suggestedYear, 2024);
});

test('fuzzy fallback handles typos like "hyundia ionq 5" and "sportge"', () => {
    const ioniq = searchSupportedCars(vehicles, 'hyundia ionq 5');
    assert.ok(ioniq.matches.length > 0);
    assert.equal(ioniq.usedFuzzyFallback, true);
    assert.match(ioniq.matches[0].car.model, /Ioniq 5/i);

    const sportage = searchSupportedCars(vehicles, 'kia sportge');
    assert.ok(sportage.matches.length > 0);
    assert.equal(sportage.usedFuzzyFallback, true);
    assert.match(sportage.matches[0].car.model, /Sportage/i);
});

test('empty query returns no matches', () => {
    const res = searchSupportedCars(vehicles, '   ');
    assert.equal(res.matches.length, 0);
    assert.equal(res.usedFuzzyFallback, false);
});
