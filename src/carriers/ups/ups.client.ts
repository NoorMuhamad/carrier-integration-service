import { RateQuote, RateRequest } from '../../domain/models';
import { mapFromUpsResponse, mapToUpsRequest } from './ups.mapper';

import { AppError } from '../../core/errors';
import { Carrier } from '../carrier.interface';
import { config } from '../../core/config';
import { HttpClient } from '../../core/http';
import { parseRateRequest } from '../../core/validation';
import { UpsOAuthClientCredentialsProvider } from './ups.auth';

export class UPSClient implements Carrier {
  carrierId = 'UPS';

  constructor(
    private readonly auth: UpsOAuthClientCredentialsProvider = new UpsOAuthClientCredentialsProvider(),
    private readonly http: HttpClient = new HttpClient()
  ) {}

  async getRates(req: RateRequest): Promise<RateQuote[]> {
    // Validate input before any external call.
    const validated = parseRateRequest(req);
    const payload = mapToUpsRequest(validated);
    const baseUrl = config.ups.baseUrl.replace(/\/+$/, '');
    const ratingPath = config.ups.ratingPath.startsWith('/') ? config.ups.ratingPath : `/${config.ups.ratingPath}`;
    const url = `${baseUrl}${ratingPath}`;

    const attempt = async (): Promise<RateQuote[]> => {
      const token = await this.auth.getAccessToken();
      const data = await this.http.postJson<unknown>(
        url,
        payload,
        {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        config.ups.httpTimeoutMs
      );
      return mapFromUpsResponse(data);
    };

    try {
      return await attempt();
    } catch (err: any) {
      if (err instanceof AppError) {
        if (err.code === 'TIMEOUT') {
          throw new AppError('UPS request timed out', 'UPS_TIMEOUT', 504, err.details);
        }

        if (err.code === 'MALFORMED_JSON') {
          throw new AppError('Malformed UPS response', 'UPS_MALFORMED_RESPONSE', 502, err.details);
        }

        // If the error code isn't an HTTP_* error, it was already normalized by our own logic
        // (auth provider, validation, response parser, etc). Don't wrap it again.
        if (!String(err.code).startsWith('HTTP_')) {
          throw err;
        }

        // At this point we have an upstream HTTP error from the UPS rate endpoint.
        if (err.status === 401 || err.status === 403) {
          // Transparent refresh: token rejected -> clear cache and retry once.
          this.auth.clearCache();
          try {
            return await attempt();
          } catch (err2: any) {
            if (err2 instanceof AppError) {
              if (!String(err2.code).startsWith('HTTP_')) throw err2;
              throw new AppError('UPS authentication failed', 'UPS_AUTH_FAILED', err2.status, err2.details);
            }
            throw new AppError('UPS authentication failed', 'UPS_AUTH_FAILED', 502, { cause: err2 });
          }
        }

        if (err.status === 429) {
          throw new AppError('UPS rate limit exceeded', 'UPS_RATE_LIMITED', 429, err.details);
        }

        throw new AppError('UPS API Error', 'UPS_API_ERROR', err.status, err.details);
      }

      throw new AppError('UPS API Error', 'UPS_API_ERROR', 502);
    }
  }
}