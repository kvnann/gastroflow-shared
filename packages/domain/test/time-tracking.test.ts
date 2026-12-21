import { describe, expect, test } from 'vitest';
import {
  allowedTimeEvents,
  currentClockState,
  deriveTimeEntries,
  effectiveEventTime,
  laborRulesFor,
  timeRecordingRulesFor,
  timeTrackingDefaults,
  toInstant,
  unplannedSummary,
  type DerivationRules,
  type DerivedTimeEntries,
  type PlannedShift,
  type TimeCorrectionInput,
  type TimeEventInput,
  type TimeEventType,
  type TimeFlag,
} from '../src/index.js';

const zone = 'Europe/Berlin';
const at = (date: string, time: string): Date => toInstant(date, time, zone);
const day = '2026-01-12';

let seq = 0;
function ev(
  type: TimeEventType,
  time: string,
  o: Partial<TimeEventInput> & { date?: string } = {},
): TimeEventInput {
  const { date = day, ...rest } = o;
  const when = at(date, time);
  seq += 1;
  return {
    id: `e${String(seq).padStart(3, '0')}`,
    type,
    occurredAt: when,
    effectiveAt: when,
    receivedAt: when,
    offline: false,
    skewMs: 0,
    ...rest,
  };
}

function shift(start: string, end: string, o: Partial<PlannedShift> & { date?: string } = {}) {
  const { date = day, ...rest } = o;
  const endDate = end <= start ? '2026-01-13' : date;
  return {
    id: `s-${date}-${start}`,
    date,
    start: at(date, start),
    end: at(endDate, end),
    plannedBreakMinutes: 30,
    ...rest,
  } satisfies PlannedShift;
}

function rulesAt(o: Partial<DerivationRules> = {}): DerivationRules {
  return {
    timeZone: zone,
    now: at('2026-01-14', '12:00'),
    labor: laborRulesFor('DE', day),
    recording: timeRecordingRulesFor('DE', day),
    minor: false,
    missingClockOutGraceMinutes: 120,
    punctualityToleranceMinutes: 5,
    driftToleranceMinutes: 2,
    offlineTrustHours: 72,
    lockedAt: new Map(),
    ...o,
  };
}

const day9to17 = shift('09:00', '17:00');
const flagsOf = (r: DerivedTimeEntries, i = 0): TimeFlag[] => r.entries[i]?.flags ?? [];

function session(
  start: string,
  end: string | null,
  pauses: [string, string][] = [],
  d = day,
): TimeEventInput[] {
  return [
    ev('start', start, { date: d }),
    ...pauses.flatMap(([a, b]) => [ev('pause', a, { date: d }), ev('resume', b, { date: d })]),
    ...(end ? [ev('end', end, { date: d })] : []),
  ];
}

