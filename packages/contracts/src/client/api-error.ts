import type { ErrorCode } from '../errors.js';

/** Error thrown by the API client; `status` is 0 when no HTTP response was involved. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(
    status: number,
    code: ErrorCode,
    options: { message?: string; details?: unknown; requestId?: string } = {},
  ) {
    super(options.message ?? code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (options.details !== undefined) this.details = options.details;
    if (options.requestId !== undefined) this.requestId = options.requestId;
  }
}
