import axios, { AxiosError } from 'axios';
import { AppError } from './errors';

export type Headers = Record<string, string>;

export class HttpClient {
  async postJson<T>(url: string, body: unknown, headers?: Headers, timeoutMs = 10_000): Promise<T> {
    // Axios can select the `fetch` adapter in modern Node runtimes, which
    // bypasses nock. We temporarily disable `globalThis.fetch` so axios
    // falls back to the Node HTTP adapter.
    const g = globalThis as any;
    const originalFetch = g.fetch;
    const shouldDisableFetch = typeof originalFetch === 'function';
    if (shouldDisableFetch) g.fetch = undefined;

    try {
      const res = await axios.post(url, body, {
        headers,
        timeout: timeoutMs,
        // We want axios to throw on non-2xx and parse JSON when possible.
        validateStatus: () => true,
        proxy: false,
      });

      if (res.status >= 200 && res.status < 300) return res.data as T;

      throw new AppError('Upstream HTTP error', `HTTP_${res.status}`, res.status, {
        body: res.data,
      });
    } catch (err: any) {
      if (err instanceof AppError) throw err;

      const axiosErr = err as AxiosError;
      if (axiosErr.code === 'ECONNABORTED') {
        throw new AppError('Request timed out', 'TIMEOUT', 504, { timeoutMs });
      }

      if (axiosErr.response) {
        throw new AppError('Upstream HTTP error', `HTTP_${axiosErr.response.status}`, axiosErr.response.status, {
          body: axiosErr.response.data,
        });
      }

      const cause = (axiosErr as any).cause;
      const isSyntaxError = axiosErr instanceof SyntaxError || axiosErr.name === 'SyntaxError' || cause instanceof SyntaxError;
      if (isSyntaxError) {
        throw new AppError('Malformed JSON response', 'MALFORMED_JSON', 502, { message: axiosErr.message });
      }

      throw new AppError('Network error', 'NETWORK_ERROR', 502, { message: axiosErr.message });
    } finally {
      if (shouldDisableFetch) g.fetch = originalFetch;
    }
  }
}

