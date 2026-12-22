'use client';

import { useMemo, useSyncExternalStore } from 'react';
import catalogue from '../data/supported-cars.json';
import { trackCarSet, trackCarCleared } from './analytics';
import {
    COMMA_DEVICES,
    type CommaDevice,
    type MyCarSelection,
    resolveStoredMyCar,
} from './myCarSync';

export const supportedCars = catalogue;
export { COMMA_DEVICES };
export type { CommaDevice };
export type MyCar = MyCarSelection;
export const MY_CAR_STORAGE_KEY = 'sunnylink-my-car-v1';
const CHANGE_EVENT = 'sunnylink-my-car-changed';
let memorySelection: string | null = null;

function subscribe(callback: () => void) {
    const onStorage = (event: StorageEvent) => {
        if (event.key === MY_CAR_STORAGE_KEY || event.key === null) callback();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(CHANGE_EVENT, callback);
    return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener(CHANGE_EVENT, callback);
    };
}

function getSnapshot() {
    try { return window.localStorage.getItem(MY_CAR_STORAGE_KEY); }
    catch { return memorySelection; }
}

export function saveMyCar(selection: MyCar | null) {
    let previousCar: { year?: number; make?: string; model?: string } | undefined;
    const previousRaw = getSnapshot();
    if (previousRaw) {
        try {
            const parsed = JSON.parse(previousRaw) as MyCar;
            const prevVehicle = catalogue.vehicles.find(c => c.id === parsed?.vehicleId);
            if (prevVehicle) {
                previousCar = { year: parsed.year, make: prevVehicle.make, model: prevVehicle.model };
            }
        } catch { /* ignore parse error */ }
    }

    memorySelection = selection ? JSON.stringify(selection) : null;
    try {
        if (memorySelection) window.localStorage.setItem(MY_CAR_STORAGE_KEY, memorySelection);
        else window.localStorage.removeItem(MY_CAR_STORAGE_KEY);
    } catch { /* Keep the selection in memory when storage is unavailable. */ }
    window.dispatchEvent(new Event(CHANGE_EVENT));

    if (selection) {
        const resolved = resolveStoredMyCar(selection);
        trackCarSet({
            year: selection.year,
            make: resolved?.vehicle.make ?? selection.make ?? 'Unknown',
            model: resolved?.vehicle.model ?? selection.model ?? 'Unknown',
            vehicleId: selection.vehicleId,
            device: selection.device,
            package: resolved?.vehicle.requiredPackage,
        });
    } else {
        trackCarCleared(previousCar);
    }
}

export function useMyCar() {
    const raw = useSyncExternalStore(subscribe, getSnapshot, () => null);
    return useMemo(() => {
        if (!raw) return null;
        try {
            const selection = JSON.parse(raw) as MyCar;
            return resolveStoredMyCar(selection);
        } catch { return null; }
    }, [raw]);
}
