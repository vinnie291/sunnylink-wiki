#!/usr/bin/env node
/**
 * Safety-Sensitive Documentation Review Gate
 *
 * Prevents automated sync pipelines from publishing unreviewed changes to
 * safety-sensitive settings, features, vehicle compatibility docs, or their
 * translations directly to main / production.
 *
 * Routine non-safety syncs (driving model catalogs, Discourse polls, Clarity
 * insights, and non-safety model translations) remain unblocked.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');

const SAFETY_SENSITIVE_PATTERNS = [
  /^data\/toggles(?:\.[a-z]{2})?\.json$/,
  /^data\/features(?:\.[a-z]{2})?\.json$/,
  /^data\/cars(?:\.[a-z]{2})?\.json$/,
  /^app\/page\.tsx$/,
  /^app\/features\/page\.tsx$/,
  /^app\/cars\/page\.tsx$/,
  /^app\/models\/page\.tsx$/,
  /^app\/settings\/\[key\]\/page\.tsx$/,
  /^lib\/settingsCatalog\.ts$/,
  /^lib\/reviewStatus\.ts$/,
  /^lib\/vehicleSettings\.ts$/,
  /^lib\/wizardExport\.ts$/,
  /^components\/ToggleCard\.tsx$/,
  /^components\/CameraOffsetBanner\.tsx$/,
  /^components\/ConfigWizard\.tsx$/,
  /^components\/FeatureGuide\.tsx$/,
];

const SAFETY_LOCALE_KEY_PREFIXES = [
  'settings.',
  'wizard.',
  'features.',
  'cars.',
];

const SAFETY_TEXT_REGEX =
  /\b(camera offset|adjustcameraoffset|dynamic experimental|mads|nnlc|neural network lateral|enforce torque|longitudinal|experimental mode|speed limit assist|brake|braking|steering|calibration|lane hugging|lane-hugging|safety|critical|warning|phantom braking)\b/i;

const SAFETY_UPPERCASE_ACRONYM_REGEX = /\bDEC\b/;

export function normalizeRepoPath(filePath) {
  return String(filePath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
}

export function isSafetySensitivePath(filePath) {
  const normalized = normalizeRepoPath(filePath);
  return SAFETY_SENSITIVE_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function isLocaleFile(filePath) {
  return /^locales\/[a-z]{2}\.json$/.test(normalizeRepoPath(filePath));
}

/**
 * Determine whether a list of changed keys/lines inside a locale file touches
 * safety-sensitive documentation or safety-related UI copy.
 */
export function isSafetySensitiveLocaleChange(changedEntries = []) {
  for (const entry of changedEntries) {
    const key = typeof entry === 'string' ? entry : String(entry?.key ?? '');
    const value = typeof entry === 'string' ? entry : String(entry?.value ?? '');
    if (SAFETY_LOCALE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      return true;
    }
    if (
      SAFETY_TEXT_REGEX.test(key) ||
      SAFETY_TEXT_REGEX.test(value) ||
      SAFETY_UPPERCASE_ACRONYM_REGEX.test(value)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluate whether the given modified files require human review before
 * committing to main or deploying to production.
 *
 * @param {string[]} modifiedFiles
 * @param {{ localeChanges?: Record<string, Array<{ key?: string; value?: string } | string>> }} [options]
 */
export function evaluateSafetyReviewGate(modifiedFiles, options = {}) {
  const normalizedFiles = [...new Set(modifiedFiles.map(normalizeRepoPath).filter(Boolean))];
  const blockedFiles = [];
  const reasons = [];

  const directSafetyFiles = normalizedFiles.filter(isSafetySensitivePath);
  for (const file of directSafetyFiles) {
    blockedFiles.push(file);
    reasons.push(`${file}: safety-sensitive documentation or configuration source`);
  }

  const localeFiles = normalizedFiles.filter(isLocaleFile);
  for (const localeFile of localeFiles) {
    if (directSafetyFiles.length > 0) {
      blockedFiles.push(localeFile);
      reasons.push(`${localeFile}: translated alongside safety-sensitive source changes`);
      continue;
    }
    const entries = options.localeChanges?.[localeFile];
    // If locale diff inspection was not provided, fail closed for safety.
    if (!entries) {
      blockedFiles.push(localeFile);
      reasons.push(`${localeFile}: uninspected locale diff requires human review`);
      continue;
    }
    if (isSafetySensitiveLocaleChange(entries)) {
      blockedFiles.push(localeFile);
      reasons.push(`${localeFile}: modifies safety-sensitive translated strings`);
    }
  }

  return {
    requiresHumanReview: blockedFiles.length > 0,
    blockedFiles: [...new Set(blockedFiles)],
    routineFiles: normalizedFiles.filter((f) => !blockedFiles.includes(f)),
    reasons,
  };
}

function getGitModifiedFiles() {
  const out = execFileSync(
    'git',
    ['status', '--porcelain', 'data/', 'locales/', 'app/', 'components/', 'lib/', 'scripts/update_locales.mjs'],
    { cwd: ROOT, encoding: 'utf8' }
  );
  return out
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/^[A-Z?]+\s+/, ''));
}

function extractLocaleDiffEntries(localeFile) {
  try {
    const diff = execFileSync('git', ['diff', '-U0', '--', localeFile], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    const entries = [];
    for (const line of diff.split('\n')) {
      if (!line.startsWith('+') && !line.startsWith('-')) continue;
      if (line.startsWith('+++') || line.startsWith('---')) continue;
      const match = line.match(/^[+-]\s*"([^"]+)"\s*:\s*"(.*)"\s*,?$/);
      if (match) {
        entries.push({ key: match[1], value: match[2] });
      }
    }
    return entries;
  } catch {
    return null;
  }
}

function main() {
  const args = process.argv.slice(2);
  const filesArgIdx = args.indexOf('--files');
  const writeGithubOutput = args.includes('--github-output');

  const modifiedFiles =
    filesArgIdx !== -1 && args[filesArgIdx + 1]
      ? args[filesArgIdx + 1].split(',').map((s) => s.trim()).filter(Boolean)
      : getGitModifiedFiles();

  const localeChanges = {};
  for (const file of modifiedFiles.map(normalizeRepoPath).filter(isLocaleFile)) {
    const entries = extractLocaleDiffEntries(file);
    if (entries) localeChanges[file] = entries;
  }

  const result = evaluateSafetyReviewGate(modifiedFiles, { localeChanges });

  console.log('=== Safety-Sensitive Documentation Review Gate ===');
  console.log(`Requires human review: ${result.requiresHumanReview}`);
  if (result.blockedFiles.length > 0) {
    console.log('Blocked files:');
    for (const r of result.reasons) console.log(`  - ${r}`);
  } else {
    console.log('Routine sync only — safe for automated publish.');
  }

  if (writeGithubOutput && process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `requires_human_review=${result.requiresHumanReview ? 'true' : 'false'}\n` +
        `blocked_files=${result.blockedFiles.join(',')}\n`
    );
  }

  if (args.includes('--fail-on-review-needed') && result.requiresHumanReview) {
    process.exit(2);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
