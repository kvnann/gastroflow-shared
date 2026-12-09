/** Persistence for session tokens; mobile wraps secure storage, web keeps them in memory. */
export interface TokenStore {
  getAccessToken(): string | null;
  getRefreshToken(): Promise<string | null>;
  setTokens(tokens: { accessToken: string; refreshToken?: string }): Promise<void>;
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
