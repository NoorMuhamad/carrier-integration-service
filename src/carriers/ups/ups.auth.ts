import { config } from '../../core/config';
import { HttpClient } from '../../core/http';
import { AppError } from '../../core/errors';

type TokenCache = {
  token: string;
  expiresAt: number;
};

function parseOAuthTokenResponse(data: unknown, nowMs: number): TokenCache {
  if (!data || typeof data !== 'object') {
    throw new AppError('Invalid OAuth token response', 'UPS_AUTH_MALFORMED_RESPONSE', 502, { data });
  }

  const obj = data as Record<string, unknown>;
  const accessToken = typeof obj.access_token === 'string' ? obj.access_token : undefined;
  const expiresInRaw = obj.expires_in;
  const expiresIn =
    typeof expiresInRaw === 'number' ? expiresInRaw : typeof expiresInRaw === 'string' ? Number(expiresInRaw) : NaN;

  if (!accessToken) {
    throw new AppError('Invalid OAuth token response', 'UPS_AUTH_MALFORMED_RESPONSE', 502, {
      missing: 'access_token',
      data,
    });
  }
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new AppError('Invalid OAuth token response', 'UPS_AUTH_MALFORMED_RESPONSE', 502, {
      missing: 'expires_in',
      data,
    });
  }

  const expiresAt = nowMs + expiresIn * 1000 - config.ups.tokenExpiryBufferMs;
  return { token: accessToken, expiresAt };
}

export class UpsOAuthClientCredentialsProvider {
  private cachedToken: TokenCache | null = null;
  private inFlight: Promise<string> | null = null;

  constructor(
    private readonly http: HttpClient = new HttpClient(),
    private readonly now: () => number = () => Date.now()
  ) {}

  clearCache() {
    this.cachedToken = null;
    this.inFlight = null;
  }

  // Backwards-compatible alias for any test code.
  clearCacheForTests() {
    this.clearCache();
  }

  async getAccessToken(): Promise<string> {
    const now = this.now();
    if (this.cachedToken && now < this.cachedToken.expiresAt) {
      return this.cachedToken.token;
    }

    if (this.inFlight) return this.inFlight;

    this.inFlight = (async () => {
      const basic = Buffer.from(`${config.ups.clientId}:${config.ups.clientSecret}`).toString('base64');

      try {
        const data = await this.http.postJson<unknown>(
          config.ups.authUrl,
          'grant_type=client_credentials',
          {
            Authorization: `Basic ${basic}`,
            'x-merchant-id': config.ups.clientId,
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          config.ups.httpTimeoutMs
        );

        // Validate and cache token.
        const parsed = parseOAuthTokenResponse(data, this.now());
        this.cachedToken = {
          token: parsed.token,
          expiresAt: parsed.expiresAt,
        };
        return this.cachedToken.token;
      } catch (err: any) {
        // Normalize auth failures with consistent error codes.
        if (err?.code?.startsWith('HTTP_') && (err.status === 401 || err.status === 403)) {
          throw new AppError('UPS authentication failed', 'UPS_AUTH_FAILED', err.status, err.details);
        }
        if (err?.code === 'TIMEOUT') {
          throw err;
        }
        throw err;
      }
    })();

    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }
}