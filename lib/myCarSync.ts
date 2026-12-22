import supportedCarsCatalogue from '../data/supported-cars.json';

export const COMMA_DEVICES = ['comma 3', 'comma 3X', 'comma 4'] as const;
export type CommaDevice = (typeof COMMA_DEVICES)[number];

export interface SupportedCarRecord {
  id: string;
  make: string;
  model: string;
  startYear: number;
  endYear: number;
  requiredPackage: string;
}

export interface MyCarSelection {
  year: number;
  vehicleId: string;
  device?: CommaDevice;
  /** Present when the user chose a community/custom vehicle outside supported-cars.json */
  make?: string;
  model?: string;
}

export interface ResolvedMyCar {
  year: number;
  vehicleId: string;
  device?: CommaDevice;
  vehicle: SupportedCarRecord;
  isCustom?: boolean;
}

export interface WizardVehicleInput {
  make: string;
  model: string;
  year: number;
  device?: string;
}

export interface CommunityCarSummary {
  make: string;
  model: string;
}

const SUPPORTED_VEHICLES = supportedCarsCatalogue.vehicles as SupportedCarRecord[];

export function normalizeVehicleToken(value: string): string {
  return value
    .replace(/\([^)]*\)/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeCommaDevice(device?: string | null): CommaDevice | undefined {
  if (!device) return undefined;
  return COMMA_DEVICES.includes(device as CommaDevice) ? (device as CommaDevice) : undefined;
}

/**
 * Resolve a stored MyCarSelection into a full ResolvedMyCar, supporting both
 * official supported-cars.json entries and custom/community vehicles selected
 * in the Config Wizard.
 */
export function resolveStoredMyCar(selection: MyCarSelection | null | undefined): ResolvedMyCar | null {
  if (!selection || !Number.isInteger(selection.year)) return null;
  const device = normalizeCommaDevice(selection.device);

  const official = SUPPORTED_VEHICLES.find((car) => car.id === selection.vehicleId);
  if (official && selection.year >= official.startYear && selection.year <= official.endYear) {
    return {
      year: selection.year,
      vehicleId: official.id,
      device,
      vehicle: official,
      isCustom: false,
    };
  }

  if (selection.make && selection.model && selection.year >= 2010 && selection.year <= 2030) {
    const cleanMake = selection.make.trim();
    const cleanModel = selection.model.trim();
    if (!cleanMake || !cleanModel) return null;
    const id = selection.vehicleId || `custom:${cleanMake}|${cleanModel}`;
    return {
      year: selection.year,
      vehicleId: id,
      device,
      vehicle: {
        id,
        make: cleanMake,
        model: cleanModel,
        startYear: selection.year,
        endYear: selection.year,
        requiredPackage: official?.requiredPackage ?? 'Community / Wizard vehicle',
      },
      isCustom: true,
    };
  }

  return null;
}

/**
 * Convert a Config Wizard vehicle selection into a site-wide MyCarSelection.
 * Matches an official supported-cars.json entry when possible (with year in range);
 * otherwise produces a clean custom selection so the user's car still tracks
 * across the entire wiki.
 */
export function buildMyCarFromWizard(input: WizardVehicleInput): MyCarSelection | null {
  const make = input.make.trim();
  const model = input.model.trim();
  const year = Math.round(Number(input.year));
  if (!make || !model || make.toLowerCase() === 'other' || !Number.isFinite(year) || year < 2010 || year > 2030) {
    return null;
  }

  const device = normalizeCommaDevice(input.device);
  const targetMake = make.toLowerCase();
  const targetModelNorm = normalizeVehicleToken(model);

  const sameMake = SUPPORTED_VEHICLES.filter((car) => car.make.toLowerCase() === targetMake);

  // 1. Exact normalized model match with year in range
  const exactInRange = sameMake.find(
    (car) =>
      normalizeVehicleToken(car.model) === targetModelNorm &&
      year >= car.startYear &&
      year <= car.endYear
  );
  if (exactInRange) {
    return { year, vehicleId: exactInRange.id, device };
  }

  // 2. Substring/prefix normalized model match with year in range
  const fuzzyInRange = sameMake.find((car) => {
    const carNorm = normalizeVehicleToken(car.model);
    return (
      year >= car.startYear &&
      year <= car.endYear &&
      Boolean(targetModelNorm) &&
      (carNorm.includes(targetModelNorm) || targetModelNorm.includes(carNorm))
    );
  });
  if (fuzzyInRange) {
    return { year, vehicleId: fuzzyInRange.id, device };
  }

  // 3. Fallback custom selection so community/newer-year vehicles still sync site-wide
  return {
    year,
    vehicleId: `custom:${make}|${model}`,
    make,
    model,
    device,
  };
}

/**
 * Transpose a site-wide ResolvedMyCar into Config Wizard fields, preferring
 * the matching community cars.json make/model label when available so
 * community presets auto-load cleanly.
 */
export function resolveWizardCarFromMyCar(
  myCar: ResolvedMyCar,
  communityVehicles: CommunityCarSummary[]
): { make: string; model: string; year: number; device?: CommaDevice } {
  const targetMake = myCar.vehicle.make.toLowerCase();
  const targetModelNorm = normalizeVehicleToken(myCar.vehicle.model);

  const sameMake = communityVehicles.filter((v) => v.make.toLowerCase() === targetMake);

  const exactMatch = sameMake.find(
    (v) => normalizeVehicleToken(v.model) === targetModelNorm
  );
  if (exactMatch) {
    return {
      make: exactMatch.make,
      model: exactMatch.model,
      year: myCar.year,
      device: myCar.device,
    };
  }

  const fuzzyMatch = sameMake.find((v) => {
    const vNorm = normalizeVehicleToken(v.model);
    return Boolean(targetModelNorm) && (vNorm.includes(targetModelNorm) || targetModelNorm.includes(vNorm));
  });
  if (fuzzyMatch) {
    return {
      make: fuzzyMatch.make,
      model: fuzzyMatch.model,
      year: myCar.year,
      device: myCar.device,
    };
  }

  return {
    make: sameMake[0]?.make ?? myCar.vehicle.make,
    model: myCar.vehicle.model,
    year: myCar.year,
    device: myCar.device,
  };
}

export type ClassicWizardCarGroup =
  | 'hyundai_kia'
  | 'toyota_lexus'
  | 'honda_acura'
  | 'subaru'
  | 'ford'
  | 'vw'
  | 'gm'
  | 'other';

export function mapMakeToClassicWizardGroup(make?: string | null): ClassicWizardCarGroup {
  const m = (make ?? '').trim().toLowerCase();
  if (['hyundai', 'kia', 'genesis'].includes(m)) return 'hyundai_kia';
  if (['toyota', 'lexus'].includes(m)) return 'toyota_lexus';
  if (['honda', 'acura'].includes(m)) return 'honda_acura';
  if (m === 'subaru') return 'subaru';
  if (['ford', 'lincoln'].includes(m)) return 'ford';
  if (['volkswagen', 'audi', 'škoda', 'skoda', 'cupra', 'seat'].includes(m)) return 'vw';
  if (['chevrolet', 'gmc', 'cadillac', 'buick'].includes(m)) return 'gm';
  return 'other';
}