describe('plain day and plan overlap', () => {
  test('start, pause, end inside the shift', () => {
    const r = deriveTimeEntries(
      session('09:00', '17:00', [['12:00', '12:30']]),
      [day9to17],
      rulesAt(),
    );
    const e = r.entries[0];
    expect(r.entries).toHaveLength(1);
    expect(e).toMatchObject({
      workDate: day,
      workedMinutes: 450,
      breakMinutes: 30,
      plannedMinutes: 450,
      plannedOverlapMinutes: 450,
      unplannedMinutes: 0,
      state: 'out',
      flags: [],
      shiftIds: [day9to17.id],
    });
    expect(r.noShows).toEqual([]);
  });

  test('overtime becomes an unplanned segment', () => {
    const r = deriveTimeEntries(
      session('09:00', '18:00', [['12:00', '12:30']]),
      [day9to17],
      rulesAt(),
    );
    const e = r.entries[0];
    expect(e).toMatchObject({ unplannedMinutes: 60, plannedOverlapMinutes: 450 });
    expect(e?.unplannedSegments).toEqual([
      { start: at(day, '17:00'), end: at(day, '18:00'), minutes: 60 },
    ]);
    expect(flagsOf(r)).toEqual([]);
  });

  test('worked minutes above the net shift minutes are unplanned without a segment', () => {
    const s = shift('09:00', '17:30');
    const r = deriveTimeEntries(session('09:00', '17:30'), [s], rulesAt());
    expect(r.entries[0]).toMatchObject({
      workedMinutes: 510,
      plannedOverlapMinutes: 480,
      unplannedMinutes: 30,
      unplannedSegments: [],
    });
    expect(flagsOf(r)).toEqual(['missing_break']);
  });

  test('one session over two shifts links both', () => {
    const shifts = [
      shift('10:00', '14:00', { plannedBreakMinutes: 0 }),
      shift('16:00', '20:00', { plannedBreakMinutes: 0 }),
    ];
    const r = deriveTimeEntries(session('10:00', '20:00'), shifts, rulesAt());
    const e = r.entries[0];
    expect(e).toMatchObject({
      shiftIds: shifts.map((s) => s.id),
      plannedOverlapMinutes: 480,
      unplannedMinutes: 120,
      workedMinutes: 600,
    });
    expect(e?.unplannedSegments).toEqual([
      { start: at(day, '14:00'), end: at(day, '16:00'), minutes: 120 },
    ]);
    expect(flagsOf(r)).toEqual(['missing_break']);
  });

  test('two sessions on one day link their own shifts', () => {
    const shifts = [
      shift('08:00', '11:00', { plannedBreakMinutes: 0 }),
      shift('17:00', '22:00', { plannedBreakMinutes: 0 }),
    ];
    const r = deriveTimeEntries(
      [...session('08:00', '11:00'), ...session('17:00', '22:00')],
      shifts,
      rulesAt(),
    );
    expect(r.entries.map((e) => e.shiftIds)).toEqual([[shifts[0]?.id], [shifts[1]?.id]]);
    expect(r.entries.map((e) => e.unplannedMinutes)).toEqual([0, 0]);
  });

  test('two sessions on one shift share its net minutes', () => {
    const s = shift('09:00', '17:00', { plannedBreakMinutes: 0 });
    const r = deriveTimeEntries(
      [...session('09:00', '13:00'), ...session('13:30', '17:00')],
      [s],
      rulesAt(),
    );
    expect(r.entries.map((e) => e.plannedOverlapMinutes)).toEqual([240, 210]);
    expect(r.entries.map((e) => e.unplannedMinutes)).toEqual([0, 0]);
  });

  test('overlap of two shifts of the member is capped per shift, never double counted', () => {
    const a = shift('09:00', '13:00', { id: 'a', plannedBreakMinutes: 0 });
    const b = shift('11:00', '15:00', { id: 'b', plannedBreakMinutes: 0 });
    const r = deriveTimeEntries(session('09:00', '15:00'), [a, b], rulesAt());
    // 2h of the session lie in both shifts: each shift takes its raw overlap.
    expect(r.entries[0]?.shiftIds).toEqual(['a', 'b']);
    expect(r.entries[0]?.plannedOverlapMinutes).toBe(360 + 120);
  });

  test('no shift', () => {
    const r = deriveTimeEntries(session('10:00', '12:00'), [], rulesAt());
    expect(r.entries[0]).toMatchObject({ unplannedMinutes: 120, shiftIds: [] });
    expect(flagsOf(r)).toEqual(['worked_without_shift']);
  });

  test('entries are sorted by start whatever the event order', () => {
    const events = [...session('17:00', '22:00'), ...session('08:00', '11:00')].reverse();
    const r = deriveTimeEntries(events, [], rulesAt());
    expect(r.entries.map((e) => e.startAt)).toEqual([at(day, '08:00'), at(day, '17:00')]);
  });
});

describe('punctuality', () => {
  test.each([
    ['09:07', '17:00', ['late_start']],
    ['09:05', '17:00', []],
    ['09:04', '17:00', []],
    ['08:40', '17:00', []],
    ['09:00', '16:50', ['early_leave']],
    ['09:00', '16:55', []],
    ['09:00', '16:56', []],
    ['09:07', '16:50', ['late_start', 'early_leave']],
  ] as const)('start %s end %s', (start, end, expected) => {
    const r = deriveTimeEntries(session(start, end, [['12:00', '12:30']]), [day9to17], rulesAt());
    expect(flagsOf(r)).toEqual(expected);
  });

  test('tolerance comes from the rules', () => {
    const r = deriveTimeEntries(
      session('09:07', '17:00', [['12:00', '12:30']]),
      [day9to17],
      rulesAt({ punctualityToleranceMinutes: 10 }),
    );
    expect(flagsOf(r)).toEqual([]);
  });

  test('a second session on the same shift is not late and the first is not an early leaver', () => {
    const s = shift('09:00', '17:00', { plannedBreakMinutes: 0 });
    const r = deriveTimeEntries(
      [...session('09:00', '12:00'), ...session('12:30', '17:00')],
      [s],
      rulesAt(),
    );
    expect(flagsOf(r, 0)).toEqual([]);
    expect(flagsOf(r, 1)).toEqual([]);
  });
});

