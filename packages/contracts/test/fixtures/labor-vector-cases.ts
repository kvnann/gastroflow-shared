import { addDays, type LaborShift } from '@kvnann/gastroflow-domain';

/** One curated scenario; the expected violations are computed by the domain at generation time. */
export interface LaborVectorCase {
  name: string;
  /** Birth date the case derives `adultFrom` / `relaxedFrom` from; `null` = unknown, counts as adult. */
  birthDate: string | null;
  candidate: LaborShift;
  others: LaborShift[];
}

const shift = (o: Partial<LaborShift>): LaborShift => ({
  id: 'c',
  storeId: 'A',
  date: '2026-12-14',
  startTime: '09:00',
  endTime: '17:00',
  plannedBreakMinutes: 30,
  timeZone: 'Europe/Berlin',
  restMinutes: 660,
  ...o,
});
const adult = '1990-05-01';
const minor17 = '2009-06-01';
const week = (
  ids: string,
  dates: string[],
  startTime: string,
  endTime: string,
  plannedBreakMinutes: number,
): LaborShift[] =>
  dates.map((date, i) =>
    shift({ id: `${ids}${String(i)}`, date, startTime, endTime, plannedBreakMinutes }),
  );
const workDays = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
const sundays = (n: number): LaborShift[] =>
  Array.from({ length: n }, (_, i) =>
    shift({
      id: `su${String(i)}`,
      date: addDays('2026-01-04', 7 * i),
      startTime: '10:00',
      endTime: '14:00',
      plannedBreakMinutes: 0,
    }),
  );
const night = shift({ id: 'n', startTime: '18:00', endTime: '02:00' });
const next = { date: '2026-12-15', plannedBreakMinutes: 0 };

