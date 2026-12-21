import type { z } from 'zod';
import {
  buildPath,
  type EndpointDef,
  type EndpointInput,
  type EndpointOutput,
} from '../endpoint.js';
import { endpoints } from '../endpoints.js';
import { apiErrorSchema } from '../errors.js';
import { deviceAuthScheme } from '../kiosk.js';
import type { Locale } from '../primitives.js';
import { ApiError } from './api-error.js';
import type { TokenStore } from './token-store.js';

export interface ApiClientOptions {
  baseUrl: string;
  clientKind: 'web' | 'mobile';
  tokenStore: TokenStore;
  fetchFn?: typeof fetch;
  /** Kiosk device token for `auth: 'device'` endpoints. */
  deviceToken?: () => string | null;
  onSessionExpired?: () => void;
  locale?: () => Locale;
}

/** Typed HTTP client over the shared endpoint definitions. */
export interface ApiClient {
  /**
   * Executes an endpoint. The input argument may be omitted when the endpoint needs no
   * params and body (query is always optional).
   */
  call<E extends EndpointDef>(
    endpoint: E,
    ...input: object extends EndpointInput<E>
      ? [input?: EndpointInput<E>]
      : [input: EndpointInput<E>]
  ): Promise<EndpointOutput<E>>;
  /**
   * Refreshes the session through the same single-flight refresh used after a 401.
   * Resolves true when new tokens were stored and false when the session is gone; network
   * and server failures reject and keep the tokens. With no session it returns false and
   * fires `onSessionExpired`.
   */
  refreshSession(): Promise<boolean>;
}

type ParsedBody = { ok: true; value: unknown } | { ok: false };

interface RawInput {
  params?: unknown;
  query?: unknown;
  body?: unknown;
}

function validate<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ApiError(0, 'VALIDATION_FAILED', { details: result.error.issues });
  }
  return result.data;
}

function serialise(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : JSON.stringify(value);
}