describe('breaks', () => {
  test.each([
    ['420 minutes without a pause', adult('09:00', '16:00', []), ['missing_break']],
    [
      'two pauses of 10 minutes',
      adult('09:00', '16:00', [
        ['10:00', '10:10'],
        ['12:00', '12:10'],
      ]),
      ['missing_break'],
    ],
    [
      'pauses of 15 and 15',
      adult('09:00', '17:00', [
        ['11:00', '11:15'],
        ['13:00', '13:15'],
      ]),
      [],
    ],
    ['one pause of 30', adult('09:00', '17:00', [['12:00', '12:30']]), []],
    [
      'stretch of 390 minutes before the pause',
      adult('09:00', '17:00', [['15:30', '16:00']]),
      ['missing_break'],
    ],
    ['exactly 360 minutes of work, no pause', adult('09:00', '15:00', []), []],
    ['360 minutes and one more', adult('09:00', '15:01', []), ['missing_break']],
    ['over 9 hours needs 45', adult('08:00', '18:00', [['12:00', '12:30']]), ['missing_break']],
    ['over 9 hours with 45', adult('08:00', '18:00', [['12:00', '12:45']]), []],
  ] as const)('adult: %s', (_name, events, expected) => {
    expect(
      flagsOf(deriveTimeEntries(events, [], rulesAt()), 0).filter((f) => f === 'missing_break'),
    ).toEqual(expected);
  });

  test('minor: 270 minutes without a pause is a stretch over the limit', () => {
    const rules = rulesAt({ minor: true });
    const long = deriveTimeEntries(adult('09:00', '14:00', []), [], rules);
    expect(flagsOf(long)).toContain('missing_break');
    const ok = deriveTimeEntries(adult('09:00', '13:30', []), [], rules);
    expect(flagsOf(ok)).not.toContain('missing_break');
  });

  test('the gap between two sessions counts when it is at least 15 minutes', () => {
    const short = deriveTimeEntries(
      [...session('08:00', '11:00'), ...session('11:20', '16:00')],
      [],
      rulesAt(),
    );
    expect(short.entries.map((e) => e.flags.includes('missing_break'))).toEqual([false, true]);
    const long = deriveTimeEntries(
      [...session('08:00', '11:00'), ...session('11:30', '16:00')],
      [],
      rulesAt(),
    );
    expect(long.entries.flatMap((e) => e.flags)).not.toContain('missing_break');
  });

  test('a gap under 15 minutes does not split a stretch', () => {
    const r = deriveTimeEntries(
      [...session('08:00', '12:00'), ...session('12:10', '17:00')],
      [],
      rulesAt(),
    );
    expect(r.entries.map((e) => e.flags.includes('missing_break'))).toEqual([false, true]);
  });

  test('the flag goes on the entry that holds the long stretch', () => {
    const r = deriveTimeEntries(
      [...session('06:00', '07:00'), ...session('08:00', '15:00'), ...session('15:30', '16:00')],
      [],
      rulesAt(),
    );
    expect(r.entries.map((e) => e.flags.includes('missing_break'))).toEqual([false, true, false]);
  });

  test('breaks of different work dates do not mix', () => {
    const r = deriveTimeEntries(
      [
        ...session('08:00', '16:00', [['12:00', '12:30']]),
        ...session('08:00', '13:00', [], '2026-01-13'),
      ],
      [],
      rulesAt(),
    );
    expect(r.entries.flatMap((e) => e.flags)).not.toContain('missing_break');
  });
});

function adult(start: string, end: string, pauses: [string, string][]): TimeEventInput[] {
  return session(start, end, pauses);
}

describe('midnight and DST', () => {
  test('a night session belongs to the day it started', () => {
    const events = [
      ev('start', '20:00', { date: '2026-01-31' }),
      ev('pause', '23:00', { date: '2026-01-31' }),
      ev('resume', '23:30', { date: '2026-01-31' }),
      ev('end', '02:00', { date: '2026-02-01' }),
    ];
    const r = deriveTimeEntries(events, [], rulesAt({ now: at('2026-02-03', '12:00') }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ workDate: '2026-01-31', workedMinutes: 330 });
  });

  test('plain night session of 360 minutes', () => {
    const events = [
      ev('start', '20:00', { date: '2026-01-31' }),
      ev('end', '02:00', { date: '2026-02-01' }),
    ];
    const r = deriveTimeEntries(events, [], rulesAt({ now: at('2026-02-03', '12:00') }));
    expect(r.entries[0]).toMatchObject({ workDate: '2026-01-31', workedMinutes: 360 });
  });

  test.each([
    ['2026-03-28', '2026-03-29', 420],
    ['2026-10-24', '2026-10-25', 540],
  ])('DST night starting %s counts elapsed minutes', (d1, d2, minutes) => {
    const events = [ev('start', '22:00', { date: d1 }), ev('end', '06:00', { date: d2 })];
    const r = deriveTimeEntries(events, [], rulesAt({ now: at(d2, '23:00') }));
    expect(r.entries[0]).toMatchObject({ workDate: d1, workedMinutes: minutes });
  });

  test('a night shift is linked across midnight', () => {
    const s = shift('22:00', '06:00', { plannedBreakMinutes: 0 });
    const events = [ev('start', '22:00'), ev('end', '06:00', { date: '2026-01-13' })];
    const r = deriveTimeEntries(events, [s], rulesAt());
    expect(r.entries[0]).toMatchObject({ plannedOverlapMinutes: 480, unplannedMinutes: 0 });
  });
});

