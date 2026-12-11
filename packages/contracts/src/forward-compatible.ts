import { z } from 'zod';

type Known = readonly string[] | Readonly<Record<string, readonly string[]>>;

function isKnown(entry: unknown, known: Known): boolean {
  if (Array.isArray(known)) {
    const values: readonly string[] = known;
    return typeof entry !== 'string' || values.includes(entry);
  }
  if (typeof entry !== 'object' || entry === null) return true;
  const fields = entry as Record<string, unknown>;
  return Object.entries(known).every(([key, values]: [string, readonly string[]]) => {
    const value = fields[key];
    return typeof value !== 'string' || values.includes(value);
  });
}

/**
 * Wraps a response array schema so entries naming a value this client does not know yet are
 * dropped before the strict schema runs. `known` lists the allowed strings of a string array, or
 * the allowed strings per field of an object array.
 *
 * The API grows its enums (new permission sections, contract warnings, stale-grant reasons), and
 * mobile builds in users' hands lag behind the server; one unknown entry must not make the whole
 * response unreadable. Entries whose field is not a string at all are kept, so malformed data still
 * fails. A preprocess (not a transform) keeps the output side describable as JSON Schema.
 */
export function droppingUnknown<T extends z.ZodType>(schema: T, known: Known) {
  return z.preprocess(
    (value) => (Array.isArray(value) ? value.filter((entry) => isKnown(entry, known)) : value),
    schema,
  );
}
