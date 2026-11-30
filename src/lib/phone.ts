/**
 * Ahaar phone numbers — the shared contract (backend `App\Support\Phone`, website, customer app, rider app).
 *
 * Every phone the app stores or submits is E.164: `+` + calling code + national significant number (NSN),
 * digits only (`+966512345678`). The backend normalizes with exactly these rules, so keep the country table,
 * its order and the algorithm below in sync with it.
 *
 * Pure module: no React Native / app imports, so it can be unit-tested with plain node
 * (`scripts/phone.test.mjs`).
 */

export interface PhoneCountry {
  iso: string;
  /** Calling code, digits only (no `+`). */
  dial: string;
  name: { en: string; ar: string; bn: string };
  flag: string;
  /** Allowed NSN lengths. */
  lengths: readonly number[];
  /** Example NSN, used as the input placeholder. */
  example: string;
}

/** Picker order = this order. Default = Saudi Arabia. */
export const PHONE_COUNTRIES: readonly PhoneCountry[] = [
  { iso: 'SA', dial: '966', name: { en: 'Saudi Arabia', ar: 'السعودية', bn: 'সৌদি আরব' }, flag: '🇸🇦', lengths: [9], example: '512345678' },
  { iso: 'BD', dial: '880', name: { en: 'Bangladesh', ar: 'بنغلاديش', bn: 'বাংলাদেশ' }, flag: '🇧🇩', lengths: [10], example: '1712345678' },
  { iso: 'AE', dial: '971', name: { en: 'United Arab Emirates', ar: 'الإمارات', bn: 'সংযুক্ত আরব আমিরাত' }, flag: '🇦🇪', lengths: [8, 9], example: '501234567' },
  { iso: 'KW', dial: '965', name: { en: 'Kuwait', ar: 'الكويت', bn: 'কুয়েত' }, flag: '🇰🇼', lengths: [8], example: '50012345' },
  { iso: 'QA', dial: '974', name: { en: 'Qatar', ar: 'قطر', bn: 'কাতার' }, flag: '🇶🇦', lengths: [8], example: '33123456' },
  { iso: 'BH', dial: '973', name: { en: 'Bahrain', ar: 'البحرين', bn: 'বাহরাইন' }, flag: '🇧🇭', lengths: [8], example: '36001234' },
  { iso: 'OM', dial: '968', name: { en: 'Oman', ar: 'عُمان', bn: 'ওমান' }, flag: '🇴🇲', lengths: [8], example: '92123456' },
  { iso: 'JO', dial: '962', name: { en: 'Jordan', ar: 'الأردن', bn: 'জর্ডান' }, flag: '🇯🇴', lengths: [8, 9], example: '790123456' },
  { iso: 'EG', dial: '20', name: { en: 'Egypt', ar: 'مصر', bn: 'মিশর' }, flag: '🇪🇬', lengths: [8, 9, 10], example: '1001234567' },
  { iso: 'YE', dial: '967', name: { en: 'Yemen', ar: 'اليمن', bn: 'ইয়েমেন' }, flag: '🇾🇪', lengths: [8, 9], example: '712345678' },
  { iso: 'SD', dial: '249', name: { en: 'Sudan', ar: 'السودان', bn: 'সুদান' }, flag: '🇸🇩', lengths: [9], example: '911231234' },
  { iso: 'PK', dial: '92', name: { en: 'Pakistan', ar: 'باكستان', bn: 'পাকিস্তান' }, flag: '🇵🇰', lengths: [9, 10], example: '3012345678' },
  { iso: 'IN', dial: '91', name: { en: 'India', ar: 'الهند', bn: 'ভারত' }, flag: '🇮🇳', lengths: [10], example: '8123456789' },
  { iso: 'NP', dial: '977', name: { en: 'Nepal', ar: 'نيبال', bn: 'নেপাল' }, flag: '🇳🇵', lengths: [8, 9, 10], example: '9841234567' },
  { iso: 'LK', dial: '94', name: { en: 'Sri Lanka', ar: 'سريلانكا', bn: 'শ্রীলঙ্কা' }, flag: '🇱🇰', lengths: [9], example: '712345678' },
  { iso: 'PH', dial: '63', name: { en: 'Philippines', ar: 'الفلبين', bn: 'ফিলিপাইন' }, flag: '🇵🇭', lengths: [8, 9, 10], example: '9051234567' },
  { iso: 'ID', dial: '62', name: { en: 'Indonesia', ar: 'إندونيسيا', bn: 'ইন্দোনেশিয়া' }, flag: '🇮🇩', lengths: [9, 10, 11, 12], example: '812345678' },
  { iso: 'GB', dial: '44', name: { en: 'United Kingdom', ar: 'المملكة المتحدة', bn: 'যুক্তরাজ্য' }, flag: '🇬🇧', lengths: [10], example: '7400123456' },
  { iso: 'US', dial: '1', name: { en: 'United States / Canada', ar: 'الولايات المتحدة / كندا', bn: 'যুক্তরাষ্ট্র / কানাডা' }, flag: '🇺🇸', lengths: [10], example: '2015550123' },
];

