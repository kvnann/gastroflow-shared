import { describe, expect, test } from 'vitest';
import {
  addressSchema,
  createBusinessRequestSchema,
  endpoints,
  regionSchema,
  timezoneSchema,
  updateStoreRequestSchema,
} from '../src/index.js';

const address = { street: 'Invalidenstr. 1', postalCode: '10115', city: 'Berlin' };
const store = { name: 'Mitte', address, region: 'DE-BE' };

describe('business contracts', () => {
  test('postal code must be 5 digits', () => {
    expect(addressSchema.safeParse({ ...address, postalCode: '1011' }).success).toBe(false);
  });
  test('unknown region rejected', () => {
    expect(regionSchema.safeParse('DE-XX').success).toBe(false);
  });
  test('timezone validated', () => {
    expect(timezoneSchema.safeParse('Europe/Berlin').success).toBe(true);
    expect(timezoneSchema.safeParse('Mars/Olympus').success).toBe(false);
  });
  test('timezone defaults to Europe/Berlin', () => {
    expect(timezoneSchema.parse(undefined)).toBe('Europe/Berlin');
  });
  test('empty store update rejected', () => {
    expect(updateStoreRequestSchema.safeParse({}).success).toBe(false);
  });
  test('create business requires a first store; tax number and phone are optional', () => {
    const parsed = createBusinessRequestSchema.parse({
      displayName: 'Cafe Mitte',
      legalName: 'Cafe Mitte GmbH',
      address,
      store,
    });
    expect(parsed.store.timezone).toBe('Europe/Berlin');
  });
  test('membership and store endpoints require a user', () => {
    expect(endpoints.me.memberships.path).toBe('/v1/me/memberships');
    expect(endpoints.stores.archive.auth).toBe('user');
    expect(endpoints.businesses.create.auth).toBe('user');
  });
});