describe('open sessions', () => {
  test.each([
    ['17:30', 'working', []],
    ['19:01', 'working', ['missing_clock_out']],
    ['19:00', 'working', ['missing_clock_out']],
    ['18:59', 'working', []],
  ] as const)('shift until 17:00, now %s', (now, state, flags) => {
    const r = deriveTimeEntries([ev('start', '09:00')], [day9to17], rulesAt({ now: at(day, now) }));
    expect(r.entries[0]).toMatchObject({ state, endAt: null });
    expect(flagsOf(r).filter((f) => f === 'missing_clock_out')).toEqual(flags);
  });

  test.each([
    ['21:59', []],
    ['22:01', ['missing_clock_out']],
  ] as const)('no shift, started 10:00, now %s', (now, flags) => {
    const r = deriveTimeEntries([ev('start', '10:00')], [], rulesAt({ now: at(day, now) }));
    expect(flagsOf(r).filter((f) => f === 'missing_clock_out')).toEqual(flags);
  });

  test('an open session counts worked time up to now', () => {
    const r = deriveTimeEntries(
      [ev('start', '09:00')],
      [day9to17],
      rulesAt({ now: at(day, '10:30') }),
    );
    expect(r.entries[0]?.workedMinutes).toBe(90);
  });

  test('an open pause counts as break up to now and the state is paused', () => {
    const events = [ev('start', '09:00'), ev('pause', '10:00')];
    const r = deriveTimeEntries(events, [day9to17], rulesAt({ now: at(day, '10:20') }));
    expect(r.entries[0]).toMatchObject({ state: 'paused', workedMinutes: 60, breakMinutes: 20 });
    expect(currentClockState(r)).toEqual({ state: 'paused', since: at(day, '10:00') });
  });
});

describe('no-show', () => {
  test('ended shift without a session', () => {
    const r = deriveTimeEntries([], [day9to17], rulesAt());
    expect(r.noShows).toEqual([{ shiftId: day9to17.id, date: day }]);
  });

  test('shift in progress or in the future is not a no-show', () => {
    expect(deriveTimeEntries([], [day9to17], rulesAt({ now: at(day, '10:00') })).noShows).toEqual(
      [],
    );
    expect(deriveTimeEntries([], [day9to17], rulesAt({ now: at(day, '08:00') })).noShows).toEqual(
      [],
    );
  });

  test('a session at another hour does not cover the shift', () => {
    const r = deriveTimeEntries(session('18:00', '20:00'), [day9to17], rulesAt());
    expect(r.noShows).toHaveLength(1);
    expect(flagsOf(r)).toContain('worked_without_shift');
  });

  test('an open session covers a shift that ended', () => {
    const r = deriveTimeEntries([ev('start', '09:00')], [day9to17], rulesAt());
    expect(r.noShows).toEqual([]);
  });
});

describe('forgotten clock-out', () => {
  const shifts = [day9to17, shift('09:00', '17:00', { date: '2026-01-13' })];
  const rules = rulesAt({ now: at('2026-01-13', '12:00') });

  test('the next start opens a new session and the old one stays open and flagged', () => {
    const events = [ev('start', '09:00'), ev('start', '08:55', { date: '2026-01-13' })];
    const r = deriveTimeEntries(events, shifts, rules);
    expect(r.entries).toHaveLength(2);
    expect(r.entries[0]).toMatchObject({ endAt: null, workDate: day });
    expect(flagsOf(r, 0)).toContain('missing_clock_out');
    expect(flagsOf(r, 1)).not.toContain('missing_clock_out');
    expect(r.ignoredEventIds).toEqual([]);
  });

  test('a late end for the forgotten session is ignored', () => {
    const late = ev('end', '08:00', { date: '2026-01-13' });
    const r = deriveTimeEntries([ev('start', '09:00'), late], shifts, rules);
    expect(r.ignoredEventIds).toEqual([late.id]);
    expect(r.entries[0]?.endAt).toBeNull();
  });

  test('current clock state is working before the deadline and out after', () => {
    const events = [ev('start', '09:00')];
    expect(
      currentClockState(deriveTimeEntries(events, shifts, rulesAt({ now: at(day, '18:00') }))),
    ).toEqual({
      state: 'working',
      since: at(day, '09:00'),
    });
    expect(currentClockState(deriveTimeEntries(events, shifts, rules))).toEqual({
      state: 'out',
      since: null,
    });
  });

  test('an end inside the grace is accepted', () => {
    const r = deriveTimeEntries([ev('start', '09:00'), ev('end', '18:30')], shifts, rules);
    expect(r.entries[0]?.endAt).toEqual(at(day, '18:30'));
  });
});

