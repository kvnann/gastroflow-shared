import { describe, expect, test } from 'vitest';
import {
  paidIntervals,
  payrollRuleSets,
  payrollRulesFor,
  roundHalfUp,
  surchargeComponentKey,
  surchargePresets,
  surchargeShares,
  toInstant,
  type PaidTimeEntry,
  type SurchargeRuleInput,
} from '../src/index.js';

const zone = 'Europe/Berlin';
const at = (date: string, time: string): Date => toInstant(date, time, zone);
const presets: SurchargeRuleInput[] = surchargePresets('DE', '2026-12-01').map((r, i) => ({
  ...r,
  id: `r${String(i + 1)}`,
}));

const nightRule: SurchargeRuleInput = {
  id: 'x',
  kind: 'night',
  basisPoints: 2500,
  startTime: '20:00',
  endTime: '06:00',
  monthDay: null,
  carryUntil: null,
  onlyIfStartedBeforeMidnight: false,
};

function entry(
  start: [string, string],
  end: [string, string],
  overlap: number,
  extra: Partial<PaidTimeEntry> = {},
): PaidTimeEntry {
  const startAt = at(...start);
  const endAt = at(...end);
  return {
    key: 'e1',
    storeId: 's1',
    workDate: start[0],
    startAt,
    endAt,
    breaks: [],
    shifts: [{ start: startAt, end: endAt }],
    workedMinutes: Math.round((endAt.getTime() - startAt.getTime()) / 60_000),
    plannedOverlapMinutes: overlap,
    unplannedMinutes: 0,
    approvedUnplannedMinutes: 0,
    pendingUnplannedMinutes: 0,
    flags: [],
    ...extra,
  };
}

function minutes(
  e: PaidTimeEntry,
  rules: readonly SurchargeRuleInput[] = presets,
  region = 'DE-BE',
): Record<string, number> {
  const shares = surchargeShares(e, paidIntervals(e), rules, {
    timeZone: zone,
    region,
    ruleSet: payrollRulesFor('DE', e.workDate),
  });
  const out: Record<string, number> = {};
  for (const s of shares) {
    const key = s.componentKey.replace('surcharge:', '');
    out[key] = (out[key] ?? 0) + roundHalfUp(s.ms, 60_000);
  }
  return out;
}

describe('rule set', () => {
  test('lookup and freeze', () => {
    expect(() => payrollRulesFor('DE', '2025-12-31')).toThrow(RangeError);
    expect(() => payrollRulesFor('XX', '2026-12-31')).toThrow(RangeError);
    expect(payrollRulesFor('DE', '2026-12-31').id).toBe('DE-2026-01');
    expect(Object.isFrozen(payrollRuleSets)).toBe(true);
  });

  test('presets', () => {
    expect(presets).toHaveLength(9);
    expect(presets.map((r) => surchargeComponentKey(r))).toEqual([
      'surcharge:night:2500',
      'surcharge:night:4000',
      'surcharge:sunday:5000',
      'surcharge:holiday:12500',
      'surcharge:special_day:15000',
      'surcharge:special_day:15000',
      'surcharge:special_day:15000',
      'surcharge:special_day:15000',
      'surcharge:special_day:12500',
    ]);
  });
});

test.each([
  [21, 2, 11],
  [20, 8, 3],
  [10, 4, 3],
  [9, 4, 2],
])('roundHalfUp(%i, %i) = %i', (n, d, expected) => {
  expect(roundHalfUp(n, d)).toBe(expected);
});

test.each([
  [-1, 2],
  [1.5, 2],
  [1, 0],
  [Number.MAX_SAFE_INTEGER, 2],
])('roundHalfUp(%d, %d) throws', (n, d) => {
  expect(() => roundHalfUp(n, d)).toThrow(RangeError);
});

describe('paidIntervals', () => {
  const span = (iv: { start: Date; end: Date }): string =>
    `${iv.start.toISOString()}/${iv.end.toISOString()}`;
  const range = (d: string, a: string, b: string): string =>
    `${at(d, a).toISOString()}/${at(d, b).toISOString()}`;

  test('approved unplanned time follows the shift', () => {
    const e = entry(['2026-12-09', '16:00'], ['2026-12-09', '23:30'], 360, {
      shifts: [{ start: at('2026-12-09', '16:00'), end: at('2026-12-09', '22:00') }],
      approvedUnplannedMinutes: 60,
    });
    expect(paidIntervals(e).map(span)).toEqual([
      range('2026-12-09', '16:00', '22:00'),
      range('2026-12-09', '22:00', '23:00'),
    ]);
  });

  test('a pause splits the interval', () => {
    const e = entry(['2026-12-09', '12:00'], ['2026-12-09', '20:00'], 450, {
      breaks: [{ start: at('2026-12-09', '15:00'), end: at('2026-12-09', '15:30') }],
    });
    expect(paidIntervals(e).map(span)).toEqual([
      range('2026-12-09', '12:00', '15:00'),
      range('2026-12-09', '15:30', '20:00'),
    ]);
  });

  test('the plan overlap caps the end', () => {
    const e = entry(['2026-12-09', '09:00'], ['2026-12-09', '17:30'], 480);
    expect(paidIntervals(e).map(span)).toEqual([range('2026-12-09', '09:00', '17:00')]);
  });

  test('an open entry pays nothing', () => {
    expect(
      paidIntervals({
        ...entry(['2026-12-09', '09:00'], ['2026-12-09', '10:00'], 60),
        endAt: null,
      }),
    ).toEqual([]);
  });
});

