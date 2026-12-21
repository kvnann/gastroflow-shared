import { parts } from './date-parts.js';
import { requiredBreakMinutes } from './labor-rules.js';
import type { LaborRuleSet } from './labor-rule-sets.js';
import type { TimeRecordingRuleSet } from './time-recording-rule-sets.js';
import { deepFreeze } from './deep-freeze.js';
import { addDays, localDateTime, toInstant } from './time.js';

const minuteMs = 60_000;

/** Product defaults (not law) for time tracking; stores can override the two tolerances. */
export const timeTrackingDefaults = deepFreeze({
  driftToleranceMinutes: 2,
  offlineTrustHours: 72,
  missingClockOutGraceMinutes: 120,
  punctualityToleranceMinutes: 5,
});

/** Clock actions a worker can record. */
export const timeEventTypes = ['start', 'pause', 'resume', 'end'] as const;
/** A clock action. */
export type TimeEventType = (typeof timeEventTypes)[number];

/** Clock state of a worker. */
export const clockStates = ['out', 'working', 'paused'] as const;
/** A clock state. */
export type ClockState = (typeof clockStates)[number];

/** Flags on a derived entry, in report order. */
export const timeFlags = [
  'late_start',
  'early_leave',
  'missing_clock_out',
  'missing_break',
  'worked_without_shift',
  'clock_drift',
  'late_sync',
  'after_lock',
] as const;
/** A flag on a derived entry. */
export type TimeFlag = (typeof timeFlags)[number];

/** A recorded clock event; `effectiveAt` already has the clock-drift correction applied. */
export interface TimeEventInput {
  id: string;
  type: TimeEventType;
  occurredAt: Date;
  effectiveAt: Date;
  receivedAt: Date;
  offline: boolean;
  /** Server receive time minus the tablet's send time of the batch, in milliseconds. */
  skewMs: number;
}

/** A published shift of the member in the store. */
export interface PlannedShift {
  id: string;
  date: string;
  start: Date;
  end: Date;
  plannedBreakMinutes: number;
}

interface CorrectionTimes {
  startAt: Date;
  endAt: Date;
  breaks: readonly { start: Date; end: Date }[];
}

/** A manager correction over one session; the latest correction per entry key wins. */
export type TimeCorrectionInput = { id: string; createdAt: Date } & (
  | ({ kind: 'adjust'; entryKey: string } & CorrectionTimes)
  | ({ kind: 'add'; entryKey: null } & CorrectionTimes)
  | { kind: 'void'; entryKey: string }
);

/** Inputs of the derivation besides events, shifts and corrections. */
export interface DerivationRules {
  timeZone: string;
  now: Date;
  labor: LaborRuleSet;
  recording: TimeRecordingRuleSet;
  minor: boolean;
  missingClockOutGraceMinutes: number;
  punctualityToleranceMinutes: number;
  driftToleranceMinutes: number;
  offlineTrustHours: number;
  /** Lock instant per month (`YYYY-MM`). */
  lockedAt: ReadonlyMap<string, Date>;
}

/** One work session with its pauses, plan overlap and flags. */
export interface DerivedTimeEntry {
  key: string;
  workDate: string;
  startAt: Date;
  endAt: Date | null;
  breaks: { start: Date; end: Date | null }[];
  state: ClockState;
  workedMinutes: number;
  breakMinutes: number;
  shiftIds: string[];
  plannedMinutes: number;
  plannedOverlapMinutes: number;
  unplannedMinutes: number;
  unplannedSegments: { start: Date; end: Date; minutes: number }[];
  flags: TimeFlag[];
  eventIds: string[];
  correctionId: string | null;
}

/** Result of {@link deriveTimeEntries}. */
export interface DerivedTimeEntries {
  entries: DerivedTimeEntry[];
  noShows: { shiftId: string; date: string }[];
  ignoredEventIds: string[];
  /** Ids of `adjust` and `void` corrections whose entry key matches no entry. */
  unmatchedCorrectionIds: string[];
}

interface Session {
  key: string;
  start: number;
  end: number | null;
  breaks: { start: number; end: number | null }[];
  events: TimeEventInput[];
  forgotten: boolean;
  correctionId: string | null;
}

type Interval = [number, number];