describe('invalid sequences', () => {
  test('pause while out is ignored', () => {
    const e = ev('pause', '10:00');
    const r = deriveTimeEntries([e], [], rulesAt());
    expect(r.entries).toEqual([]);
    expect(r.ignoredEventIds).toEqual([e.id]);
  });

  test('a second start while working is ignored', () => {
    const second = ev('start', '09:30');
    const r = deriveTimeEntries([ev('start', '09:00'), second, ev('end', '12:00')], [], rulesAt());
    expect(r.entries).toHaveLength(1);
    expect(r.ignoredEventIds).toEqual([second.id]);
  });

  test('resume while working is ignored', () => {
    const resume = ev('resume', '10:00');
    const r = deriveTimeEntries([ev('start', '09:00'), resume, ev('end', '12:00')], [], rulesAt());
    expect(r.ignoredEventIds).toEqual([resume.id]);
    expect(r.entries[0]?.breakMinutes).toBe(0);
  });

  test('pause while paused is ignored', () => {
    const again = ev('pause', '10:10');
    const r = deriveTimeEntries(
      [ev('start', '09:00'), ev('pause', '10:00'), again, ev('end', '11:00')],
      [],
      rulesAt(),
    );
    expect(r.ignoredEventIds).toEqual([again.id]);
  });

  test('end while paused closes the pause at that instant', () => {
    const r = deriveTimeEntries(
      [ev('start', '09:00'), ev('pause', '10:00'), ev('end', '10:20')],
      [],
      rulesAt(),
    );
    expect(r.entries[0]).toMatchObject({
      workedMinutes: 60,
      breakMinutes: 20,
      endAt: at(day, '10:20'),
    });
    expect(r.entries[0]?.breaks[0]?.end).toEqual(at(day, '10:20'));
  });

  test('events with equal times are ordered by id', () => {
    const start = { ...ev('start', '09:00'), id: 'a' };
    const end = { ...ev('end', '09:00'), id: 'b' };
    const r = deriveTimeEntries([end, start], [], rulesAt());
    expect(r.entries[0]?.endAt).toEqual(at(day, '09:00'));
  });
});

describe('clock drift and offline sync', () => {
  const dayMs = 86_400_000;

  test.each([
    [dayMs, dayMs],
    [-dayMs, -dayMs],
    [60_000, 0],
    [120_000, 0],
    [120_001, 120_001],
  ])('effectiveEventTime with skew %i', (skew, shifted) => {
    const occurred = at(day, '09:00');
    expect(effectiveEventTime(occurred, skew, 2).getTime()).toBe(occurred.getTime() + shifted);
  });

  test('a tablet a day behind records the right day and flags drift', () => {
    const occurred = at('2026-01-11', '09:00');
    const start = ev('start', '09:00', {
      date: '2026-01-11',
      effectiveAt: effectiveEventTime(occurred, dayMs, 2),
      skewMs: dayMs,
    });
    const end = ev('end', '17:00', {
      date: '2026-01-11',
      effectiveAt: effectiveEventTime(at('2026-01-11', '17:00'), dayMs, 2),
      skewMs: dayMs,
    });
    const r = deriveTimeEntries([start, end], [day9to17], rulesAt());
    expect(r.entries[0]).toMatchObject({ workDate: day, startAt: at(day, '09:00') });
    expect(flagsOf(r)).toContain('clock_drift');
  });

  test('skew within the tolerance is not drift', () => {
    const r = deriveTimeEntries(
      [ev('start', '09:00', { skewMs: 119_000 })],
      [day9to17],
      rulesAt({ now: at(day, '10:00') }),
    );
    expect(flagsOf(r)).toEqual([]);
  });

  test.each([
    [73, ['late_sync']],
    [72, []],
    [71, []],
  ] as const)('offline event received %i h after its time', (hours, flags) => {
    const start = ev('start', '09:00', { offline: true });
    const received = new Date(start.effectiveAt.getTime() + hours * 3_600_000);
    const r = deriveTimeEntries(
      [{ ...start, receivedAt: received }, ev('end', '17:00')],
      [day9to17],
      rulesAt(),
    );
    expect(flagsOf(r).filter((f) => f === 'late_sync')).toEqual(flags);
  });

  test('an online event never gets late_sync', () => {
    const start = ev('start', '09:00');
    const received = new Date(start.effectiveAt.getTime() + 100 * 3_600_000);
    const r = deriveTimeEntries([{ ...start, receivedAt: received }], [], rulesAt());
    expect(flagsOf(r)).not.toContain('late_sync');
  });
});

describe('month lock', () => {
  const locked = new Map([['2026-01', at('2026-02-03', '10:00')]]);

  test('an event received after the lock is flagged', () => {
    const late = ev('end', '17:00', { receivedAt: at('2026-02-04', '08:00') });
    const r = deriveTimeEntries(
      [ev('start', '09:00'), late],
      [day9to17],
      rulesAt({ lockedAt: locked }),
    );
    expect(flagsOf(r)).toContain('after_lock');
  });

  test('an event received before the lock is not', () => {
    const r = deriveTimeEntries(
      session('09:00', '17:00', [['12:00', '12:30']]),
      [day9to17],
      rulesAt({ lockedAt: locked }),
    );
    expect(flagsOf(r)).toEqual([]);
  });

  test('exactly at the lock instant is not after it', () => {
    const edge = ev('end', '17:00', { receivedAt: at('2026-02-03', '10:00') });
    const r = deriveTimeEntries([ev('start', '09:00'), edge], [], rulesAt({ lockedAt: locked }));
    expect(flagsOf(r)).not.toContain('after_lock');
  });

  test('a lock of another month does not matter', () => {
    const other = new Map([['2025-12', at('2026-01-02', '10:00')]]);
    const r = deriveTimeEntries(session('09:00', '17:00'), [], rulesAt({ lockedAt: other }));
    expect(flagsOf(r)).not.toContain('after_lock');
  });

  test('a night session of the last day is judged by its start month', () => {
    const events = [
      ev('start', '20:00', { date: '2026-01-31' }),
      ev('end', '02:00', { date: '2026-02-01', receivedAt: at('2026-02-03', '12:00') }),
    ];
    const r = deriveTimeEntries(
      events,
      [],
      rulesAt({ lockedAt: locked, now: at('2026-02-05', '12:00') }),
    );
    expect(flagsOf(r)).toContain('after_lock');
  });
});

