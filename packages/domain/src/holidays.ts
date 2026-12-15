import { parts } from './date-parts.js';
import { addDays, daysBetween, isoWeekday } from './time.js';

/** The 16 German states as ISO 3166-2 codes, in the order of the contracts' `regions`. */
export const holidayRegions = [
  'DE-BW',
  'DE-BY',
  'DE-BE',
  'DE-BB',
  'DE-HB',
  'DE-HH',
  'DE-HE',
  'DE-MV',
  'DE-NI',
  'DE-NW',
  'DE-RP',
  'DE-SL',
  'DE-SN',
  'DE-ST',
  'DE-SH',
  'DE-TH',
] as const;

/** A German state code. */
export type HolidayRegion = (typeof holidayRegions)[number];

/** Stable keys of all public holidays, in date order of a year; clients translate them. */
export const publicHolidayKeys = [
  'new_year',
  'epiphany',
  'womens_day',
  'good_friday',
  'easter_sunday',
  'easter_monday',
  'labour_day',
  'ascension',
  'whit_sunday',
  'whit_monday',
  'corpus_christi',
  'assumption_day',
  'world_childrens_day',
  'german_unity',
  'reformation_day',
  'all_saints',
  'repentance_day',
  'christmas_day',
  'boxing_day',
] as const;

/** Key of a public holiday. */
export type PublicHolidayKey = (typeof publicHolidayKeys)[number];

/** One holiday of a country: a fixed date, an offset from Easter Sunday, or the repentance day. */
export interface HolidayRule {
  readonly key: PublicHolidayKey;
  readonly date:
    | { readonly month: number; readonly day: number }
    | { readonly easterOffset: number }
    | 'repentance_day';
  readonly regions: 'all' | readonly HolidayRegion[];
  /** First year the holiday exists. */
  readonly fromYear?: number;
  /** First year per state, for states that introduced the holiday later than the others. */
  readonly regionsFrom?: Readonly<Partial<Record<HolidayRegion, number>>>;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

const firstYear = 2020;
const lastYear = 2099;

// Feiertagsgesetze der Länder; municipal holidays are not modelled.
const rulesDE: readonly HolidayRule[] = [
  { key: 'new_year', date: { month: 1, day: 1 }, regions: 'all' },
  { key: 'epiphany', date: { month: 1, day: 6 }, regions: ['DE-BW', 'DE-BY', 'DE-ST'] },
  {
    key: 'womens_day',
    date: { month: 3, day: 8 },
    regions: ['DE-BE', 'DE-MV'],
    fromYear: 2019,
    regionsFrom: { 'DE-MV': 2023 },
  },
  { key: 'good_friday', date: { easterOffset: -2 }, regions: 'all' },
  { key: 'easter_sunday', date: { easterOffset: 0 }, regions: ['DE-BB', 'DE-HE'] },
  { key: 'easter_monday', date: { easterOffset: 1 }, regions: 'all' },
  { key: 'labour_day', date: { month: 5, day: 1 }, regions: 'all' },
  { key: 'ascension', date: { easterOffset: 39 }, regions: 'all' },
  { key: 'whit_sunday', date: { easterOffset: 49 }, regions: ['DE-BB', 'DE-HE'] },
  { key: 'whit_monday', date: { easterOffset: 50 }, regions: 'all' },
  {
    key: 'corpus_christi',
    date: { easterOffset: 60 },
    regions: ['DE-BW', 'DE-BY', 'DE-HE', 'DE-NW', 'DE-RP', 'DE-SL'],
  },
  { key: 'assumption_day', date: { month: 8, day: 15 }, regions: ['DE-SL'] },
  { key: 'world_childrens_day', date: { month: 9, day: 20 }, regions: ['DE-TH'], fromYear: 2019 },
  { key: 'german_unity', date: { month: 10, day: 3 }, regions: 'all' },
  {
    key: 'reformation_day',
    date: { month: 10, day: 31 },
    regions: ['DE-BB', 'DE-MV', 'DE-SN', 'DE-ST', 'DE-TH', 'DE-HB', 'DE-HH', 'DE-NI', 'DE-SH'],
    regionsFrom: { 'DE-HB': 2018, 'DE-HH': 2018, 'DE-NI': 2018, 'DE-SH': 2018 },
  },
  {
    key: 'all_saints',
    date: { month: 11, day: 1 },
    regions: ['DE-BW', 'DE-BY', 'DE-NW', 'DE-RP', 'DE-SL'],
  },
  { key: 'repentance_day', date: 'repentance_day', regions: ['DE-SN'] },
  { key: 'christmas_day', date: { month: 12, day: 25 }, regions: 'all' },
  { key: 'boxing_day', date: { month: 12, day: 26 }, regions: 'all' },
];

/** Holiday rules by country code. Values are frozen. */
export const holidayRules: Readonly<Record<string, readonly HolidayRule[]>> = deepFreeze({
  DE: rulesDE,
});

/** Easter Sunday of a year as `YYYY-MM-DD` (anonymous Gregorian algorithm). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function dateOf(rule: HolidayRule, year: number): string {
  if (rule.date === 'repentance_day') {
    // The Wednesday strictly before 23 November.
    const eve = `${String(year)}-11-22`;
    return addDays(eve, -((isoWeekday(eve) + 4) % 7));
  }
  if ('easterOffset' in rule.date) return addDays(easterSunday(year), rule.date.easterOffset);
  return `${String(year)}-${pad(rule.date.month)}-${pad(rule.date.day)}`;
}

function appliesTo(rule: HolidayRule, region: string, year: number): boolean {
  if (rule.fromYear !== undefined && year < rule.fromYear) return false;
  if (rule.regions !== 'all' && !(rule.regions as readonly string[]).includes(region)) return false;
  const regionFrom = (rule.regionsFrom as Readonly<Record<string, number>> | undefined)?.[region];
  return regionFrom === undefined || year >= regionFrom;
}

/**
 * Public holidays of a state in a year, sorted by date. Throws `RangeError` for an unknown
 * region or a year outside 2020–2099.
 */
export function publicHolidays(
  region: string,
  year: number,
): { date: string; key: PublicHolidayKey }[] {
  if (!(holidayRegions as readonly string[]).includes(region)) {
    throw new RangeError(`Unknown holiday region "${region}"`);
  }
  if (!Number.isInteger(year) || year < firstYear || year > lastYear) {
    throw new RangeError(
      `Holidays are supported for ${String(firstYear)}–${String(lastYear)}, got ${String(year)}`,
    );
  }
  return rulesDE
    .filter((rule) => appliesTo(rule, region, year))
    .map((rule) => ({ date: dateOf(rule, year), key: rule.key }))
    .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
}

/** Public holidays of a state from `from` to `to`, both inclusive, sorted by date. */
export function publicHolidaysBetween(
  region: string,
  from: string,
  to: string,
): { date: string; key: PublicHolidayKey }[] {
  const [fromYearPart] = parts(from);
  const [toYearPart] = parts(to);
  if (daysBetween(from, to) < 0) throw new RangeError('from must not be after to');
  const result: { date: string; key: PublicHolidayKey }[] = [];
  for (let year = fromYearPart; year <= toYearPart; year += 1) {
    for (const holiday of publicHolidays(region, year)) {
      if (holiday.date >= from && holiday.date <= to) result.push(holiday);
    }
  }
  return result;
}

/** Tells whether the date is a public holiday in the state. */
export function isPublicHoliday(region: string, date: string): boolean {
  const [year] = parts(date);
  return publicHolidays(region, year).some((holiday) => holiday.date === date);
}
