import type {I18nBase} from '@shopify/hydrogen';

export type SupportedCountry = 'AE' | 'SA' | 'OM' | 'QA';
export type SupportedLanguage = 'EN';

export interface CountryConfig {
  code: SupportedCountry;
  name: string;
  language: SupportedLanguage;
  currency: string;
  symbol: string;
  decimals: number;
  pathPrefix: string;
  phoneCode: string;
  phoneDigits: number;
}

export const COUNTRIES: Record<SupportedCountry, CountryConfig> = {
  AE: {
    code: 'AE',
    name: 'United Arab Emirates',
    language: 'EN',
    currency: 'AED',
    symbol: 'AED',
    decimals: 2,
    pathPrefix: '',
    phoneCode: '+971',
    phoneDigits: 9,
  },
  SA: {
    code: 'SA',
    name: 'Saudi Arabia',
    language: 'EN',
    currency: 'SAR',
    symbol: 'SAR',
    decimals: 2,
    pathPrefix: '/en-sa',
    phoneCode: '+966',
    phoneDigits: 9,
  },
  OM: {
    code: 'OM',
    name: 'Oman',
    language: 'EN',
    currency: 'OMR',
    symbol: 'OMR',
    decimals: 3,
    pathPrefix: '/en-om',
    phoneCode: '+968',
    phoneDigits: 8,
  },
  QA: {
    code: 'QA',
    name: 'Qatar',
    language: 'EN',
    currency: 'QAR',
    symbol: 'QAR',
    decimals: 2,
    pathPrefix: '/en-qa',
    phoneCode: '+974',
    phoneDigits: 8,
  },
};

export const COUNTRIES_LIST = Object.values(COUNTRIES);

/**
 * Official peg conversion rate between AED and OMR (both officially pegged to USD).
 * 1 USD = 3.6725 AED, 1 USD = 0.3845 OMR -> 1 AED ≈ 0.1047 OMR.
 */
export const AED_TO_OMR_RATE = 0.1047;

export function convertAedToOmr(aedAmount: number | string): string {
  const numeric = typeof aedAmount === 'string' ? parseFloat(aedAmount) : aedAmount;
  if (isNaN(numeric)) return '0.000';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(numeric * AED_TO_OMR_RATE);
}

export interface I18nLocale extends I18nBase {
  pathPrefix: string;
  country: SupportedCountry;
  language: SupportedLanguage;
  currency?: string;
}

export const DEFAULT_LOCALE: I18nLocale = {
  language: 'EN',
  country: 'AE',
  pathPrefix: '',
};

export function parseCookie(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const cookies: Record<string, string> = {};
  const items = cookieHeader.split(';');
  for (const item of items) {
    const [rawKey, ...rawVal] = item.trim().split('=');
    if (rawKey) {
      cookies[rawKey] = decodeURIComponent(rawVal.join('='));
    }
  }
  return cookies;
}

export function getLocaleFromRequest(request: Request): I18nLocale {
  const url = new URL(request.url);
  const firstPathPart = url.pathname.split('/')[1]?.toLowerCase() ?? '';

  // 1. Resolve from URL market prefix dynamically using COUNTRIES config (/en-sa, /en-om, /en-qa)
  const matchedCountry = Object.values(COUNTRIES).find(
    (c) => c.pathPrefix && c.pathPrefix.toLowerCase() === `/${firstPathPart}`,
  );
  if (matchedCountry) {
    return {
      language: matchedCountry.language,
      country: matchedCountry.code,
      pathPrefix: matchedCountry.pathPrefix,
    };
  }

  // Legacy /en-ae path fallback (301'd in server.ts to root, handled defensively here)
  if (firstPathPart === 'en-ae') {
    return { language: 'EN', country: 'AE', pathPrefix: '' };
  }

  // 2. Resolve from saved cookie (explicit user selection takes precedence over Referer)
  const cookies = parseCookie(request.headers.get('Cookie'));
  const savedCountry = cookies['vice_country']?.toUpperCase() as SupportedCountry | undefined;
  if (savedCountry && COUNTRIES[savedCountry]) {
    return {
      language: 'EN',
      country: savedCountry,
      pathPrefix: COUNTRIES[savedCountry].pathPrefix,
    };
  }

  // 3. Fallback: Resolve from Referer header if request URL is un-prefixed without cookie (e.g. background fetch /cart)
  const referer = request.headers.get('Referer');
  if (referer) {
    try {
      const refererUrl = new URL(referer);
      const refFirstPart = refererUrl.pathname.split('/')[1]?.toLowerCase() ?? '';
      const refMatchedCountry = Object.values(COUNTRIES).find(
        (c) => c.pathPrefix && c.pathPrefix.toLowerCase() === `/${refFirstPart}`,
      );
      if (refMatchedCountry) {
        return {
          language: refMatchedCountry.language,
          country: refMatchedCountry.code,
          pathPrefix: refMatchedCountry.pathPrefix,
        };
      }
    } catch {
      // ignore invalid referer URL
    }
  }

  // 4. Fallback to default GCC flagship locale (UAE at root domain)
  return DEFAULT_LOCALE;
}