describe('corrections', () => {
  const adjust = (o: Partial<Extract<TimeCorrectionInput, { kind: 'adjust' }>> = {}) =>
    ({
      id: 'c1',
      createdAt: at('2026-01-13', '10:00'),
      kind: 'adjust',
      entryKey: 'start-1',
      startAt: at(day, '09:00'),
      endAt: at(day, '17:00'),
      breaks: [{ start: at(day, '12:00'), end: at(day, '12:30') }],
      ...o,
    }) satisfies TimeCorrectionInput;
  const open = { ...ev('start', '09:00'), id: 'start-1' };

  test('adjust closes an open session and drops drift flags', () => {
    const drifted = { ...open, skewMs: dayMs() };
    const r = deriveTimeEntries([drifted], [day9to17], rulesAt(), [adjust()]);
    expect(r.entries[0]).toMatchObject({
      endAt: at(day, '17:00'),
      correctionId: 'c1',
      workedMinutes: 450,
      state: 'out',
      flags: [],
    });
  });

  test('without the correction the same session is flagged', () => {
    const r = deriveTimeEntries([{ ...open, skewMs: dayMs() }], [day9to17], rulesAt());
    expect(flagsOf(r)).toEqual(['missing_clock_out', 'missing_break', 'clock_drift']);
  });

  test('the later adjust wins', () => {
    const later = adjust({
      id: 'c2',
      createdAt: at('2026-01-13', '11:00'),
      endAt: at(day, '16:00'),
      breaks: [],
    });
    const r = deriveTimeEntries([open], [day9to17], rulesAt(), [later, adjust()]);
    expect(r.entries[0]).toMatchObject({ correctionId: 'c2', workedMinutes: 420 });
  });

  test('add creates an entry keyed by the correction and clears the no-show', () => {
    const add: TimeCorrectionInput = {
      id: 'add-1',
      createdAt: at('2026-01-13', '10:00'),
      kind: 'add',
      entryKey: null,
      startAt: at(day, '09:00'),
      endAt: at(day, '17:00'),
      breaks: [{ start: at(day, '12:00'), end: at(day, '12:30') }],
    };
    const r = deriveTimeEntries([], [day9to17], rulesAt(), [add]);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({
      key: 'add-1',
      shiftIds: [day9to17.id],
      eventIds: [],
      correctionId: 'add-1',
      flags: [],
    });
    expect(r.noShows).toEqual([]);
  });

  test('an adjust of an added entry replaces it; a void of it removes it', () => {
    const add: TimeCorrectionInput = {
      id: 'add-1',
      createdAt: at('2026-01-13', '10:00'),
      kind: 'add',
      entryKey: null,
      startAt: at(day, '09:00'),
      endAt: at(day, '17:00'),
      breaks: [],
    };
    const change = adjust({
      id: 'c9',
      entryKey: 'add-1',
      createdAt: at('2026-01-13', '11:00'),
      endAt: at(day, '15:00'),
      breaks: [],
    });
    const r = deriveTimeEntries([], [], rulesAt(), [add, change]);
    expect(r.entries[0]).toMatchObject({ key: 'add-1', correctionId: 'c9', workedMinutes: 360 });
    const voided: TimeCorrectionInput = {
      id: 'v1',
      createdAt: at('2026-01-13', '12:00'),
      kind: 'void',
      entryKey: 'add-1',
    };
    expect(deriveTimeEntries([], [], rulesAt(), [add, change, voided]).entries).toEqual([]);
  });

  test('void removes the entry and its shift becomes a no-show', () => {
    const voided: TimeCorrectionInput = {
      id: 'v1',
      createdAt: at('2026-01-13', '10:00'),
      kind: 'void',
      entryKey: 'start-1',
    };
    const r = deriveTimeEntries([open, ev('end', '17:00')], [day9to17], rulesAt(), [voided]);
    expect(r.entries).toEqual([]);
    expect(r.noShows).toHaveLength(1);
  });

  test('a correction for an unknown entry is ignored', () => {
    const r = deriveTimeEntries([], [], rulesAt(), [adjust({ entryKey: 'nope' })]);
    expect(r.entries).toEqual([]);
    expect(r.unmatchedCorrectionIds).toEqual(['c1']);
  });

  test('corrected entries are still checked for flags', () => {
    const short = adjust({ endAt: at(day, '16:00'), breaks: [] });
    const r = deriveTimeEntries([open], [day9to17], rulesAt(), [short]);
    expect(flagsOf(r)).toEqual(['early_leave', 'missing_break']);
  });

  test('a corrected entry keeps after_lock from its events', () => {
    const late = { ...open, receivedAt: at('2026-02-05', '08:00') };
    const locked = new Map([['2026-01', at('2026-02-03', '10:00')]]);
    const r = deriveTimeEntries([late], [day9to17], rulesAt({ lockedAt: locked }), [adjust()]);
    expect(flagsOf(r)).toEqual(['after_lock']);
  });
});

