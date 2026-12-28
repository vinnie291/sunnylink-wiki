import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import carsData from '../data/cars.json';
import { allFlatSettings } from '../lib/settingsCatalog';
import { getCarCutoutImage } from '../lib/carImages';
import {
  buildMyCarFromWizard,
  resolveStoredMyCar,
  resolveWizardCarFromMyCar,
  mapMakeToClassicWizardGroup,
} from '../lib/myCarSync';
import { isSettingApplicableToMake } from '../lib/vehicleSettings';

describe('Bidirectional My Car <-> Config Wizard sync', () => {
  it('transposes a saved My Car into Config Wizard make/model/year/device', () => {
    const saved = buildMyCarFromWizard({
      make: 'Hyundai',
      model: 'Ioniq 5',
      year: 2023,
      device: 'comma 3X',
    });
    assert.ok(saved, 'Expected valid MyCar selection');
    const resolved = resolveStoredMyCar(saved);
    assert.ok(resolved, 'Expected stored selection to resolve');
    assert.equal(resolved.vehicle.make, 'Hyundai');
    assert.equal(resolved.year, 2023);
    assert.equal(resolved.device, 'comma 3X');

    const wizardCar = resolveWizardCarFromMyCar(
      resolved,
      (carsData as { vehicles: Array<{ make: string; model: string }> }).vehicles
    );
    assert.equal(wizardCar.make, 'Hyundai');
    assert.match(wizardCar.model, /Ioniq 5/i);
    assert.equal(wizardCar.year, 2023);
    assert.equal(wizardCar.device, 'comma 3X');
  });

  it('persists community/custom wizard cars not in supported-cars.json so the whole site stays scoped', () => {
    const saved = buildMyCarFromWizard({
      make: 'Toyota',
      model: 'Tundra',
      year: 2025,
      device: 'comma 4',
    });
    assert.ok(saved);
    const resolved = resolveStoredMyCar(saved);
    assert.ok(resolved, 'Custom wizard vehicle must still resolve via useMyCar');
    assert.equal(resolved.vehicle.make, 'Toyota');
    assert.equal(resolved.vehicle.model, 'Tundra');
    assert.equal(resolved.year, 2025);
    assert.equal(resolved.device, 'comma 4');
  });

  it('maps makes to classic SetupWizard groups and filters out other brands settings', () => {
    assert.equal(mapMakeToClassicWizardGroup('Kia'), 'hyundai_kia');
    assert.equal(mapMakeToClassicWizardGroup('Lexus'), 'toyota_lexus');
    assert.equal(mapMakeToClassicWizardGroup('Acura'), 'honda_acura');
    assert.equal(mapMakeToClassicWizardGroup('Subaru'), 'subaru');

    assert.equal(isSettingApplicableToMake('ToyotaTSS2Smooth', 'Toyota'), true);
    assert.equal(isSettingApplicableToMake('ToyotaTSS2Smooth', 'Hyundai'), false);
    assert.equal(isSettingApplicableToMake('HyundaiLongitudinalTuning', 'Toyota'), false);
  });

  it('verifies all settings in toggles.json have upstream branch, sourceUrl, and verification date', () => {
    assert.ok(allFlatSettings.length >= 147, `Expected at least 147 settings, got ${allFlatSettings.length}`);
    for (const s of allFlatSettings) {
      assert.ok(s.branchStatus && s.branchStatus.length > 0, `Missing branchStatus on ${s.key}`);
      assert.match(
        s.sourceUrl ?? '',
        /^https:\/\/(github\.com\/sunnypilot\/sunnypilot|community\.sunnypilot\.ai)\//,
        `Invalid sourceUrl on ${s.key}: ${s.sourceUrl}`
      );
      assert.ok(s.sourceLabel && s.sourceLabel.length > 0, `Missing sourceLabel on ${s.key}`);
      assert.match(s.lastHumanVerified ?? '', /^\d{4}-\d{2}-\d{2}$/, `Missing lastHumanVerified on ${s.key}`);
    }
  });

  it('resolves every vehicle in data/cars.json to an existing white cutout PNG in public/cars/', () => {
    const vehicles = (carsData as { vehicles: Array<{ make: string; model: string }> }).vehicles;
    assert.ok(vehicles.length >= 200, `Expected expanded car database, got ${vehicles.length}`);
    const missing: string[] = [];
    for (const v of vehicles) {
      const imgPath = getCarCutoutImage(v.make, v.model);
      const diskPath = path.join(process.cwd(), 'public', imgPath.replace(/^\//, ''));
      if (!fs.existsSync(diskPath)) {
        missing.push(`${v.make} ${v.model} -> ${imgPath}`);
      }
    }
    assert.deepEqual(missing, [], `Missing car cutout PNGs:\n${missing.join('\n')}`);
  });
});
