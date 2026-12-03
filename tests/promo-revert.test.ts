import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { revertBlackFridayPromo, REVERT_AT_ISO } from '../scripts/revert_black_friday_promo.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const PROMO_LOCALE_DATA: Record<string, { donateComma: string; shortText: string; longText: string }> = {
    en: {
        donateComma: 'Save $200 on a comma four',
        shortText: 'Save $200 comma 4',
        longText: 'Save $200 on comma four',
    },
    de: {
        donateComma: 'Sparen Sie 200 $ bei einem comma 4',
        shortText: 'Sparen Sie 200 $ comma 4',
        longText: 'Sparen Sie 200 $ bei comma four',
    },
    es: {
        donateComma: 'Ahorre $200 en un comma four',
        shortText: 'Ahorre $200 comma 4',
        longText: 'Ahorre $200 en comma four',
    },
    fr: {
        donateComma: 'Économisez 200 $ sur un comma four',
        shortText: 'Économisez 200 $ comma 4',
        longText: 'Économisez 200\u00a0$ sur le comma four',
    },
    ko: {
        donateComma: 'comma four 구매 시 $200 할인',
        shortText: 'comma 4 구매 시 $200 할인',
        longText: 'comma four에서 $200 할인',
    },
    zh: {
        donateComma: '購買 comma four 立省 $200',
        shortText: '節省 200 美元 comma 4',
        longText: '購買 comma four 節省 200 美元',
    },
};

function replaceInFile(filePath: string, replacements: Array<[string, string]>) {
    let content = fs.readFileSync(filePath, 'utf8');
    for (const [from, to] of replacements) {
        content = content.split(from).join(to);
    }
    fs.writeFileSync(filePath, content, 'utf8');
}

function seedBlackFridayPromoFixture(tmpRoot: string) {
    replaceInFile(path.join(tmpRoot, 'components', 'GlobalControls.tsx'), [
        ['Save $50 comma 4', 'Save $200 comma 4'],
        ['Save $50 on comma four', 'Save $200 on comma four'],
    ]);
    replaceInFile(path.join(tmpRoot, 'components', 'SessionDonateModal.tsx'), [
        ['Save $50 on a comma four', 'Save $200 on a comma four'],
    ]);
    replaceInFile(path.join(tmpRoot, 'scripts', 'update_locales.mjs'), [
        ['Save $50 on a comma four', 'Save $200 on a comma four'],
        ['Sparen Sie 50 $ bei einem comma 4', 'Sparen Sie 200 $ bei einem comma 4'],
        ['Ahorre $50 en un comma four', 'Ahorre $200 en un comma four'],
        ['Économisez 50 $ sur un comma four', 'Économisez 200 $ sur un comma four'],
        ['comma four 구매 시 $50 할인', 'comma four 구매 시 $200 할인'],
        ['購買 comma four 立省 $50', '購買 comma four 立省 $200'],
    ]);

    for (const [locale, spec] of Object.entries(PROMO_LOCALE_DATA)) {
        const localePath = path.join(tmpRoot, 'locales', `${locale}.json`);
        const parsed = JSON.parse(fs.readFileSync(localePath, 'utf8')) as Record<string, string>;
        const next: Record<string, string> = {};
        let placedShort = false;
        let placedLong = false;

        for (const [key, value] of Object.entries(parsed)) {
            if (key === 'donate.comma') {
                next[key] = spec.donateComma;
            } else if (key === 'content.e9110df1e9d5' || key === 'content.d39c3221b27d') {
                if (!placedShort) {
                    next['content.d39c3221b27d'] = spec.shortText;
                    placedShort = true;
                }
            } else if (key === 'content.a22c5bee99de' || key === 'content.77492ecdbe89') {
                if (!placedLong) {
                    next['content.77492ecdbe89'] = spec.longText;
                    placedLong = true;
                }
            } else {
                next[key] = value;
            }
        }

        if (!placedShort) next['content.d39c3221b27d'] = spec.shortText;
        if (!placedLong) next['content.77492ecdbe89'] = spec.longText;

        fs.writeFileSync(localePath, JSON.stringify(next, null, 2) + '\n', 'utf8');
    }
}