function dayMs(): number {
  return 86_400_000;
}

describe('unplannedSummary', () => {
  test.each([
    [120, [{ decision: 'approve', minutes: 120 }], 120, 0, 0, 'approved'],
    [60, [{ decision: 'approve', minutes: 120 }], 60, 0, 0, 'approved'],
    [90, [{ decision: 'approve', minutes: 60 }], 60, 0, 30, 'mixed'],
    [0, [{ decision: 'approve', minutes: 60 }], 0, 0, 0, 'none'],
    [0, [], 0, 0, 0, 'none'],
    [45, [], 0, 0, 45, 'pending'],
    [45, [{ decision: 'reject', minutes: 45 }], 0, 45, 0, 'rejected'],
    [
      100,
      [
        { decision: 'approve', minutes: 60 },
        { decision: 'reject', minutes: 40 },
      ],
      60,
      40,
      0,
      'mixed',
    ],
    [
      100,
      [
        { decision: 'approve', minutes: 60 },
        { decision: 'reject', minutes: 60 },
      ],
      60,
      40,
      0,
      'mixed',
    ],
    [100, [{ decision: 'reject', minutes: 30 }], 0, 30, 70, 'mixed'],
  ] as const)('%i minutes with %j', (unplanned, decisions, approved, rejected, pending, status) => {
    expect(unplannedSummary(unplanned, decisions)).toEqual({
      approvedMinutes: approved,
      rejectedMinutes: rejected,
      pendingMinutes: pending,
      status,
    });
  });
});

describe('clock state helpers', () => {
  test.each([
    ['out', ['start']],
    ['working', ['pause', 'end']],
    ['paused', ['resume', 'end']],
  ] as const)('allowedTimeEvents(%s)', (state, expected) => {
    expect(allowedTimeEvents(state)).toEqual(expected);
  });

  test('no entries means out', () => {
    expect(
      currentClockState({
        entries: [],
        noShows: [],
        ignoredEventIds: [],
        unmatchedCorrectionIds: [],
      }),
    ).toEqual({
      state: 'out',
      since: null,
    });
  });

  test('a closed session means out', () => {
    expect(
      currentClockState(deriveTimeEntries(session('09:00', '10:00'), [], rulesAt())).state,
    ).toBe('out');
  });
});

describe('rule sets', () => {
  test('lookup', () => {
    expect(timeRecordingRulesFor('DE', '2026-01-01').breakBlockMinutes).toBe(15);
    expect(() => timeRecordingRulesFor('DE', '2025-12-31')).toThrow(RangeError);
    expect(() => timeRecordingRulesFor('XX', '2026-01-01')).toThrow(RangeError);
  });

  test('defaults are frozen', () => {
    expect(Object.isFrozen(timeTrackingDefaults)).toBe(true);
    expect(timeTrackingDefaults).toEqual({
      driftToleranceMinutes: 2,
      offlineTrustHours: 72,
      missingClockOutGraceMinutes: 120,
      punctualityToleranceMinutes: 5,
    });
  });
});

