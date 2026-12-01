/** Supplies Graph access tokens. The MSAL service implements this per user. */
export interface GraphTokenSource {
  /** forceRefresh skips the cached access token and asks Microsoft for a new one. */
  getAccessToken(forceRefresh: boolean): Promise<string>;
}