function overlap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The instant a clock event is evaluated at: the tablet time shifted by the batch skew when the
 * skew exceeds the tolerance, otherwise the tablet time.
 */
export function effectiveEventTime(
  occurredAt: Date,
  skewMs: number,
  driftToleranceMinutes: number,
): Date {
  return Math.abs(skewMs) > driftToleranceMinutes * minuteMs
    ? new Date(occurredAt.getTime() + skewMs)
    : occurredAt;
}

/** Actions the kiosk offers in a clock state. */
export function allowedTimeEvents(state: ClockState): TimeEventType[] {
  if (state === 'out') return ['start'];
  if (state === 'working') return ['pause', 'end'];
  return ['resume', 'end'];
}

/**
 * Clock state of the member: the latest entry that is open and not overdue. `since` is the
 * session start, or the pause start while paused.
 */
export function currentClockState(result: DerivedTimeEntries): {
  state: ClockState;
  since: Date | null;
} {
  for (let i = result.entries.length - 1; i >= 0; i--) {
    const entry = result.entries[i];
    if (entry?.endAt !== null || entry.flags.includes('missing_clock_out')) continue;
    if (entry.state === 'paused') {
      const open = entry.breaks.find((b) => b.end === null);
      return { state: 'paused', since: open?.start ?? entry.startAt };
    }
    return { state: 'working', since: entry.startAt };
  }
  return { state: 'out', since: null };
}

/**
 * Splits unplanned minutes into approved, rejected and pending. Decisions are capped at the
 * current unplanned minutes, approved first, so a later correction never pays more than worked.
 */
export function unplannedSummary(
  unplannedMinutes: number,
  decisions: readonly { decision: 'approve' | 'reject'; minutes: number }[],
): {
  approvedMinutes: number;
  rejectedMinutes: number;
  pendingMinutes: number;
  status: 'none' | 'pending' | 'approved' | 'rejected' | 'mixed';
} {
  let approve = 0;
  let reject = 0;
  for (const d of decisions) {
    if (d.decision === 'approve') approve += d.minutes;
    else reject += d.minutes;
  }
  const approvedMinutes = Math.min(approve, unplannedMinutes);
  const rejectedMinutes = Math.min(reject, unplannedMinutes - approvedMinutes);
  const pendingMinutes = unplannedMinutes - approvedMinutes - rejectedMinutes;
  const present: ('approved' | 'rejected' | 'pending')[] = [];
  if (approvedMinutes > 0) present.push('approved');
  if (rejectedMinutes > 0) present.push('rejected');
  if (pendingMinutes > 0) present.push('pending');
  const status = present.length > 1 ? 'mixed' : (present[0] ?? 'none');
  return { approvedMinutes, rejectedMinutes, pendingMinutes, status };
}

const monthPattern = /^(\d{4})-(0[1-9]|1[0-2])$/;

function monthParts(month: string): [number, number] {
  const m = monthPattern.exec(month);
  if (!m) throw new RangeError(`Expected a month (YYYY-MM), got "${month}"`);
  return [Number(m[1]), Number(m[2])];
}

/** The month (`YYYY-MM`) of a `YYYY-MM-DD` date. */
export function monthOf(date: string): string {
  parts(date);
  return date.slice(0, 7);
}

function firstOfNextMonth(month: string): string {
  const [year, m] = monthParts(month);
  return m === 12
    ? `${String(year + 1).padStart(4, '0')}-01-01`
    : `${month.slice(0, 5)}${String(m + 1).padStart(2, '0')}-01`;
}

/** First and last calendar day of a month. */
export function monthRange(month: string): { from: string; to: string } {
  return { from: `${month}-01`, to: addDays(firstOfNextMonth(month), -1) };
}

/** The instant a month becomes lockable: local midnight at the start of the next month. */
export function monthLockDue(month: string, timeZone: string): Date {
  return toInstant(firstOfNextMonth(month), '00:00', timeZone);
}

/**
 * Derives work sessions, breaks, plan overlap and flags of one member in one store from clock
 * events (any order), the member's published shifts and manager corrections.
 */