function copyIntoTempRepo() {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'promo-revert-test-'));
    for (const dir of ['app', 'components', 'locales', 'data', 'scripts']) {
        fs.cpSync(path.join(ROOT, dir), path.join(tmp, dir), {
            recursive: true,
            filter: src => !src.includes('discord_feedback'),
        });
    }
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
    // Always seed the pre-revert $200 Black Friday copy into the isolated fixture
    // so this test passes both before and after revert_black_friday_promo.mjs runs.
    seedBlackFridayPromoFixture(tmp);
    return tmp;
}

test('revertBlackFridayPromo stays inactive through December 2 PST and reverts cleanly on December 3 PST', () => {
    const tmp = copyIntoTempRepo();
    try {
        // 1 second before December 3 PST (2026-12-02 23:59:59-08:00)
        const before = revertBlackFridayPromo({
            root: tmp,
            now: new Date('2026-12-02T23:59:59-08:00'),
        });
        assert.equal(before.active, false);
        assert.equal(before.changed, false);
        assert.equal(before.modifiedFiles.length, 0);
        assert.match(
            fs.readFileSync(path.join(tmp, 'components', 'GlobalControls.tsx'), 'utf8'),
            /Save \$200 on comma four/
        );

        // Exactly December 3 00:00:00 PST (2026-12-03T08:00:00.000Z)
        const atCutoff = revertBlackFridayPromo({
            root: tmp,
            now: new Date(REVERT_AT_ISO),
        });
        assert.equal(atCutoff.active, true);
        assert.equal(atCutoff.changed, true);
        assert.equal(atCutoff.modifiedFiles.length, 9);

        const globalControls = fs.readFileSync(path.join(tmp, 'components', 'GlobalControls.tsx'), 'utf8');
        assert.match(globalControls, /Save \$50 comma 4/);
        assert.match(globalControls, /Save \$50 on comma four/);
        assert.doesNotMatch(globalControls, /\$200/);

        const donateModal = fs.readFileSync(path.join(tmp, 'components', 'SessionDonateModal.tsx'), 'utf8');
        assert.match(donateModal, /Save \$50 on a comma four/);
        assert.doesNotMatch(donateModal, /\$200/);

        const enLocale = JSON.parse(fs.readFileSync(path.join(tmp, 'locales', 'en.json'), 'utf8'));
        assert.equal(enLocale['donate.comma'], 'Save $50 on a comma four');
        assert.equal(enLocale['content.e9110df1e9d5'], 'Save $50 comma 4');
        assert.equal(enLocale['content.a22c5bee99de'], 'Save $50 on comma four');
        assert.equal(enLocale['content.d39c3221b27d'], undefined);
        assert.equal(enLocale['content.77492ecdbe89'], undefined);

        const frLocale = JSON.parse(fs.readFileSync(path.join(tmp, 'locales', 'fr.json'), 'utf8'));
        assert.equal(frLocale['donate.comma'], 'Économisez 50 $ sur un comma four');
        assert.equal(frLocale['content.e9110df1e9d5'], 'Économisez 50 $ comma 4');
        assert.equal(frLocale['content.a22c5bee99de'], 'Économisez 50\u00a0$ sur le comma four');

        const updateLocales = fs.readFileSync(path.join(tmp, 'scripts', 'update_locales.mjs'), 'utf8');
        assert.doesNotMatch(updateLocales, /200/);

        // Full i18n parity check must pass on the reverted temp repo
        const checkOut = execFileSync(process.execPath, [path.join(tmp, 'scripts', 'check-i18n.mjs')], {
            cwd: tmp,
            encoding: 'utf8',
        });
        assert.match(checkOut, /UI placeholders, translation calls, data structures, and canonical values match in every locale/);

        // Idempotent when run again after revert
        const secondRun = revertBlackFridayPromo({
            root: tmp,
            now: new Date('2026-12-03T12:00:00Z'),
        });
        assert.equal(secondRun.active, true);
        assert.equal(secondRun.changed, false);
        assert.equal(secondRun.modifiedFiles.length, 0);
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test('scheduled revert workflow is configured for December 3 PST and Cloud Run deployment', () => {
    const workflowPath = path.join(ROOT, '.github', 'workflows', 'revert-black-friday-promo.yml');
    assert.ok(fs.existsSync(workflowPath));
    const yaml = fs.readFileSync(workflowPath, 'utf8');
    assert.match(yaml, /cron:\s*'5 8 3 12 \*'/);
    assert.match(yaml, /node scripts\/revert_black_friday_promo\.mjs/);
    assert.match(yaml, /python3 scripts\/deploy\.py/);
});
