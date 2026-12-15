import { laborRulesFor } from '@kvnann/gastroflow-domain';
import { describe, expect, test } from 'vitest';
import {
  laborRuleSetSchema,
  scheduleContractVersion,
  scheduleJobNames,
  scheduleJobReturnSchema,
  scheduleProgressSchema,
  scheduleQueues,
  scheduleRequestSchema,
  scheduleResultSchema,
} from '../src/index.js';
import smallRequest from './fixtures/schedule-request.small.json' with { type: 'json' };

const id = '0192f3a0-7b1c-7a00-8000-000000000001';
const request = (): Record<string, unknown> => structuredClone(smallRequest);
const result = (): Record<string, unknown> => ({
  schemaVersion: 1,
  runId: id,
  businessId: id,
  storeId: id,
  status: 'feasible',
  error: null,
  solveSeconds: 1.5,
  shifts: [
    {
      date: '2026-12-14',
      startTime: '11:00',
      endTime: '19:00',
      plannedBreakMinutes: 30,
      assigneeMemberId: null,
    },
  ],
  summary: {
    demandMinutes: 100,
    coveredMinutes: 90,
    coveragePermille: 900,
    unfilled: [{ date: '2026-12-14', startTime: '11:00', endTime: '12:00', missing: 1 }],
    workers: [{ memberId: id, plannedMinutes: 450, targetMinutes: 480 }],
  },
  legality: { checkedShiftCount: 1, droppedAssignments: 0 },
});

describe('constants', () => {
  test('queue and job names are fixed', () => {
    expect(scheduleContractVersion).toBe(1);
    expect(scheduleQueues).toEqual({ generate: 'schedule.generate', result: 'schedule.result' });
    expect(scheduleJobNames).toEqual({ generate: 'generate', result: 'result' });
  });
});

describe('laborRuleSetSchema', () => {
  test('parses the current rule set unchanged', () => {
    const rules = laborRulesFor('DE', '2026-12-14');
    expect(laborRuleSetSchema.parse(rules)).toEqual(rules);
  });
});

describe('scheduleRequestSchema', () => {
  test('the small fixture parses', () => {
    expect(scheduleRequestSchema.parse(request()).workers).toHaveLength(2);
  });
  test('a period starting on Tuesday fails', () => {
    expect(
      scheduleRequestSchema.safeParse({
        ...request(),
        period: { from: '2026-12-15', to: '2026-12-20' },
      }).success,
    ).toBe(false);
  });
  test('a period ending on Saturday fails', () => {
    expect(
      scheduleRequestSchema.safeParse({
        ...request(),
        period: { from: '2026-12-14', to: '2026-12-19' },
      }).success,
    ).toBe(false);
  });
  test('a period longer than 42 days fails', () => {
    expect(
      scheduleRequestSchema.safeParse({
        ...request(),
        period: { from: '2026-12-14', to: '2027-01-31' },
      }).success,
    ).toBe(false);
  });
  test('slotMinutes 30 fails', () => {
    expect(scheduleRequestSchema.safeParse({ ...request(), slotMinutes: 30 }).success).toBe(false);
  });
  test('schemaVersion 2 fails', () => {
    expect(scheduleRequestSchema.safeParse({ ...request(), schemaVersion: 2 }).success).toBe(false);
  });
  test('an extra top-level key is stripped', () => {
    const parsed = scheduleRequestSchema.parse({ ...request(), extra: true });
    expect(parsed).not.toHaveProperty('extra');
  });
  test('timeLimitSeconds is bounded to 5-60', () => {
    for (const timeLimitSeconds of [4, 61]) {
      expect(
        scheduleRequestSchema.safeParse({
          ...request(),
          options: { timeLimitSeconds, randomSeed: 0 },
        }).success,
      ).toBe(false);
    }
  });
  test('randomSeed is capped at the 32-bit maximum', () => {
    const withSeed = (randomSeed: number): boolean =>
      scheduleRequestSchema.safeParse({
        ...request(),
        options: { timeLimitSeconds: 30, randomSeed },
      }).success;
    expect(withSeed(2147483647)).toBe(true);
    expect(withSeed(2147483648)).toBe(false);
  });
  test('headcount is bounded to 1-50', () => {
    const bad = request();
    bad.demand = [
      { date: '2026-12-14', windows: [{ startTime: '11:00', endTime: '12:00', headcount: 51 }] },
    ];
    expect(scheduleRequestSchema.safeParse(bad).success).toBe(false);
  });
});

describe('scheduleResultSchema', () => {
  test('a feasible result parses', () => {
    expect(scheduleResultSchema.parse(result()).status).toBe('feasible');
  });
  test('status error with error null fails', () => {
    expect(scheduleResultSchema.safeParse({ ...result(), status: 'error' }).success).toBe(false);
  });
  test('an error without status error fails', () => {
    expect(
      scheduleResultSchema.safeParse({
        ...result(),
        error: { code: 'SOLVER_ERROR', message: 'boom' },
      }).success,
    ).toBe(false);
  });
  test('an error result with null summary parses', () => {
    expect(
      scheduleResultSchema.safeParse({
        ...result(),
        status: 'error',
        error: { code: 'INVALID_REQUEST', message: 'bad' },
        shifts: [],
        summary: null,
      }).success,
    ).toBe(true);
  });
  test('only the three solver error codes are allowed', () => {
    expect(
      scheduleResultSchema.safeParse({
        ...result(),
        status: 'error',
        error: { code: 'EXPIRED', message: 'x' },
      }).success,
    ).toBe(false);
  });
  test('coveragePermille is an integer up to 1000', () => {
    const bad = result();
    bad.summary = { ...(bad.summary as object), coveragePermille: 1001 };
    expect(scheduleResultSchema.safeParse(bad).success).toBe(false);
  });
});

describe('scheduleProgressSchema and job return', () => {
  test('progress parses and rejects unknown phases', () => {
    const base = { runId: id, businessId: id, storeId: id, percent: 40 };
    expect(scheduleProgressSchema.safeParse({ ...base, phase: 'solving' }).success).toBe(true);
    expect(scheduleProgressSchema.safeParse({ ...base, phase: 'done' }).success).toBe(false);
    expect(
      scheduleProgressSchema.safeParse({ ...base, phase: 'solving', percent: 101 }).success,
    ).toBe(false);
  });
  test('job return accepts runId and status', () => {
    expect(scheduleJobReturnSchema.parse({ runId: id, status: 'feasible' })).toEqual({
      runId: id,
      status: 'feasible',
    });
    expect(scheduleJobReturnSchema.safeParse({ runId: id, status: 'queued' }).success).toBe(false);
  });
});
