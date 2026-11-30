// 195 countries: 193 UN member states + 2 UN observer states (va: Vatican City, ps: Palestine)
// ISO 3166-1 alpha-2 lowercase codes
export const WORLD_FLAG_CODES: readonly string[] = [
  'af', 'al', 'dz', 'ad', 'ao', 'ag', 'ar', 'am', 'au', 'at',
  'az', 'bs', 'bh', 'bd', 'bb', 'by', 'be', 'bz', 'bj', 'bt',
  'bo', 'ba', 'bw', 'br', 'bn', 'bg', 'bf', 'bi', 'cv', 'kh',
  'cm', 'ca', 'cf', 'td', 'cl', 'cn', 'co', 'km', 'cg', 'cd',
  'cr', 'ci', 'hr', 'cu', 'cy', 'cz', 'dk', 'dj', 'dm', 'do',
  'ec', 'eg', 'sv', 'gq', 'er', 'ee', 'sz', 'et', 'fj', 'fi',
  'fr', 'ga', 'gm', 'ge', 'de', 'gh', 'gr', 'gd', 'gt', 'gn',
  'gw', 'gy', 'ht', 'hn', 'hu', 'is', 'in', 'id', 'ir', 'iq',
  'ie', 'il', 'it', 'jm', 'jp', 'jo', 'kz', 'ke', 'ki', 'kp',
  'kr', 'kw', 'kg', 'la', 'lv', 'lb', 'ls', 'lr', 'ly', 'li',
  'lt', 'lu', 'mg', 'mw', 'my', 'mv', 'ml', 'mt', 'mh', 'mr',
  'mu', 'mx', 'fm', 'md', 'mc', 'mn', 'me', 'ma', 'mz', 'mm',
  'na', 'nr', 'np', 'nl', 'nz', 'ni', 'ne', 'ng', 'mk', 'no',
  'om', 'pk', 'pw', 'pa', 'pg', 'py', 'pe', 'ph', 'pl', 'pt',
  'qa', 'ro', 'ru', 'rw', 'kn', 'lc', 'vc', 'ws', 'sm', 'st',
  'sa', 'sn', 'rs', 'sc', 'sl', 'sg', 'sk', 'si', 'sb', 'so',
  'za', 'ss', 'es', 'lk', 'sd', 'sr', 'se', 'ch', 'sy', 'tj',
  'tz', 'th', 'tl', 'tg', 'to', 'tt', 'tn', 'tr', 'tm', 'tv',
  'ug', 'ua', 'ae', 'gb', 'us', 'uy', 'uz', 'vu', 've', 'vn',
  'ye', 'zm', 'zw',
  // 2 UN observer states
  'va', 'ps',
] as const;

export function getFlagImageUrl(code: string): string {
  return `https://flagcdn.com/w320/${code.toLowerCase()}.png`;
}

export function getFlagEmoji(code: string): string {
  const upper = code.toUpperCase();
  if (upper.length !== 2) return '🏳️';
  const a = 0x1f1e6 + (upper.charCodeAt(0) - 65);
  const b = 0x1f1e6 + (upper.charCodeAt(1) - 65);
  return String.fromCodePoint(a, b);
}

export function getCountryNameKo(code: string): string {
  try {
    if (typeof Intl !== 'undefined' && 'DisplayNames' in Intl) {
      const dn = new Intl.DisplayNames(['ko'], { type: 'region' });
      return dn.of(code.toUpperCase()) || code.toUpperCase();
    }
  } catch {
    // fallback
  }
  return code.toUpperCase();
}