describe('review fixes', () => {
  const d13 = '2026-01-13';
  const s12 = shift('09:00', '17:00');
  const s13 = shift('09:00', '17:00', { date: d13 });

  test.each(['2026-01-13T18:00', '2026-01-20T18:00'])(
    'a forgotten session does not absorb the next day (now %s)',
    (nowText) => {
      const [nowDate = '', nowTime = ''] = nowText.split('T');
      const events = [
        ev('start', '09:00'),
        ev('start', '08:55', { date: d13 }),
        ev('end', '17:00', { date: d13 }),
      ];
      const r = deriveTimeEntries(events, [s12, s13], rulesAt({ now: at(nowDate, nowTime) }));
      const [a, b] = r.entries;
      expect(a?.shiftIds).toEqual([s12.id]);
      expect(a?.endAt).toBeNull();
      expect(a?.workedMinutes).toBe(600);
      expect(a?.plannedOverlapMinutes).toBe(450);
      expect(a?.flags).toContain('missing_clock_out');
      expect(b?.shiftIds).toEqual([s13.id]);
      expect(b?.plannedOverlapMinutes).toBe(450);
      expect(b?.unplannedMinutes).toBe(35);
      expect(b?.flags).not.toContain('late_start');
      expect(r.noShows).toEqual([]);
    },
  );

  test.each(['10:00', '14:00', '20:00'])('split shifts: same deadline at now %s', (time) => {
    const shifts = [shift('09:00', '12:00'), shift('14:30', '22:00', { plannedBreakMinutes: 0 })];
    const r = deriveTimeEntries([ev('start', '09:00')], shifts, rulesAt({ now: at(day, time) }));
    expect(r.entries[0]?.flags).not.toContain('missing_clock_out');
    expect(currentClockState(r).state).toBe('working');
    const late = deriveTimeEntries(
      [ev('start', '09:00')],
      shifts,
      rulesAt({ now: at('2026-01-13', '00:01') }),
    );
    expect(late.entries[0]?.flags).toContain('missing_clock_out');
  });

  test('a pause before a later split shift does not make the session forgotten', () => {
    const shifts = [shift('09:00', '12:00'), shift('14:30', '22:00')];
    const r = deriveTimeEntries(
      [ev('start', '09:00'), ev('pause', '14:10'), ev('resume', '14:40')],
      shifts,
      rulesAt({ now: at(day, '15:00') }),
    );
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]?.state).toBe('working');
    expect(r.ignoredEventIds).toEqual([]);
  });

  describe('after_lock across the month end', () => {
    const lock = new Map([['2026-01', toInstant('2026-02-01', '00:00', zone)]]);
    const received = { receivedAt: at('2026-02-01', '02:05') };
    test('a night session started before the lock is not flagged', () => {
      const events = [
        ev('start', '20:00', { date: '2026-01-31' }),
        ev('end', '02:00', { date: '2026-02-01', ...received }),
      ];
      const r = deriveTimeEntries(
        events,
        [],
        rulesAt({ lockedAt: lock, now: at('2026-02-03', '12:00') }),
      );
      expect(flagsOf(r)).not.toContain('after_lock');
    });
    test('a session that starts after the lock is flagged', () => {
      const events = [
        ev('start', '00:30', { date: '2026-02-01', receivedAt: at('2026-02-01', '00:31') }),
        ev('end', '06:00', { date: '2026-02-01' }),
      ];
      const r = deriveTimeEntries(
        events,
        [],
        rulesAt({ lockedAt: lock, now: at('2026-02-03', '12:00') }),
      );
      expect(r.entries[0]?.workDate).toBe('2026-02-01');
      const jan = new Map([['2026-02', toInstant('2026-02-01', '00:00', zone)]]);
      expect(
        flagsOf(
          deriveTimeEntries(events, [], rulesAt({ lockedAt: jan, now: at('2026-02-03', '12:00') })),
        ),
      ).toContain('after_lock');
    });
    test('a session that ends far beyond the bound is flagged', () => {
      const start = {
        ...ev('start', '20:00', { date: '2026-01-31' }),
        id: 'k-start',
        receivedAt: at('2026-02-01', '13:30'),
      };
      const stretch: TimeCorrectionInput = {
        id: 'c-long',
        createdAt: at('2026-02-01', '14:00'),
        kind: 'adjust',
        entryKey: 'k-start',
        startAt: at('2026-01-31', '20:00'),
        endAt: at('2026-02-01', '13:00'),
        breaks: [],
      };
      const r = deriveTimeEntries(
        [start],
        [],
        rulesAt({ lockedAt: lock, now: at('2026-02-03', '12:00') }),
        [stretch],
      );
      expect(flagsOf(r)).toContain('after_lock');
    });
    test('a session that ended before the lock but arrived after it is flagged', () => {
      const events = [
        ev('start', '20:00', { date: '2026-01-30' }),
        ev('end', '23:00', { date: '2026-01-30', receivedAt: at('2026-02-01', '08:00') }),
      ];
      const r = deriveTimeEntries(
        events,
        [],
        rulesAt({ lockedAt: lock, now: at('2026-02-03', '12:00') }),
      );
      expect(flagsOf(r)).toContain('after_lock');
    });
  });

  test('events with equal times are ordered start, pause, resume, end before ids', () => {
    const start = { ...ev('start', '09:00'), id: 'z-start' };
    const end = { ...ev('end', '09:00'), id: 'a-end' };
    const r = deriveTimeEntries([end, start], [], rulesAt());
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]?.endAt).toEqual(at(day, '09:00'));
    expect(r.ignoredEventIds).toEqual([]);
  });

  test('the same event passed twice is used once and not ignored', () => {
    const start = ev('start', '09:00');
    const end = ev('end', '17:00');
    const r = deriveTimeEntries([start, end, start, end], [], rulesAt());
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]?.eventIds).toEqual([start.id, end.id]);
    expect(r.ignoredEventIds).toEqual([]);
  });

  test('an unmatched adjust and void are reported, matched ones are not', () => {
    const open = { ...ev('start', '09:00'), id: 'k1' };
    const fix = (id: string, entryKey: string): TimeCorrectionInput => ({
      id,
      createdAt: at(d13, '08:00'),
      kind: 'void',
      entryKey,
    });
    const r = deriveTimeEntries([open], [], rulesAt(), [fix('c-ok', 'k1'), fix('c-bad', 'zzz')]);
    expect(r.unmatchedCorrectionIds).toEqual(['c-bad']);
  });
});
