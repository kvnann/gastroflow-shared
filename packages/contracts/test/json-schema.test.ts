import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ageThresholdDates,
  checkShift,
  laborRulesFor,
  suggestedBreakMinutes,
  toInstant,
  type LaborShift,
  type LaborViolation,
} from '@kvnann/gastroflow-domain';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import {
  scheduleProgressSchema,
  scheduleRequestSchema,
  scheduleResultSchema,
} from '../src/index.js';
import smallRequest from './fixtures/schedule-request.small.json' with { type: 'json' };
import { breakSpans, instantCases, laborVectorCases } from './fixtures/labor-vector-cases.js';

const writing = process.env.WRITE_SCHEMAS === '1';
const schemaPath = (name: string): string => resolve(import.meta.dirname, '../schemas', name);
const serialize = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const target = 'draft-2020-12';

// The request file describes what the solver receives (input); result and progress describe what
// the backend parses after Zod (output).
const generated: Record<string, string> = {
  'schedule-request.v1.json': serialize(
    z.toJSONSchema(scheduleRequestSchema, { target, io: 'input' }),
  ),
  'schedule-result.v1.json': serialize(
    z.toJSONSchema(scheduleResultSchema, { target, io: 'output' }),
  ),
  'schedule-progress.v1.json': serialize(
    z.toJSONSchema(scheduleProgressSchema, { target, io: 'output' }),
  ),
};

const domainVersion = (
  JSON.parse(readFileSync(resolve(import.meta.dirname, '../../domain/package.json'), 'utf8')) as {
    version: string;
  }
).version;

const rules = laborRulesFor('DE', '2026-12-14');

interface VectorCase {
  name: string;
  rules: typeof rules;
  adultFrom: string | null;
  relaxedFrom: string | null;
  candidate: LaborShift;
  others: LaborShift[];
  expected: LaborViolation[] | null;
}

const buildVectors = (): unknown => ({
  version: 1,
  generatedFrom: domainVersion,
  instants: instantCases.map((c) => ({
    ...c,
    expected: toInstant(c.date, c.time, c.timeZone).toISOString(),
  })),
  breaks: [false, true].flatMap((minor) =>
    breakSpans.map((spanMinutes) => ({
      spanMinutes,
      minor,
      ruleSetId: rules.id,
      expected: suggestedBreakMinutes(spanMinutes, minor, rules),
    })),
  ),
  cases: laborVectorCases.map((c): VectorCase => ({
    name: c.name,
    rules,
    ...(c.birthDate === null
      ? { adultFrom: null, relaxedFrom: null }
      : ageThresholdDates(c.birthDate, rules)),
    candidate: c.candidate,
    others: c.others,
    expected: checkShift(c.candidate, { rules, birthDate: c.birthDate, others: c.others }),
  })),
});
generated['labor-rule-vectors.v1.json'] = serialize(buildVectors());

const expectFile = (name: string): void => {
  const content = generated[name] ?? '';
  if (writing) {
    writeFileSync(schemaPath(name), content);
    return;
  }
  expect(readFileSync(schemaPath(name), 'utf8')).toBe(content);
};

describe('committed schema files', () => {
  test.each(Object.keys(generated))('%s matches the Zod schemas', (name) => {
    expectFile(name);
  });

  test('the files describe draft 2020-12 objects', () => {
    for (const name of Object.keys(generated).filter((n) => n !== 'labor-rule-vectors.v1.json')) {
      const schema = JSON.parse(generated[name] ?? '') as Record<string, unknown>;
      expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
      expect(schema.type).toBe('object');
    }
  });

  test('the request schema is the input side: unknown keys stay allowed', () => {
    const schema = JSON.parse(generated['schedule-request.v1.json'] ?? '') as Record<
      string,
      unknown
    >;
    expect(schema.additionalProperties).not.toBe(false);
  });

  test('the small fixture has every required top-level key of the request schema', () => {
    const schema = JSON.parse(generated['schedule-request.v1.json'] ?? '') as {
      required: string[];
      properties: Record<string, unknown>;
    };
    expect(schema.required.length).toBeGreaterThan(10);
    for (const key of schema.required) expect(smallRequest).toHaveProperty(key);
    for (const key of Object.keys(smallRequest)) expect(schema.properties).toHaveProperty(key);
  });
});

describe('labor rule vectors', () => {
  const file = JSON.parse(generated['labor-rule-vectors.v1.json'] ?? '') as {
    version: number;
    generatedFrom: string;
    instants: { date: string; time: string; timeZone: string; expected: string }[];
    breaks: { spanMinutes: number; minor: boolean; ruleSetId: string; expected: number }[];
    cases: VectorCase[];
  };

  test('has the documented shape and enough cases', () => {
    expect(file.version).toBe(1);
    expect(file.generatedFrom).toBe(domainVersion);
    expect(file.cases.length).toBeGreaterThanOrEqual(40);
    expect(new Set(file.cases.map((c) => c.name)).size).toBe(file.cases.length);
    expect(file.cases.some((c) => c.expected === null)).toBe(true);
    expect(file.cases.some((c) => c.expected?.length === 0)).toBe(true);
  });

  test('every case is stable when re-run through checkShift from its thresholds', () => {
    for (const c of file.cases) {
      // The thresholds are 18th and 16th birthdays, so the birth date is recoverable from them.
      const birthDate =
        c.adultFrom === null
          ? null
          : `${String(Number(c.adultFrom.slice(0, 4)) - 18)}${c.adultFrom.slice(4)}`;
      if (birthDate !== null) {
        expect(ageThresholdDates(birthDate, c.rules), c.name).toEqual({
          adultFrom: c.adultFrom,
          relaxedFrom: c.relaxedFrom,
        });
      }
      expect(
        checkShift(c.candidate, { rules: c.rules, birthDate, others: c.others }),
        c.name,
      ).toEqual(c.expected);
    }
  });

  test('instants and breaks re-run to the same values', () => {
    for (const i of file.instants) {
      expect(toInstant(i.date, i.time, i.timeZone).toISOString()).toBe(i.expected);
    }
    for (const b of file.breaks) {
      expect(suggestedBreakMinutes(b.spanMinutes, b.minor, rules)).toBe(b.expected);
    }
  });

  test('covers the daylight-saving gap and the ambiguous hour', () => {
    const at = (date: string, time: string): string | undefined =>
      file.instants.find(
        (i) => i.date === date && i.time === time && i.timeZone === 'Europe/Berlin',
      )?.expected;
    expect(at('2026-03-29', '02:30')).toBe('2026-03-29T01:30:00.000Z');
    expect(at('2026-10-25', '02:30')).toBe('2026-10-25T00:30:00.000Z');
  });
});
