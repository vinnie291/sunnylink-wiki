import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fuse from 'fuse.js';
import togglesData from '../data/toggles.json';
import { generateAcronym, searchAndRank } from '../hooks/useFuzzySearch';
import {
  SYMPTOM_SEARCH_EXAMPLES,
  getSymptomKeywordsForSetting,
} from '../lib/symptomSearch';

type SearchableSetting = {
  key: string;
  label: string;
  description: string;
  userNote?: string;
  _symptoms: string;
  _acronym: string;
};

const items: SearchableSetting[] = togglesData.categories.flatMap((cat) =>
  cat.settings.map((s) => ({
    key: s.key,
    label: s.label,
    description: s.description,
    userNote: 'userNote' in s ? (s as { userNote?: string }).userNote : undefined,
    _symptoms: getSymptomKeywordsForSetting(s.key),
    _acronym: generateAcronym(s.label),
  }))
);

const keys = ['label', 'key', 'description', 'userNote', '_symptoms'];
const fuse = new Fuse(items, {
  keys: [...keys, '_acronym'],
  threshold: 0.3,
  includeScore: true,
  ignoreLocation: true,
  minMatchCharLength: 1,
});

function runSymptomQuery(query: string): string[] {
  return searchAndRank({
    items,
    fuse,
    query,
    keys,
    acronymKey: 'label',
  }).map((item) => item.key);
}

describe('Symptom-based settings search', () => {
  for (const example of SYMPTOM_SEARCH_EXAMPLES) {
    it(`matches "${example.query}" to ${example.expectedKey}`, () => {
      const results = runSymptomQuery(example.query);
      assert.ok(
        results.slice(0, 3).includes(example.expectedKey),
        `Expected ${example.expectedKey} in top 3 results for "${example.query}", got: ${results.slice(0, 5).join(', ')}`
      );
    });
  }

  it('matches natural-language variations without knowing setting names', () => {
    assert.ok(runSymptomQuery('lane hugging').slice(0, 3).includes('AdjustCameraOffset'));
    assert.ok(runSymptomQuery('too fast on corners').slice(0, 3).includes('VisionBasedTurnSpeedControl'));
    assert.ok(runSymptomQuery('stop signs').slice(0, 3).includes('ExperimentalMode'));
  });
});
