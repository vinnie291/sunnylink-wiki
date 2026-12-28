import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  allFlatSettings,
  buildSettingsFaq,
  getSettingByKey,
  isLegacySetting,
} from '../lib/settingsCatalog';
import {
  LAST_AUTOMATED_SYNC,
  LAST_HUMAN_VERIFICATION,
  RECENT_REVIEWED_CHANGES,
} from '../lib/reviewStatus';

describe('Shared settings catalog & legacy-versus-current consistency', () => {
  it('derives every FAQ item from an existing setting record in toggles.json', () => {
    const faq = buildSettingsFaq();
    assert.ok(faq.length >= 5, 'Expected at least 5 FAQ entries');
    for (const item of faq) {
      if (item.key) {
        const setting = getSettingByKey(item.key);
        assert.ok(setting, `FAQ references missing setting key: ${item.key}`);
      }
    }
  });

  it('reconciles Dynamic Experimental Control (DEC) legacy status across card and FAQ', () => {
    const dec = getSettingByKey('DynamicExperimentalControl');
    assert.ok(dec, 'DynamicExperimentalControl must exist in toggles.json');
    assert.equal(isLegacySetting(dec), true, 'DEC must be marked as legacy/removed');
    assert.match(dec.description, /legacy|removed/i);
    assert.match(dec.userNote ?? '', /PR #2056|v2026\.003\.000|Autospeed/i);

    const faq = buildSettingsFaq();
    const decFaq = faq.find((item) => item.key === 'DynamicExperimentalControl');
    assert.ok(decFaq, 'DEC FAQ entry must exist');
    assert.match(decFaq.a, /legacy|removed/i, 'DEC FAQ must disclose legacy/removed status');
    assert.match(decFaq.a, /PR #2056|v2026\.003\.000|Autospeed/i, 'DEC FAQ must cite upstream removal context');
  });

  it('enforces legacy-versus-current consistency for any legacy setting referenced in FAQ', () => {
    const faq = buildSettingsFaq();
    for (const item of faq) {
      if (!item.key) continue;
      const setting = getSettingByKey(item.key);
      if (setting && isLegacySetting(setting)) {
        assert.match(
          item.a,
          /\b(legacy|removed|deprecated|sunset)\b/i,
          `FAQ for legacy setting ${item.key} must not imply current master availability`
        );
      }
    }
  });

  it('does not include conflicting directional Camera Offset examples in toggles.json or FAQ', () => {
    const cam = getSettingByKey('AdjustCameraOffset');
    assert.ok(cam, 'AdjustCameraOffset must exist in toggles.json');
    const combinedCardText = [cam.description, cam.userNote, ...(cam.tradeoffs ?? [])].join(' ');
    assert.doesNotMatch(
      combinedCardText,
      /-0\.05\s*to\s*-0\.10/i,
      'Conflicting right-hugging negative offset example must be removed'
    );

    const faq = buildSettingsFaq();
    const camFaq = faq.find((item) => item.key === 'AdjustCameraOffset');
    assert.ok(camFaq, 'AdjustCameraOffset FAQ entry must exist');
    assert.doesNotMatch(
      camFaq.a,
      /-0\.05\s*m?\s*to\s*-0\.10/i,
      'FAQ must not contain unsupported directional offset examples'
    );
    assert.doesNotMatch(
      camFaq.a,
      /\+0\.05\s*m?\s*to\s*\+0\.10/i,
      'FAQ must not contain unsupported directional offset examples'
    );
  });

  it('tracks non-empty setting count from toggles.json', () => {
    assert.ok(allFlatSettings.length >= 100, 'Expected at least 100 settings');
  });

  it('distinguishes automated sync from human verification and validates reviewed change links', () => {
    assert.ok(LAST_AUTOMATED_SYNC.length > 0);
    assert.match(LAST_HUMAN_VERIFICATION, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(RECENT_REVIEWED_CHANGES.length >= 3);
    for (const item of RECENT_REVIEWED_CHANGES) {
      if (item.href?.startsWith('/settings/')) {
        const key = decodeURIComponent(item.href.replace('/settings/', ''));
        assert.ok(getSettingByKey(key), `Reviewed change references unknown setting: ${key}`);
      }
    }
  });
});