export function deriveTimeEntries(
  events: readonly TimeEventInput[],
  shifts: readonly PlannedShift[],
  rules: DerivationRules,
  corrections: readonly TimeCorrectionInput[] = [],
): DerivedTimeEntries {
  const now = rules.now.getTime();
  const graceMs = rules.missingClockOutGraceMinutes * minuteMs;
  const maxDailyMs = rules.labor.adult.maxDailyMinutes * minuteMs;

  // Every shift starting inside the daily cap counts, so split shifts give the same deadline
  // whenever it is evaluated.
  const deadlineOf = (start: number): number => {
    const cap = start + maxDailyMs;
    let latest: number | null = null;
    for (const s of shifts) {
      const sEnd = s.end.getTime();
      if (sEnd > start && s.start.getTime() < cap) {
        latest = latest === null ? sEnd : Math.max(latest, sEnd);
      }
    }
    return latest ?? cap;
  };

  const unique = [...new Map(events.map((e) => [e.id, e])).values()];
  const sorted = unique.sort(
    (a, b) =>
      a.effectiveAt.getTime() - b.effectiveAt.getTime() ||
      timeEventTypes.indexOf(a.type) - timeEventTypes.indexOf(b.type) ||
      compareText(a.id, b.id),
  );
  const sessions: Session[] = [];
  const ignoredEventIds: string[] = [];
  let current: Session | null = null;
  for (const e of sorted) {
    const t = e.effectiveAt.getTime();
    if (current && t >= deadlineOf(current.start) + graceMs) {
      current.forgotten = true;
      current = null;
    }
    const lastBreak = current?.breaks[current.breaks.length - 1];
    const paused = lastBreak?.end === null;
    if (e.type === 'start' && !current) {
      current = {
        key: e.id,
        start: t,
        end: null,
        breaks: [],
        events: [e],
        forgotten: false,
        correctionId: null,
      };
      sessions.push(current);
    } else if (e.type === 'pause' && current && !paused) {
      current.breaks.push({ start: t, end: null });
      current.events.push(e);
    } else if (e.type === 'resume' && current && lastBreak && paused) {
      lastBreak.end = t;
      current.events.push(e);
    } else if (e.type === 'end' && current) {
      if (lastBreak && paused) lastBreak.end = t;
      current.end = t;
      current.events.push(e);
      current = null;
    } else {
      ignoredEventIds.push(e.id);
    }
  }

  const winners = new Map<string, TimeCorrectionInput>();
  const addIds = new Set<string>();
  for (const c of [...corrections].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || compareText(a.id, b.id),
  )) {
    if (c.kind === 'add') addIds.add(c.id);
    winners.set(c.kind === 'add' ? c.id : c.entryKey, c);
  }
  const applied: Session[] = [];
  const seen = new Set<string>();
  const corrected = (key: string, base: Session | null): Session | null => {
    const w = winners.get(key);
    if (!w) return base;
    if (w.kind === 'void') return null;
    return {
      key,
      start: w.startAt.getTime(),
      end: w.endAt.getTime(),
      breaks: w.breaks.map((b) => ({ start: b.start.getTime(), end: b.end.getTime() })),
      events: base?.events ?? [],
      forgotten: false,
      correctionId: w.id,
    };
  };
  for (const s of sessions) {
    seen.add(s.key);
    const result = corrected(s.key, s);
    if (result) applied.push(result);
  }
  for (const key of winners.keys()) {
    if (seen.has(key) || !addIds.has(key)) continue;
    const result = corrected(key, null);
    if (result) applied.push(result);
  }
  applied.sort((a, b) => a.start - b.start || compareText(a.key, b.key));

  const toleranceMs = rules.driftToleranceMinutes * minuteMs;
  const punctualMs = rules.punctualityToleranceMinutes * minuteMs;
  const trustMs = rules.offlineTrustHours * 60 * minuteMs;
  const remaining = new Map(
    shifts.map((s) => [
      s.id,
      Math.max(0, s.end.getTime() - s.start.getTime() - s.plannedBreakMinutes * minuteMs),
    ]),
  );

  interface Computed {
    entry: DerivedTimeEntry;
    start: number;
    effEnd: number;
    linked: PlannedShift[];
    rests: Interval[];
    flags: Set<TimeFlag>;
  }
  const computed: Computed[] = [];

  for (const [index, s] of applied.entries()) {
    // A forgotten session must not reach into the next session's time or later shifts.
    const open = Math.max(
      s.start,
      s.forgotten
        ? Math.min(now, deadlineOf(s.start) + graceMs, applied[index + 1]?.start ?? Infinity)
        : now,
    );
    const effEnd = s.end ?? open;
    const clamp = (v: number): number => Math.min(effEnd, Math.max(s.start, v));
    const worked: Interval[] = [];
    const rests: Interval[] = [];
    let cursor = s.start;
    for (const b of [...s.breaks].sort((x, y) => x.start - y.start)) {
      const bs = Math.max(cursor, clamp(b.start));
      const be = Math.max(bs, clamp(b.end ?? effEnd));
      if (bs > cursor) worked.push([cursor, bs]);
      if (be > bs) rests.push([bs, be]);
      cursor = be;
    }
    if (effEnd > cursor) worked.push([cursor, effEnd]);
    const workedMs = worked.reduce((sum, [a, b]) => sum + (b - a), 0);
    const breakMs = rests.reduce((sum, [a, b]) => sum + (b - a), 0);

    const linked = shifts
      .filter((sh) => sh.start.getTime() < effEnd && sh.end.getTime() > s.start)
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    let overlapMs = 0;
    for (const sh of linked) {
      const raw = worked.reduce(
        (sum, [a, b]) => sum + overlap(a, b, sh.start.getTime(), sh.end.getTime()),
        0,
      );
      const take = Math.min(raw, remaining.get(sh.id) ?? 0);
      remaining.set(sh.id, (remaining.get(sh.id) ?? 0) - take);
      overlapMs += take;
    }
    const segments: Interval[] = [];
    for (const [a, b] of worked) {
      let pieces: Interval[] = [[a, b]];
      for (const sh of linked) {
        const cutS = sh.start.getTime();
        const cutE = sh.end.getTime();
        pieces = pieces.flatMap(([p, q]): Interval[] =>
          overlap(p, q, cutS, cutE) === 0
            ? [[p, q]]
            : [
                ...(p < cutS ? [[p, cutS] as Interval] : []),
                ...(q > cutE ? [[cutE, q] as Interval] : []),
              ],
        );
      }
      segments.push(...pieces);
    }
    const workedMinutes = Math.round(workedMs / minuteMs);
    const plannedOverlapMinutes = Math.round(overlapMs / minuteMs);
    const workDate = localDateTime(new Date(s.start), rules.timeZone).date;
    const openBreak = s.breaks.some((b) => b.end === null) && s.end === null;

    const flags = new Set<TimeFlag>();
    if (linked.length === 0) flags.add('worked_without_shift');
    const deadline = deadlineOf(s.start);
    if (s.end === null && (s.forgotten || now >= deadline + graceMs))
      flags.add('missing_clock_out');
    if (s.correctionId === null) {
      if (s.events.some((e) => Math.abs(e.skewMs) > toleranceMs)) flags.add('clock_drift');
      if (
        s.events.some(
          (e) => e.offline && e.receivedAt.getTime() - e.effectiveAt.getTime() > trustMs,
        )
      ) {
        flags.add('late_sync');
      }
    }
    const lock = rules.lockedAt.get(monthOf(workDate))?.getTime();
    // A session running across the lock (month-end night shift) may be closed shortly after it;
    // only later receipts count as recorded after the lock.
    const acrossLock =
      lock !== undefined &&
      s.start < lock &&
      s.end !== null &&
      s.end > lock &&
      s.end <= lock + maxDailyMs + graceMs;
    if (lock !== undefined && !acrossLock && s.events.some((e) => e.receivedAt.getTime() > lock)) {
      flags.add('after_lock');
    }

    computed.push({
      start: s.start,
      effEnd,
      linked,
      rests,
      flags,
      entry: {
        key: s.key,
        workDate,
        startAt: new Date(s.start),
        endAt: s.end === null ? null : new Date(s.end),
        breaks: s.breaks.map((b) => ({
          start: new Date(b.start),
          end: b.end === null ? null : new Date(b.end),
        })),
        state: s.end !== null ? 'out' : openBreak ? 'paused' : 'working',
        workedMinutes,
        breakMinutes: Math.round(breakMs / minuteMs),
        shiftIds: linked.map((l) => l.id),
        plannedMinutes: linked.reduce(
          (sum, l) =>
            sum +
            Math.max(
              0,
              Math.round((l.end.getTime() - l.start.getTime()) / minuteMs) - l.plannedBreakMinutes,
            ),
          0,
        ),
        plannedOverlapMinutes,
        unplannedMinutes: workedMinutes - plannedOverlapMinutes,
        unplannedSegments: segments
          .map(([a, b]) => ({
            start: new Date(a),
            end: new Date(b),
            minutes: Math.round((b - a) / minuteMs),
          }))
          .filter((seg) => seg.minutes > 0),
        flags: [],
        eventIds: s.events.map((e) => e.id),
        correctionId: s.correctionId,
      },
    });
  }

  // Punctuality applies to the first entry that touches a shift (start) and the last (end), so a
  // second session on the same shift is not "late".
  const firstOf = new Map<string, Computed>();
  const lastOf = new Map<string, Computed>();
  for (const c of computed) {
    for (const sh of c.linked) {
      if (!firstOf.has(sh.id)) firstOf.set(sh.id, c);
      lastOf.set(sh.id, c);
    }
  }
  for (const c of computed) {
    const first = c.linked[0];
    if (first && firstOf.get(first.id) === c && c.start > first.start.getTime() + punctualMs) {
      c.flags.add('late_start');
    }
    const last = c.linked.reduce<PlannedShift | undefined>(
      (best, l) => (!best || l.end > best.end ? l : best),
      undefined,
    );
    if (
      last &&
      c.entry.endAt &&
      lastOf.get(last.id) === c &&
      c.entry.endAt.getTime() < last.end.getTime() - punctualMs
    ) {
      c.flags.add('early_leave');
    }
  }

  // ArbZG §4: breaks count in blocks of at least 15 minutes; JArbSchG §11 for minors.
  const blockMs = rules.recording.breakBlockMinutes * minuteMs;
  const stretchLimitMinutes =
    (rules.minor ? rules.labor.minor.breaks : rules.labor.adult.breaks)[0]?.afterMinutes ?? 0;
  const days = new Map<string, Computed[]>();
  for (const c of computed) days.set(c.entry.workDate, [...(days.get(c.entry.workDate) ?? []), c]);
  for (const day of days.values()) {
    const blocks: Interval[] = [];
    day.forEach((c, i) => {
      blocks.push(...c.rests.filter(([a, b]) => b - a >= blockMs));
      const next = day[i + 1];
      if (next && next.start - c.effEnd >= blockMs) blocks.push([c.effEnd, next.start]);
    });
    blocks.sort((a, b) => a[0] - b[0]);
    const worked = day.reduce((sum, c) => sum + c.entry.workedMinutes, 0);
    const breakTotal = blocks.reduce((sum, [a, b]) => sum + (b - a), 0) / minuteMs;
    const last = day[day.length - 1];
    if (last && breakTotal < requiredBreakMinutes(worked, rules.minor, rules.labor)) {
      last.flags.add('missing_break');
    }
    const first = day[0];
    if (!first || !last || stretchLimitMinutes === 0) continue;
    const bounds = [first.start, ...blocks.flat(), last.effEnd];
    for (let i = 0; i < bounds.length; i += 2) {
      const from = bounds[i] ?? 0;
      const to = bounds[i + 1] ?? 0;
      if ((to - from) / minuteMs > stretchLimitMinutes) {
        (day.find((c) => c.start <= to && to <= c.effEnd) ?? last).flags.add('missing_break');
      }
    }
  }

  const noShows = shifts
    .filter(
      (sh) =>
        sh.end.getTime() <= now && !computed.some((c) => c.linked.some((l) => l.id === sh.id)),
    )
    .map((sh) => ({ shiftId: sh.id, date: sh.date }));

  for (const c of computed) c.entry.flags = timeFlags.filter((f) => c.flags.has(f));
  const unmatchedCorrectionIds = corrections
    .filter((c) => c.kind !== 'add' && !seen.has(c.entryKey) && !addIds.has(c.entryKey))
    .map((c) => c.id);
  return {
    entries: computed.map((c) => c.entry),
    noShows,
    ignoredEventIds,
    unmatchedCorrectionIds,
  };
}