export const laborVectorCases: LaborVectorCase[] = [
  {
    name: 'daily: 10 h of work pass',
    birthDate: adult,
    candidate: shift({ startTime: '08:00', endTime: '18:45', plannedBreakMinutes: 45 }),
    others: [],
  },
  {
    name: 'daily: 10 h 15 fail',
    birthDate: adult,
    candidate: shift({ startTime: '08:00', endTime: '19:00', plannedBreakMinutes: 45 }),
    others: [],
  },
  {
    name: 'daily: work is summed across stores of one date',
    birthDate: adult,
    candidate: shift({ startTime: '15:00', endTime: '21:00', plannedBreakMinutes: 0 }),
    others: [
      shift({
        id: 'b1',
        storeId: 'B',
        startTime: '06:00',
        endTime: '11:00',
        plannedBreakMinutes: 0,
      }),
    ],
  },
  {
    name: 'daily: split shifts on one date are summed',
    birthDate: adult,
    candidate: shift({ startTime: '17:00', endTime: '23:00', plannedBreakMinutes: 30 }),
    others: [shift({ id: 'm', startTime: '06:00', endTime: '11:30', plannedBreakMinutes: 0 })],
  },
  {
    name: 'rest: after a shift ending past midnight, 600 min',
    birthDate: adult,
    candidate: shift({ ...next, startTime: '12:00', endTime: '16:00' }),
    others: [night],
  },
  {
    name: 'rest: after a shift ending past midnight, 660 min',
    birthDate: adult,
    candidate: shift({ ...next, startTime: '13:00', endTime: '17:00' }),
    others: [night],
  },
  {
    name: 'rest: the larger rest setting of two stores applies',
    birthDate: adult,
    candidate: shift({ ...next, startTime: '12:00', endTime: '16:00', restMinutes: 600 }),
    others: [
      shift({ id: 'n', storeId: 'B', startTime: '18:00', endTime: '02:00', restMinutes: 660 }),
    ],
  },
  {
    name: 'rest: both stores at the legal minimum of 600',
    birthDate: adult,
    candidate: shift({ ...next, startTime: '12:00', endTime: '16:00', restMinutes: 600 }),
    others: [
      shift({ id: 'n', storeId: 'B', startTime: '18:00', endTime: '02:00', restMinutes: 600 }),
    ],
  },
  {
    name: 'rest: a store setting below the legal minimum is raised to 600',
    birthDate: adult,
    candidate: shift({ ...next, startTime: '11:59', endTime: '16:00', restMinutes: 300 }),
    others: [
      shift({ id: 'n', storeId: 'B', startTime: '18:00', endTime: '02:00', restMinutes: 300 }),
    ],
  },
  {
    name: 'rest: split shifts on one date never violate rest',
    birthDate: adult,
    candidate: shift({ startTime: '20:00', endTime: '23:00', plannedBreakMinutes: 0 }),
    others: [shift({ id: 'm', startTime: '06:00', endTime: '10:00', plannedBreakMinutes: 0 })],
  },
  {
    name: 'rest: spring-forward night counts real minutes',
    birthDate: adult,
    candidate: shift({
      date: '2026-03-29',
      startTime: '10:00',
      endTime: '14:00',
      plannedBreakMinutes: 0,
    }),
    others: [
      shift({
        id: 'e',
        date: '2026-03-28',
        startTime: '18:00',
        endTime: '23:00',
        plannedBreakMinutes: 0,
      }),
    ],
  },
  {
    name: 'rest: autumn change day, exactly 660 real minutes',
    birthDate: adult,
    candidate: shift({
      date: '2026-10-25',
      startTime: '09:00',
      endTime: '13:00',
      plannedBreakMinutes: 0,
    }),
    others: [
      shift({
        id: 'e',
        date: '2026-10-24',
        startTime: '18:00',
        endTime: '23:00',
        plannedBreakMinutes: 0,
      }),
    ],
  },
  {
    name: 'rest: autumn change day, 659 real minutes',
    birthDate: adult,
    candidate: shift({
      date: '2026-10-25',
      startTime: '08:59',
      endTime: '13:00',
      plannedBreakMinutes: 0,
    }),
    others: [
      shift({
        id: 'e',
        date: '2026-10-24',
        startTime: '18:00',
        endTime: '23:00',
        plannedBreakMinutes: 0,
      }),
    ],
  },
  {
    name: 'rest: other store in another time zone',
    birthDate: adult,
    candidate: shift({ ...next, startTime: '09:00', endTime: '13:00' }),
    others: [
      shift({
        id: 'l',
        storeId: 'L',
        timeZone: 'Europe/London',
        startTime: '18:00',
        endTime: '23:00',
        plannedBreakMinutes: 30,
      }),
    ],
  },
  {
    name: 'overlap: another store',
    birthDate: adult,
    candidate: shift({}),
    others: [
      shift({
        id: 'b1',
        storeId: 'B',
        startTime: '16:00',
        endTime: '18:00',
        plannedBreakMinutes: 0,
      }),
    ],
  },
  {
    name: 'overlap: touching shifts do not overlap',
    birthDate: adult,
    candidate: shift({}),
    others: [
      shift({
        id: 'b2',
        storeId: 'B',
        startTime: '17:00',
        endTime: '18:00',
        plannedBreakMinutes: 0,
      }),
    ],
  },
  {
    name: 'overlap: across midnight',
    birthDate: adult,
    candidate: shift({ ...next, startTime: '01:00', endTime: '05:00' }),
    others: [shift({ id: 'n', startTime: '22:00', endTime: '02:00' })],
  },
  {
    name: 'overlap: touching across midnight',
    birthDate: adult,
    candidate: shift({ ...next, startTime: '02:00', endTime: '06:00' }),
    others: [shift({ id: 'n', startTime: '22:00', endTime: '02:00' })],
  },
  {
    name: 'overlap: ties are ordered by shift id',
    birthDate: adult,
    candidate: shift({ id: 'z' }),
    others: [
      shift({
        id: 'b',
        storeId: 'C',
        startTime: '10:00',
        endTime: '11:00',
        plannedBreakMinutes: 0,
      }),
      shift({
        id: 'a',
        storeId: 'B',
        startTime: '10:00',
        endTime: '11:00',
        plannedBreakMinutes: 0,
      }),
    ],
  },
  {
    name: 'others: the candidate listed among the others is ignored',
    birthDate: adult,
    candidate: shift({}),
    others: [shift({})],
  },
  {
    name: 'others: a zero-length shift in the spring gap is skipped',
    birthDate: adult,
    candidate: shift({}),
    others: [
      shift({
        id: 'gap',
        date: '2026-03-29',
        startTime: '02:30',
        endTime: '03:00',
        plannedBreakMinutes: 0,
      }),
    ],
  },
  {
    name: 'break: adult 09:00-15:30 with 30 passes',
    birthDate: adult,
    candidate: shift({ startTime: '09:00', endTime: '15:30', plannedBreakMinutes: 30 }),
    others: [],
  },
  {
    name: 'break: adult 09:00-15:30 without break needs 30',
    birthDate: adult,
    candidate: shift({ startTime: '09:00', endTime: '15:30', plannedBreakMinutes: 0 }),
    others: [],
  },
  {
    name: 'break: adult 09:00-16:00 with 15 needs 30',
    birthDate: adult,
    candidate: shift({ startTime: '09:00', endTime: '16:00', plannedBreakMinutes: 15 }),
    others: [],
  },
  {
    name: 'break: adult 08:00-18:30 with 30 needs 45',
    birthDate: adult,
    candidate: shift({ startTime: '08:00', endTime: '18:30', plannedBreakMinutes: 30 }),
    others: [],
  },
  {
    name: 'break: adult 540 work minutes need only 30',
    birthDate: adult,
    candidate: shift({ startTime: '08:00', endTime: '17:30', plannedBreakMinutes: 30 }),
    others: [],
  },
  {
    name: 'break: minor 270 work minutes need none',
    birthDate: minor17,
    candidate: shift({ startTime: '09:00', endTime: '13:30', plannedBreakMinutes: 0 }),
    others: [],
  },
  {
    name: 'break: minor 271 work minutes need 30',
    birthDate: minor17,
    candidate: shift({ startTime: '09:00', endTime: '13:31', plannedBreakMinutes: 0 }),
    others: [],
  },
  {
    name: 'break: minor 360 work minutes with 30 pass',
    birthDate: minor17,
    candidate: shift({ startTime: '09:00', endTime: '15:30', plannedBreakMinutes: 30 }),
    others: [],
  },
  {
    name: 'break: minor 361 work minutes need 60',
    birthDate: minor17,
    candidate: shift({ startTime: '09:00', endTime: '15:31', plannedBreakMinutes: 30 }),
    others: [],
  },
  {
    name: 'minor: 8 h per day',
    birthDate: minor17,
    candidate: shift({ startTime: '09:00', endTime: '18:15', plannedBreakMinutes: 60 }),
    others: [],
  },
  {
    name: 'minor: rest of 660 is too short',
    birthDate: minor17,
    candidate: shift({ ...next, startTime: '09:00', endTime: '13:00' }),
    others: [shift({ id: 'l', startTime: '14:00', endTime: '22:00', plannedBreakMinutes: 60 })],
  },
  {
    name: 'minor: rest of exactly 720 passes',
    birthDate: minor17,
    candidate: shift({ ...next, startTime: '08:00', endTime: '12:00' }),
    others: [shift({ id: 'l', startTime: '14:00', endTime: '20:00' })],
  },
  {
    name: 'minor: age 15 on the date, evening shift past 20:00',
    birthDate: '2010-12-15',
    candidate: shift({ startTime: '16:00', endTime: '22:00' }),
    others: [],
  },
  {
    name: 'minor: age 16 on the date, evening shift until 22:00',
    birthDate: '2010-12-15',
    candidate: shift({ date: '2026-12-15', startTime: '16:00', endTime: '22:00' }),
    others: [],
  },
  {
    name: 'minor: age 15, shift ending exactly 20:00',
    birthDate: '2010-12-15',
    candidate: shift({ startTime: '12:00', endTime: '20:00', plannedBreakMinutes: 60 }),
    others: [],
  },
  {
    name: 'minor: age 17, shift ending 22:15',
    birthDate: minor17,
    candidate: shift({ startTime: '16:15', endTime: '22:15' }),
    others: [],
  },
  {
    name: 'minor: age 17, start before 06:00',
    birthDate: minor17,
    candidate: shift({ startTime: '05:30', endTime: '10:00', plannedBreakMinutes: 0 }),
    others: [],
  },
  {
    name: 'minor: overnight shift is past the window',
    birthDate: minor17,
    candidate: shift({ startTime: '18:00', endTime: '02:00', plannedBreakMinutes: 60 }),
    others: [],
  },
  {
    name: 'minor: 40 h and 5 days per week',
    birthDate: minor17,
    candidate: shift({
      date: '2026-12-19',
      startTime: '10:00',
      endTime: '12:00',
      plannedBreakMinutes: 0,
    }),
    others: week('w', workDays, '09:00', '18:00', 60),
  },
  {
    name: 'minor: turning 18 on the shift date lifts the minor rules',
    birthDate: '2008-12-15',
    candidate: shift({
      date: '2026-12-15',
      startTime: '08:00',
      endTime: '18:45',
      plannedBreakMinutes: 45,
    }),
    others: [],
  },
  {
    name: 'minor: the day before turning 18 the minor rules apply',
    birthDate: '2008-12-15',
    candidate: shift({
      date: '2026-12-14',
      startTime: '08:00',
      endTime: '18:45',
      plannedBreakMinutes: 45,
    }),
    others: [],
  },
  {
    name: 'weekly: more than 48 h in a week is a soft warning',
    birthDate: adult,
    candidate: shift({
      date: '2026-12-19',
      startTime: '09:00',
      endTime: '11:00',
      plannedBreakMinutes: 0,
    }),
    others: week('w', workDays, '08:00', '18:45', 45),
  },
  {
    name: 'weekly: shifts of the next ISO week are not counted',
    birthDate: adult,
    candidate: shift({
      date: '2026-12-20',
      startTime: '09:00',
      endTime: '11:00',
      plannedBreakMinutes: 0,
    }),
    others: [
      ...week('w', workDays.slice(0, 4), '08:00', '18:45', 45),
      shift({
        id: 'mon',
        date: '2026-12-21',
        startTime: '08:00',
        endTime: '18:45',
        plannedBreakMinutes: 45,
      }),
    ],
  },
  {
    name: 'sundays: 14 free Sundays projected',
    birthDate: adult,
    candidate: shift({
      date: '2026-12-20',
      startTime: '10:00',
      endTime: '14:00',
      plannedBreakMinutes: 0,
    }),
    others: sundays(37),
  },
  {
    name: 'sundays: 15 free Sundays projected',
    birthDate: adult,
    candidate: shift({
      date: '2026-12-20',
      startTime: '10:00',
      endTime: '14:00',
      plannedBreakMinutes: 0,
    }),
    others: sundays(36),
  },
  {
    name: 'dst: spring-forward gap shift has no length',
    birthDate: adult,
    candidate: shift({
      date: '2026-03-29',
      startTime: '02:30',
      endTime: '03:00',
      plannedBreakMinutes: 0,
    }),
    others: [],
  },
  {
    name: 'dst: night shift on the spring change lasts 420 minutes',
    birthDate: adult,
    candidate: shift({
      date: '2026-03-28',
      startTime: '22:00',
      endTime: '06:00',
      plannedBreakMinutes: 30,
    }),
    others: [],
  },
  {
    name: 'dst: night shift on the autumn change lasts 540 minutes',
    birthDate: adult,
    candidate: shift({
      date: '2026-10-24',
      startTime: '22:00',
      endTime: '06:00',
      plannedBreakMinutes: 30,
    }),
    others: [],
  },
  {
    name: 'dst: autumn night shift with 45 minute break',
    birthDate: adult,
    candidate: shift({
      date: '2026-10-24',
      startTime: '22:00',
      endTime: '06:00',
      plannedBreakMinutes: 45,
    }),
    others: [],
  },
];

