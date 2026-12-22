import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafetySensitivePath,
  isSafetySensitiveLocaleChange,
  evaluateSafetyReviewGate,
} from '../scripts/check_safety_review_gate.mjs';

describe('Safety-sensitive documentation review gate', () => {
  it('allows routine model, poll, and clarity syncs to publish without blocking', () => {
    const result = evaluateSafetyReviewGate(
      [
        'data/models.json',
        'data/models.ko.json',
        'data/discourse_polls.json',
        'data/clarity_insights.json',
      ],
      { localeChanges: {} }
    );
    assert.equal(result.requiresHumanReview, false);
    assert.deepEqual(result.blockedFiles, []);
    assert.equal(result.routineFiles.length, 4);
  });

  it('blocks direct publish when toggles.json or translated toggles change', () => {
    assert.equal(isSafetySensitivePath('data/toggles.json'), true);
    assert.equal(isSafetySensitivePath('data/toggles.ko.json'), true);
    assert.equal(isSafetySensitivePath('data/models.json'), false);

    const result = evaluateSafetyReviewGate(['data/models.json', 'data/toggles.json']);
    assert.equal(result.requiresHumanReview, true);
    assert.ok(result.blockedFiles.includes('data/toggles.json'));
  });

  it('blocks direct publish when translated safety-sensitive strings in locales change', () => {
    assert.equal(
      isSafetySensitiveLocaleChange([{ key: 'settings.warning', value: 'Warning' }]),
      true
    );
    assert.equal(
      isSafetySensitiveLocaleChange([
        { key: 'content.abc123', value: 'Adjust Camera Offset to fix lane hugging' },
      ]),
      true
    );
    assert.equal(
      isSafetySensitiveLocaleChange([
        { key: 'content.xyz789', value: 'New Chestnut GPU model added on Dec 21' },
      ]),
      false
    );

    const blocked = evaluateSafetyReviewGate(['locales/ko.json'], {
      localeChanges: {
        'locales/ko.json': [
          { key: 'content.abc123', value: 'Dynamic Experimental Control switches modes' },
        ],
      },
    });
    assert.equal(blocked.requiresHumanReview, true);
    assert.deepEqual(blocked.blockedFiles, ['locales/ko.json']);

    const allowed = evaluateSafetyReviewGate(['locales/ko.json'], {
      localeChanges: {
        'locales/ko.json': [
          { key: 'content.xyz789', value: 'Impala Model v1.3 community score updated' },
        ],
      },
    });
    assert.equal(allowed.requiresHumanReview, false);
  });

  it('fails closed when a locale file changes without an inspected diff', () => {
    const result = evaluateSafetyReviewGate(['locales/es.json']);
    assert.equal(result.requiresHumanReview, true);
    assert.deepEqual(result.blockedFiles, ['locales/es.json']);
  });
});
