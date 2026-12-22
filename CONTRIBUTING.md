# Contributing to Sunnylink Wiki

Thanks for helping keep **Sunnylink Wiki** accurate, branch-aware, and safe for Sunnypilot drivers!

## Quick Contribution Entry Points

| What you want to do | Where to start |
| :--- | :--- |
| **Flag an inaccurate or outdated setting** | Click the flag icon on any setting card (or open a [GitHub Issue](https://github.com/vinnie291/sunnylink-wiki/issues/new)) with your sunnypilot branch/tag and upstream PR or file link. |
| **Update setting docs or provenance** | Edit `data/toggles.json` (include `branchStatus`, `sourceUrl`, `sourceLabel`, and `lastHumanVerified` when verified against upstream). |
| **Update driving model notes or scores** | Edit `data/models.json` or run `npm run scan:models`. |
| **Update vehicle compatibility** | Edit `data/cars.json` or `lib/vehicleSettings.ts`. |
| **Improve UI, search, or simulator** | Edit `app/`, `components/`, or `lib/`. |

## Safety-Sensitive Documentation Policy

Changes to safety-sensitive documentation (`data/toggles*.json`, `data/features*.json`, `data/cars*.json`, safety UI/pages, and safety-related locale strings) **require human review** before publishing to production:

- Automated syncs in `.github/workflows/autonomous-master.yml` run `scripts/check_safety_review_gate.mjs`.
- Routine model/poll/telemetry updates continue to auto-publish, while any safety-sensitive diff is automatically routed to a Pull Request for human verification.
- Never infer how a safety-sensitive setting behaves without checking authoritative upstream `sunnypilot/sunnypilot` source code or release notes.

## Local Verification Before Opening a PR

```bash
npm ci --ignore-scripts
npm test
npm run i18n:check
npm run build
```

If you added or changed English strings in `data/*.json`, `app/`, or `components/`, synchronize all 6 locales (`en`, `ko`, `zh`, `fr`, `de`, `es`) before running `npm run i18n:check`:

```bash
node scripts/i18n/auto-translate-missing.mjs
```
