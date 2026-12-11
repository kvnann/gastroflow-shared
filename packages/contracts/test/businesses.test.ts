import { describe, expect, test, vi } from 'vitest';
import {
  addressSchema,
  createBusinessRequestSchema,
  createStoreRequestSchema,
  endpoints,
  regionSchema,
  storeSchema,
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
  test('request timezone accepts aliases and UTC, rejects unknown and malformed names', () => {
    for (const zone of ['UTC', 'Europe/Berlin', 'Europe/Kyiv', 'Europe/Kiev']) {
      expect(timezoneSchema.safeParse(zone).success).toBe(true);
    }
    for (const zone of ['Mars/Olympus', 'Europe/Berlin; DROP']) {
      expect(timezoneSchema.safeParse(zone).success).toBe(false);
    }
  });
  test('update without timezone does not default it', () => {
    expect(updateStoreRequestSchema.parse({ name: 'x' })).toEqual({ name: 'x' });
    expect(updateStoreRequestSchema.safeParse({ name: undefined }).success).toBe(false);
  });
  test('store response accepts a well-formed zone the runtime does not know', () => {
    const parsed = storeSchema.safeParse({
      id: '0190a000-0000-7000-8000-000000000001',
      businessId: '0190a000-0000-7000-8000-000000000002',
      ...store,
      timezone: 'Mars/Olympus',
      phone: null,
      status: 'active',
    });
    expect(parsed.success).toBe(true);
    expect(createStoreRequestSchema.safeParse({ ...store, timezone: 'Mars/Olympus' }).success).toBe(
      false,
    );
  });
  test('importing the module without Intl.supportedValuesOf does not throw', async () => {
    vi.stubGlobal('Intl', { ...Intl, supportedValuesOf: undefined });
    vi.resetModules();
    await expect(import('../src/stores.js')).resolves.toBeDefined();
    vi.unstubAllGlobals();
  });
});