describe('surcharge minutes', () => {
  test.each([
    [
      'S1',
      entry(['2026-12-24', '22:00'], ['2026-12-25', '06:00'], 480),
      { 'night:2500': 240, 'night:4000': 240, 'special_day:15000': 480 },
    ],
    [
      'S2',
      entry(['2026-03-28', '22:00'], ['2026-03-29', '06:00'], 420),
      { 'night:2500': 240, 'night:4000': 180, 'sunday:5000': 300 },
    ],
    [
      'S3',
      entry(['2026-10-24', '22:00'], ['2026-10-25', '06:00'], 540),
      { 'night:2500': 240, 'night:4000': 300, 'sunday:5000': 420 },
    ],
    [
      'S4',
      entry(['2026-12-13', '18:00'], ['2026-12-14', '02:00'], 480),
      { 'night:2500': 240, 'night:4000': 120, 'sunday:5000': 480 },
    ],
    ['S5', entry(['2026-12-08', '00:30'], ['2026-12-08', '05:30'], 300), { 'night:2500': 300 }],
    [
      'S6',
      entry(['2026-12-31', '12:00'], ['2026-12-31', '20:00'], 450, {
        breaks: [{ start: at('2026-12-31', '15:00'), end: at('2026-12-31', '15:30') }],
      }),
      { 'special_day:12500': 330 },
    ],
    [
      'S8',
      entry(['2026-10-02', '22:00'], ['2026-10-03', '06:00'], 480),
      { 'night:2500': 240, 'night:4000': 240, 'holiday:12500': 360 },
    ],
    [
      'no carry without a start before midnight',
      entry(['2026-12-14', '00:15'], ['2026-12-14', '02:00'], 105),
      { 'night:2500': 105, 'night:4000': 0 },
    ],
  ])('%s', (_name, e, expected) => {
    const got = minutes(e);
    for (const [key, value] of Object.entries(expected)) {
      expect(got[key] ?? 0, key).toBe(value);
    }
    if (_name === 'no carry without a start before midnight') {
      expect(got['sunday:5000']).toBeUndefined();
    }
  });

  test('Easter Sunday is a holiday in Brandenburg only', () => {
    const e = entry(['2026-04-05', '10:00'], ['2026-04-05', '14:00'], 240);
    expect(minutes(e, presets, 'DE-BB')).toEqual({ 'holiday:12500': 240 });
    expect(minutes(e, presets, 'DE-BE')).toEqual({ 'sunday:5000': 240 });
  });

  test('a rule above the legal maximum is taxed for the excess', () => {
    const rule: SurchargeRuleInput = { ...nightRule, id: 'x', basisPoints: 3000 };
    const e = entry(['2026-12-08', '20:00'], ['2026-12-09', '00:00'], 240);
    const shares = surchargeShares(e, paidIntervals(e), [rule], {
      timeZone: zone,
      region: 'DE-BE',
      ruleSet: payrollRulesFor('DE', '2026-12-08'),
    });
    expect(shares).toEqual([
      {
        componentKey: 'surcharge:night:3000',
        kind: 'night',
        basisPoints: 3000,
        taxFreeBasisPoints: 2500,
        ms: 240 * 60_000,
      },
    ]);
  });

  test('a narrower window earns nothing outside it', () => {
    const rule: SurchargeRuleInput = { ...nightRule, id: 'x', startTime: '22:00' };
    const e = entry(['2026-12-08', '20:00'], ['2026-12-08', '22:00'], 120);
    expect(minutes(e, [rule])).toEqual({});
  });

  test('a Sunday that is a holiday pays the best rule', () => {
    const rule = (kind: 'sunday' | 'holiday', basisPoints: number): SurchargeRuleInput => ({
      id: kind,
      kind,
      basisPoints,
      startTime: '00:00',
      endTime: '00:00',
      monthDay: null,
      carryUntil: null,
      onlyIfStartedBeforeMidnight: false,
    });
    const e = entry(['2026-04-05', '10:00'], ['2026-04-05', '14:00'], 240);
    expect(minutes(e, [rule('sunday', 5000), rule('holiday', 2000)], 'DE-BB')).toEqual({
      'sunday:5000': 240,
    });
  });

  test('a store without rules has no shares', () => {
    expect(minutes(entry(['2026-12-08', '20:00'], ['2026-12-09', '00:00'], 240), [])).toEqual({});
  });
});