export const DEFAULT_PHONE_COUNTRY: PhoneCountry = PHONE_COUNTRIES[0];

/** Table sorted by dial-code length, longest first (for longest-prefix lookup). */
const BY_DIAL_LENGTH = [...PHONE_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);

export function findCountryByIso(iso: string | null | undefined): PhoneCountry | undefined {
  if (!iso) return undefined;
  const key = iso.toUpperCase();
  return PHONE_COUNTRIES.find((c) => c.iso === key);
}

export function findCountryByDial(dial: string | null | undefined): PhoneCountry | undefined {
  const d = cleanDial(dial);
  return d ? PHONE_COUNTRIES.find((c) => c.dial === d) : undefined;
}

/** Longest dial code in the table that prefixes `full` (digits, no `+`). */
export function countryForNumber(full: string): PhoneCountry | undefined {
  return BY_DIAL_LENGTH.find((c) => full.startsWith(c.dial));
}

/** `+966`, `966`, `00966` → `966`. */
function cleanDial(dial: string | null | undefined): string {
  return String(dial ?? '').replace(/\D/g, '').replace(/^00/, '');
}

function isValidFull(full: string): boolean {
  if (!/^\d{8,15}$/.test(full) || full.startsWith('0')) return false;
  const c = countryForNumber(full);
  return c ? c.lengths.includes(full.length - c.dial.length) : true;
}

/**
 * Normalize any user/stored phone to E.164, or `null` when empty / invalid.
 * `dial` = the picker's country calling code (`+966` / `966` / `00966`); omit it for legacy values.
 */
export function normalizePhone(input: string | null | undefined, dial?: string | null): string | null {
  const s = String(input ?? '').trim().replace(/[\s\-().]/g, '');
  if (s === '') return null;

  let full: string;
  if (s.startsWith('+')) {
    full = s.slice(1);
    if (!/^\d+$/.test(full)) return null;
  } else if (s.startsWith('00')) {
    full = s.slice(2);
  } else {
    if (!/^\d+$/.test(s)) return null;
    const d = cleanDial(dial);
    if (d) {
      const lengths = findCountryByDial(d)?.lengths ?? [];
      const alreadyInternational =
        s.startsWith(d) &&
        !s.startsWith('0') &&
        lengths.includes(s.length - d.length) &&
        !lengths.includes(s.length);
      full = alreadyInternational ? s : d + s.replace(/^0+/, '');
    } else if (/^01[3-9]\d{8}$/.test(s)) {
      // Legacy Bangladesh mobile (11 digits, local form).
      full = '880' + s.slice(1);
    } else {
      const intl =
        !s.startsWith('0') &&
        BY_DIAL_LENGTH.some((c) => s.startsWith(c.dial) && c.lengths.includes(s.length - c.dial.length));
      // International without `+`, else the Saudi default.
      full = intl ? s : '966' + s.replace(/^0+/, '');
    }
  }

  return isValidFull(full) ? '+' + full : null;
}

export interface SplitPhone {
  iso: string;
  dial: string;
  national: string;
}

/** Split a stored value for prefilling a picker. Unknown / invalid → Saudi Arabia + the raw digits. */
export function splitPhone(value: string | null | undefined): SplitPhone {
  const raw = String(value ?? '');
  const e164 = normalizePhone(raw);
  if (e164) {
    const full = e164.slice(1);
    const c = countryForNumber(full);
    if (c) return { iso: c.iso, dial: c.dial, national: full.slice(c.dial.length) };
  }
  return { iso: DEFAULT_PHONE_COUNTRY.iso, dial: DEFAULT_PHONE_COUNTRY.dial, national: raw.replace(/\D/g, '') };
}

/**
 * Display form: `+966 512345678` (dial, a space, NSN) when parseable, else the raw value.
 * Render it LTR (`writingDirection: 'ltr'`) so an RTL UI never reverses the digits or the `+`.
 */
export function formatPhoneDisplay(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  const e164 = normalizePhone(raw);
  if (!e164) return raw;
  const full = e164.slice(1);
  const c = countryForNumber(full);
  return c ? `+${c.dial} ${full.slice(c.dial.length)}` : e164;
}