export const CANONICAL_ORIGIN = 'https://vicegolf.ae';

export interface HreflangLink {
  hrefLang: string;
  href: string;
}

/**
 * Normalizes a pathname or full URL into a clean path (no query/hash, no trailing slash except root '/').
 */
export function normalizeCanonicalPath(input: string): string {
  let pathname = input;
  if (input.startsWith('http://') || input.startsWith('https://')) {
    try {
      pathname = new URL(input).pathname;
    } catch {
      pathname = '/';
    }
  } else {
    pathname = input.split('?')[0].split('#')[0];
  }

  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }
  // Strip legacy /en-ae prefix if present
  pathname = pathname.replace(/^\/en-ae(\/|$)/i, '/');
  // Strip trailing slash except for root '/'
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }
  return pathname || '/';
}

/**
 * Builds a clean canonical URL for the given pathname/URL, stripping query/tracking parameters.
 */
export function buildCanonicalUrl(pathnameOrUrl: string, origin: string = CANONICAL_ORIGIN): string {
  const cleanPath = normalizeCanonicalPath(pathnameOrUrl);
  return `${origin}${cleanPath}`;
}

/**
 * Generates hreflang alternate links for all supported GCC regions + x-default (UAE root).
 * Strips any existing locale prefix and query/tracking parameters.
 */
export function getHreflangLinks(
  pathnameOrUrl: string,
  origin: string = CANONICAL_ORIGIN,
): HreflangLink[] {
  const cleanPath = normalizeCanonicalPath(pathnameOrUrl);
  const regionOrder: SupportedCountry[] = ['AE', 'QA', 'OM', 'SA'];

  const alternates: HreflangLink[] = regionOrder.map((code) => ({
    hrefLang: `en-${code.toLowerCase()}`,
    href: `${origin}${buildLocalizedUrl(cleanPath, code)}`,
  }));

  alternates.push({
    hrefLang: 'x-default',
    href: `${origin}${buildLocalizedUrl(cleanPath, 'AE')}`,
  });

  return alternates;
}

/**
 * Builds a localized path for a given country code
 */
export function buildLocalizedUrl(pathname: string, countryCode: SupportedCountry): string {
  // Strip any existing locale prefix (including legacy /en-ae)
  const cleanPath = pathname.replace(/^\/en-(ae|sa|om|qa)(\/|$)/i, '/');
  const normalized = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
  const prefix = COUNTRIES[countryCode]?.pathPrefix ?? '';
  // UAE (pathPrefix: '') serves directly from root domain
  if (!prefix) {
    return normalized;
  }
  return `${prefix}${normalized === '/' ? '' : normalized}`;
}

