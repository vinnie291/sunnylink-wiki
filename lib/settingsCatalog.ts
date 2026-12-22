import togglesData from '@/data/toggles.json';

export interface CatalogSetting {
  key: string;
  label: string;
  type: string;
  default?: boolean | string | number;
  min?: number;
  max?: number;
  unit?: string;
  options?: string[];
  helpText?: string;
  description: string;
  recommended?: boolean | string;
  warning?: string;
  useCase?: string;
  tradeoffs?: string[];
  deepDive?: string;
  userNote?: string;
  safetyLevel?: 'safe' | 'critical';
  deviceAvailability?: string;
  branchStatus?: string;
  sourceUrl?: string;
  sourceLabel?: string;
  lastHumanVerified?: string;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
}

export interface SettingFaqItem {
  q: string;
  a: string;
  key?: string;
  relatedKeys?: string[];
}

export const SITE_URL = 'https://sunnylink.wiki';
export const TOGGLES_LAST_UPDATED = togglesData.lastUpdated ?? '2026-11-12';

export const FEATURED_SETTING_KEYS = [
  'AdjustCameraOffset',
  'DrivingModel',
  'MadsEnabled',
  'NeuralNetworkLateralControl',
  'DynamicExperimentalControl',
  'ExperimentalMode',
  'VisionBasedTurnSpeedControl',
  'SpeedLimitAssistMode',
  'ResetCalibration',
  'EnableSunnylink',
] as const;

export const allFlatSettings: CatalogSetting[] = togglesData.categories.flatMap((cat) =>
  cat.settings.map((s) => ({
    ...(s as Omit<CatalogSetting, 'categoryId' | 'categoryName' | 'categoryIcon'>),
    categoryId: cat.id,
    categoryName: cat.name,
    categoryIcon: cat.icon,
  }))
);

export const TOTAL_SETTINGS = allFlatSettings.length;

const settingByKey = new Map<string, CatalogSetting>(
  allFlatSettings.map((s) => [s.key, s])
);

export function getSettingByKey(key: string): CatalogSetting | undefined {
  return settingByKey.get(key);
}

export function isLegacySetting(setting: Pick<CatalogSetting, 'description' | 'branchStatus'>): boolean {
  const haystack = `${setting.branchStatus ?? ''} ${setting.description ?? ''}`;
  return /\b(legacy|removed|deprecated|sunset)\b/i.test(haystack);
}

export const featuredSettings: CatalogSetting[] = FEATURED_SETTING_KEYS.map((key) =>
  settingByKey.get(key)
).filter((s): s is CatalogSetting => Boolean(s));

/**
 * Derive homepage FAQ answers directly from canonical data/toggles.json records
 * so cards, visible FAQ, and JSON-LD structured data never drift apart.
 */
export function buildSettingsFaq(): SettingFaqItem[] {
  const cameraOffset = getSettingByKey('AdjustCameraOffset');
  const mads = getSettingByKey('MadsEnabled');
  const nnlc = getSettingByKey('NeuralNetworkLateralControl');
  const enforceTorque = getSettingByKey('EnforceTorqueControl');
  const dec = getSettingByKey('DynamicExperimentalControl');
  const sccv = getSettingByKey('VisionBasedTurnSpeedControl');
  const sla = getSettingByKey('SpeedLimitAssistMode');

  const items: SettingFaqItem[] = [];

  if (cameraOffset) {
    items.push({
      q: 'What does Adjust Camera Offset do?',
      a: `${cameraOffset.label} (${cameraOffset.key}) has a range of ${cameraOffset.min ?? -0.35} m to +${cameraOffset.max ?? 0.35} m (default ${typeof cameraOffset.default === 'number' ? cameraOffset.default.toFixed(2) : '0.00'} m). Upstream UI description: "${cameraOffset.description}" ${cameraOffset.userNote ?? ''}`.trim(),
      key: cameraOffset.key,
    });
    items.push({
      q: 'Where is Adjust Camera Offset on comma four vs comma 3X?',
      a: 'On comma 3 and comma 3X, Adjust Camera Offset is available on-device under Model Settings and remotely via Sunnylink. On comma four, on-screen configuration is streamlined, so drivers configure Adjust Camera Offset and other config-hidden settings through the Sunnylink dashboard.',
      key: cameraOffset.key,
    });
  }

  if (mads) {
    items.push({
      q: 'What is MADS (Modular Automated Driving System) in Sunnypilot?',
      a: `${mads.description} ${mads.useCase ?? ''}`.trim(),
      key: mads.key,
    });
  }

  if (nnlc) {
    items.push({
      q: 'What is the difference between NNLC (Neural Network Lateral Control) and Enforce Torque Control?',
      a: `${nnlc.description}${enforceTorque ? ` By contrast, ${enforceTorque.label}: ${enforceTorque.description}` : ''} NNLC and Enforce Torque Control are mutually exclusive and cannot both be enabled at the same time.`,
      key: nnlc.key,
      relatedKeys: enforceTorque ? [nnlc.key, enforceTorque.key] : [nnlc.key],
    });
  }

  if (dec) {
    items.push({
      q: 'Is Dynamic Experimental Control (DEC) still available?',
      a: `${dec.description} ${dec.userNote ?? ''}`.trim(),
      key: dec.key,
    });
  }

  if (sccv && sla) {
    items.push({
      q: 'How do Smart Cruise Control - Vision (SCC-V) and Speed Limit Assist work?',
      a: `${sccv.description} ${sla.label}: ${sla.description}`,
      key: sccv.key,
      relatedKeys: [sccv.key, sla.key],
    });
  }

  return items;
}