/** Wall-clock times converted to instants, covering gaps, ambiguous hours and other zones. */
export const instantCases: { date: string; time: string; timeZone: string }[] = [
  { date: '2026-07-01', time: '09:00', timeZone: 'Europe/Berlin' },
  { date: '2026-12-14', time: '09:00', timeZone: 'Europe/Berlin' },
  { date: '2026-03-29', time: '01:59', timeZone: 'Europe/Berlin' },
  { date: '2026-03-29', time: '02:00', timeZone: 'Europe/Berlin' },
  { date: '2026-03-29', time: '02:30', timeZone: 'Europe/Berlin' },
  { date: '2026-03-29', time: '03:00', timeZone: 'Europe/Berlin' },
  { date: '2026-10-25', time: '01:59', timeZone: 'Europe/Berlin' },
  { date: '2026-10-25', time: '02:00', timeZone: 'Europe/Berlin' },
  { date: '2026-10-25', time: '02:30', timeZone: 'Europe/Berlin' },
  { date: '2026-10-25', time: '03:00', timeZone: 'Europe/Berlin' },
  { date: '2026-03-28', time: '00:00', timeZone: 'Europe/Berlin' },
  { date: '2026-12-31', time: '23:59', timeZone: 'Europe/Berlin' },
  { date: '2026-12-14', time: '12:00', timeZone: 'Europe/London' },
  { date: '2026-07-01', time: '12:00', timeZone: 'Europe/London' },
  { date: '2026-03-08', time: '02:30', timeZone: 'America/New_York' },
  { date: '2026-11-01', time: '01:30', timeZone: 'America/New_York' },
  { date: '2026-06-15', time: '08:00', timeZone: 'UTC' },
];

/** Spans (shift length in minutes) fed to `suggestedBreakMinutes`. */
export const breakSpans: number[] = [
  0, 240, 270, 271, 300, 330, 360, 361, 390, 420, 450, 480, 510, 540, 541, 570, 585, 600, 630, 660,
];
