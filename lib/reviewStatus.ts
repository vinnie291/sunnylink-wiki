import modelsData from '@/data/models.json';
import { allFlatSettings } from '@/lib/settingsCatalog';

export interface ReviewedChange {
  date: string;
  scope: string;
  summary: string;
  href?: string;
}

export const LAST_AUTOMATED_SYNC = modelsData.lastUpdated ?? 'December 21, 2026';

export const LAST_HUMAN_VERIFICATION =
  allFlatSettings
    .map((s) => s.lastHumanVerified)
    .filter((d): d is string => Boolean(d))
    .sort()
    .at(-1) ?? '2026-12-21';

export const RECENT_REVIEWED_CHANGES: ReviewedChange[] = [
  {
    date: '2026-12-27',
    scope: 'sunnypilot v2026.003.000 (openpilot 1.0) Parity',
    summary:
      'Synced toggles, features, models, and all 6 locales with v2026.003.000: documented Autospeed (replacing Experimental Mode & DEC), Chronos / Chronos 1.1 release support, Blendful (Alpha), TSS2 Smooth Longitudinal, Screen Saver, Lateral Jerk Torque Controller, Road Edge Lane Change, Tesla MADS Screen Activation, Toyota Enhanced BSM, Post-Blinker Delay, and Nissan/VW ICBM.',
    href: '/features',
  },
  {
    date: '2026-12-21',
    scope: 'Dynamic Experimental Control (DEC)',
    summary:
      'Verified upstream PR #2056 removal across master, dev, and staging; confirmed DEC remains present in tagged v2026.002.004 and reconciled card, FAQ, and structured data.',
    href: '/settings/DynamicExperimentalControl',
  },
  {
    date: '2026-12-21',
    scope: 'Adjust Camera Offset',
    summary:
      'Aligned wording with upstream models.yaml (-0.35 m to +0.35 m, step 0.01 m) and removed conflicting directional sign examples pending on-car human review.',
    href: '/settings/AdjustCameraOffset',
  },
  {
    date: '2026-12-20',
    scope: 'Security & Setup Wizard',
    summary:
      'Hardened voting/recommendation APIs, aligned Setup Wizard toggle keys with toggles.json, and updated export metadata to v2026.002.004.',
    href: '/wizard',
  },
  {
    date: '2026-12-16',
    scope: 'Driving Models',
    summary:
      'Recorded Scarab and Springbok release names across all 6 localized model catalogs.',
    href: '/models',
  },
];
