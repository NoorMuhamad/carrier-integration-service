import dotenv from 'dotenv';
dotenv.config({ silent: true } as any);

export const config = {
  ups: {
    clientId: process.env.UPS_CLIENT_ID!,
    clientSecret: process.env.UPS_CLIENT_SECRET!,
    baseUrl: process.env.UPS_BASE_URL || 'https://api.ups.com',
    authUrl: process.env.UPS_AUTH_URL || 'https://wwwcie.ups.com/security/v1/oauth/token',
    ratingPath: process.env.UPS_RATING_PATH || '/rating/v1/Rate',
    httpTimeoutMs: Number(process.env.UPS_HTTP_TIMEOUT_MS || 10_000),
    tokenExpiryBufferMs: Number(process.env.UPS_TOKEN_EXPIRY_BUFFER_MS || 5_000),
  }
};