async function readJson(response: Response): Promise<ParsedBody> {
  const text = await response.text();
  if (text === '') return { ok: true, value: undefined };
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

/** Creates a typed client that executes shared endpoint definitions with single-flight token refresh. */
export function createApiClient(options: ApiClientOptions): ApiClient {
  const { baseUrl, clientKind, tokenStore, onSessionExpired, locale } = options;
  const fetchFn = options.fetchFn ?? fetch;
  let refreshing: Promise<boolean> | null = null;
  let expiryReported = false;

  async function send(endpoint: EndpointDef, input: RawInput): Promise<Response> {
    const params = endpoint.params ? validate(endpoint.params, input.params) : undefined;
    const query = endpoint.query ? validate(endpoint.query, input.query ?? {}) : undefined;
    const body = endpoint.body ? validate(endpoint.body, input.body) : undefined;

    const url = new URL(
      baseUrl.replace(/\/+$/, '') +
        buildPath(
          endpoint.path,
          Object.fromEntries(Object.entries(params ?? {}).map(([k, v]) => [k, serialise(v)])),
        ),
    );
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.append(key, serialise(value));
    }

    const headers: Record<string, string> = { 'X-Client': clientKind };
    const language = locale?.();
    if (language) headers['Accept-Language'] = language;
    if (endpoint.auth === 'device') {
      const token = options.deviceToken?.();
      if (token) headers.Authorization = `${deviceAuthScheme} ${token}`;
    }
    if (endpoint.auth === 'user') {
      const token = tokenStore.getAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const init: RequestInit = { method: endpoint.method, headers };
    if (body !== undefined) init.body = JSON.stringify(body);
    if (clientKind === 'web') init.credentials = 'include';

    try {
      return await fetchFn(url.toString(), init);
    } catch (cause) {
      throw new ApiError(0, 'NETWORK_ERROR', {
        ...(cause instanceof Error ? { message: cause.message } : {}),
      });
    }
  }

  async function expireSession(): Promise<void> {
    if (expiryReported) return;
    expiryReported = true;
    await tokenStore.clear();
    onSessionExpired?.();
  }

  async function runRefresh(): Promise<boolean> {
    // Mirrors call(): storing tokens again after an expiry starts a new session.
    if (tokenStore.getAccessToken() !== null) expiryReported = false;
    const refreshToken = clientKind === 'mobile' ? await tokenStore.getRefreshToken() : null;
    if (clientKind === 'mobile' && !refreshToken) {
      await expireSession();
      return false;
    }
    // Only an authentication rejection ends the session; network and server failures propagate with tokens kept.
    const response = await send(endpoints.auth.refresh, {
      body: refreshToken ? { refreshToken } : {},
    });
    if (response.status === 401 || response.status === 403) {
      await expireSession();
      return false;
    }
    const data = toResult(endpoints.auth.refresh, response, await readJson(response)) as z.output<
      typeof endpoints.auth.refresh.response
    >;
    await tokenStore.setTokens(
      {
        accessToken: data.accessToken,
        ...(data.refreshToken !== undefined ? { refreshToken: data.refreshToken } : {}),
      },
      { userId: data.userId },
    );
    expiryReported = false;
    return true;
  }

  function refreshOnce(): Promise<boolean> {
    refreshing ??= runRefresh().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  function toResult(endpoint: EndpointDef, response: Response, json: ParsedBody): unknown {
    if (!response.ok) {
      const envelope = json.ok ? apiErrorSchema.safeParse(json.value) : null;
      if (envelope?.success) {
        const { code, message, details, requestId } = envelope.data;
        throw new ApiError(response.status, code, {
          message,
          ...(details !== undefined ? { details } : {}),
          ...(requestId !== undefined ? { requestId } : {}),
        });
      }
      throw new ApiError(response.status, 'INTERNAL');
    }
    const value = json.ok ? (json.value ?? {}) : undefined;
    const parsed = endpoint.response.safeParse(value);
    if (!json.ok || !parsed.success) {
      throw new ApiError(response.status, 'INVALID_RESPONSE', {
        details: parsed.success ? undefined : parsed.error.issues,
      });
    }
    return parsed.data;
  }

  // Only a missing or malformed body, or UNAUTHENTICATED, means the access token expired; other
  // 401 codes (wrong TOTP code, wrong password, codes this client does not know yet and so reads
  // as INTERNAL) are ordinary business errors.
  function isExpiredToken(json: ParsedBody): boolean {
    const envelope = json.ok ? apiErrorSchema.safeParse(json.value) : null;
    return !envelope?.success || envelope.data.code === 'UNAUTHENTICATED';
  }

  return {
    refreshSession: refreshOnce,
    async call<E extends EndpointDef>(
      endpoint: E,
      ...[input]: object extends EndpointInput<E>
        ? [input?: EndpointInput<E>]
        : [input: EndpointInput<E>]
    ): Promise<EndpointOutput<E>> {
      const raw = (input ?? {}) as RawInput;
      const sentToken = tokenStore.getAccessToken();
      // A new session starts when a request goes out with a token again after an expiry.
      if (sentToken !== null) expiryReported = false;
      let response = await send(endpoint, raw);
      let json = await readJson(response);
      if (response.status === 401 && endpoint.auth === 'user' && isExpiredToken(json)) {
        const currentToken = tokenStore.getAccessToken();
        if (currentToken !== sentToken) {
          // The token changed while this request was in flight, so its 401 belongs to the old session.
          if (currentToken === null) throw new ApiError(401, 'UNAUTHENTICATED');
        } else if (!(await refreshOnce())) {
          throw new ApiError(401, 'UNAUTHENTICATED');
        }
        response = await send(endpoint, raw);
        json = await readJson(response);
        if (response.status === 401 && isExpiredToken(json)) {
          await expireSession();
          throw new ApiError(401, 'UNAUTHENTICATED');
        }
      }
      return toResult(endpoint, response, json) as EndpointOutput<E>;
    },
  };
}