export const GCC_PROVINCES: Record<string, { code: string; name: string }[]> = {
  AE: [
    { code: 'DU', name: 'Dubai' },
    { code: 'AZ', name: 'Abu Dhabi' },
    { code: 'SH', name: 'Sharjah' },
    { code: 'AJ', name: 'Ajman' },
    { code: 'RK', name: 'Ras Al Khaimah' },
    { code: 'FU', name: 'Fujairah' },
    { code: 'UQ', name: 'Umm Al Quwain' }
  ],
  SA: [
    { code: '01', name: 'Riyadh' },
    { code: '02', name: 'Makkah' },
    { code: '03', name: 'Madinah' },
    { code: '04', name: 'Eastern Province' },
    { code: '05', name: 'Qassim' },
    { code: '06', name: "Ha'il" },
    { code: '07', name: 'Tabuk' },
    { code: '08', name: 'Northern Borders' },
    { code: '09', name: 'Jizan' },
    { code: '10', name: 'Najran' },
    { code: '11', name: 'Al Bahah' },
    { code: '12', name: 'Al Jawf' },
    { code: '14', name: 'Asir' }
  ],
  OM: [
    { code: 'DA', name: 'Ad Dakhiliyah' },
    { code: 'ZA', name: 'Ad Dhahirah' },
    { code: 'BS', name: 'Al Batinah North' },
    { code: 'BJ', name: 'Al Batinah South' },
    { code: 'BU', name: 'Al Buraimi' },
    { code: 'WU', name: 'Al Wusta' },
    { code: 'SS', name: 'Ash Sharqiyah North' },
    { code: 'SJ', name: 'Ash Sharqiyah South' },
    { code: 'DH', name: 'Dhofar' },
    { code: 'MA', name: 'Muscat' },
    { code: 'MU', name: 'Musandam' }
  ],
  QA: [
    { code: 'DA', name: 'Doha' },
    { code: 'RA', name: 'Al Rayyan' },
    { code: 'WA', name: 'Al Wakrah' },
    { code: 'ZA', name: 'Al Daayen' },
    { code: 'KH', name: 'Al Khor' },
    { code: 'SH', name: 'Al Shamal' },
    { code: 'US', name: 'Umm Salal' },
    { code: 'SN', name: 'Al Sheehaniya' }
  ]
};

/**
 * Formats city and province before submitting to Shopify.
 * For UAE (AE), Shopify natively supports zones (e.g. Dubai -> DU).
 * For SA, OM, and QA, Shopify does not persist zoneCode, so we append the province to the city field if not already included.
 */
export function formatAddressCityAndZone(
  territoryCode: string = 'AE',
  city: string = '',
  zoneCode?: string | null
): { city: string; zoneCode?: string } {
  const trimmedCity = (city || '').trim();
  const trimmedZone = (zoneCode || '').trim();

  if (!trimmedZone || territoryCode === 'AE') {
    return { city: trimmedCity, zoneCode: trimmedZone || undefined };
  }

  // If city doesn't already include the province name, append it
  if (!trimmedCity.toLowerCase().includes(trimmedZone.toLowerCase())) {
    return {
      city: trimmedCity ? `${trimmedCity}, ${trimmedZone}` : trimmedZone,
      zoneCode: trimmedZone,
    };
  }

  return { city: trimmedCity, zoneCode: trimmedZone };
}

/**
 * Parses raw city and zoneCode from a saved Shopify address.
 * Resolves province from native zoneCode (UAE) or extracts it from the city field (SA, OM).
 */
export function parseAddressCityAndZone(
  territoryCode: string = 'AE',
  rawCity: string = '',
  rawZoneCode?: string | null
): { cleanCity: string; selectedProvince: string } {
  const trimmedCity = (rawCity || '').trim();
  const provinces = GCC_PROVINCES[territoryCode] || [];

  // 1. If native zoneCode is available (e.g. UAE 'DU' or 'Dubai')
  if (rawZoneCode) {
    const match = provinces.find(
      (p) => p.code === rawZoneCode || p.name.toLowerCase() === rawZoneCode.toLowerCase()
    );
    return {
      cleanCity: trimmedCity,
      selectedProvince: match ? match.name : rawZoneCode,
    };
  }

  // 2. If zoneCode is not set (e.g. SA, OM, QA where Shopify ignores it), parse from city
  if (trimmedCity && provinces.length > 0) {
    // Check if city ends with ", <ProvinceName>" or "- <ProvinceName>"
    for (const p of provinces) {
      const regex = new RegExp(`[,\\-]\\s*${p.name}$`, 'i');
      if (regex.test(trimmedCity)) {
        return {
          cleanCity: trimmedCity.replace(regex, '').trim(),
          selectedProvince: p.name,
        };
      }
    }

    // Check if the city itself matches a province name exactly
    const exact = provinces.find(
      (p) => p.name.toLowerCase() === trimmedCity.toLowerCase()
    );
    if (exact) {
      return {
        cleanCity: exact.name,
        selectedProvince: exact.name,
      };
    }
  }

  return {
    cleanCity: trimmedCity,
    selectedProvince: '',
  };
}
