/**
 * Vehicle image cutout resolver.
 * Maps every make and model to its studio white 3/4-angle transparent PNG cutout
 * in public/cars/, including regional rebadges and clean body-style fallbacks.
 */

// Exact overrides, regional rebadges, and trim-variant aliases -> verified PNG filename stem in public/cars/
const MODEL_SLUG_MAP: Record<string, string> = {
    'hyundai-ioniq-5': 'hyundai-ioniq-5',
    'hyundai-ioniq-5-n': 'hyundai-ioniq-5',
    'hyundai-tucson': 'hyundai-tucson',
    'hyundai-tucson-diesel': 'hyundai-tucson',
    'hyundai-elantra': 'hyundai-elantra',
    'hyundai-i30': 'hyundai-elantra',
    'hyundai-sonata': 'hyundai-sonata',
    'hyundai-azera': 'hyundai-sonata',
    'hyundai-azera-hybrid': 'hyundai-sonata',
    'hyundai-genesis': 'genesis-g80',
    'hyundai-palisade': 'hyundai-palisade',
    'hyundai-kona-ev': 'hyundai-kona-ev',
    'hyundai-custin': 'hyundai-custin',
    'hyundai-staria': 'toyota-sienna',

    'toyota-rav4': 'toyota-rav4',
    'toyota-corolla': 'toyota-corolla',
    'toyota-sienna': 'toyota-sienna',
    'toyota-alphard': 'toyota-sienna',
    'toyota-alphard-hybrid': 'toyota-sienna',
    'toyota-tundra': 'toyota-tundra',

    'honda-civic': 'honda-civic',
    'honda-civic-hatchback-hybrid': 'honda-civic',
    'honda-city': 'honda-civic',
    'honda-accord': 'honda-accord',
    'honda-inspire': 'honda-accord',
    'honda-ridgeline': 'honda-ridgeline',
    'honda-odyssey': 'honda-odyssey',
    'honda-freed': 'honda-odyssey',
    'honda-pilot': 'honda-pilot',
    'honda-e': 'default-ev',
    'honda-n-box': 'default-hatch',

    'kia-niro': 'kia-niro',
    'kia-niro-plus-ev': 'kia-niro',
    'kia-ev6': 'kia-ev6',
    'kia-sportage-phev': 'kia-sportage-phev',
    'kia-telluride': 'kia-telluride',
    'kia-k5': 'kia-k5',
    'kia-k7': 'kia-k5',
    'kia-k8-hybrid': 'kia-k5',
    'kia-ceed': 'kia-forte',
    'kia-ceed-plug-in-hybrid': 'kia-forte',

    'ford-f-150': 'ford-f-150',
    'ford-f-150-lightning': 'ford-f-150-lightning',
    'ford-escape': 'ford-escape',
    'ford-kuga': 'ford-escape',
    'ford-kuga-hybrid': 'ford-escape',
    'ford-kuga-plug-in-hybrid': 'ford-escape',

    'chevrolet-bolt-ev-euv': 'chevrolet-bolt-ev-euv',
    'chrysler-pacifica': 'chrysler-pacifica',
    'lincoln-navigator': 'lincoln-navigator',
    'lincoln-corsair': 'lincoln-corsair',
    'ram-1500': 'ram-1500',
    'genesis-gv60': 'genesis-gv60',
    'genesis-gv70-electrified': 'genesis-gv70',

    'lexus-rc': 'lexus-rc',
    'lexus-is': 'lexus-is',
    'lexus-rx-350': 'lexus-rx-350',

    'audi-a3': 'audi-a3',
    'audi-a3-sportback-e-tron': 'audi-a3',
    'audi-s3': 'audi-a3',
    'audi-rs3': 'audi-a3',
    'audi-q2': 'audi-q3',

    'subaru-crosstrek': 'subaru-crosstrek',
    'subaru-xv': 'subaru-crosstrek',
    'subaru-ascent': 'subaru-ascent',
    'mazda-cx-5': 'mazda-cx-5',
    'volvo-xc90': 'volvo-xc90',

    'nissan-x-trail': 'nissan-rogue',
    'nissan-leaf-ic': 'nissan-leaf',

    'tesla-model-3': 'tesla-model-3',
    'tesla-model-y': 'tesla-model-y',
    'tesla-model-3-y': 'tesla-model-3',
    'rivian-r1t': 'rivian-r1t',
    'rivian-r1s': 'rivian-r1s',
    'byd-frigate-07': 'byd-frigate-07',

    // VW Group & European rebadges / trims
    'volkswagen-id-4': 'default-ev',
    'volkswagen-arteon-ehybrid': 'volkswagen-arteon',
    'volkswagen-arteon-r': 'volkswagen-arteon',
    'volkswagen-arteon-shooting-brake': 'volkswagen-arteon',
    'volkswagen-cc': 'volkswagen-arteon',
    'volkswagen-passat-gte': 'volkswagen-passat',
    'volkswagen-golf-gtd': 'volkswagen-golf',
    'volkswagen-golf-gte': 'volkswagen-golf',
    'volkswagen-golf-gti': 'volkswagen-golf',
    'volkswagen-golf-sportsvan': 'volkswagen-golf',
    'volkswagen-polo': 'volkswagen-golf',
    'volkswagen-polo-gti': 'volkswagen-golf',
    'volkswagen-t-cross': 'volkswagen-tiguan',
    'volkswagen-t-roc': 'volkswagen-tiguan',
    'volkswagen-tiguan-ehybrid': 'volkswagen-tiguan',
    'volkswagen-teramont': 'volkswagen-atlas',
    'volkswagen-teramont-cross-sport': 'volkswagen-atlas-cross-sport',
    'volkswagen-teramont-x': 'volkswagen-atlas-cross-sport',
    'volkswagen-touran': 'volkswagen-tiguan',
    'volkswagen-caravelle': 'toyota-sienna',
    'volkswagen-california': 'toyota-sienna',
    'volkswagen-grand-california': 'toyota-sienna',
    'volkswagen-crafter': 'toyota-sienna',
    'volkswagen-e-crafter': 'toyota-sienna',

    'cupra-born': 'default-ev',
    'cupra-ateca': 'volkswagen-tiguan',
    'seat-ateca': 'volkswagen-tiguan',
    'seat-leon': 'volkswagen-golf',
    'man-tge': 'toyota-sienna',
    'man-etge': 'toyota-sienna',

    'skoda-fabia': 'volkswagen-golf',
    'skoda-scala': 'volkswagen-golf',
    'skoda-octavia': 'volkswagen-passat',
    'skoda-octavia-rs': 'volkswagen-passat',
    'skoda-octavia-scout': 'volkswagen-passat',
    'skoda-superb': 'volkswagen-passat',
    'skoda-kamiq': 'volkswagen-tiguan',
    'skoda-karoq': 'volkswagen-tiguan',
    'skoda-kodiaq': 'volkswagen-atlas',
};

/**
 * Returns the transparent cutout PNG path for a given vehicle make and model.
 */
export function getCarCutoutImage(make: string, model: string): string {
    const cleanMake = (make || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    const cleanModel = (model || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s*\(.*?\)/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

    const key = `${cleanMake}-${cleanModel}`;
    if (MODEL_SLUG_MAP[key]) {
        return `/cars/${MODEL_SLUG_MAP[key]}.png`;
    }

    // Direct match if key matches a file in public/cars/
    return `/cars/${key}.png`;
}
