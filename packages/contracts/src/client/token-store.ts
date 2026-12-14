/** Persistence for session tokens; mobile wraps secure storage, web keeps them in memory. */
export interface TokenStore {
  /** Returns the current access token synchronously, or null when signed out. */
  getAccessToken(): string | null;
  /** Returns the stored refresh token; web stores keep none and resolve null. */
  getRefreshToken(): Promise<string | null>;
  /**
   * Stores new tokens. The new access token must be visible to `getAccessToken()` synchronously,
   * before the returned promise settles; an omitted refresh token keeps the previous one.
   * `meta.userId` is passed when the tokens come from a login or refresh response; stores that
   * do not need it may ignore the argument.
   */
  setTokens(
    tokens: { accessToken: string; refreshToken?: string },
    meta?: { userId: string },
  ): Promise<void>;
  /**
   * Removes all tokens. `getAccessToken()` and `getRefreshToken()` must return null synchronously,
   * before any await inside the implementation: the client de-duplicates session expiry by
   * observing the cleared state.
   */
  clear(): Promise<void>;
}

/** In-memory token store; a refresh token is only kept when one is provided. */
export function createMemoryTokenStore(): TokenStore {
  let accessToken: string | null = null;
  let refreshToken: string | null = null;
  return {
    getAccessToken: () => accessToken,
    getRefreshToken: () => Promise.resolve(refreshToken),
    setTokens: (tokens) => {
      accessToken = tokens.accessToken;
      if (tokens.refreshToken !== undefined) refreshToken = tokens.refreshToken;
      return Promise.resolve();
    },
    clear: () => {
      accessToken = null;
      refreshToken = null;
      return Promise.resolve();
    },
  };
}
